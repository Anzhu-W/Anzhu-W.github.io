#!/usr/bin/env python3
"""Convert paper crops into receipt-tooltip images (DESIGN.md 5.6, T0 step 7).

Usage:
    python3 _corelocker/tools/rcpt.py "$WORK/research" [--only dist,t1]

Reads $WORK/research/figs/*.png, writes assets/corelocker/img/rcpt/<id>.webp
(max 900 px wide, quality 80; text-heavy crops that would exceed 60 KB are
stored as lossless 8-level greyscale, narrowed in 40 px steps until <= 60 KB)
and _corelocker/tools/rcpt-sizes.json ({id: [w, h]}), which build-data.py
uses to give every receipt image its width and height.
"""
import io
import json
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "assets", "corelocker", "img", "rcpt")
MAX_W, Q0, LIMIT = 900, 80, 60 * 1024

# receipt id -> crop file(s) in figs/ (several files are stacked vertically)
CROPS = {
    "def1": ["definition1_access_key_extraction.png"],
    "asm": ["assumptions_1_2.png"],
    "thm1": ["theorem1_bounding_output_variance.png"],
    "thm2": ["theorem2_generic_lower_bound.png"],
    "thm34": ["theorem3_upper_bound_fc.png", "theorem4_upper_bound_conv.png"],
    "fig1": ["fig1_workflow.png"],
    "fig2": ["fig2_proximity_disparity.png"],
    "fig3": ["fig3_vgg_feature_maps_and_filters_by_l1.png"],
    "fig4": ["fig4_bounded_variance_and_disparity.png"],
    "fig5": ["fig5_accuracy_drop_depth_width_heatmap.png"],
    "fig6": ["fig6_top1_vs_extraction_ratio_cifar10_cifar100.png"],
    "fig7": ["fig7_top3_vs_extraction_ratio_cifar10_cifar100.png"],
    "t1": ["table1_top1_accuracy_extraction_0.05.png"],
    "t2": ["table2_finetuning_attack_recovery.png"],
    "t3": ["table3_pruning_attack_recovery.png"],
    "t4": ["table4_comparison_with_existing_methods.png"],
    "t5": ["table5_granular_control_resnet164_cifar100.png"],
    "t6": ["table6_granular_control_densenet40_cifar100.png"],
    "t7": ["table7_other_architectures_bert_cnnlstm_vit.png"],
    "t8": ["table8_granular_control_vit_cifar100.png"],
    "p5": ["scaling_factors_bn_paragraph.png"],
    "p11": ["remark_practical_mapping_part1.png", "remark_practical_mapping_part2.png"],
}
# receipt id -> (PDF page, clip rect in PDF points), rendered straight from assets/files/SP24CoreLocker.pdf (PyMuPDF)
PDF = os.path.join(HERE, "..", "..", "assets", "files", "SP24CoreLocker.pdf")
PDF_CROPS = {
    # p.5, the paragraph after Assumption 2: Kaiming initialization N(0, 2/n); trained weights stay sub-Gaussian
    "dist": (5, (311, 462, 562, 557)),
}


def load_pdf(page, rect):
    import fitz
    doc = fitz.open(PDF)
    pix = doc[page - 1].get_pixmap(clip=fitz.Rect(*rect), matrix=fitz.Matrix(4, 4), alpha=False)
    return Image.frombytes("RGB", (pix.width, pix.height), pix.samples)


def load(figs, names):
    ims = [Image.open(os.path.join(figs, n)).convert("RGB") for n in names]
    if len(ims) == 1:
        return ims[0]
    w = max(i.width for i in ims)
    h = sum(i.height for i in ims)
    out = Image.new("RGB", (w, h), "white")
    y = 0
    for i in ims:
        out.paste(i, (0, y))
        y += i.height
    return out


def webp(im, **kw):
    buf = io.BytesIO()
    im.save(buf, "WEBP", method=6, **kw)
    return buf.getvalue()


def encode(im):
    """Return (bytes, image, how). Colour lossy q80 first; else crisp greyscale text."""
    data = webp(im, quality=Q0)
    if len(data) <= LIMIT:
        return data, im, "q80"
    w = im.width
    while w >= 480:
        cur = im if w == im.width else im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        grey = cur.convert("L").quantize(8).convert("L")
        data = webp(grey, lossless=True, quality=100)
        if len(data) <= LIMIT:
            return data, grey, "grey8"
        w -= 40
    return webp(im, quality=40), im, "q40"


def main():
    research = sys.argv[1] if len(sys.argv) > 1 else None
    if not research:
        sys.exit("usage: rcpt.py $WORK/research")
    figs = os.path.join(research, "figs")
    only = set(sys.argv[sys.argv.index("--only") + 1].split(",")) if "--only" in sys.argv else None
    os.makedirs(OUT, exist_ok=True)
    sizes_path = os.path.join(HERE, "rcpt-sizes.json")
    sizes = json.load(open(sizes_path)) if only and os.path.exists(sizes_path) else {}
    jobs = [(rid, lambda n=names: load(figs, n)) for rid, names in CROPS.items()]
    jobs += [(rid, lambda c=crop: load_pdf(*c)) for rid, crop in PDF_CROPS.items()]
    for rid, get in jobs:
        if only and rid not in only:
            continue
        im = get()
        if im.width > MAX_W:
            im = im.resize((MAX_W, round(im.height * MAX_W / im.width)), Image.LANCZOS)
        data, im, how = encode(im)
        with open(os.path.join(OUT, rid + ".webp"), "wb") as f:
            f.write(data)
        sizes[rid] = [im.width, im.height]
        print("%-6s %4dx%-5d %-6s %5.1f KB" % (rid, im.width, im.height, how, len(data) / 1024))
    with open(sizes_path, "w") as f:
        json.dump(sizes, f, indent=0, sort_keys=True)


if __name__ == "__main__":
    main()
