#!/usr/bin/env python3
"""Extract Figure 2 (p.4) of the CoreLocker paper from the PDF's vector paths (ticket T4, DESIGN.md 4.10).

    python3 _corelocker/tools/forget-fig2.py                      # writes assets/corelocker/data/forget-fig2.json
    python3 _corelocker/tools/forget-fig2.py --pdf other.pdf --out /tmp/fig2.json

Reads page 4 with PyMuPDF (page.get_drawings()) and keeps the drawings inside Figure 2's bounding box.
Panel 1 ("Original Network f*") gives:
  - the wavy decision boundary (four cubic segments), Label A on its left, Label B on its right
  - the six point centres and their classes (fill colour: blue = Label A, brown = Label B)
  - the dashed circle (centre and radius) that shows how far the outputs reach (Proximity)
Panel 2 ("Subnetwork f^alpha") gives the moved points and the smaller circle (kept for reference only).
Panel 3 ("Ideally Unusable Network f^0") gives the single f^0 point.

All coordinates are normalised to the unit square of each panel: x to the right, y DOWN (SVG order),
(0, 0) the panel's top-left corner, (1, 1) its bottom-right corner. Every panel is the same size.
"""
import argparse
import json
import math
import os

import fitz  # PyMuPDF

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
BLUE = (0.02745, 0.3098, 0.56078)   # Label A
BROWN = (0.65099, 0.4549, 0.34511)  # Label B
GREY = (0.5, 0.5, 0.5)


def near(c, ref, tol=0.02):
    return c is not None and all(abs(a - b) < tol for a, b in zip(c, ref))


def circle_of(d):
    """A circle drawn as four cubics: centre and radius from its bounding rect."""
    r = d["rect"]
    return (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, ((r.x1 - r.x0) + (r.y1 - r.y0)) / 4


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pdf", default=os.path.join(ROOT, "assets", "files", "SP24CoreLocker.pdf"))
    ap.add_argument("--out", default=os.path.join(ROOT, "assets", "corelocker", "data", "forget-fig2.json"))
    a = ap.parse_args()

    doc = fitz.open(a.pdf)
    page = doc[3]  # p.4
    cap = [b for b in page.get_text("blocks") if b[4].startswith("Figure 2:")]
    if not cap:
        raise SystemExit("Figure 2 caption not found on p.4")
    fig_bottom = cap[0][1]
    drawings = [d for d in page.get_drawings() if d["rect"].y1 <= fig_bottom and d["rect"].x1 <= 300]

    # the three panel frames: thin grey squares drawn as one quad each
    frames = sorted([d["rect"] for d in drawings if d["items"] and d["items"][0][0] == "qu"], key=lambda r: r.x0)
    if len(frames) != 3:
        raise SystemExit("expected 3 panel frames, found %d" % len(frames))
    for fr in frames:
        if abs(fr.width - frames[0].width) > .05 or abs(fr.height - frames[0].height) > .05:
            raise SystemExit("panels differ in size")
    size = frames[0].width

    def inside(d, fr):
        r = d["rect"]
        return r.x0 >= fr.x0 - .5 and r.x1 <= fr.x1 + .5 and r.y0 >= fr.y0 - .5 and r.y1 <= fr.y1 + .5

    def norm(x, y, fr):
        return [round((x - fr.x0) / size, 5), round((y - fr.y0) / size, 5)]

    def panel(i):
        return [d for d in drawings if inside(d, frames[i])]

    p1, p2, p3 = panel(0), panel(1), panel(2)
    f1 = frames[0]

    # boundary: the grey stroke made of four cubics
    bnd = [d for d in p1 if d["type"] == "s" and near(d.get("color"), GREY) and len(d["items"]) == 4
           and all(it[0] == "c" for it in d["items"]) and not d.get("dashes", "").strip("[] 0")]
    bnd = [d for d in bnd if d["rect"].width < size * .7]
    if len(bnd) != 1:
        raise SystemExit("boundary not unique (%d)" % len(bnd))
    segs = []
    for it in bnd[0]["items"]:
        p0, c1, c2, q = it[1], it[2], it[3], it[4]
        segs.append({"p0": norm(p0.x, p0.y, f1), "c1": norm(c1.x, c1.y, f1), "c2": norm(c2.x, c2.y, f1), "p1": norm(q.x, q.y, f1)})

    # region fills (30% opacity in the paper): which side is Label A
    fills = [d for d in p1 if d["type"] == "f" and len(d["items"]) == 6]
    regA = [d for d in fills if near(d.get("fill"), BLUE)]
    if len(regA) != 1 or regA[0]["rect"].x0 > f1.x0 + .5:
        raise SystemExit("Label A fill should hug the left edge")
    fill_opacity = round(regA[0].get("fill_opacity") or 1, 3)

    # dashed circle of panel 1 (black, dashed, 4 cubics, larger than a point)
    circ = [d for d in p1 if d["type"] == "s" and d.get("dashes", "").strip("[] 0") and d["rect"].width > size * .3]
    if len(circ) != 1:
        raise SystemExit("panel 1 circle not unique")
    cx, cy, cr = circle_of(circ[0])

    # points: filled discs, coloured by class
    def points(ds, fr, filled=True):
        out = []
        for d in ds:
            if d["rect"].width > 6 or len(d["items"]) != 4:
                continue
            if filled and "f" not in d["type"]:
                continue
            if not filled and d["type"] != "s":
                continue
            col = d.get("fill") if filled else d.get("color")
            cls = "A" if near(col, BLUE) else "B" if near(col, BROWN) else None
            if not cls:
                continue
            x, y, r = circle_of(d)
            out.append({"x": norm(x, y, fr)[0], "y": norm(x, y, fr)[1], "cls": cls, "r": round(r / size, 5)})
        return out

    pts = points(p1, f1)
    if len(pts) != 6 or sum(1 for p in pts if p["cls"] == "A") != 3:
        raise SystemExit("expected 3 + 3 points in panel 1, got %r" % pts)
    # stable order: Label A first, then top to bottom
    pts.sort(key=lambda p: (p["cls"], p["y"]))

    # panel 2 (reference): moved points, their dashed origins, and the f^alpha circle
    f2 = frames[1]
    moved = points(p2, f2)
    circ2 = [d for d in p2 if d["type"] == "s" and d.get("dashes", "").strip("[] 0") and size * .3 < d["rect"].width < size * .6]
    a_circle = None
    if circ2:
        x2, y2, r2 = circle_of(circ2[0])
        a_circle = {"cx": norm(x2, y2, f2)[0], "cy": norm(x2, y2, f2)[1], "r": round(r2 / size, 5)}

    # panel 3: the single f^0 point (two coincident discs, one per class, plus a dashed ring)
    f3 = frames[2]
    zeros = points(p3, f3)
    if not zeros:
        raise SystemExit("f0 point not found")
    zx = sum(p["x"] for p in zeros) / len(zeros)
    zy = sum(p["y"] for p in zeros) / len(zeros)

    # sanity: in panel 1 every point is on its own side of the boundary
    def bx(y):
        for s in segs:
            y0, y3 = s["p0"][1], s["p1"][1]
            if min(y0, y3) - 1e-9 <= y <= max(y0, y3) + 1e-9:
                lo, hi = 0.0, 1.0
                for _ in range(48):
                    t = (lo + hi) / 2
                    u = 1 - t
                    yy = u ** 3 * y0 + 3 * u * u * t * s["c1"][1] + 3 * u * t * t * s["c2"][1] + t ** 3 * y3
                    if (yy < y) == (y3 > y0):
                        lo = t
                    else:
                        hi = t
                t = (lo + hi) / 2
                u = 1 - t
                return u ** 3 * s["p0"][0] + 3 * u * u * t * s["c1"][0] + 3 * u * t * t * s["c2"][0] + t ** 3 * s["p1"][0]
        return segs[0]["p0"][0] if y < segs[0]["p0"][1] else segs[-1]["p1"][0]

    for p in pts:
        side = "A" if p["x"] < bx(p["y"]) else "B"
        if side != p["cls"]:
            raise SystemExit("panel 1 point on the wrong side: %r" % p)
    if not (zx < bx(zy)):
        raise SystemExit("f0 should sit in Label A")

    out = {
        "source": "Figure 2, p.4 of assets/files/SP24CoreLocker.pdf, read from the PDF's vector paths with PyMuPDF "
                  "(_corelocker/tools/forget-fig2.py). Not digitised by hand.",
        "units": "unit square per panel; x right, y down; (0,0) top-left, (1,1) bottom-right",
        "panelPt": round(size, 3),
        "regionOpacity": fill_opacity,
        "regions": {"A": "left of the boundary", "B": "right of the boundary"},
        "boundary": segs,
        "points": [{"x": p["x"], "y": p["y"], "cls": p["cls"]} for p in pts],
        "pointR": round(sum(p["r"] for p in pts) / len(pts), 5),
        "circle": {"cx": round((cx - f1.x0) / size, 5), "cy": round((cy - f1.y0) / size, 5), "r": round(cr / size, 5)},
        "f0": {"x": round(zx, 5), "y": round(zy, 5)},
        "reference": {
            "note": "Panel 2 (f^alpha) as printed, for comparison only; the page computes its own intermediate states.",
            "alphaCircle": a_circle,
            "alphaPoints": [{"x": p["x"], "y": p["y"], "cls": p["cls"]} for p in moved],
        },
    }
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    with open(a.out, "w") as f:
        json.dump(out, f, separators=(",", ":"))
        f.write("\n")
    print("wrote %s (%d bytes): %d boundary segments, %d points, circle r=%.4f, f0=(%.4f, %.4f)" % (
        os.path.relpath(a.out, ROOT), os.path.getsize(a.out), len(segs), len(pts), out["circle"]["r"], zx, zy))


if __name__ == "__main__":
    main()
