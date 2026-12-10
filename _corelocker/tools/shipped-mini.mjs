#!/usr/bin/env node
// T2 authoring script: prints the <symbol> of the "mini" lattice (CL.lattice.preset("mini"), the page's one
// drawn network at its smallest) for the inline SVGs of #shipped and #threatened.
//   node _corelocker/tools/shipped-mini.mjs shipped-mini        > paste into _includes/corelocker/shipped.html
//   node _corelocker/tools/shipped-mini.mjs threatened-mini     > paste into _includes/corelocker/threatened.html
// Options: --box 100 (viewBox size), --keep .55 (share of the strongest edges drawn per matrix).
// The symbol has classes <id>__e (edges, --w weak and --s strong), <id>__n (round neurons) and, with --foreign 3,
// <id>__f (that many hidden neurons drawn as squares, for the keyed-neurons card) and <id>__fn (their round form),
// where <id> is the section (the part of the symbol id before the first hyphen).
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(here, "src/core.js"), "utf8");
const ctx = { window: {}, URLSearchParams, Math, console, Float32Array, Uint8Array, Uint16Array, Uint32Array, Int32Array, Float64Array, DataView, ArrayBuffer, Promise, JSON, Object, Array, String, Number, Error };
vm.createContext(ctx);
vm.runInContext(src, ctx);
const CL = ctx.window.CL;

const args = process.argv.slice(2);
const id = args.find((a) => !a.startsWith("--")) || "shipped-mini";
const opt = (n, d) => { const i = args.indexOf("--" + n); return i > -1 ? +args[i + 1] : d; };
const B = opt("box", 100), keep = opt("keep", .55), foreign = opt("foreign", 0);
// class prefix: the section id, because <use> clones only match compound selectors (no ancestor combinators)
const C = id.split("-")[0];

const lat = CL.lattice.preset("mini");
const P = lat.pos2({ w: B, h: B, padX: B * .1, padY: B * .12 });
// pos2's oblique projection stacks some 4 x 4 neurons on top of each other at this size: keep its vertical
// order but space each column evenly (same network, same order, legible at 60 px)
for (let l = 0; l < lat.L; l++) {
  const ids = [];
  for (let q = 0; q < lat.nodeCount; q++) if (lat.node.layer[q] === l) ids.push(q);
  ids.sort((a, b) => P[a * 2 + 1] - P[b * 2 + 1] || a - b);
  const span = Math.min(B - 2 * B * .1, (ids.length - 1) * B * .062), y0 = B / 2 - span / 2;
  ids.forEach((q, i) => { P[q * 2 + 1] = ids.length > 1 ? y0 + i * span / (ids.length - 1) : B / 2; });
}
const f = (v) => +v.toFixed(1);
const E = lat.edge, N = lat.node;
let strong = "", weak = "";
lat.matrices.forEach((m) => {
  const idx = [];
  for (let q = m.start; q < m.start + m.count; q++) idx.push(q);
  idx.sort((a, b) => E.mag[b] - E.mag[a]);
  const k = Math.round(idx.length * keep);
  idx.slice(0, k).forEach((q, r) => {
    const a = E.a[q], b = E.b[q];
    const s = "M" + f(P[a * 2]) + " " + f(P[a * 2 + 1]) + "L" + f(P[b * 2]) + " " + f(P[b * 2 + 1]);
    if (r < k * .35) strong += s; else weak += s;
  });
});
// foreign neurons: the hidden neurons with the largest importance in layers 1 to 3, one per layer
const foreignIdx = [];
if (foreign) {
  for (let l = 1; l <= Math.min(3, foreign); l++) {
    let best = -1, bv = -1;
    for (let q = 0; q < lat.nodeCount; q++) if (N.layer[q] === l && N.imp[q] > bv && Math.abs(N.gy[q]) < .7) { bv = N.imp[q]; best = q; }
    foreignIdx.push(best);
  }
}
const r = B * .022, rs = B * .034;
let nodes = "", sq = "";
for (let q = 0; q < lat.nodeCount; q++) {
  const x = P[q * 2], y = P[q * 2 + 1];
  if (foreignIdx.includes(q)) { sq += `<rect x="${f(x - rs)}" y="${f(y - rs)}" width="${f(2 * rs)}" height="${f(2 * rs)}" rx="${f(rs * .25)}"/>`; continue; }
  nodes += "M" + f(x - r) + " " + f(y) + "a" + f(r) + " " + f(r) + " 0 1 0 " + f(2 * r) + " 0a" + f(r) + " " + f(r) + " 0 1 0 " + f(-2 * r) + " 0";
}
const fn = foreignIdx.map((q) => `<circle cx="${f(P[q * 2])}" cy="${f(P[q * 2 + 1])}" r="${f(r)}"/>`).join("");
let out = `<symbol id="${id}" viewBox="0 0 ${B} ${B}">` +
  `<path class="${C}__e ${C}__e--w" d="${weak}"/><path class="${C}__e ${C}__e--s" d="${strong}"/>` +
  `<path class="${C}__n" d="${nodes}"/>`;
if (foreign) out += `<g class="${C}__f">${sq}</g><g class="${C}__fn">${fn}</g>`;
out += `</symbol>`;
process.stdout.write(out + "\n");
process.stderr.write(`${id}: ${lat.edgeCount} edges, ${lat.nodeCount} neurons; drawn ${Math.round(keep * 100)}% per matrix; ${out.length} bytes\n`);
// layer x positions (for pulses): 
const xs = []; for (let l = 0; l < lat.L; l++) xs.push(f(B * .1 + l / (lat.L - 1) * (B - 2 * B * .1)));
process.stderr.write("layer x: " + xs.join(", ") + "\n");
if (args.includes("--paths")) {
  // a few input-to-output polylines along the strongest edges (for signal pulses)
  const outP = [];
  const starts = [0, 4, 8];
  starts.forEach((s0) => {
    let cur = s0, pts = [[P[cur * 2], P[cur * 2 + 1]]];
    for (let l = 0; l < lat.L - 1; l++) {
      let best = -1, bm = -1;
      for (let q = 0; q < lat.edgeCount; q++) if (E.a[q] === cur && E.mag[q] > bm) { bm = E.mag[q]; best = q; }
      cur = E.b[best]; pts.push([P[cur * 2], P[cur * 2 + 1]]);
    }
    outP.push("M" + pts.map((p) => f(p[0]) + " " + f(p[1])).join("L"));
  });
  process.stderr.write("pulse paths:\n" + outP.join("\n") + "\n");
}
if (foreign) process.stderr.write("foreign: " + foreignIdx.map((q) => f(P[q * 2]) + "," + f(P[q * 2 + 1])).join(" ") + "\n");
