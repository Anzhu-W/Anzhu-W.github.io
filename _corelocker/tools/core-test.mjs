#!/usr/bin/env node
// Unit checks for the pure half of assets/corelocker/js/core.js (no browser needed).
//   node _corelocker/tools/core-test.mjs            run the checks on _corelocker/tools/src/core.js
//   node _corelocker/tools/core-test.mjs --min      run them on the shipped assets/corelocker/js/core.js
//   node _corelocker/tools/core-test.mjs --teeth    print DEFAULT_TEETH for pasting into core.js
// Prints the CL.rng(1) test vector, lattice counts and timings, and asserts the binding semantics.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
// --min tests the shipped (minified) assets/corelocker/js/core.js; default tests the source
const file = process.argv.includes("--min") ? "../../assets/corelocker/js/core.js" : "src/core.js";
const src = fs.readFileSync(path.join(here, file), "utf8");
const teethSrc = fs.readFileSync(path.join(here, "src/core.js"), "utf8");
console.log("testing", file);
const ctx = { window: {}, URLSearchParams, Math, console, Float32Array, Uint8Array, Uint16Array, Uint32Array, Int32Array, DataView, ArrayBuffer, Promise, JSON, Object, Array, String, Number, Error };
vm.createContext(ctx);
vm.runInContext(src, ctx);
const CL = ctx.window.CL;

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log("FAIL", msg); } else console.log("ok  ", msg); };
const approx = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

// rng test vector (for the Python port in bench-train.py)
const r1 = CL.rng(1);
const vec = [r1(), r1(), r1()];
console.log("CL.rng(1) first three:", vec.map((v) => v.toPrecision(17)).join(", "));
ok(approx(vec[0], 0.6270739405881613, 1e-15), "rng(1) first value matches mulberry32 reference");

// easing
ok(CL.ease.out(0) === 0 && CL.ease.out(1) === 1, "ease.out endpoints");
ok(approx(CL.ease.inOut(0.5), 0.5, 1e-6), "ease.inOut symmetric at 0.5");
let snapMax = 0;
for (let t = 0; t <= 1; t += 0.01) snapMax = Math.max(snapMax, CL.ease.snap(t));
ok(snapMax > 1.05, "ease.snap overshoots 1 (max " + snapMax.toFixed(3) + ")");
const lin = CL.ease.bezier(0.25, 0.25, 0.75, 0.75);
ok(approx(lin(0.3), 0.3, 1e-5), "bezier solver: linear curve is identity");
ok(approx(CL.damp(0, 1, 100, 0.1), 0.5, 1e-9), "damp: one half-life halves the gap");
ok(CL.damp(0, 1, 0, 0.1) === 1, "damp: halfLife 0 returns target");
ok(CL.invlerp(0.3, 0.48, 0.39) === 0.5000000000000001 || approx(CL.invlerp(0.3, 0.48, 0.39), 0.5), "invlerp");
ok(CL.smoothstep(0, 1, 0.5) === 0.5, "smoothstep");

// fmt
ok(CL.fmt.pct(94.71, 2) === "94.71%", "fmt.pct");
ok(CL.fmt.num(13824) === "13,824", "fmt.num");
ok(CL.fmt.ratio(0.0049) === "0.0049", "fmt.ratio");
ok(CL.fmt.signed(29.52) === "+29.52" && CL.fmt.signed(-1.5) === "−1.50", "fmt.signed uses U+2212");
ok(CL.fmt.pm(29.52, 9.05) === "+29.52 ± 9.05", "fmt.pm");

// shuffle and gauss determinism
const a = CL.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], CL.rng(54));
const b = CL.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], CL.rng(54));
ok(a.join() === b.join(), "shuffle is deterministic: " + a.join(" "));

// f16
const buf = new ArrayBuffer(8);
const dv = new DataView(buf);
[0x3c00, 0xc000, 0x3555, 0x0001].forEach((h, i) => dv.setUint16(i * 2, h, true));
const f = CL.f16(buf, 0, 4);
ok(f[0] === 1 && f[1] === -2 && approx(f[2], 0.333251953125) && approx(f[3], 5.960464477539063e-8, 1e-20), "f16 decode");

// lattice
const expect = { hero: [16800, 13824], "hero-mobile": [4144, 3072], side: [1960, 1440], mini: [310, 192] };
for (const name of Object.keys(expect)) {
  const t0 = performance.now();
  const L = CL.lattice({ ...{ hero: { layers: [64, 144, 144, 144, 144, 144, 10], fanout: 24 }, "hero-mobile": { layers: [36, 64, 64, 64, 64, 64, 10], fanout: 12 }, side: { layers: [16, 36, 36, 36, 36, 36, 10], fanout: 10 }, mini: { layers: [9, 16, 16, 16, 4], fanout: 6 } }[name] });
  const ms = performance.now() - t0;
  ok(L.edgeCount === expect[name][0] && L.extractableCount === expect[name][1],
    `lattice ${name}: ${L.edgeCount} edges, ${L.extractableCount} extractable, ${L.nodeCount} nodes, ${ms.toFixed(1)} ms`);
}
const H = CL.lattice.preset("hero");
ok(CL.lattice.preset("hero") === H, "preset is memoised");
// timing: fresh generation, best of 5 (the first run includes JIT warm-up)
let best = 1e9;
for (let i = 0; i < 5; i++) { const t0 = performance.now(); CL.lattice({ layers: [64, 144, 144, 144, 144, 144, 10], fanout: 24 }); best = Math.min(best, performance.now() - t0); }
ok(best < 15, `hero generation under 15 ms (best of 5: ${best.toFixed(1)} ms)`);
// determinism and structure
const H2 = CL.lattice({ layers: [64, 144, 144, 144, 144, 144, 10], fanout: 24 });
ok(H.edge.w.every((v, i) => v === H2.edge.w[i]) && H.edge.b.every((v, i) => v === H2.edge.b[i]), "lattice is deterministic");
let sorted = true;
for (let e = 1; e < H.edgeCount; e++) if (H.edge.layer[e] < H.edge.layer[e - 1]) sorted = false;
ok(sorted, "edges sorted by source layer");
let dup = 0;
for (let e = 1; e < H.edgeCount; e++) if (H.edge.a[e] === H.edge.a[e - 1] && H.edge.b[e] === H.edge.b[e - 1]) dup++;
ok(dup === 0, "no duplicate edges");
ok(H.matrices.filter((m) => m.extractable).length === 4 && !H.matrices[0].extractable && !H.matrices[5].extractable, "only hidden-to-hidden matrices extractable");
let mx = 0;
for (let e = 0; e < H.edgeCount; e++) mx = Math.max(mx, H.edge.mag[e]);
ok(mx === 1, "mag max is 1");
// clipping at 3 sigma
let clipOK = true;
const fanIn = new Uint16Array(H.nodeCount);
for (let e = 0; e < H.edgeCount; e++) fanIn[H.edge.b[e]]++;
for (let e = 0; e < H.edgeCount; e++) if (Math.abs(H.edge.w[e]) > 3 * Math.sqrt(2 / fanIn[H.edge.b[e]]) + 1e-6) clipOK = false;
ok(clipOK, "weights clipped at 3 sigma of N(0, 2/fanIn)");
// mask semantics
const m5 = H.mask(0.05, "top");
const r5 = H.mask(0.05, "random");
const cnt = (m) => m.reduce((s, v) => s + v, 0);
ok(cnt(m5) === cnt(r5) && cnt(m5) === H.matrices.filter((m) => m.extractable).reduce((s, m) => s + Math.round(0.05 * m.count), 0),
  `mask(0.05): ${cnt(m5)} top, ${cnt(r5)} random`);
let eq = true;
for (let e = 0; e < H.edgeCount; e++) if ((H.edge.extractable[e] && H.edge.rankTop[e] >= 0.95 ? 1 : 0) !== m5[e]) eq = false;
ok(eq, "rankTop >= 0.95 on extractable edges selects exactly mask(0.05, 'top')");
let topIsLargest = true;
for (const m of H.matrices.filter((m) => m.extractable)) {
  let minSel = Infinity, maxUn = 0;
  for (let e = m.start; e < m.start + m.count; e++) { const v = Math.abs(H.edge.w[e]); if (m5[e]) minSel = Math.min(minSel, v); else maxUn = Math.max(maxUn, v); }
  if (!(minSel >= maxUn)) topIsLargest = false;
}
ok(topIsLargest, "'top' mask takes the largest |w| of each matrix");
for (const lat of ["side", "hero-mobile"]) {
  const Lx = CL.lattice.preset(lat);
  const mm = Lx.mask(0.05, "top");
  let same = true;
  for (let e = 0; e < Lx.edgeCount; e++) if ((Lx.edge.extractable[e] && Lx.edge.rankTop[e] >= 0.95 ? 1 : 0) !== mm[e]) same = false;
  ok(same, `${lat}: rankTop >= 0.95 equals mask(0.05, 'top') (${cnt(mm)} edges)`);
}
const teeth = H.teeth(m5, 24);
ok(teeth.length === 24 && teeth[0] === 1 && teeth.every((v, i) => i === 0 || v <= teeth[i - 1]), "teeth: 24 values, first is 1, descending");
const rounded = teeth.map((v) => Math.round(v * 1000) / 1000);
console.log("DEFAULT_TEETH =", JSON.stringify(rounded));
const m = teethSrc.match(/var DEFAULT_TEETH = \[([^\]]*)\]/);
const pasted = m ? m[1].split(",").map((s) => +s.trim()) : [];
ok(pasted.length === 24 && pasted.every((v, i) => approx(v, rounded[i], 1e-9)), "DEFAULT_TEETH in core.js equals the computed teeth");
ok(CL.lock.teeth.length === 24 && CL.lock.state === "intact" && CL.lock.teeth.every((v, i) => approx(v, rounded[i], 1e-9)), "CL.lock starts intact with DEFAULT_TEETH");
const p3 = H.pos3();
let zmin = Infinity, zmax = -Infinity;
for (let i = 0; i < H.nodeCount; i++) { zmin = Math.min(zmin, p3[i * 3 + 2]); zmax = Math.max(zmax, p3[i * 3 + 2]); }
ok(approx(zmin, -9.6, 1e-5) && approx(zmax, 9.6, 1e-5), `pos3 z range ${zmin.toFixed(2)} to ${zmax.toFixed(2)}`);
const p2 = H.pos2({ w: 600, h: 300 });
ok(p2.length === H.nodeCount * 2 && p2[0] === 24 && approx(p2[(H.nodeCount - 1) * 2], 576), "pos2 spans padX to w - padX");
ok(/^M[-\d. ]+A/.test(CL.keyholePath(0, 0, 10)), "keyholePath");

// the key glyph geometry (review DESK-2): ring bow, collar, bevelled blade, n contiguous teeth from sorted runs
{
  const T = CL.lock.teeth;
  const g = CL.keyGeom(T, { width: 240 });
  ok(g.cuts.length === 6 && g.cuts.map((c) => c.run).join() === "0,3,1,4,2,5", "key: 240 px shank 1 has 6 teeth in order 0 3 1 4 2 5");
  ok(CL.keyGeom(T, { width: 48 }).cuts.map((c) => c.run).join() === "0,2,1,3", "key: under 64 px it has 4 teeth in order 0 2 1 3");
  ok(CL.keyGeom(T, { width: 48, lod: false }).cuts.length === 6, "key: lod false keeps the shank rule at small sizes");
  ok([[.3, 2], [.5, 3], [1, 6], [.15, 2]].every(([s, n]) => CL.keyGeom(T, { width: 190, shank: s }).cuts.length === n), "key: n = max(2, round(6 * shank)) at tier sizes");
  let contiguous = true;
  g.cuts.forEach((c, i) => { if (i && Math.abs(c.x0 - g.cuts[i - 1].x1) > 1e-6) contiguous = false; });
  ok(contiguous && g.cuts[0].x0 === 76 && g.cuts[5].x1 === g.info.tip - 10, "key: teeth are contiguous from x 76 to the tip minus 10");
  // depths: runs of the sorted teeth, averaged, normalised, 26 * (0.18 + 0.82 u)
  const sorted = T.slice().sort((a, b) => b - a), av = [0, 1, 2, 3, 4, 5].map((r) => sorted.slice(r * 4, r * 4 + 4).reduce((s, v) => s + v, 0) / 4);
  const lo = Math.min(...av), hi = Math.max(...av);
  ok(g.cuts.every((c) => Math.abs(c.depth - 26 * (.18 + .82 * (av[c.run] - lo) / (hi - lo))) < .006 && c.i1 - c.i0 === 4 && c.i0 === c.run * 4), "key: tooth depth = 26 * (0.18 + 0.82 u) of its run's mean");
  ok(CL.keyGeom([.5, .5, .5, .5], { width: 240 }).cuts.every((c) => c.depth === 26), "key: equal runs give u = 1");
  // the profile hangs between y 43 and 69, and only 45-degree or flat segments
  const pts = g.teeth.slice(1, -1).split("L").map((q) => q.trim().split(" ").map(Number));
  let inBand = true, angles = true;
  pts.forEach((q, i) => {
    if (q[1] < 42.5 - 1e-6 || q[1] > 69 + 1e-6) inBand = false;
    if (i && i < pts.length - 1) { const dx = q[0] - pts[i - 1][0], dy = q[1] - pts[i - 1][1]; if (!(Math.abs(dy) < .02 || Math.abs(dx) < .02 || Math.abs(Math.abs(dy) - Math.abs(dx)) < .03)) angles = false; }
  });
  ok(inBand && angles, `key: bitting profile (${pts.length} points) stays in y 43 to 69 with flat and 45-degree segments`);
  ok(/^M12 40a20 20/.test(g.bow) && !/A/.test(g.bow), "key: ring bow with no keyhole cut");
  ok(g.blade.indexOf("L226 38") > -1 && g.blade.indexOf("M64 37.25") > -1 && CL.keyGeom(T, { width: 100 }).blade.indexOf("M64 37.25") < 0, "key: bevelled tip at y 38; groove only from 120 px");
}

if (process.argv.includes("--teeth")) console.log(rounded.map((v) => String(v).replace(/^0\./, ".")).join(", "));
console.log(fails ? `\n${fails} check(s) failed` : "\nall core checks passed");
process.exit(fails ? 1 : 0);
