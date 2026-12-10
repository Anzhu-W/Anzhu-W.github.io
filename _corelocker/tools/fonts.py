#!/usr/bin/env python3
"""Build the CoreLocker page's self-hosted woff2 fonts (DESIGN.md 1.4, T0 step 5).

Usage:
    python3 _corelocker/tools/fonts.py --dl "$WORK/dl/fonts" [--out assets/corelocker/fonts]

Downloads the OFL source TTFs from github.com/google/fonts into --dl (never into
the repo), instances them with fontTools.varLib.instancer and subsets them with
pyftsubset to the unicode set of DESIGN.md 1.4. Prints a size table at the end.
Requires: fonttools >= 4.40 and brotli.
"""
import argparse
import os
import subprocess
import sys
import urllib.request

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

BASE = "https://raw.githubusercontent.com/google/fonts/main/ofl/"
SOURCES = {
    "archivo": "archivo/Archivo%5Bwdth%2Cwght%5D.ttf",
    "plex-sans": "ibmplexsans/IBMPlexSans%5Bwdth%2Cwght%5D.ttf",
    "plex-sans-italic": "ibmplexsans/IBMPlexSans-Italic%5Bwdth%2Cwght%5D.ttf",
    "plex-mono-400": "ibmplexmono/IBMPlexMono-Regular.ttf",
    "plex-mono-500": "ibmplexmono/IBMPlexMono-Medium.ttf",
}

UNICODES = ",".join([
    "U+0020-007E", "U+00A0-00FF", "U+0131", "U+0152-0153", "U+02C6", "U+02DA", "U+02DC",
    "U+2009", "U+200A", "U+2018-201F", "U+2020-2022", "U+2026", "U+2032-2033", "U+2039-203A",
    "U+20AC", "U+2113", "U+2122", "U+2190-2199", "U+2212", "U+2248", "U+2264-2265", "U+2713",
    "U+25B2", "U+25C6", "U+25CB", "U+25CF", "U+25D0", "U+0391-03A9", "U+03B1-03C9",
])
FEATURES = "kern,liga,calt,tnum,lnum,case"

# out name -> (source key, axis limits for the instancer or None, subset args)
BUILDS = [
    ("archivo-title", "archivo", {"wdth": (62, 125), "wght": (100, 900)}, ["--text=CORELK "]),
    ("archivo", "archivo", {"wdth": (62, 125), "wght": (300, 900)}, ["--unicodes=" + UNICODES]),
    ("plex-sans", "plex-sans", {"wdth": 100, "wght": (400, 600)}, ["--unicodes=" + UNICODES]),
    ("plex-sans-italic", "plex-sans-italic", {"wdth": 100, "wght": 400}, ["--unicodes=" + UNICODES]),
    ("plex-mono-400", "plex-mono-400", None, ["--unicodes=" + UNICODES]),
    ("plex-mono-500", "plex-mono-500", None, ["--unicodes=" + UNICODES]),
]


def fetch(dl, key):
    path = os.path.join(dl, key + ".ttf")
    if not os.path.exists(path) or os.path.getsize(path) < 10000:
        url = BASE + SOURCES[key]
        print("download", url)
        req = urllib.request.Request(url, headers={"User-Agent": "font-build"})
        with urllib.request.urlopen(req, timeout=120) as r, open(path, "wb") as f:
            f.write(r.read())
    return path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dl", required=True, help="scratch folder for the source TTFs (outside the repo)")
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "..", "assets", "corelocker", "fonts"))
    a = ap.parse_args()
    os.makedirs(a.dl, exist_ok=True)
    os.makedirs(a.out, exist_ok=True)
    total = 0
    for name, key, limits, subset_args in BUILDS:
        src = fetch(a.dl, key)
        tmp = os.path.join(a.dl, name + ".inst.ttf")
        if limits:
            font = TTFont(src)
            inst = instancer.instantiateVariableFont(font, limits, updateFontNames=False)
            inst.save(tmp)
        else:
            tmp = src
        out = os.path.join(a.out, name + ".woff2")
        cmd = [sys.executable, "-m", "fontTools.subset", tmp, "--flavor=woff2",
               "--layout-features=" + FEATURES, "--output-file=" + out,
               "--no-hinting", "--desubroutinize", "--name-IDs=*", "--name-legacy",
               "--notdef-outline"] + subset_args
        subprocess.run(cmd, check=True)
        size = os.path.getsize(out)
        total += size
        print("%-22s %7.1f KB" % (name + ".woff2", size / 1024))
    print("%-22s %7.1f KB" % ("total", total / 1024))


if __name__ == "__main__":
    main()
