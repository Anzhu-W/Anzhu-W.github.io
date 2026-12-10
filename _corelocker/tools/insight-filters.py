#!/usr/bin/env python3
"""Build the Filter Wall data and images for #insight (DESIGN.md 4.7). Ticket T3. Never published.

    python3 _corelocker/tools/insight-filters.py "$WORK/research"

Reads research/figs/fig3_parts/ (crops of the paper's Figure 3, p.5) and writes:
  assets/corelocker/data/insight-filters.json  the 64 first-layer VggNet filters in rank order (1 = highest l1-norm),
                                               each as 9 colours (row-major 3 x 3), sampled at the centre pixel of
                                               each cell of filter_rankNN_*.png
  assets/corelocker/img/insight-robin.webp     the input image of Figure 3, cropped to the photo (4:3), 560 px wide
  assets/corelocker/img/insight-maps.webp      the 12 feature maps, white borders removed, packed 6 x 2 (960 x 320)
and rewrites the tiles of the wall in _includes/corelocker/insight.html between
<!--insight:tiles--> and <!--/insight:tiles--> (idempotent; the HTML holds the colours so the wall works without JS).
"""
import glob
import io
import json
import os
import re
import sys

from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DATA = os.path.join(ROOT, "assets", "corelocker", "data", "insight-filters.json")
OUT_ROBIN = os.path.join(ROOT, "assets", "corelocker", "img", "insight-robin.webp")
OUT_MAPS = os.path.join(ROOT, "assets", "corelocker", "img", "insight-maps.webp")
INCLUDE = os.path.join(ROOT, "_includes", "corelocker", "insight.html")


def webp(img, path, limit, q=90):
    """Save as WebP at the highest quality (from q down) that fits under limit bytes."""
    while q >= 40:
        buf = io.BytesIO()
        img.save(buf, "WEBP", quality=q, method=6)
        if buf.tell() <= limit:
            with open(path, "wb") as f:
                f.write(buf.getvalue())
            return q, buf.tell()
        q -= 4
    raise SystemExit("cannot fit %s under %d bytes" % (path, limit))


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    figs = os.path.join(sys.argv[1], "figs", "fig3_parts")

    # 1. the 64 filters, centre pixel of each of the nine cells
    files = sorted(glob.glob(os.path.join(figs, "filter_rank*_r*c*.png")))
    assert len(files) == 64, len(files)
    filters = []
    for i, p in enumerate(files):
        m = re.search(r"filter_rank(\d+)_r(\d)c(\d+)\.png$", p)
        assert m and int(m.group(1)) == i + 1, p
        im = Image.open(p).convert("RGB")
        w, h = im.size
        cells = []
        for r in range(3):
            for c in range(3):
                px = im.getpixel((int((c + .5) * w / 3), int((r + .5) * h / 3)))
                cells.append("%02x%02x%02x" % px)
        filters.append("".join(cells))
    data = {
        "source": "Figure 3, p.5: the 64 filters of the first convolutional layer of a VggNet, ranked by l1-norm",
        "order": "rank 1 (highest l1-norm) to rank 64; each entry is 9 colours (3 x 3, row-major) as 6 hex digits",
        "filters": filters,
    }
    with open(OUT_DATA, "w") as f:
        json.dump(data, f, separators=(",", ":"))

    # 2. tiles into the include (rank order: the no-JS wall is sorted)
    rows = []
    for i, s in enumerate(filters):
        cells = "".join('<i style="background:#%s"></i>' % s[k * 6:k * 6 + 6] for k in range(9))
        rows.append('<div class="insight__cell" role="listitem" data-rank="%d"><button class="tile" type="button" '
                    'data-rank="%d" aria-label="Filter ranked %d of 64 by ℓ1-norm"><span class="tile__face">%s</span>'
                    '</button></div>' % (i + 1, i + 1, i + 1, cells))
    html = open(INCLUDE, encoding="utf-8").read()
    a, b = "<!--insight:tiles-->", "<!--/insight:tiles-->"
    i, j = html.find(a), html.find(b)
    if i < 0 or j < i:
        sys.exit("markers %s ... %s not found in %s" % (a, b, INCLUDE))
    html = html[:i + len(a)] + "\n" + "\n".join(rows) + "\n" + html[j:]
    with open(INCLUDE, "w", encoding="utf-8") as f:
        f.write(html)

    # 3. the robin: the photo sits at about x 95..545, y 15..465 inside a white 640 x 480 frame
    robin = Image.open(os.path.join(figs, "input_image_bird_640x480.png")).convert("RGB")
    box = (96, 86, 544, 422)                       # 448 x 336 = 4:3, head to branch
    rq = webp(robin.crop(box).resize((560, 420), Image.LANCZOS), OUT_ROBIN, 40 * 1024)

    # 4. the feature maps: 6 columns x 2 rows, cropped 3 px inside their borders, packed edge to edge
    fm = Image.open(os.path.join(figs, "feature_maps_top6_bottom6_1200x400.png")).convert("L")
    cols = [(16, 197), (213, 394), (411, 592), (608, 789), (806, 987), (1003, 1184)]
    rws = [(15, 195), (204, 384)]
    S = 160
    sheet = Image.new("L", (S * 6, S * 2))
    for r, (y0, y1) in enumerate(rws):
        for c, (x0, x1) in enumerate(cols):
            tile = fm.crop((x0 + 3, y0 + 3, x1 - 2, y1 - 2)).resize((S, S), Image.LANCZOS)
            sheet.paste(tile, (c * S, r * S))
    mq = webp(sheet.convert("RGB"), OUT_MAPS, 60 * 1024)

    for p in (OUT_DATA, OUT_ROBIN, OUT_MAPS):
        print("%-48s %7d bytes" % (os.path.relpath(p, ROOT), os.path.getsize(p)))
    print("robin q%d, maps q%d; tiles written to %s" % (rq[0], mq[0], os.path.relpath(INCLUDE, ROOT)))


if __name__ == "__main__":
    main()
