#!/usr/bin/env python3
"""Write the static (no-JS) fallbacks of #results and #tiers into their includes (ticket T5).

    node _corelocker/tools/serve.mjs --port 8806 &
    python3 _corelocker/tools/results-static.py --port 8806

The live charts are drawn by assets/corelocker/js/results.js and tiers.js. This tool loads the page in Chrome
(Playwright) with ?motion=off, calls CL.sections.results.snapshot() and CL.sections.tiers.snapshot(), and puts
each returned piece of markup between its <!--static:NAME--> and <!--/static:NAME--> markers in
_includes/corelocker/results.html and tiers.html (Figure 6 chart, wide and narrow; the Figure 6 and 7 tables;
the Table 5 staircase, wide and narrow; the tier-card keys; Tables 5, 6 and 8). The data comes from CL_DATA, so
re-run it whenever assets/corelocker/data/paper.js changes. Idempotent.
"""
import argparse
import os
import re
import sys

from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
INC = os.path.join(ROOT, "_includes", "corelocker")


def put(path, parts):
    with open(path, encoding="utf-8") as f:
        text = f.read()
    for name, html in parts.items():
        if "{{" in html or "{%" in html:
            sys.exit("Liquid braces in snapshot " + name)
        if re.search("[–—]", html):
            sys.exit("en or em dash in snapshot " + name)
        pat = re.compile(r"(<!--static:%s-->).*?(<!--/static:%s-->)" % (re.escape(name), re.escape(name)), re.S)
        if not pat.search(text):
            sys.exit("marker <!--static:%s--> not found in %s" % (name, path))
        text = pat.sub(lambda m: m.group(1) + html + m.group(2), text)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    print("wrote %s (%s)" % (os.path.relpath(path, ROOT), ", ".join(sorted(parts))))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8806)
    ap.add_argument("--host", default="127.0.0.1")
    a = ap.parse_args()
    url = "http://%s:%d/SP24CoreLocker.html?only=results,tiers&motion=off" % (a.host, a.port)
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="chrome")
        pg = b.new_page(viewport={"width": 1440, "height": 900})
        pg.goto(url, wait_until="load")
        pg.evaluate("document.fonts.ready.then(() => true)")
        # results.js and tiers.js load on approach (review X-2): wait for both hooks
        pg.wait_for_function("() => window.CL && CL.sections.results && CL.sections.results.snapshot && CL.sections.tiers && CL.sections.tiers.snapshot", timeout=15000)
        res = pg.evaluate("() => CL.sections.results.snapshot()")
        tie = pg.evaluate("() => CL.sections.tiers.snapshot()")
        errs = pg.evaluate("() => CL.errors")
        b.close()
    if errs:
        sys.exit("CL.errors: %r" % errs)
    put(os.path.join(INC, "results.html"), res)
    put(os.path.join(INC, "tiers.html"), tie)


if __name__ == "__main__":
    main()
