#!/usr/bin/env python3
"""Render assets/corelocker/img/forget-static.webp, the no-JS picture of #forget (ticket T4, DESIGN.md 4.10).

    node _corelocker/tools/serve.mjs --port 8805 &          # any running dev server
    python3 _corelocker/tools/forget-static.py --port 8805 [--scale 1.25] [--quality 80]

Loads the page with reduced motion (the composed stills: t = 0, 0.30 and 1 for the network and the
decision space, plus the bounds at 0.30), screenshots the .forget-still block at 1440 x 900 and
writes a WebP (Pillow). The plate, the legend and the step texts stay in the HTML.
"""
import argparse
import io
import os

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8805)
    ap.add_argument("--scale", type=float, default=1.25, help="device pixel ratio of the capture")
    ap.add_argument("--width", type=int, default=1200, help="output width in px")
    ap.add_argument("--quality", type=int, default=80)
    ap.add_argument("--out", default=os.path.join(ROOT, "assets", "corelocker", "img", "forget-static.webp"))
    a = ap.parse_args()
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="chrome")
        ctx = b.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=a.scale, reduced_motion="reduce")
        pg = ctx.new_page()
        pg.goto("http://127.0.0.1:%d/SP24CoreLocker.html?only=forget&motion=off" % a.port, wait_until="load")
        pg.evaluate("document.fonts.ready")
        pg.evaluate("document.getElementById('forget').scrollIntoView({behavior: 'instant'})")
        pg.wait_for_selector(".forget-still .forget-still__cbox", state="attached", timeout=10000)
        pg.wait_for_timeout(600)
        el = pg.query_selector(".forget-still")
        png = el.screenshot()
        b.close()
    im = Image.open(io.BytesIO(png)).convert("RGB")
    h = round(im.height * a.width / im.width)
    im = im.resize((a.width, h), Image.LANCZOS)
    im.save(a.out, "WEBP", quality=a.quality, method=6)
    print("wrote %s: %d x %d, %d bytes" % (os.path.relpath(a.out, ROOT), a.width, h, os.path.getsize(a.out)))


if __name__ == "__main__":
    main()
