#!/usr/bin/env python3
"""Train and export the Bench specimen of #bench (DESIGN.md 4.9). Ticket T3. Never published.

The specimen is a toy network trained for the page, not a paper result:
784 inputs, 10 hidden blocks of (Linear 64, BatchNorm1d, ReLU), then Linear 10, on Fashion-MNIST,
with the paper's FCN recipe (Adam, lr 0.001, batch 128, 50 epochs) and torch.manual_seed(20240520).

The 9 hidden-to-hidden 64 x 64 matrices are the only extractable weights. They are rounded to float16
right after training, so the network that is evaluated here is exactly the network the browser decodes
from bench-weights.bin, and the browser's |w| ranking (ties broken by the lower flat index) selects
exactly the weights whose removal produced the exported numbers.

Usage (from the repo root):
  python3 _corelocker/tools/bench-train.py --data "$WORK/dl/fmnist" [--cache FILE] [--retrain] [--out DIR] [--force]
  The shipped files were made with:  --data "$WORK/dl/fmnist" --force   (default --norm raw; see the T3 report:
  the random rule's five-draw mean at 0.10 is 78.26%, under the 80% guard of 4.9, so the guard needs --force)
    --out      repo root to write assets/corelocker/{data,img}/bench-* into (default: this repo)
    --cache    optional .pt file: reuse a trained state instead of training again (scratch only)
    --threads  torch CPU threads (default 1, so the run is bit-for-bit deterministic)
Exit code 1 (and nothing written) if any 4.9 acceptance check fails.
"""
import argparse, gzip, hashlib, json, math, os, struct, sys, time

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
SEED = 20240520
H, NH, NCLS = 64, 10, 10
NMAT = NH - 1                      # 9 hidden-to-hidden matrices
D = H * H                          # 4,096 weights per matrix
DETENTS = [0, 0.005, 0.01, 0.02, 0.03, 0.05, 0.075, 0.10, 0.15, 0.20]
LABELS = ["0", "0.005", "0.01", "0.02", "0.03", "0.05", "0.075", "0.10", "0.15", "0.20"]
RULES = ["largest", "random", "smallest"]
DRAWS = [1, 2, 3, 4, 5]
EVAL_PER_CLASS = 60
CLASSES = ["T-shirt/top", "Trouser", "Pullover", "Dress", "Coat",
           "Sandal", "Shirt", "Sneaker", "Bag", "Ankle boot"]


# ---------------------------------------------------------------- mulberry32 (CL.rng, bit for bit)
def mulberry32(seed):
    s = seed & 0xFFFFFFFF

    def imul(a, b):
        return (a * b) & 0xFFFFFFFF

    def nxt():
        nonlocal s
        s = (s + 0x6D2B79F5) & 0xFFFFFFFF
        t = imul(s ^ (s >> 15), 1 | s)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296
    return nxt


def shuffle(arr, rnd):
    """CL.shuffle: in-place Fisher-Yates, i from n-1 down to 1, j = floor(rnd() * (i + 1))."""
    for i in range(len(arr) - 1, 0, -1):
        j = int(math.floor(rnd() * (i + 1)))
        arr[i], arr[j] = arr[j], arr[i]
    return arr


def js_round(x):
    """Math.round for non-negative x."""
    return int(math.floor(x + 0.5))


def k_of(ratio):
    return js_round(ratio * D)


# ---------------------------------------------------------------- data
def load_images(path):
    with gzip.open(path, "rb") as f:
        b = f.read()
    return np.frombuffer(b, np.uint8, offset=16).reshape(-1, 784)


def load_labels(path):
    with gzip.open(path, "rb") as f:
        b = f.read()
    return np.frombuffer(b, np.uint8, offset=8).astype(np.int64)


# ---------------------------------------------------------------- model
class Specimen(nn.Module):
    def __init__(self):
        super().__init__()
        dims = [784] + [H] * NH
        blocks = []
        for i in range(NH):
            blocks += [nn.Linear(dims[i], H), nn.BatchNorm1d(H), nn.ReLU()]
        self.blocks = nn.Sequential(*blocks)
        self.out = nn.Linear(H, NCLS)

    def hidden(self, m):
        """The m-th hidden-to-hidden Linear (m = 0..8): hidden layer m+1 -> hidden layer m+2."""
        return self.blocks[3 * (m + 1)]

    def forward(self, x):
        return self.out(self.blocks(x))


def train(net, X, y, epochs, lr=1e-3, bs=128, log=True):
    opt = torch.optim.Adam(net.parameters(), lr=lr)
    n = len(X)
    for ep in range(epochs):
        net.train()
        perm = torch.randperm(n)
        tot = 0.0
        for i in range(0, n, bs):
            idx = perm[i:i + bs]
            opt.zero_grad()
            loss = F.cross_entropy(net(X[idx]), y[idx])
            loss.backward()
            opt.step()
            tot += loss.item() * len(idx)
        if log and (ep % 5 == 4 or ep == 0):
            print(f"  epoch {ep + 1:2d}/{epochs}  train loss {tot / n:.4f}", flush=True)


# ---------------------------------------------------------------- extraction rules (per matrix)
def select(rule, absw, k, m, draw=1):
    """Flat indices (into one 64 x 64 matrix) extracted by a rule. absw: float32 |w| of the float16 values."""
    if k == 0:
        return np.zeros(0, np.int64)
    if rule == "largest":                       # top k by |w|, ties broken by the lower flat index
        order = np.argsort(-absw, kind="stable")
        return np.sort(order[:k])
    if rule == "smallest":                      # bottom k by |w|, ties broken by the lower flat index
        order = np.argsort(absw, kind="stable")
        return np.sort(order[:k])
    if rule == "random":                        # first k of a Fisher-Yates permutation, mulberry32(draw*1000+m)
        perm = shuffle(list(range(D)), mulberry32(draw * 1000 + m))
        return np.sort(np.array(perm[:k], np.int64))
    raise ValueError(rule)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=os.environ.get("FMNIST", ""))
    ap.add_argument("--out", default=REPO)
    ap.add_argument("--cache", default="")
    ap.add_argument("--retrain", action="store_true")
    ap.add_argument("--threads", type=int, default=1)
    ap.add_argument("--epochs", type=int, default=50)
    ap.add_argument("--norm", choices=["std", "raw"], default="raw",
                    help="input scaling: raw = x / 255 (shipped); std = (x / 255 - mean) / std of the training set")
    ap.add_argument("--force", action="store_true",
                    help="export even if an acceptance check fails (the failures are printed and stored in the JSON)")
    a = ap.parse_args()
    if not a.data:
        sys.exit("give --data DIR (the Fashion-MNIST .gz files)")

    # the Python mulberry32 must equal CL.rng (README test vector)
    r = mulberry32(1)
    vec = [r(), r(), r()]
    assert vec == [0.6270739405881613, 0.002735721180215478, 0.5274470399599522], vec

    torch.set_num_threads(a.threads)
    torch.use_deterministic_algorithms(True)

    Xtr8 = load_images(os.path.join(a.data, "train-images-idx3-ubyte.gz"))
    ytr = load_labels(os.path.join(a.data, "train-labels-idx1-ubyte.gz"))
    Xte8 = load_images(os.path.join(a.data, "t10k-images-idx3-ubyte.gz"))
    yte = load_labels(os.path.join(a.data, "t10k-labels-idx1-ubyte.gz"))
    Xtr = Xtr8.astype(np.float32) / 255.0
    Xte = Xte8.astype(np.float32) / 255.0
    mu, sd = (float(Xtr.mean()), float(Xtr.std())) if a.norm == "std" else (0.0, 1.0)
    Xtr_t = torch.tensor((Xtr - mu) / sd)
    Xte_t = torch.tensor((Xte - mu) / sd)
    ytr_t, yte_t = torch.tensor(ytr), torch.tensor(yte)

    torch.manual_seed(SEED)
    net = Specimen()
    t0 = time.time()
    if a.cache and os.path.exists(a.cache) and not a.retrain:
        net.load_state_dict(torch.load(a.cache))
        print(f"loaded trained state from {a.cache}")
    else:
        print(f"training {a.epochs} epochs (Adam, lr 0.001, batch 128, seed {SEED}, {a.threads} thread)", flush=True)
        train(net, Xtr_t, ytr_t, a.epochs)
        print(f"trained in {time.time() - t0:.0f} s", flush=True)
        if a.cache:
            os.makedirs(os.path.dirname(a.cache), exist_ok=True)
            torch.save(net.state_dict(), a.cache)
    net.eval()

    # round the 9 extractable matrices to float16: the evaluated network is the shipped network
    with torch.no_grad():
        for m in range(NMAT):
            L = net.hidden(m)
            L.weight.copy_(L.weight.half().float())
    W0 = np.stack([net.hidden(m).weight.detach().numpy().copy() for m in range(NMAT)])   # [9, out, in] float32
    W16 = W0.astype(np.float16)
    assert np.array_equal(W16.astype(np.float32), W0)
    ABSW = np.abs(W0).reshape(NMAT, D)

    # eval set: the first 60 test images of each class, in test-set order
    eval_ids = np.sort(np.concatenate([np.where(yte == c)[0][:EVAL_PER_CLASS] for c in range(NCLS)]))
    eval_labels = yte[eval_ids]

    def set_mask(sel):
        """sel: list of 9 flat-index arrays (or None for no extraction). Writes W0 with zeros at sel."""
        with torch.no_grad():
            for m in range(NMAT):
                Wm = W0[m].copy().reshape(-1)
                if sel is not None and len(sel[m]):
                    Wm[sel[m]] = 0.0
                net.hidden(m).weight.copy_(torch.from_numpy(Wm.reshape(H, H)))

    def logits(X):
        with torch.no_grad():
            return net(X)

    set_mask(None)
    z_base_all = logits(Xte_t)
    base_correct = int((z_base_all.argmax(1) == yte_t).sum())
    base = base_correct / 100.0
    z_base_eval = z_base_all[eval_ids].numpy().astype(np.float64)
    print(f"base accuracy (float16 hidden weights): {base:.2f}%")

    # rack: one correctly classified test image per class, plus a second Shirt and Coat (the hard classes)
    pred_base = z_base_all.argmax(1).numpy()
    rack_ids = []
    for c in list(range(NCLS)) + [6, 4]:
        cand = [i for i in np.where((yte == c) & (pred_base == yte))[0] if i not in eval_ids and i not in rack_ids]
        rack_ids.append(int(cand[0]))
    rack_ids = sorted(rack_ids, key=lambda i: (int(yte[i]), i))      # grouped by class
    rack_labels = [int(yte[i]) for i in rack_ids]

    # PCA plane of the original outputs (logits) of the eval set
    pmean = z_base_eval.mean(0)
    U, S, Vt = np.linalg.svd(z_base_eval - pmean, full_matrices=False)
    basis = Vt[:2]
    for i in range(2):                               # sign convention: largest |component| positive
        if basis[i][np.argmax(np.abs(basis[i]))] < 0:
            basis[i] = -basis[i]

    res = {"acc": {}, "outStd": {}, "pos": {}, "pred": {}, "rack": {}, "checksums": {}}
    acc_random = [[0.0] * len(DETENTS) for _ in DRAWS]
    checks_random = [[0] * len(DETENTS) for _ in DRAWS]
    sels = {}
    for rule in RULES:
        draws = DRAWS if rule == "random" else [1]
        for draw in draws:
            accs, stds, poss, preds, racks, sums = [], [], [], [], [], []
            for di, ratio in enumerate(DETENTS):
                k = k_of(ratio)
                sel = [select(rule, ABSW[m], k, m, draw) for m in range(NMAT)]
                sels[(rule, draw, di)] = sel
                set_mask(sel)
                z = logits(Xte_t)
                correct = int((z.argmax(1) == yte_t).sum())
                accs.append(correct / 100.0)
                sums.append(int(sum(int(m * D + i) for m in range(NMAT) for i in sel[m])))
                if draw == 1:
                    ze = z[eval_ids].numpy().astype(np.float64)
                    stds.append(round(float(ze.std(0).mean()), 4))
                    poss.append((ze - pmean) @ basis.T)
                    preds.append(ze.argmax(1).astype(np.uint8))
                    racks.append([int(v) for v in z[rack_ids].argmax(1).numpy()])
            if rule == "random":
                acc_random[draw - 1] = accs
                checks_random[draw - 1] = sums
            else:
                res["acc"][rule] = accs
                res["checksums"][rule] = sums
            if draw == 1:
                res["outStd"][rule] = stds
                res["pos"][rule] = poss
                res["pred"][rule] = preds
                res["rack"][rule] = racks
    res["acc"]["random"] = acc_random
    res["acc"]["randomMean"] = [round(float(np.mean([acc_random[s][di] for s in range(len(DRAWS))])), 3)
                                for di in range(len(DETENTS))]
    res["checksums"]["random"] = checks_random

    # restoration: extract the largest 0.10, write the key's values back at the same positions
    i10 = DETENTS.index(0.10)
    sel = sels[("largest", 1, i10)]
    Wk = W0.reshape(NMAT, D).copy()
    key_vals = [Wk[m][sel[m]].copy() for m in range(NMAT)]
    for m in range(NMAT):
        Wk[m][sel[m]] = 0.0
    for m in range(NMAT):
        Wk[m][sel[m]] = key_vals[m]
    with torch.no_grad():
        for m in range(NMAT):
            net.hidden(m).weight.copy_(torch.from_numpy(Wk[m].reshape(H, H)))
    z_restored = logits(Xte_t)
    restored_exact = bool(torch.equal(z_restored, z_base_all)) and int(np.sum(Wk.reshape(W0.shape) != W0)) == 0
    set_mask(None)

    # ---- acceptance (4.9)
    lg10 = res["acc"]["largest"][i10]
    one_class = np.unique(res["pred"]["largest"][i10])
    rnd10 = res["acc"]["randomMean"][i10]
    sm10 = res["acc"]["smallest"][i10]
    checks = [
        (f"base accuracy >= 86%: {base:.2f}%", base >= 86.0),
        (f"largest <= 10.5% at 0.10: {lg10:.2f}%", lg10 <= 10.5),
        (f"largest at 0.10 predicts one class for all {len(eval_ids)} eval items: {one_class.tolist()}", len(one_class) == 1),
        (f"random (mean of 5) >= 80% at 0.10: {rnd10:.2f}%", rnd10 >= 80.0),
        (f"smallest within 0.5 point of base at 0.10: {sm10:.2f}% vs {base:.2f}%", abs(sm10 - base) <= 0.5),
        ("writing the key back reproduces the base logits exactly", restored_exact),
    ]
    print("\nacceptance (DESIGN.md 4.9):")
    for text, ok in checks:
        print(f"  [{'PASS' if ok else 'FAIL'}] {text}")
    print("\n  ratio   " + " ".join(f"{d:>7}" for d in DETENTS))
    for rule in ["largest", "randomMean", "smallest"]:
        print(f"  {rule:10s}" + " ".join(f"{v:7.2f}" for v in res["acc"][rule]))
    for s in range(len(DRAWS)):
        print(f"  random#{s + 1}  " + " ".join(f"{v:7.2f}" for v in acc_random[s]))
    print("  outStd largest " + " ".join(f"{v:.3f}" for v in res["outStd"]["largest"]))
    failed = [text for text, ok in checks if not ok]
    if failed and not a.force:
        print("\nFAILED: nothing exported (use --force to export anyway)")
        sys.exit(1)
    if failed:
        print(f"\nWARNING: exporting with {len(failed)} failed check(s) because of --force")

    # ---- exports
    collapse = int(one_class[0])
    allpos = np.concatenate([np.concatenate(res["pos"][r]) for r in RULES])
    scale = float(np.abs(allpos).max()) * 1.0001
    data_dir = os.path.join(a.out, "assets", "corelocker", "data")
    img_dir = os.path.join(a.out, "assets", "corelocker", "img")
    os.makedirs(data_dir, exist_ok=True)
    os.makedirs(img_dir, exist_ok=True)

    # bench-weights.bin: [9, 64, 64] float16 little-endian, row-major (PyTorch Linear: [out][in])
    wbytes = W16.astype("<f2").tobytes()
    assert len(wbytes) == NMAT * D * 2 == 73728
    with open(os.path.join(data_dir, "bench-weights.bin"), "wb") as f:
        f.write(wbytes)

    # bench-eval.bin: for rule in (largest, random draw 1, smallest), for detent: 600 x (int16 x, int16 y), 600 x uint8
    eb = bytearray()
    for rule in RULES:
        for di in range(len(DETENTS)):
            q = np.clip(np.round(res["pos"][rule][di] / scale * 32767), -32767, 32767).astype("<i2")
            eb += q.reshape(-1).tobytes()
            eb += res["pred"][rule][di].astype(np.uint8).tobytes()
    with open(os.path.join(data_dir, "bench-eval.bin"), "wb") as f:
        f.write(bytes(eb))

    # bench-rack.png: 12 test items, 28 x 28 greyscale, one 336 x 28 strip
    from PIL import Image
    strip = np.concatenate([Xte8[i].reshape(28, 28) for i in rack_ids], axis=1)
    Image.fromarray(strip, mode="L").save(os.path.join(img_dir, "bench-rack.png"), optimize=True)

    # the input and output weights are never extracted; the schematic draws a dim sample of them
    W_in = net.blocks[0].weight.detach().numpy()            # [64, 784]
    W_out = net.out.weight.detach().numpy()                 # [10, 64]
    in_top = [[int(v) for v in np.argsort(-np.abs(W_in[j]), kind="stable")[:6]] for j in range(H)]
    flat = np.abs(W_out).reshape(-1)
    n_out = int(round(0.15 * flat.size))
    top = np.argsort(-flat, kind="stable")[:n_out]
    out_top = [[int(t % H), int(t // H), round(float(flat[t] / flat.max()), 3)] for t in sorted(top)]

    spec = {
        "note": "toy: a specimen network trained for this page by _corelocker/tools/bench-train.py; not a paper result",
        "arch": {"input": 784, "hidden": [H] * NH, "block": "Linear, BatchNorm1d, ReLU", "output": NCLS,
                 "extractable": {"matrices": NMAT, "perMatrix": D, "total": NMAT * D},
                 "recipe": {"optimizer": "Adam", "lr": 0.001, "batch": 128, "epochs": a.epochs, "seed": SEED,
                            "input": "x / 255" if a.norm == "raw" else "(x / 255 - mean) / std"},
                 "dataset": "Fashion-MNIST", "testN": int(len(yte))},
        "classes": CLASSES,
        "base": base,
        "detents": DETENTS,
        "k": [k_of(d) for d in DETENTS],
        "acc": res["acc"],
        "outStd": res["outStd"],
        "collapseClass": collapse,
        "evalN": int(len(eval_ids)),
        "evalLabels": [int(v) for v in eval_labels],
        "pca": {"space": "logits", "mean": [round(float(v), 5) for v in pmean],
                "basis": [[round(float(v), 6) for v in row] for row in basis],
                "scale": round(scale, 5),
                "explained": [round(float(v), 4) for v in (S[:2] ** 2 / np.sum(S ** 2))]},
        "rack": {"ids": rack_ids, "labels": rack_labels, "pred": res["rack"], "img": "/assets/corelocker/img/bench-rack.png"},
        "io": {"inTop": in_top, "outTop": out_top,
               "note": "inTop: for each first hidden neuron, the 6 input pixels (0..783, row-major 28 x 28) with the "
                       "largest |w|; outTop: the top 15% of the 64 x 10 output weights as [hidden neuron, class, |w|/max]"},
        "checksums": res["checksums"],
        "acceptance": [{"check": text, "pass": bool(ok)} for text, ok in checks],
        "rules": {"largest": "top k by |w| per matrix, ties to the lower flat index",
                  "smallest": "bottom k by |w| per matrix, ties to the lower flat index",
                  "random": "first k of CL.shuffle([0..4095], CL.rng(draw * 1000 + matrix))",
                  "k": "Math.round(ratio * 4096) per matrix",
                  "checksum": "sum over extracted weights of (matrix * 4096 + flat index)"},
        "weights": {"file": "/assets/corelocker/data/bench-weights.bin", "dtype": "float16", "shape": [NMAT, H, H],
                    "layout": "little-endian, row-major; matrix m maps hidden layer m+1 to m+2; row = output neuron, column = input neuron"},
        "eval": {"file": "/assets/corelocker/data/bench-eval.bin",
                 "layout": "for rule in [largest, random draw 1, smallest], for detent: evalN x (int16 x, int16 y) "
                           "little-endian PCA positions (value / 32767 * pca.scale), then evalN x uint8 predicted class",
                 "rules": RULES, "bytesPerDetent": int(len(eval_ids)) * 5},
    }
    js = json.dumps(spec, separators=(",", ":"), ensure_ascii=False)
    with open(os.path.join(data_dir, "bench-specimen.json"), "w") as f:
        f.write(js)

    # the include's data-driven text: the base accuracy slots and the no-JS table (never typed by hand)
    inc = os.path.join(a.out, "_includes", "corelocker", "bench.html")
    if os.path.exists(inc):
        import re
        html = open(inc, encoding="utf-8").read()
        html = re.sub(r"<!--bench:base-->.*?<!--/bench:base-->", "<!--bench:base-->%.2f<!--/bench:base-->" % base, html)
        rows = []
        for di, d in enumerate(DETENTS):
            rnd = [acc_random[s][di] for s in range(len(DRAWS))]
            rows.append("<tr><th scope=\"row\">%s</th><td>%s</td><td>%s</td><td>%s</td><td>%s</td></tr>" % (
                LABELS[di], "{:,}".format(NMAT * k_of(d)), "%.2f" % res["acc"]["largest"][di],
                "%.2f <span class=\"bench__rng\">(%.2f to %.2f)</span>" % (res["acc"]["randomMean"][di], min(rnd), max(rnd)),
                "%.2f" % res["acc"]["smallest"][di]))
        html = re.sub(r"<!--bench:table-->.*?<!--/bench:table-->",
                      lambda m: "<!--bench:table-->\n" + "\n".join(rows) + "\n<!--/bench:table-->", html, flags=re.S)
        with open(inc, "w", encoding="utf-8") as f:
            f.write(html)
        print("updated", os.path.relpath(inc, a.out))

    print("\nexported:")
    for p in [os.path.join(data_dir, "bench-specimen.json"), os.path.join(data_dir, "bench-weights.bin"),
              os.path.join(data_dir, "bench-eval.bin"), os.path.join(img_dir, "bench-rack.png")]:
        with open(p, "rb") as f:
            b = f.read()
        print(f"  {os.path.relpath(p, a.out)}  {len(b):,} bytes  sha256 {hashlib.sha256(b).hexdigest()[:16]}")
    print(f"collapse class at 0.10 (largest): {collapse} {CLASSES[collapse]}; PCA scale {scale:.3f}; "
          f"explained {spec['pca']['explained']}")
    print("checksums largest:", res["checksums"]["largest"])


if __name__ == "__main__":
    main()
