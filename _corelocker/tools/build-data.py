#!/usr/bin/env python3
"""Build window.CL_DATA (assets/corelocker/data/paper.js) from the research data.

Usage:
    python3 _corelocker/tools/build-data.py "$WORK/research"

Schema: DESIGN.md 5.6. Every block carries a comment naming its table or figure,
its page and its exactness. Arrays indexed by model follow CL_DATA.models.
Never reads research/data/derived_fcn_key_sizes_ESTIMATE.json (fidelity rule 6).
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "assets", "corelocker", "data", "paper.js")
MODELS = ["DenseNet-40", "ResNet-164", "VGG-19"]
DATASETS = ["Fashion-MNIST", "CIFAR-10", "CIFAR-100"]

BIBTEX = """@inproceedings{wang2024corelocker,
  title     = {{CoreLocker}: Neuron-level Usage Control},
  author    = {Wang, Zihan and Ma, Zhongkui and Feng, Xinguo and Sun, Ruoxi and Wang, Hu and Xue, Minhui and Bai, Guangdong},
  booktitle = {2024 IEEE Symposium on Security and Privacy (SP)},
  pages     = {2497--2514},
  year      = {2024},
  publisher = {IEEE},
  address   = {San Francisco, CA, USA},
  doi       = {10.1109/SP54263.2024.00233}
}"""

# id -> (label, page, kind, exact, note)
SOURCES = {
    "p1": ("Page 1", 1, "paper", "exact", "Introduction: what a model costs and earns, and the study of 1,468 apps."),
    "p2": ("Page 2", 2, "paper", "exact", "Our work: the research question, the three properties and the contributions."),
    "p3": ("Page 3", 3, "paper", "exact", "Notation, threat model and usage control."),
    "p4": ("Page 4", 4, "paper", "exact", "Section 3: Definition 1, the first and last layers, the ℓ1-norm steps."),
    "p5": ("Page 5", 5, "paper", "exact", "Scaling factors of batch normalization; Assumptions 1 and 2."),
    "p8": ("Page 8", 8, "paper", "exact", "Theorem 1 remark and Theorem 2, the lower bound."),
    "p10": ("Page 10", 10, "paper", "exact", "Figure 5 and the 80 fully-connected networks; experimental setup."),
    "p11": ("Pages 11 to 12", 11, "paper", "exact", "Results: Table 1, Figure 6, granular control and the practical-use remark."),
    "p12": ("Page 12", 12, "paper", "exact", "Robustness: fine-tuning and pruning attacks."),
    "p13": ("Page 13", 13, "paper", "exact", "Table 4, related work and the conclusion."),
    "def1": ("Definition 1 · Access key extraction", 4, "paper", "exact", "The access key: the top-ranked weights of a layer, zeroed out, kept with their positions."),
    "asm": ("Assumptions 1 and 2", 5, "paper", "exact", "Lipschitz, monotonic activations; i.i.d. sub-Gaussian bounded weights."),
    "dist": ("Distribution preservation", 5, "paper", "exact",
             "Kaiming initialization N(0, 2/n); trained weights stay sub-Gaussian."),
    "thm1": ("Theorem 1 · Bounding output variance", 7, "paper", "exact",
             "Pages 7 to 8. Printed with exponent m on the first term; the proof gives M. Shown corrected."),
    "thm2": ("Theorem 2 · Lower bound", 8, "paper", "exact", "Can fail if extracted weights cancel each other out, which the paper calls rare."),
    "thm34": ("Theorems 3 and 4 · Upper bounds", 9, "paper", "exact",
              "Fully-connected and convolutional layers. Theorem 3 prints K² where the constant is K_s²; shown corrected."),
    "fig1": ("Figure 1 · The CoreLocker workflow", 3, "figure", "illustration", "Access key extraction, then release to the public."),
    "fig2": ("Figure 2 · Proximity and disparity", 4, "figure", "illustration", "The decision space of the original network, the released subnetwork and the ideally unusable network."),
    "fig3": ("Figure 3 · Filters ranked by ℓ1-norm", 5, "figure", "image from the paper", "VggNet, first convolutional layer."),
    "fig4": ("Figure 4 · Bounded variance and disparity", 7, "figure", "illustrative, no numeric axes", "Shapes only."),
    "fig5": ("Figure 5 · Depth and width", 10, "figure", "decoded from cell colours, ±0.004",
             "80 MNIST networks after ℓ1-norm extraction of 0.002% of their weights."),
    "fig6": ("Figure 6 · Top-1 accuracy against extraction ratio", 11, "figure", "read from vector paths, ±0.1 point",
             "Scaling factors as the indicator. The random curves are a single run; Table 1 has five-trial averages."),
    "fig7": ("Figure 7 · Top-3 accuracy", 12, "figure", "read from vector paths, ±0.1 point", "No random baseline in this figure."),
    "t1": ("Table 1 · Top-1 accuracy at 0.05", 11, "paper", "exact", "Random is the average of five trials."),
    "t2": ("Table 2 · Fine-tuning attack", 12, "paper", "exact", "CIFAR-10, mean ± std of accuracy recovered over three trials."),
    "t3": ("Table 3 · Pruning attack", 12, "paper", "exact", "Fashion-MNIST, mean ± std of accuracy recovered."),
    "t4": ("Table 4 · Comparison with existing methods", 13, "paper", "exact",
           "The text names only [12] and [45] as needing additional training; the table also marks [8] and [17]."),
    "t5": ("Table 5 · ResNet-164 on CIFAR-100", 17, "paper", "exact", "Rises from 32.0% at 0.0075 to 32.2% at 0.0080, as printed."),
    "t6": ("Table 6 · DenseNet-40 on CIFAR-100", 18, "paper", "exact", "Repeats 19.5% and puts 25.0% in the 20 to 25% band, as printed."),
    "t7": ("Table 7 · Other architectures", 18, "paper", "exact", "BERT, CNN-LSTM and ViT at an extraction ratio of 0.05."),
    "t8": ("Table 8 · ViT on CIFAR-100", 18, "paper", "exact", "Utility bands 10 points wide."),
    "c6": ("Cited work [6]", 1, "paper", "cited",
           "Brown et al., Language models are few-shot learners, NeurIPS 2020. Cited on p.1 for GPT-3."),
    "c13": ("Cited work [13]", 1, "paper", "cited",
            "Li Chuan, “OpenAI’s GPT-3 language model: a technical overview”, Lambda Labs, 2023. Cited on p.1."),
    "c54": ("Cited work [54]", 1, "paper", "cited",
            "Sun et al., “Mind your weight(s)”, USENIX Security 2021. Cited on p.1."),
    "c57": ("Cited work [57]", 1, "paper", "cited",
            "Chloe Taylor, Fortune, 30 August 2023. Cited on p.1."),
    "c38": ("Cited work [38]", 2, "paper", "cited",
            "Lin et al., “Chaotic weights”, IEEE TCAD 2021. A cited estimate, not a CoreLocker result."),
    "toy": ("Bench specimen", None, "toy", "toy", "A small network trained for this page. Not a paper result."),
    "derived": ("Derived", None, "derived", "derived", "Computed by us from the paper’s printed numbers."),
    "reading": ("Our reading", None, "derived", "our reading", "Our reading of Section 3, not a statement in the paper."),
    "drawing": ("Drawing", None, "drawing", "illustrative", "A property of the illustration, not a measurement."),
}


def load(research, name):
    with open(os.path.join(research, "data", name)) as f:
        return json.load(f)


def num(v):
    """Compact number literal: 94.62, 10, 0.0005."""
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, int):
        return str(v)
    if float(v).is_integer() and abs(v) < 1e15:
        return str(int(v))
    r = repr(round(v, 6))
    return r[1:] if r.startswith("0.") else ("-" + r[2:] if r.startswith("-0.") else r)


def js(v):
    """Serialise to a compact JS literal (numbers via num, keys quoted only when needed)."""
    if isinstance(v, dict):
        parts = []
        for k, x in v.items():
            key = k if k.isidentifier() else json.dumps(k)
            parts.append(key + ": " + js(x))
        return "{ " + ", ".join(parts) + " }"
    if isinstance(v, (list, tuple)):
        return "[" + ",".join(js(x) for x in v) + "]"
    if v is None:
        return "null"
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return num(v)
    if isinstance(v, bool):
        return "true" if v else "false"
    return json.dumps(v, ensure_ascii=False)


def cubic(seg):
    return {"p0": seg["p0"], "c1": seg["c1"], "c2": seg["c2"], "p1": seg["p1"]}


def main():
    if len(sys.argv) < 2:
        sys.exit("usage: build-data.py $WORK/research")
    R = sys.argv[1]

    t1 = load(R, "table1_top1_accuracy_extraction_ratio_0.05.json")
    assert t1["model_order"] == MODELS
    rows = t1["rows"]
    table1 = {
        "ratio": 0.05,
        "original": {d: rows["Original"][d] for d in DATASETS},
        "random": {d: rows["Random_average"][d] for d in DATASETS},
        "l1": {d: rows["CoreLocker_l1_norm"][d] for d in DATASETS},
        "sf": {d: rows["CoreLocker_scale_factors"][d] for d in DATASETS},
    }

    f6 = load(R, "fig6_top1_accuracy_vs_extraction_ratio.json")["panels"]
    x = [round(0.0001 + 0.0008 * k, 4) for k in range(63)]
    for p in f6.values():
        for m in MODELS:
            got = [round(v, 4) for v in p[m]["extraction_ratio"]]
            assert got == x, "fig6 x grid mismatch"
    fig6 = {"x": x}
    for d, key in (("CIFAR-10", "cifar10"), ("CIFAR-100", "cifar100")):
        fig6[d] = {
            "corelocker": {m: f6[key + "_corelocker"][m]["accuracy_pct"] for m in MODELS},
            "random": {m: f6[key + "_random_extraction"][m]["accuracy_pct"] for m in MODELS},
        }

    f7 = load(R, "fig7_top3_accuracy_vs_extraction_ratio.json")["panels"]
    fig7 = {"x": x}
    for d, key in (("CIFAR-10", "cifar10"), ("CIFAR-100", "cifar100")):
        fig7[d] = {m: f7[key + "_corelocker_top3"][m]["accuracy_pct"] for m in MODELS}
    for d in ("CIFAR-10", "CIFAR-100"):
        for m in MODELS:
            assert len(fig6[d]["corelocker"][m]) == 63 and len(fig6[d]["random"][m]) == 63 and len(fig7[d][m]) == 63

    f5 = load(R, "fig5_fcn_depth_width_accuracy_drop.json")
    fig5 = {"depth": f5["depth_hidden_layers"], "width": f5["width_hidden_units"],
            "drop": f5["accuracy_drop_fraction_rows_by_width_cols_by_depth"]}
    assert fig5["width"][0] == 1000 and len(fig5["drop"]) == 8 and all(len(r) == 10 for r in fig5["drop"])

    f4 = load(R, "fig4_conceptual_bound_curves.json")
    a = f4["panel_a_bounded_output_variance"]
    b = f4["panel_b_bounded_output_disparity"]
    fig4 = {
        "a": {"curve": [cubic(s) for s in a["curve_solid_dark_grey"]],
              "errorBars": [{"x": e["x"], "lo": e["y_low"], "hi": e["y_high"]} for e in a["error_bars_grey"]],
              "markers": {"fstar": a["markers"]["f_star_blue"], "falpha": a["markers"]["f_alpha_black"],
                          "fzero": a["markers"]["f_zero_blue"]}},
        "b": {"lower": [cubic(s) for s in b["lower_bound_G_brown_dashed"]],
              "upper": [cubic(s) for s in b["upper_bound_G_plus_eta_blue_dashed"]],
              "band": [cubic(s) for s in b["band_fill_green_between_G_and_G_plus_eta"]],
              "actual": [cubic(s) for s in b["actual_disparity_black_wiggly"]],
              "markers": {"fstar": b["markers"]["f_star_blue"], "falpha": b["markers"]["f_alpha_black"],
                          "fzero": b["markers"]["f_zero_blue"]}},
    }

    g = load(R, "granular_utility_control_tables_5_6_8.json")

    def tier_rows(lst):
        out = []
        for r in lst:
            band = r["utility_range_pct"]
            if band is not None:
                lo, hi = band.split("-")
                band = [int(lo), int(hi)]
            out.append({"r": r["extraction_ratio"], "acc": r["accuracy_pct"], "band": band})
        return out

    tiers = {
        "ResNet-164": {"table": "Table 5", "page": 17, "dataset": "CIFAR-100", "rows": tier_rows(g["table5_resnet164_cifar100"])},
        "DenseNet-40": {"table": "Table 6", "page": 18, "dataset": "CIFAR-100", "rows": tier_rows(g["table6_densenet40_cifar100"])},
        "ViT": {"table": "Table 8", "page": 18, "dataset": "CIFAR-100", "rows": tier_rows(g["table8_vit_cifar100"])},
    }
    assert len(tiers["ResNet-164"]["rows"]) == 21 and len(tiers["DenseNet-40"]["rows"]) == 21 and len(tiers["ViT"]["rows"]) == 5

    t7 = load(R, "table7_other_architectures.json")["rows"]
    names = {"CNNLSTM": "CNN-LSTM"}
    archs = {"CNN, RNN": "CNN and RNN"}
    table7 = [{"model": names.get(r["model"], r["model"]), "arch": archs.get(r["architecture"], r["architecture"]),
               "dataset": r["dataset"], "classes": r["num_classes"], "original": r["original_pct"],
               "corelocker": r["corelocker_pct"], "chance": r["random_guess_pct"]} for r in t7]

    t2 = load(R, "table2_finetuning_attack_recovery.json")
    table2 = {"dataset": "CIFAR-10", "ratio": 0.05, "indicator": "scaling factors", "protectedAvg": 10.01, "trials": 3,
              "rows": {m: {"5": t2["rows"][m]["5%"], "10": t2["rows"][m]["10%"]} for m in MODELS}}
    t3 = load(R, "table3_pruning_attack_recovery.json")
    table3 = {"dataset": "Fashion-MNIST", "ratio": 0.05, "indicator": "scaling factors", "protectedAvg": 10.00,
              "rows": {m: {"20": t3["rows"][m]["20%"], "40": t3["rows"][m]["40%"]} for m in MODELS}}

    t4 = load(R, "table4_method_comparison.json")
    t4rows = []
    for r in t4["rows"]:
        name = r["method"]
        ours = name.startswith("CoreLocker")
        if ours:
            method, ref = "CoreLocker", ""
        else:
            method, ref = name.rsplit(" ", 1)
        row = {"method": method, "ref": ref, "req": [1 if v else 0 for v in r["requires"]]}
        if ours:
            row["ours"] = True
        t4rows.append(row)
    table4 = {"columns": ["Data access", "Additional training", "Hardware support"], "rows": t4rows}

    mot = load(R, "motivation_and_setup_numbers.json")
    fcn_src = mot["fcn_study"]
    fcn = {"count": fcn_src["num_networks"], "depth": [4, 13], "width": [1000, 8000], "dataset": fcn_src["dataset"],
           "accuracy": fcn_src["avg_test_accuracy_pct"], "ratioPct": 0.002, "indicator": "l1-norm",
           "optimizer": fcn_src["optimizer"], "lr": fcn_src["learning_rate"], "batch": fcn_src["batch_size"],
           "epochs": fcn_src["epochs"]}
    assert fcn["accuracy"] == 98.6 and fcn["count"] == 80

    sizes_path = os.path.join(HERE, "rcpt-sizes.json")
    sizes = json.load(open(sizes_path)) if os.path.exists(sizes_path) else {}
    sources = {}
    for sid, (label, page, kind, exact, note) in SOURCES.items():
        s = {"label": label, "page": page, "kind": kind, "exact": exact, "note": note}
        if sid in sizes:
            s["img"] = "/assets/corelocker/img/rcpt/%s.webp" % sid
            s["w"], s["h"] = sizes[sid]
        sources[sid] = s

    meta = {
        "title": "CoreLocker: Neuron-level Usage Control",
        "venue": "2024 IEEE Symposium on Security and Privacy (SP)", "venueShort": "IEEE S&P 2024",
        "place": "San Francisco, CA, USA", "dates": "19 to 23 May 2024", "pages": [2497, 2514],
        "doi": "10.1109/SP54263.2024.00233", "doiUrl": "https://doi.org/10.1109/SP54263.2024.00233",
        "xplore": "https://ieeexplore.ieee.org/document/10646797",
        "pdf": "/assets/files/SP24CoreLocker.pdf", "slides": "/assets/others/updated_version.pdf", "slidesMB": 16,
        "home": "https://www.zihan.com.au/",
        "sibling": {"title": "Catch-Only-One", "subtitle": "Non-Transferable Examples for Model-Specific Authorization",
                    "venue": "NeurIPS 2026", "url": "https://trusted-system-lab.github.io/model-specificity/"},
        "authors": [{"name": "Zihan Wang", "marks": "†‡"}, {"name": "Zhongkui Ma", "marks": "†"},
                    {"name": "Xinguo Feng", "marks": "†"}, {"name": "Ruoxi Sun", "marks": "‡"},
                    {"name": "Hu Wang", "marks": "§"}, {"name": "Minhui Xue", "marks": "‡"},
                    {"name": "Guangdong Bai", "marks": "†", "corresponding": True}],
        "affiliations": [{"mark": "†", "name": "The University of Queensland"}, {"mark": "‡", "name": "CSIRO’s Data61"},
                         {"mark": "§", "name": "The University of Adelaide"}],
        "bibtex": BIBTEX,
    }

    def line(key, val, comment):
        return "  // %s\n  %s: %s," % (comment, key, js(val))

    def nested(key, val, comment):
        """One sub-key per line for the larger blocks."""
        inner = ",\n".join("    %s: %s" % (k if k.isidentifier() else json.dumps(k), js(v)) for k, v in val.items())
        return "  // %s\n  %s: {\n%s\n  }," % (comment, key, inner)

    blocks = [
        nested("meta", meta, "Title, venue, authors and BibTeX. p.1; pages, place and dates from Crossref. Exact."),
        line("models", MODELS, "Model order used by every per-model array (Table 1 column order, p.11)."),
        line("datasets", DATASETS, "Datasets, p.11."),
        line("chance", {"Fashion-MNIST": 10, "CIFAR-10": 10, "CIFAR-100": 1, "MNIST": 10, "AG News": 25},
             "Random guessing, 100 / number of classes (p.4, Theorem 1 remark p.8). Percent."),
        line("motivation", {"gpt3Params": 175e9, "gpt3GpuYears": 355, "gpt3CostUSD": 4.6e6, "chatgptUsers": 1e8,
                            "chatgptMonths": 2, "chatgptMonthlyUSD": 8e7, "appsStudied": 1468, "appsInsecurePct": 41},
             "p.1, exact (text), cited: GPT-3 [6], [13]; ChatGPT [57]; mobile apps [54]."),
        nested("table1", table1, "Table 1, p.11, exact. Top-1 % at extraction ratio 0.05, [DenseNet-40, ResNet-164, VGG-19]. random = average of five trials; l1 = CoreLocker¹ (l1-norm); sf = CoreLocker² (scaling factors)."),
        nested("fig6", fig6, "Figure 6, p.11. Read from the figure's vector paths, ±0.1 point. Scaling factors. x = 0.0001 + 0.0008k, k = 0..62. Random curves are a single run."),
        nested("fig7", fig7, "Figure 7, p.12. Top-3 %, read from vector paths, ±0.1 point. CoreLocker only (no random baseline)."),
        nested("fig5", fig5, "Figure 5, p.10. Accuracy drop (fraction) decoded from cell colours, ±0.004. drop[row][col]: row = width (row 0 = 1,000), col = depth (4 to 13)."),
        nested("fig4", fig4, "Figure 4, p.7. Illustrative shapes from vector paths; no numeric axes. Units: O = (0, 0), x tick 1 = 1. Cubic segments {p0, c1, c2, p1}."),
        nested("tiers", tiers, "Tables 5 (p.17), 6 and 8 (p.18), exact. Top-1 % on CIFAR-100; band is the printed utility range [lo, hi] (null for ratio 0). Quirks kept as printed."),
        line("table7", table7, "Table 7, p.18, exact. Extraction ratio 0.05; chance = 100 / classes."),
        nested("table2", table2, "Table 2, p.12, exact. Fine-tuning attack: accuracy recovered [mean, std] in points, over three trials, by % of training data."),
        nested("table3", table3, "Table 3, p.12, exact. Pruning attack: accuracy recovered [mean, std] in points, by pruning ratio %."),
        nested("table4", table4, "Table 4, p.13, exact. req: 1 = requires, 0 = does not require. Rows as printed."),
        line("fcn", fcn, "Section 5.1.1, p.10, exact. The 80 fully-connected networks of Figure 5."),
    ]
    src_lines = ",\n".join("    %s: %s" % (k, js(v)) for k, v in sources.items())
    blocks.append("  // Receipt sources: id -> { label, page, kind, exact, note, img, w, h }. img crops from the paper.\n  sources: {\n%s\n  }" % src_lines)

    head = ("/* CoreLocker page data: window.CL_DATA (DESIGN.md 5.6).\n"
            "   Generated by _corelocker/tools/build-data.py from the research data. Do not edit by hand. */\n")
    out = head + "window.CL_DATA = {\n" + "\n".join(blocks) + "\n};\n"
    for ch in ("–", "—"):
        assert ch not in out, "dash in data"
    assert "00182" not in out
    with open(OUT, "w") as f:
        f.write(out)
    print("wrote", os.path.relpath(OUT), len(out.encode()), "bytes")


if __name__ == "__main__":
    main()
