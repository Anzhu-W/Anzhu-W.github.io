#!/usr/bin/env python3
"""Render the hero's posters and the social card from the live page (ticket T1, DESIGN.md 4.1 and the T1 ticket).

    node _corelocker/tools/serve.mjs --port 8802 &
    python3 _corelocker/tools/hero-stills.py --port 8802 --raw "$WORK/build/T1/stills"

Writes, from composed stills of the real renderer (hero-gl.js through CL.sections.hero.compose):
    assets/corelocker/img/hero-poster.webp     1600 x 900, <= 90 KB   (no-JS and static fallback poster)
    assets/corelocker/img/hero-poster-m.webp   780 x 1400, <= 60 KB   (the same, for phones)
    assets/corelocker/img/og.png               1200 x 630, <= 250 KB  (the social card: the title over the cut)
Raw PNG captures go to --raw (never into the repo). Requires Playwright with Chrome, and Pillow with WebP.
"""
import argparse
import io
import os
import sys

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
IMG = os.path.join(ROOT, "assets", "corelocker", "img")

HIDE_JS = """(sel) => { const r = document.getElementById('hero');
  document.querySelectorAll('.cl-nav, .cl-skip, .cl-chip').forEach(e => { e.style.display = 'none'; });
  sel.forEach(s => r.querySelectorAll(s).forEach(e => { e.style.visibility = 'hidden'; e.style.animation = 'none'; })); }"""

KEY_JS = """(k) => { const r = document.getElementById('hero'), box = r.querySelector('.hero__key');
  box.style.transition = 'none'; box.style.opacity = '1'; box.style.visibility = 'visible';
  box.style.transform = 'translate(' + k.x + 'px,' + k.y + 'px) scale(' + k.s + ')';
  box.style.setProperty('--hero-solid', '1'); box.style.setProperty('--hero-outline', '1');
  /* every tooth of the drawn key shown (the tray key reveals one clip rect per tooth as its weights land) */
  r.querySelectorAll('#hero-teeth-clip rect').forEach(c => c.setAttribute('height', '30')); }"""

SCENES = {
    # A glowing network seen through a keyhole; its brightest connections lifted out into a magenta key; the rest grey.
    # Review FACT-A2: the poster shows the locked state (ash, no signal pulses), as its alt text says.
    "poster": dict(vp=(1600, 900), dpr=2, out="hero-poster.webp", size=(1600, 900), budget=90_000,
                   hide=[".hero__head", ".hero__beats", ".hero__hud", ".hero__plate", ".hero__hint", ".hero__tag", ".hero__tray"],
                   compose=dict(p=.97, lift=1, select=1, ash=1, U=0, io=1, pulses=0, tray=0, t=7.4, gain=2.1,
                                camera=dict(pos=[5.2, 2.2, -13.5], tg=[0, 0, 0], fov=42, sx=-.26, sy=.03)),
                   iris=dict(cx=600, cy=368, r=128, s=1, out=.9, rim=1),
                   key=dict(x=1010, y=400, s=1.55)),
    "poster-m": dict(vp=(780, 1400), dpr=1, out="hero-poster-m.webp", size=(780, 1400), budget=60_000,
                     hide=[".hero__head", ".hero__beats", ".hero__hud", ".hero__plate", ".hero__hint", ".hero__tag", ".hero__tray"],
                     compose=dict(p=.97, lift=1, select=1, ash=1, U=0, io=1, pulses=0, tray=0, t=7.4, gain=2.1,
                                  camera=dict(pos=[5.2, 2.2, -13.5], tg=[0, 0, 0], fov=46, sx=0, sy=.24)),
                     iris=dict(cx=390, cy=430, r=118, s=1, out=.9, rim=1),
                     key=dict(x=210, y=1050, s=1.5)),
    # The social card: CORELOCKER with the keyhole in its O, above the network mid-cut (p of about .7).
    "og": dict(vp=(1200, 630), dpr=2, out="og.png", size=(1200, 630), budget=250_000,
               hide=[".hero__venue", ".hero__split", ".hero__beats", ".hero__hud", ".hero__plate", ".hero__hint", ".hero__tag",
                     ".hero__porthole"],
               title_top=58,
               compose=dict(p=.7, select=1, io=.6, pulses=0, tray=0, t=7.4, lift=.52, gain=1.15,
                            camera=dict(pos=[7.2, 2.6, -17.5], tg=[1.0, 0, 0], fov=40, sx=-.2, sy=-.36)),
               key=dict(x=880, y=470, s=1.0), keyrect=dict(x=880, y=470, w=240, h=80), og=True),
}


def run(args):
    os.makedirs(args.raw, exist_ok=True)
    url = "http://127.0.0.1:%d/SP24CoreLocker.html?only=hero&motion=force" % args.port
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="chrome")
        for name in args.scenes.split(","):
            sc = SCENES[name]
            w, h = sc["vp"]
            ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=sc["dpr"])
            pg = ctx.new_page()
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.goto(url, wait_until="load")
            pg.wait_for_function("() => window.CL && CL.sections.hero && CL.sections.hero.state && CL.sections.hero.state().renderer === 'gl'", timeout=15000)
            pg.wait_for_timeout(2900)  # let the cold open finish
            pg.evaluate(HIDE_JS, sc["hide"])
            if sc.get("og"):
                pg.evaluate("""(top) => { const r = document.getElementById('hero'), t = r.querySelector('.hero__title');
                  t.style.top = top + 'px';
                  const sub = document.createElement('p'); sub.className = 'hero__og';
                  sub.innerHTML = '<span>Neuron-level Usage Control</span><span>IEEE S&amp;P 2024</span>';
                  Object.assign(sub.style, { position: 'absolute', left: '0', top: (top + 0.95 * t.getBoundingClientRect().height + 26) + 'px',
                    display: 'flex', flexDirection: 'column', gap: '12px' });
                  sub.children[0].style.cssText = 'font: 600 30px/1.1 var(--font-display); letter-spacing: -.012em; color: var(--frost)';
                  sub.children[1].style.cssText = 'font: 500 14px/1 var(--font-mono); letter-spacing: .16em; text-transform: uppercase; color: var(--frost-2)';
                  r.querySelector('.hero__head').appendChild(sub);
                  CL.sections.hero.measure(); }""", sc["title_top"])
                g = pg.evaluate("() => CL.sections.hero.state().geometry")
                comp = dict(sc["compose"], keyRect=sc["keyrect"])
                pg.evaluate("(o) => CL.sections.hero.compose(o)", comp)
                pg.evaluate("(g) => CL.sections.hero.paintIrisAt(g.kx, g.ky, g.kr, 1, 0, 1)", g)
                pg.evaluate(KEY_JS, sc["key"])
            else:
                pg.evaluate("(o) => CL.sections.hero.compose(o)", sc["compose"])
                i = sc["iris"]
                pg.evaluate("(i) => CL.sections.hero.paintIrisAt(i.cx, i.cy, i.r, i.s, i.out, i.rim)", i)
                pg.evaluate(KEY_JS, sc["key"])
            pg.wait_for_timeout(400)
            png = pg.screenshot(clip={"x": 0, "y": 0, "width": w, "height": h})
            raw = os.path.join(args.raw, "raw-%s.png" % name)
            open(raw, "wb").write(png)
            im = Image.open(io.BytesIO(png)).convert("RGB").resize(sc["size"], Image.LANCZOS)
            dst = os.path.join(IMG, sc["out"])
            if dst.endswith(".webp"):
                q = 82
                while True:
                    buf = io.BytesIO()
                    im.save(buf, "WEBP", quality=q, method=6)
                    if buf.tell() <= sc["budget"] or q <= 40:
                        break
                    q -= 4
                open(dst, "wb").write(buf.getvalue())
                print("%s: %d bytes (webp q%d)%s" % (sc["out"], buf.tell(), q, "  ERRORS " + "; ".join(errs) if errs else ""))
            else:
                best = None
                for colors in (256, 192, 128):
                    buf = io.BytesIO()
                    im.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG).save(buf, "PNG", optimize=True)
                    best = (colors, buf)
                    if buf.tell() <= sc["budget"]:
                        break
                open(dst, "wb").write(best[1].getvalue())
                print("%s: %d bytes (png %d colours)%s" % (sc["out"], best[1].tell(), best[0], "  ERRORS " + "; ".join(errs) if errs else ""))
            ctx.close()
        b.close()


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", type=int, default=8802)
    ap.add_argument("--raw", required=True, help="folder for raw PNG captures (outside the repo)")
    ap.add_argument("--scenes", default="poster,poster-m,og")
    run(ap.parse_args())
    sys.exit(0)
