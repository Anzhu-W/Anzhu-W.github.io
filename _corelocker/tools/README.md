# CoreLocker page tools

Private authoring tools for `/SP24CoreLocker.html` (Jekyll does not publish folders that start with `_`).
The binding specification is `DESIGN.md` in the shared working folder (`$WORK/design/DESIGN.md`).
Below, `$WORK` is `/private/tmp/claude-501/s/509073607767/scratchpad/corelocker` and every command runs from
the repo root `/Users/andrew/Desktop/Anzhu-W.github.io`.

## Ports

| Port | Who | Sections |
|---|---|---|
| 8800 | Integration: the real Jekyll build (`python3 -m http.server 8800 -d "$WORK/build/site"`) | all |
| 8801 | T0 Foundation | shell, chrome, base, core, data, fonts, KaTeX, tools |
| 8802 | T1 Hero | `hero`, `brief` |
| 8803 | T2 Problem | `trained`, `shipped`, `threatened`, `question` |
| 8804 | T3 Locked | `insight`, `method`, `bench` |
| 8805 | T4 Bounded | `forget`, `guarantees` |
| 8806 | T5 Measured | `results`, `tiers` |
| 8807 | T6 Robustness and return | `attacks`, `scope`, `finale`, `paper` |

## Everyday commands

```sh
# dev server (run it in the background; stop it when you finish)
node _corelocker/tools/serve.mjs --port 8804
#   http://127.0.0.1:8804/SP24CoreLocker.html                 the whole page
#   http://127.0.0.1:8804/SP24CoreLocker.html?only=insight,bench   only those sections (plus the chrome)
#   add &debug to see caught errors as console warnings; &motion=off, &motion=force, &gl=0, &q=low, &q=high
# stop it:  pkill -f "serve.mjs --port 8804"

# math: render every data-tex element of your include in place (idempotent), then verify
node _corelocker/tools/tex.mjs _includes/corelocker/method.html
node _corelocker/tools/tex.mjs --check _includes/corelocker/*.html

# static checks (dashes, Liquid braces, selector prefixes, console.log, DOI, banned words, section contract)
python3 _corelocker/tools/lint.py --section method
python3 _corelocker/tools/lint.py

# browser check: 4 viewports x 4 modes (JS, reduced motion, ?gl=0, JS disabled), screenshots and report
python3 _corelocker/tools/check.py --port 8804 --section insight,method,bench --out "$WORK/build/T3/check"
python3 _corelocker/tools/check.py --port 8804 --section bench --only --viewports 1440,390 --modes js,reduced --out "$WORK/build/T3/quick"
python3 _corelocker/tools/check.py --port 8801 --all --fullpage --out "$WORK/build/T0/check"

# the real build (integration; needs network for remote_theme; always bundle exec)
bundle exec jekyll build -d "$WORK/build/site"
python3 -m http.server 8800 -d "$WORK/build/site"
```

`check.py` writes `report.md`, `report.json` and PNGs named `<viewport>-<mode>-<n>-y<scroll>.png`. It fails on any
console error, page error, failed or 4xx/5xx request, entry in `CL.errors` (exceptions core caught for you),
horizontal overflow, or en/em dash in rendered text and accessible attributes. It also reports frame-interval
median and p95, long tasks, and the gzip size of the first view. Options: `--viewports`, `--modes`, `--only`,
`--fullpage`, `--no-timing`, `--step 120`, `--interval 50`, `--settle 350`, `--headed`.

Note: base.css turns on `scroll-behavior: smooth` (not under reduced motion). For programmatic jumps that must be
instant (scrubbing a track from a slider), call `window.scrollTo({ top, behavior: "instant" })`.

## Foundation generators (T0; kept for regeneration)

```sh
python3 _corelocker/tools/fonts.py --dl "$WORK/dl/fonts"         # download OFL TTFs, instance, subset to woff2
python3 _corelocker/tools/build-data.py "$WORK/research"          # assets/corelocker/data/paper.js (window.CL_DATA)
python3 _corelocker/tools/rcpt.py "$WORK/research" [--only dist]  # img/rcpt/*.webp receipt crops + rcpt-sizes.json (PDF_CROPS render straight from the PDF)
node _corelocker/tools/build-core.mjs                             # minify src/core.js -> assets/corelocker/js/core.js
node _corelocker/tools/core-test.mjs [--teeth]                    # node unit checks of the pure core (source)
node _corelocker/tools/core-test.mjs --min                        # the same on the shipped minified core.js
python3 _corelocker/tools/core-browser.py --port 8801 --out "$WORK/build/T0/core-browser"   # 58 browser checks of window.CL and the chrome
```

`build-core.mjs` uses `npx --yes terser@5` unless given `--terser <path to terser binary>`. Never edit
`assets/corelocker/js/core.js` by hand: it is generated from `_corelocker/tools/src/core.js` (readable source with
comments; read it to see exactly what each `CL` function does).

## KaTeX

- Version: **KaTeX 0.19.1** (`npm pack katex@0.19.1`, MIT; licence in `assets/corelocker/vendor/katex/LICENSE`).
- Browser: `assets/corelocker/vendor/katex/katex.min.css` (rewritten to reference the woff2 fonts only) and
  `fonts/*.woff2`. No KaTeX JavaScript ships to the browser.
- Node: `_corelocker/tools/vendor/katex.min.js` (UMD), used by `tex.mjs`.
- Macros: `\fstar \falpha \fzero` (role-coloured f), `\keyc{..} \sigc{..} \ashc{..}` (role colour), `\bx \by` (bold x, y).
- Never put `{{` or `{%` in `data-tex`; write `{ {`. The tool escapes its own output for Liquid.
- Integration (first-view budget): the seven KaTeX fonts the page draws with (`KaTeX_Main-Regular`, `KaTeX_Math-Italic`,
  `KaTeX_Math-BoldItalic`, `KaTeX_AMS-Regular`, `KaTeX_Caligraphic-Regular`, `KaTeX_Size1-Regular`, `KaTeX_Size2-Regular`)
  are subset with fontTools to the glyphs the rendered math uses (plus digits and basic operators in Main), 105 KB down to
  28 KB; the rendered math is pixel-identical. **After adding math with new symbols**, either restore the full fonts from
  `npm pack katex@0.19.1` (`package/dist/fonts/*.woff2`) or re-subset them to the new glyph set; a missing glyph falls
  back to a system serif. The other KaTeX fonts are untouched and never requested.

## The `CL.rng(1)` test vector (mulberry32)

```
CL.rng(1)() -> 0.6270739405881613, 0.002735721180215478, 0.5274470399599522
```

A Python port must reproduce these bit for bit (32-bit arithmetic):

```python
def mulberry32(seed):
    s = seed & 0xFFFFFFFF
    def imul(a, b): return (a * b) & 0xFFFFFFFF
    def nxt():
        nonlocal s
        s = (s + 0x6D2B79F5) & 0xFFFFFFFF
        t = imul(s ^ (s >> 15), 1 | s)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296
    return nxt
```

## Lattice facts (from `core-test.mjs`)

| preset | layers | fanout | edges | extractable | `mask(.05)` edges |
|---|---|---|---|---|---|
| `hero` | 64, 144x5, 10 | 24 | 16,800 | 13,824 | 692 |
| `hero-mobile` | 36, 64x5, 10 | 12 | 4,144 | 3,072 | 152 |
| `side` | 16, 36x5, 10 | 10 | 1,960 | 1,440 | 72 |
| `mini` | 9, 16x3, 4 | 6 | 310 | 192 | |

`hero` generates in about 6 ms warm and 13 to 15 ms cold (first call, JIT included) in Chrome on this laptop.
`rankTop` is `(r + 0.5) / count` with `r = 0` for the smallest `|w|` of its matrix, so on extractable edges
`rankTop >= 1 - ratio` selects exactly the same edges as `mask(ratio, "top")` (the shader-friendly test the hero uses).
`DEFAULT_TEETH` (in `src/core.js`) equals `preset("hero").teeth(mask(0.05, "top"), 24)` rounded to 3 decimals.

## Foundation notes for section builders

- Receipts (review MOB-1.A): a mouse hover shows the tip and a click pins it; a tap shows and pins it and a second tap
  closes it; keyboard focus shows it, Enter toggles, Escape closes.
- `CL.autowire(root)` (extra): wires `.rv`, `[data-count]`, `header.chapter[data-kinetic]`, `button.rcpt` and
  `input.range` inside markup you inject after load. Core runs it once on the whole document at DOMContentLoaded.
- `CL.report(where, err)` (extra) records a caught error in `CL.errors` (check.py fails on it) and, with `?debug`,
  logs a console warning. Use it in your `catch` blocks.
- `CL.keyholePath(cx, cy, r)` (extra) returns the SVG path of the keyhole of DESIGN.md 1.8 (circle centre at cx, cy).
- The key glyph (review DESK-2 replaced the comb of DESIGN.md 1.8): `CL.drawKey(target, teeth, { width, height, shank,
  bow, title, lod })`, viewBox 240 x 80, fill `currentColor`, evenodd. A ring bow (centre 32, 40; r 20 and 11), a collar
  (x 52 to 60), a blade from x 60 to `60 + 166 * shank` (y 33 to 43) with a bevelled point at y 38 and a groove from
  120 px wide, and a bitting band (y 43 to 69, x 76 to the tip minus 10) of `n = max(2, round(6 * shank))` contiguous
  flat-bottomed teeth with 45-degree flanks (`n = 4` under 64 px unless `lod: false`). Tooth depth `26 * (0.18 + 0.82 u)`
  from the mean of one run of the sorted teeth; runs sit in the interleaved order 0 3 1 4 2 5 (n = 6) or 0 2 1 3 (n = 4).
  The returned svg carries `clCuts` (`[{x0, x1, c, hb, depth, run, i0, i1}]`, viewBox units) and `clBlade`
  (`{x0, tip, b0, b1, n, groove}`); `CL.keyGeom(teeth, opts)` returns the same geometry without a DOM (tested in
  `core-test.mjs`). The profile height under the blade at x is `max_k(depth_k - max(0, |x - c_k| - hb_k))`, capped at 26.
  Classes: `cl-key__bow`, `cl-key__blade` (collar, blade, groove), `cl-key__teeth` (the bitting).
- Lazy section scripts (review X-2): `bench.js`, `forget.js`, `results.js`, `tiers.js` and `finale.js` are not in the
  page head. `chrome.js` loads each with `CL.load` when its section comes within 150% of the viewport, at start when
  the address targets it or a later section, and on in-page jumps to it or past it. Tools that call their
  `CL.sections.<id>` hooks right after load must wait for them (see `results-static.py`).
- Lint (review X-3): `lint.py` fails on a straight apostrophe between letters in visible text or aria-label, alt,
  title (and similar) attributes of the shell and includes, and in string literals of the page JS (comments, regex
  literals and code are skipped; `core.js` is checked through `src/core.js`). Write the curly ’.
- `CL.lock.setTeeth(arr, source?)`: optional second argument names the source in the `"lock"` event (default `"teeth"`).
- The nav wordmark's width axis follows `--cl-mark-wdth` (default 125). T1's clamp echo:
  `document.getElementById("cl-nav").style.setProperty("--cl-mark-wdth", v)`.
- Nav tone: chrome.js sets `html[data-tone]` from the section under y = 28 px. The first half of a `.tone-bridge`
  keeps the previous tone. Any element with `data-nav-tone="porcelain"` (etc.) overrides it while under the nav
  (for example the second half of the forget flash spacer).
- `html[data-lock]` mirrors `CL.lock.state`; `html.cl-nav-solid` and `html.cl-mark-on` are set by chrome.js.
- Helpers in base.css beyond DESIGN.md 1.7: `.cl-sub` (sub-block with hairline), `.tbl-wrap` (scrolling wrapper for
  wide tables), `.no-js-only` (hidden when JS runs), `--vn` on ranges (fill share 0 to 1).
- Greek letters in Archivo and Plex Mono render from Plex Sans through `unicode-range` aliases (no system fonts).
  The geometric shapes ● ◐ ◆ ○ ▲ are not in any of the three families; plates and receipts draw their kind glyphs in
  CSS. If you need ● or ○ as text (Table 4 cells), expect a system fallback or draw them in CSS/SVG.
- `CORELOCKER` in Archivo Title at wdth 125, wght 820 measures 9.22 em (sum of advances), not 6.4 em: a CSS
  fallback that fits the wrap is `font-size: calc(min(100vw - 2 * var(--pad), var(--wrap)) / 9.22)`.
