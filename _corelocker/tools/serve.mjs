#!/usr/bin/env node
// Zero-dependency dev server for the CoreLocker page (DESIGN.md 5.10).
//   node _corelocker/tools/serve.mjs --port 8801 [--host 127.0.0.1] [--quiet]
// Serves the repo root with Cache-Control: no-store. For / and /SP24CoreLocker.html it assembles the page
// like Jekyll would: strips the front matter and inlines every {% include corelocker/NAME.html %}.
// ?only=hero,brief keeps only those section includes (the chrome is always kept).
// Like Jekyll, paths with a segment starting with "_" or "." are not served (404).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, "../..");
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf("--" + name); return i > -1 && args[i + 1] ? args[i + 1] : def; };
const PORT = +opt("port", 8800);
const HOST = opt("host", "127.0.0.1");
const QUIET = args.includes("--quiet");
const CHROME = new Set(["chrome-nav", "chrome-foot"]);
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
  ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".bin": "application/octet-stream",
  ".pdf": "application/pdf", ".txt": "text/plain; charset=utf-8", ".ico": "image/x-icon", ".xml": "application/xml",
};
const warned = new Set();

function assemble(only) {
  let src = fs.readFileSync(path.join(ROOT, "SP24CoreLocker.html"), "utf8");
  src = src.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
  return src.replace(/\{%-?\s*include\s+corelocker\/([\w-]+)\.html\s*-?%\}/g, (m, name) => {
    if (only && !CHROME.has(name) && !only.has(name)) return `<!-- ${name} omitted by ?only= -->`;
    const file = path.join(ROOT, "_includes", "corelocker", name + ".html");
    if (!fs.existsSync(file)) { console.warn(`[serve] missing include ${name}.html`); return `<!-- missing include ${name} -->`; }
    const html = fs.readFileSync(file, "utf8");
    if (/\{\{|\{%/.test(html)) {
      const key = name + ":" + fs.statSync(file).mtimeMs;
      if (!warned.has(key)) { warned.add(key); console.warn(`[serve] WARNING: _includes/corelocker/${name}.html contains "{{" or "{%" (Liquid will break it in the Jekyll build)`); }
    }
    return html;
  });
}

function send(res, code, type, body, head) {
  res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store", "Content-Length": Buffer.byteLength(body) });
  res.end(head ? undefined : body);
}

const server = http.createServer((req, res) => {
  const head = req.method === "HEAD";
  if (req.method !== "GET" && !head) return send(res, 405, "text/plain", "method not allowed");
  let u;
  try { u = new URL(req.url, "http://localhost"); } catch { return send(res, 400, "text/plain", "bad url"); }
  let p;
  try { p = decodeURIComponent(u.pathname); } catch { return send(res, 400, "text/plain", "bad path"); }
  if (p === "/" || p === "/SP24CoreLocker.html") {
    const only = u.searchParams.get("only");
    try {
      return send(res, 200, MIME[".html"], assemble(only ? new Set(only.split(",").map((s) => s.trim()).filter(Boolean)) : null), head);
    } catch (e) { return send(res, 500, "text/plain", String(e.stack || e)); }
  }
  const segs = p.split("/").filter(Boolean);
  if (segs.some((s) => s.startsWith("_") || s.startsWith("."))) {
    if (!QUIET) console.warn(`[serve] 404 (unpublished path) ${p}`);
    return send(res, 404, "text/plain", "not found (Jekyll does not publish _ or . paths)", head);
  }
  let file = path.resolve(ROOT, "." + p);
  if (!file.startsWith(ROOT)) return send(res, 403, "text/plain", "forbidden", head);
  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) { file = path.join(file, "index.html"); st = fs.existsSync(file) ? fs.statSync(file) : null; err = st ? null : new Error("no index"); }
    if (err || !st) {
      if (!QUIET) console.warn(`[serve] 404 ${p}`);
      return send(res, 404, "text/plain", "not found", head);
    }
    const type = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store", "Content-Length": st.size });
    if (head) return res.end();
    fs.createReadStream(file).pipe(res);
  });
});
server.listen(PORT, HOST, () => console.log(`[serve] CoreLocker dev server on http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}/SP24CoreLocker.html (root ${ROOT})`));
