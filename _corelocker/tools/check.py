#!/usr/bin/env python3
"""Scripted browser check for the CoreLocker page (DESIGN.md 5.10).

    python3 _corelocker/tools/check.py --port 8801 --section hero,brief --out "$WORK/build/T1/check"
    python3 _corelocker/tools/check.py --port 8801 --all --out "$WORK/build/T0/check"

Options:
    --viewports 1440,1280,768,390      subset of viewports (default: all four)
    --modes js,reduced,gl0,nojs        subset of modes (default: all four)
    --only                             load the page with ?only=<sections> (faster; sections mode only)
    --fullpage                         also save one full-page screenshot per run (plus a small preview)
    --step 120 --interval 50           scroll step in px and pause in ms
    --no-timing                        skip the frame-timing pass
    --headed                           show the browser
    --path /SP24CoreLocker.html        page path; --host 127.0.0.1

For each viewport and mode it loads the page, waits for document.fonts.ready, scrolls through the target
in 120 px steps every 50 ms measuring frame intervals and long tasks, then scrolls again taking a
screenshot every viewport height (every half viewport inside .track elements). It records console
errors and warnings, page errors, failed or 4xx/5xx requests, CL.errors (exceptions core caught),
horizontal overflow, and en or em dashes in rendered text and accessible attributes.
Writes report.json, report.md and PNGs to --out; exits 1 on any console error, page error, failed
request, CL error, overflow or dash.
Requires: pip install playwright (uses the installed Google Chrome: channel="chrome").
"""
import argparse
import gzip
import json
import os
import statistics
import sys
import time

from playwright.sync_api import sync_playwright

IDS = "hero brief trained shipped threatened question insight method bench forget guarantees results tiers attacks scope finale paper".split()
VIEWPORTS = {
    "1440": dict(width=1440, height=900, dpr=1, mobile=False, touch=False),
    "1280": dict(width=1280, height=800, dpr=1, mobile=False, touch=False),
    "768": dict(width=768, height=1024, dpr=2, mobile=False, touch=True),
    "390": dict(width=390, height=844, dpr=2, mobile=True, touch=True),
}
MODES = ["js", "reduced", "gl0", "nojs"]

FRAME_JS = """() => {
  window.__clF = []; window.__clRun = true; window.__clLT = [];
  const loop = (t) => { window.__clF.push(t); if (window.__clRun) requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__clLT.push(e.duration); })
      .observe({ type: "longtask", buffered: false });
  } catch (e) {}
}"""
DASH_JS = r"""() => {
  const bad = /[–—]/, hits = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    if (!bad.test(n.nodeValue)) continue;
    const p = n.parentElement;
    if (p && p.closest("script, style, noscript")) continue;
    hits.push("text: " + n.nodeValue.trim().slice(0, 90));
  }
  const attrs = ["aria-label", "title", "alt", "aria-valuetext", "placeholder", "aria-description"];
  document.querySelectorAll(attrs.map((a) => "[" + a + "]").join(",")).forEach((el) => {
    attrs.forEach((a) => { const v = el.getAttribute(a); if (v && bad.test(v)) hits.push(a + ": " + v.slice(0, 90)); });
  });
  return hits.slice(0, 40);
}"""
OVERFLOW_JS = """() => {
  const de = document.documentElement, cw = de.clientWidth;
  if (de.scrollWidth <= cw + 1) return null;
  const out = [];
  document.querySelectorAll("body *").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width && r.right > cw + 1 && out.length < 8) {
      const id = el.id ? "#" + el.id : "";
      const cls = typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\\s+/).join(".") : "";
      out.push(el.tagName.toLowerCase() + id + cls + " right=" + Math.round(r.right));
    }
  });
  return { scrollWidth: de.scrollWidth, clientWidth: cw, culprits: out };
}"""


def pct(vals, q):
    if not vals:
        return None
    s = sorted(vals)
    k = min(len(s) - 1, max(0, int(round(q * (len(s) - 1)))))
    return s[k]


def target_range(page, sections, vh):
    """Document y range to scroll through: [start, end] tops."""
    return page.evaluate("""([ids, vh]) => {
      const sy = window.scrollY, H = document.documentElement.scrollHeight;
      if (!ids) return [0, Math.max(0, H - vh)];
      let top = Infinity, bot = -Infinity;
      ids.forEach((id) => { const el = document.getElementById(id); if (!el) return; const r = el.getBoundingClientRect();
        top = Math.min(top, r.top + sy); bot = Math.max(bot, r.bottom + sy); });
      if (top === Infinity) return [0, 0];
      return [Math.max(0, Math.floor(top - 0)), Math.max(0, Math.min(H - vh, Math.ceil(bot - vh)))];
    }""", [sections, vh])


def track_ranges(page):
    return page.evaluate("""() => Array.from(document.querySelectorAll('.track')).map((t) => {
      const r = t.getBoundingClientRect(); return [r.top + scrollY, r.bottom + scrollY]; })""")


def run_one(pw, args, vp_name, mode, sections, outdir, browser):
    vp = VIEWPORTS[vp_name]
    ctx = browser.new_context(
        viewport={"width": vp["width"], "height": vp["height"]}, device_scale_factor=vp["dpr"],
        is_mobile=vp["mobile"], has_touch=vp["touch"], java_script_enabled=(mode != "nojs"),
        reduced_motion="reduce" if mode == "reduced" else "no-preference",
    )
    page = ctx.new_page()
    rec = {"viewport": vp_name, "mode": mode, "console_errors": [], "console_warnings": [], "page_errors": [],
           "failed_requests": [], "cl_errors": [], "overflow": [], "dashes": [], "shots": [], "bytes": {}}
    page.on("console", lambda m: (rec["console_errors"] if m.type == "error" else rec["console_warnings"] if m.type == "warning" else []).append(m.text[:300]))
    page.on("pageerror", lambda e: rec["page_errors"].append(str(e)[:300]))
    page.on("requestfailed", lambda r: rec["failed_requests"].append("FAILED " + r.url + " " + (r.failure or "")))

    def on_response(r):
        if r.status >= 400:
            rec["failed_requests"].append("HTTP %d %s" % (r.status, r.url))
    page.on("response", on_response)
    first_view = []
    page.on("requestfinished", lambda r: first_view.append(r))

    q = []
    if mode == "gl0":
        q.append("gl=0")
    if args.only and sections:
        q.append("only=" + ",".join(sections))
    url = "http://%s:%d%s%s" % (args.host, args.port, args.path, ("?" + "&".join(q)) if q else "")
    t0 = time.time()
    page.goto(url, wait_until="load")
    if mode != "nojs":
        page.evaluate("document.fonts.ready.then(() => true)")
    page.wait_for_timeout(500)
    # first-view transfer: raw and gzip estimate of everything loaded so far
    raw = gz = 0
    for r in list(first_view):
        try:
            resp = r.response()
            body = resp.body() if resp else b""
        except Exception:
            body = b""
        raw += len(body)
        ctype = (resp.headers.get("content-type", "") if resp else "")
        comp = len(gzip.compress(body, 6)) if any(t in ctype for t in ("text", "javascript", "json", "svg", "xml")) else len(body)
        gz += min(len(body), comp)
    rec["bytes"] = {"first_view_raw": raw, "first_view_gzip": gz, "requests": len(first_view)}
    first_view.clear()

    vh = vp["height"]
    start, end = target_range(page, sections, vh)
    step, pause = args.step, args.interval / 1000.0

    def scroll_to(y):
        page.evaluate("y => window.scrollTo({ top: y, behavior: 'instant' })", y)

    # pass 1: frame timing
    if mode != "nojs" and not args.no_timing:
        scroll_to(start)
        page.wait_for_timeout(300)
        page.evaluate(FRAME_JS)
        y = start
        while y <= end:
            scroll_to(y)
            time.sleep(pause)
            y += step
        page.wait_for_timeout(200)
        frames = page.evaluate("() => { window.__clRun = false; return window.__clF; }")
        lts = page.evaluate("() => window.__clLT || []")
        iv = [b - a for a, b in zip(frames, frames[1:])]
        rec["frames"] = {"count": len(iv), "median": round(statistics.median(iv), 2) if iv else None,
                         "p95": round(pct(iv, .95), 2) if iv else None, "max": round(max(iv), 2) if iv else None}
        rec["long_tasks"] = {"count": len(lts), "max": round(max(lts), 1) if lts else 0}

    # pass 2: screenshots every viewport height (every half inside tracks)
    tracks = track_ranges(page) if mode != "nojs" else []
    scroll_to(start)
    page.wait_for_timeout(250)
    next_shot, y, idx = start, start, 0
    tag = "%s-%s" % (vp_name, mode)
    while True:
        scroll_to(y)
        time.sleep(pause)
        if y >= next_shot or y >= end:
            page.wait_for_timeout(args.settle)
            fn = "%s-%03d-y%d.png" % (tag, idx, y)
            page.screenshot(path=os.path.join(outdir, fn))
            rec["shots"].append(fn)
            idx += 1
            ov = page.evaluate(OVERFLOW_JS)
            if ov:
                ov["y"] = y
                rec["overflow"].append(ov)
            in_track = any(a - vh <= y < b - vh for a, b in tracks)
            next_shot = y + (vh // 2 if in_track else vh)
        if y >= end:
            break
        y = min(end, y + step)
    if args.fullpage:
        # Chrome repeats content past its texture limit, so capture the page in 6,000 px bands and stitch them
        from PIL import Image
        import io
        fn = "%s-full.png" % tag
        H = page.evaluate("document.documentElement.scrollHeight")
        W = vp["width"]
        bands, y0 = [], 0
        scroll_to(0)
        page.wait_for_timeout(200)
        while y0 < H:
            hh = min(6000, H - y0)
            png = page.screenshot(full_page=True, scale="css", clip={"x": 0, "y": y0, "width": W, "height": hh})
            bands.append(Image.open(io.BytesIO(png)).convert("RGB"))
            y0 += hh
        full = Image.new("RGB", (W, sum(b.height for b in bands)))
        y0 = 0
        for band in bands:
            full.paste(band, (0, y0))
            y0 += band.height
        full.save(os.path.join(outdir, fn))
        sw = 360
        full.resize((sw, max(1, round(full.height * sw / W)))).save(os.path.join(outdir, "%s-full-small.png" % tag))
        rec["shots"].append(fn)
    rec["dashes"] = page.evaluate(DASH_JS)
    if mode != "nojs":
        rec["cl_errors"] = page.evaluate("() => (window.CL && window.CL.errors) || []")
        rec["state"] = page.evaluate("() => ({ cls: document.documentElement.className, tone: document.documentElement.dataset.tone || null, lock: window.CL && CL.lock.state })")
    rec["seconds"] = round(time.time() - t0, 1)
    rec["pass"] = not (rec["console_errors"] or rec["page_errors"] or rec["failed_requests"] or rec["cl_errors"]
                       or rec["overflow"] or rec["dashes"])
    ctx.close()
    return rec


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", type=int, required=True)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--path", default="/SP24CoreLocker.html")
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--section")
    g.add_argument("--all", action="store_true")
    ap.add_argument("--out", required=True)
    ap.add_argument("--viewports", default="1440,1280,768,390")
    ap.add_argument("--modes", default=",".join(MODES))
    ap.add_argument("--only", action="store_true")
    ap.add_argument("--fullpage", action="store_true")
    ap.add_argument("--step", type=int, default=120)
    ap.add_argument("--interval", type=int, default=50)
    ap.add_argument("--settle", type=int, default=350, help="ms to wait before each screenshot")
    ap.add_argument("--no-timing", action="store_true")
    ap.add_argument("--headed", action="store_true")
    args = ap.parse_args()
    sections = None if args.all else [s.strip() for s in args.section.split(",") if s.strip()]
    if sections:
        bad = [s for s in sections if s not in IDS]
        if bad:
            sys.exit("unknown section id(s): " + ", ".join(bad))
    os.makedirs(args.out, exist_ok=True)
    vps = [v.strip() for v in args.viewports.split(",") if v.strip()]
    modes = [m.strip() for m in args.modes.split(",") if m.strip()]
    results = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=not args.headed)
        for vp in vps:
            for mode in modes:
                r = run_one(pw, args, vp, mode, sections, args.out, browser)
                results.append(r)
                fr = r.get("frames") or {}
                print("%-5s %-8s %s  errors %d  failed %d  cl %d  overflow %d  dashes %d  frames med %s p95 %s  long %s  shots %d  %.0fs" % (
                    vp, mode, "PASS" if r["pass"] else "FAIL", len(r["console_errors"]) + len(r["page_errors"]),
                    len(r["failed_requests"]), len(r["cl_errors"]), len(r["overflow"]), len(r["dashes"]),
                    fr.get("median"), fr.get("p95"), (r.get("long_tasks") or {}).get("count"), len(r["shots"]), r["seconds"]))
        browser.close()
    ok = all(r["pass"] for r in results)
    with open(os.path.join(args.out, "report.json"), "w") as f:
        json.dump({"target": "all" if args.all else sections, "pass": ok, "runs": results}, f, indent=1)
    L = ["# check.py report", "", "Target: %s. Overall: **%s**." % ("all sections" if args.all else ", ".join(sections), "PASS" if ok else "FAIL"), "",
         "| viewport | mode | result | errors | failed req | CL errors | overflow | dashes | frame median ms | frame p95 ms | long tasks (max ms) | first view gzip KB | shots |",
         "|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for r in results:
        fr = r.get("frames") or {}
        lt = r.get("long_tasks") or {}
        L.append("| %s | %s | %s | %d | %d | %d | %d | %d | %s | %s | %s | %.1f | %d |" % (
            r["viewport"], r["mode"], "pass" if r["pass"] else "FAIL", len(r["console_errors"]) + len(r["page_errors"]),
            len(r["failed_requests"]), len(r["cl_errors"]), len(r["overflow"]), len(r["dashes"]), fr.get("median", "n/a"),
            fr.get("p95", "n/a"), "%s (%s)" % (lt.get("count", "n/a"), lt.get("max", "")), r["bytes"].get("first_view_gzip", 0) / 1024, len(r["shots"])))
    for r in results:
        problems = [(k, r[k]) for k in ("console_errors", "page_errors", "failed_requests", "cl_errors", "overflow", "dashes", "console_warnings") if r[k]]
        if problems:
            L += ["", "## %s %s" % (r["viewport"], r["mode"])]
            for k, v in problems:
                L.append("- **%s**: %s" % (k, json.dumps(v)[:1500]))
    with open(os.path.join(args.out, "report.md"), "w") as f:
        f.write("\n".join(L) + "\n")
    print("report:", os.path.join(args.out, "report.md"), "PASS" if ok else "FAIL")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
