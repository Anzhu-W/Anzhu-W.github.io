#!/usr/bin/env node
// Minify the shared runtime: _corelocker/tools/src/core.js -> assets/corelocker/js/core.js (budget 12 KB gzip).
//   node _corelocker/tools/build-core.mjs [--terser /path/to/node_modules/.bin/terser]
// Without --terser it runs `npx --yes terser@5` (needs network the first time). Then run core-test.mjs.
// Never edit assets/corelocker/js/core.js by hand: edit the source and rebuild.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, "src", "core.js");
const out = path.join(here, "..", "..", "assets", "corelocker", "js", "core.js");
const i = process.argv.indexOf("--terser");
const targs = [src, "--ecma", "2017", "-c", "passes=2", "-m", "--comments", "false"];
const min = i > -1
  ? execFileSync(process.argv[i + 1], targs, { encoding: "utf8" })
  : execFileSync("npx", ["--yes", "terser@5", ...targs], { encoding: "utf8" });
const banner = "/* CoreLocker runtime (window.CL), minified. Source: _corelocker/tools/src/core.js. API: _corelocker/tools/README.md */\n";
fs.writeFileSync(out, banner + min.trim() + "\n");
const gz = zlib.gzipSync(fs.readFileSync(out), { level: 9 }).length;
console.log(`wrote ${path.relative(process.cwd(), out)}: ${fs.statSync(out).size} bytes, ${gz} gzip (budget 12288)`);
if (gz > 12288) { console.error("over budget"); process.exit(1); }
