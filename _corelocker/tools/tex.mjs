#!/usr/bin/env node
// Pre-render KaTeX math in place (DESIGN.md 5.8). No KaTeX JavaScript ships to the browser.
//   node _corelocker/tools/tex.mjs _includes/corelocker/method.html [more files]
//   node _corelocker/tools/tex.mjs --check _includes/corelocker/*.html   (exit 1 if anything is unrendered or stale)
// Authoring: <span class="tex" data-tex="f^\alpha"></span> (inline) or <div class="tex tex--block" data-tex="..."></div>.
// Output goes between <!--tex--> and <!--/tex--> inside the element; re-running replaces it (idempotent).
// After rendering, "{{" becomes "{&#123;" and "{%" becomes "{&#37;" so Liquid never sees them.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const katex = require(path.join(here, "vendor", "katex.min.js"));

const MACROS = {
  "\\fstar": "\\htmlClass{m-fstar}{f^{*}}",
  "\\falpha": "\\htmlClass{m-falpha}{f^{\\alpha}}",
  "\\fzero": "\\htmlClass{m-fzero}{f^{0}}",
  "\\keyc": "\\htmlClass{m-key}{#1}",
  "\\sigc": "\\htmlClass{m-signal}{#1}",
  "\\ashc": "\\htmlClass{m-ash}{#1}",
  "\\bx": "\\boldsymbol{x}",
  "\\by": "\\boldsymbol{y}",
};
// opening <span ...> or <div ...> that carries data-tex (attribute values may contain ">")
const OPEN = /<(span|div)((?:\s+[^\s=>"'\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*>/g;
const ATTR = (name) => new RegExp("\\s" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')");

function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|quot|amp|lt|gt|apos|#39);/gi, (m, e) => {
    const k = e.toLowerCase();
    if (k === "quot") return '"';
    if (k === "amp") return "&";
    if (k === "lt") return "<";
    if (k === "gt") return ">";
    if (k === "apos" || k === "#39") return "'";
    if (k[1] === "x") return String.fromCodePoint(parseInt(k.slice(2), 16));
    return String.fromCodePoint(parseInt(k.slice(1), 10));
  });
}

export function render(tex, display) {
  const html = katex.renderToString(tex, {
    displayMode: display, output: "htmlAndMathml", trust: true, strict: "ignore", throwOnError: true, macros: { ...MACROS },
  });
  return html.replace(/\{\{/g, "{&#123;").replace(/\{%/g, "{&#37;");
}

function processFile(file, check) {
  const src = fs.readFileSync(file, "utf8");
  const issues = [];
  let out = "", last = 0, count = 0, m;
  OPEN.lastIndex = 0;
  while ((m = OPEN.exec(src))) {
    const [whole, tag, attrs] = m;
    const tm = attrs.match(ATTR("data-tex"));
    if (!tm) continue;
    const tex = decode(tm[1] != null ? tm[1] : tm[2]);
    const cm = attrs.match(ATTR("class"));
    const display = !!cm && /(^|\s)tex--block(\s|$)/.test(cm[1] != null ? cm[1] : cm[2]);
    const bodyStart = m.index + whole.length;
    const close = "</" + tag + ">";
    let bodyEnd, existing = null;
    const lead = src.slice(bodyStart).match(/^\s*<!--tex-->/);
    if (lead) {
      const endMark = src.indexOf("<!--/tex-->", bodyStart);
      if (endMark < 0) { issues.push(`${file}: unterminated <!--tex--> for ${tex}`); continue; }
      existing = src.slice(bodyStart + lead[0].length, endMark);
      bodyEnd = src.indexOf(close, endMark);
    } else {
      bodyEnd = src.indexOf(close, bodyStart);
    }
    if (bodyEnd < 0) { issues.push(`${file}: no ${close} for data-tex="${tex}"`); continue; }
    let html;
    const line = src.slice(0, m.index).split("\n").length;
    try { html = render(tex, display); } catch (e) {
      issues.push(`${file}:${line}: KaTeX error in "${tex}": ${e.message}`);
      continue;
    }
    count++;
    if (check) {
      if (existing === null) issues.push(`${file}:${line}: unrendered: ${tex}`);
      else if (existing !== html) issues.push(`${file}:${line}: stale: ${tex}`);
      continue;
    }
    out += src.slice(last, bodyStart) + "<!--tex-->" + html + "<!--/tex-->";
    last = bodyEnd;
    OPEN.lastIndex = bodyEnd;
  }
  if (!check) {
    out += src.slice(last);
    if (out !== src) fs.writeFileSync(file, out);
    console.log(`${path.relative(process.cwd(), file)}: ${count} expression(s) ${out !== src ? "rendered" : "unchanged"}`);
  } else {
    console.log(`${path.relative(process.cwd(), file)}: ${count} expression(s) checked`);
  }
  return issues;
}

const argv = process.argv.slice(2);
const check = argv.includes("--check");
const files = argv.filter((a) => a !== "--check");
if (!files.length) {
  console.error("usage: node _corelocker/tools/tex.mjs [--check] <file.html> [...]");
  process.exit(2);
}
let issues = [];
for (const f of files) {
  if (!fs.existsSync(f)) { issues.push(`${f}: no such file`); continue; }
  issues = issues.concat(processFile(f, check));
}
if (issues.length) {
  console.error(issues.join("\n"));
  console.error(`${issues.length} problem(s)`);
  process.exit(1);
}
console.log(check ? "tex check passed (KaTeX " + katex.version + ")" : "done (KaTeX " + katex.version + ")");
