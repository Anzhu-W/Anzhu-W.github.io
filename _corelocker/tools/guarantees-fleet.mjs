#!/usr/bin/env node
// Fill the static (no-JS) parts of _includes/corelocker/guarantees.html (ticket T4, DESIGN.md 4.11):
//   - the Figure 5 fleet: 80 hatch cells and the 8 x 10 table, from window.CL_DATA.fig5 (assets/corelocker/data/paper.js)
//   - the calculator's default state (L = 1, lambda = 1.5): bars, trend line, readout and table
// With JavaScript the page rebuilds all of these at runtime from CL_DATA and the sliders; this keeps the
// no-JS page identical. Idempotent: it rewrites the text between <!--name--> and <!--/name--> markers.
//   node _corelocker/tools/guarantees-fleet.mjs [--check]
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const inc = path.join(root, "_includes", "corelocker", "guarantees.html");
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, "assets", "corelocker", "data", "paper.js"), "utf8"), ctx);
const F = ctx.window.CL_DATA.fig5;

const num = (v) => v.toLocaleString("en-US");
const dec = (v) => (v < 0 ? "−" : "") + Math.abs(v).toFixed(3);
// --- fleet cells: top row is the widest (8,000), columns are depth 4 to 13
let cells = "";
for (let r = F.width.length - 1; r >= 0; r--) for (let c = 0; c < F.depth.length; c++) cells += `<i style="--guarantees-d: ${+F.drop[r][c].toFixed(3)}; --guarantees-c: ${c}"></i>`;
let table = "<thead><tr><th scope=\"col\">Neurons per layer</th>" + F.depth.map((d) => `<th scope="col">${d}</th>`).join("") + "</tr></thead><tbody>";
for (let r = F.width.length - 1; r >= 0; r--) {
  table += `<tr><th scope="row">${num(F.width[r])}</th>` + F.drop[r].map((v) => `<td>${dec(v)}</td>`).join("") + "</tr>";
}
table += "</tbody>";

// --- calculator default: eta(m) = mu L^m lambda^(m-1) |x|, mu = 1, |x| = 1
export function fmtEta(v) {
  if (v >= 1e4 || v < 0.01) {
    const e = Math.floor(Math.log10(v)), m = v / Math.pow(10, e);
    const ms = m.toFixed(2);
    if (ms === "10.00") return fmtEta(Math.pow(10, e + 1));
    return `${ms} × 10<sup>${e < 0 ? "−" + -e : e}</sup>`;
  }
  return v.toPrecision(3);
}
const L = 1, lam = 1.5, H = 180, frac = (v) => (Math.log10(v) + 2) / 10;   // log axis 10^-2 to 10^8
const eta = Array.from({ length: 12 }, (_, i) => Math.pow(L, i + 1) * Math.pow(lam, i));
const bars = eta.map((v, i) => `<rect x="${20 * i + 4}" y="0" width="12" height="${H}" style="--guarantees-h: ${Math.min(1, Math.max(0, frac(v))).toFixed(4)}"/>`).join("");
function trend() {
  const x = (m) => 20 * (m - 1) + 10, y = (v) => H - H * frac(v);
  let a = [x(1), y(eta[0])], b = [x(12), y(eta[11])];
  const clip = (p, q) => { // move p toward q until it is inside [0, H]
    if (p[1] >= 0 && p[1] <= H) return p;
    const lim = p[1] < 0 ? 0 : H, k = (lim - p[1]) / (q[1] - p[1]);
    return [p[0] + (q[0] - p[0]) * k, lim];
  };
  const a2 = clip(a, b), b2 = clip(b, a);
  return `<line class="guarantees-calc__trend" x1="${a2[0].toFixed(2)}" y1="${a2[1].toFixed(2)}" x2="${b2[0].toFixed(2)}" y2="${b2[1].toFixed(2)}"/>`;
}
const ctable = eta.map((v, i) => `<tr><td>${i + 1}</td><td>${fmtEta(v)}</td></tr>`).join("");

/* the illustrative eta calculator was removed from the page; only the fleet parts are generated */
const parts = { "fleet:cells": cells, "fleet:table": table };
let src = fs.readFileSync(inc, "utf8"), out = src;
for (const [k, v] of Object.entries(parts)) {
  const re = new RegExp(`<!--${k}-->[\\s\\S]*?<!--/${k}-->`);
  if (!re.test(out)) { console.error("marker missing: " + k); process.exit(1); }
  out = out.replace(re, `<!--${k}-->${v}<!--/${k}-->`);
}
if (process.argv.includes("--check")) {
  if (out !== src) { console.error("guarantees.html static parts are stale: run node _corelocker/tools/guarantees-fleet.mjs"); process.exit(1); }
  console.log("guarantees static parts up to date");
} else {
  fs.writeFileSync(inc, out);
  console.log(`${path.relative(root, inc)}: fleet cells and table from CL_DATA.fig5`);
}
