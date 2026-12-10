#!/usr/bin/env python3
"""Static checks for the CoreLocker page (DESIGN.md 5.10, 5.9, Section 2).

    python3 _corelocker/tools/lint.py                 # everything
    python3 _corelocker/tools/lint.py --section bench # one section's files (+ nothing else)

Errors (exit 1):
  - U+2013 or U+2014 in the shell, includes, JS, CSS, SVG or data files
  - "{{" or "{%" in _includes/corelocker/*.html (and in the shell, other than its include tags)
  - section CSS selectors not starting with .<id> or #<id> (an html.class / html[attr] prefix is allowed),
    keyframes not named <id>-*, hex colours in section CSS
  - console.log in any JS
  - asset file names starting with "_" or "."
  - any reference to the wrong DOI ending 00182
  - words the page does not use (fidelity rule 14)
  - section includes: the root <section> contract (id, class "cl-section <id>", data-tone, data-chapter)
    and inner ids that do not start with "<id>-"
  - straight apostrophes between letters (write ’) in visible text and aria-label/alt/title/... attributes of
    the shell and includes, and in string literals of the page JS (comments, regex literals and code are skipped;
    the minified core.js is checked through its source _corelocker/tools/src/core.js) (review X-3)
Warnings: local custom properties not named --<id>-*, rgb()/hsl() literals in section CSS, images without
width/height/alt, canvases without aria-hidden.
"""
import argparse
import os
import re
import sys
from html.parser import HTMLParser

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
IDS = "hero brief trained shipped threatened question insight method bench forget guarantees results tiers attacks scope finale paper".split()
TONES = {"vault", "vault-2", "void", "porcelain", "tint"}
BANNED = ["paradigm shift", "pioneering", "revolutionary", "groundbreaking", "unbreakable", "military-grade"]
COMPONENT_PROPS = {"--a", "--b", "--track", "--stack-gap", "--v", "--vn", "--d", "--rv-d", "--fill", "--i", "--n",
                   "--c", "--ch-em", "--cl-mark-wdth", "--btn-bg", "--btn-fg", "--btn-bd", "--tb-from", "--tb-to"}
TEXT_EXT = {".html", ".js", ".mjs", ".css", ".json", ".svg", ".txt", ".md", ".csv"}

errors, warnings = [], []


def rel(p):
    return os.path.relpath(p, ROOT)


def err(path, msg):
    errors.append("%s: %s" % (rel(path), msg))


def warn(path, msg):
    warnings.append("%s: %s" % (rel(path), msg))


def read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()


def line_of(text, idx):
    return text.count("\n", 0, idx) + 1


def check_dashes(path, text):
    for m in re.finditer("[–—]", text):
        ln = line_of(text, m.start())
        ctx = text.splitlines()[ln - 1].strip()[:100]
        err(path, "line %d: %s dash: %s" % (ln, "en" if m.group() == "–" else "em", ctx))


def check_doi(path, text):
    for m in re.finditer(r"SP54263\.2024\.00182|2024\.00182", text):
        err(path, "line %d: wrong DOI (00182 belongs to another paper)" % line_of(text, m.start()))


def check_banned(path, text):
    low = text.lower()
    for w in BANNED:
        i = low.find(w)
        if i > -1:
            err(path, "line %d: banned word \"%s\" (fidelity rule 14)" % (line_of(text, i), w))


def check_liquid(path, text, shell=False):
    for m in re.finditer(r"\{\{|\{%", text):
        if shell:
            tail = text[m.start():m.start() + 80]
            if re.match(r"\{%-?\s*include\s+corelocker/[\w-]+\.html\s*-?%\}", tail):
                continue
        err(path, "line %d: Liquid would break on \"%s\" (write &#123; for a literal brace)" % (line_of(text, m.start()), m.group()))


def check_include(path, text, sid):
    m = re.search(r"<section\b([^>]*)>", text)
    if not m:
        err(path, "no root <section>")
        return
    attrs = m.group(1)
    def attr(n):
        a = re.search(r'\s%s\s*=\s*"([^"]*)"' % n, attrs)
        return a.group(1) if a else None
    if attr("id") != sid:
        err(path, 'root section must have id="%s"' % sid)
    cls = (attr("class") or "").split()
    if "cl-section" not in cls or sid not in cls:
        err(path, 'root section needs class="cl-section %s"' % sid)
    if attr("data-tone") not in TONES:
        err(path, "root section data-tone must be one of " + ", ".join(sorted(TONES)))
    if attr("data-chapter") is None:
        err(path, "root section needs data-chapter")
    if len(re.findall(r"<section\b", text)) != 1:
        warn(path, "more than one <section> element")
    stripped = re.sub(r"<!--tex-->.*?<!--/tex-->", "", text, flags=re.S)
    for im in re.finditer(r'\sid\s*=\s*"([^"]+)"', stripped):
        v = im.group(1)
        if v != sid and not v.startswith(sid + "-"):
            err(path, 'line %d: id "%s" must start with "%s-"' % (line_of(stripped, im.start()), v, sid))
    for im in re.finditer(r"<img\b[^>]*>", stripped):
        tag = im.group(0)
        if not all(re.search(r"\s%s\s*=" % a, tag) for a in ("width", "height", "alt")):
            warn(path, "line %d: <img> without width, height and alt" % line_of(stripped, im.start()))
    for cm in re.finditer(r"<canvas\b[^>]*>", stripped):
        if "aria-hidden" not in cm.group(0):
            warn(path, "line %d: <canvas> without aria-hidden" % line_of(stripped, cm.start()))


def split_selectors(sel):
    out, depth, cur = [], 0, ""
    for ch in sel:
        if ch in "([":
            depth += 1
        elif ch in ")]":
            depth -= 1
        if ch == "," and depth == 0:
            out.append(cur.strip())
            cur = ""
        else:
            cur += ch
    if cur.strip():
        out.append(cur.strip())
    return out


def css_blocks(text):
    """Yield (kind, head, body, offset) for top-level statements, recursing into conditional at-rules."""
    i, n = 0, len(text)
    while i < n:
        j = text.find("{", i)
        if j < 0:
            break
        semi = text.find(";", i)
        if -1 < semi < j and text[i:semi].strip().startswith("@"):
            i = semi + 1
            continue
        head = text[i:j].strip()
        depth, k = 1, j + 1
        while k < n and depth:
            if text[k] == "{":
                depth += 1
            elif text[k] == "}":
                depth -= 1
            k += 1
        body = text[j + 1:k - 1]
        if head.startswith("@"):
            name = head.split()[0].lower()
            if name in ("@media", "@supports", "@container", "@layer", "@document", "@scope"):
                for b in css_blocks(body):
                    yield (b[0], b[1], b[2], b[3] + j + 1)
            else:
                yield ("at", head, body, i)
        else:
            yield ("rule", head, body, i)
        i = k


def check_section_css(path, text, sid):
    text_nc = re.sub(r"/\*.*?\*/", lambda m: " " * len(m.group()), text, flags=re.S)
    pref = re.compile(r"^(?:html(?:[.#:\[][^\s>+~]*)?\s*>?\s*)?[.#]%s(?:$|[^\w-]|__|-)" % re.escape(sid))
    for kind, head, body, off in css_blocks(text_nc):
        ln = line_of(text_nc, off + len(text_nc[off:]) - len(text_nc[off:].lstrip()))
        if kind == "at":
            name = head.split()[0].lower()
            if name in ("@keyframes", "@-webkit-keyframes"):
                kname = head.split()[1] if len(head.split()) > 1 else ""
                if not kname.startswith(sid + "-"):
                    err(path, 'line %d: keyframes "%s" must be named %s-*' % (ln, kname, sid))
            elif name == "@font-face":
                err(path, "line %d: no @font-face in section CSS (fonts belong to base.css)" % ln)
            continue
        for s in split_selectors(head):
            if not pref.match(s):
                err(path, 'line %d: selector "%s" must start with .%s or #%s' % (ln, s[:80], sid, sid))
        for dm in re.finditer(r"(--[\w-]+)\s*:", body):
            name = dm.group(1)
            if not name.startswith("--%s-" % sid) and name not in COMPONENT_PROPS:
                warn(path, "line %d: custom property %s is not named --%s-*" % (ln, name, sid))
        for hm in re.finditer(r"#[0-9a-fA-F]{3,8}\b", body):
            err(path, "line %d: hex colour %s (use the tokens of DESIGN.md 1.9)" % (ln, hm.group()))
        for hm in re.finditer(r"\b(?:rgba?|hsla?)\(", body):
            warn(path, "line %d: literal colour %s...) (prefer tokens)" % (ln, hm.group()))


APOS = re.compile(r"[A-Za-z\u00C0-\u024F]'[A-Za-z\u00C0-\u024F]")
TEXT_ATTRS = {"aria-label", "title", "alt", "aria-valuetext", "placeholder", "aria-description", "aria-roledescription"}


class _TextScan(HTMLParser):
    """Visible text and accessible attributes of an HTML file (script and style bodies skipped)."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.skip, self.hits = 0, []

    def _attrs(self, tag, attrs):
        for k, v in attrs:
            if v and (k in TEXT_ATTRS or (tag == "meta" and k == "content")):
                for m in APOS.finditer(v):
                    self.hits.append((self.getpos()[0], '%s="%s"' % (k, v[max(0, m.start() - 30):m.end() + 30])))

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.skip += 1
        self._attrs(tag, attrs)

    def handle_startendtag(self, tag, attrs):
        self._attrs(tag, attrs)

    def handle_endtag(self, tag):
        if tag in ("script", "style") and self.skip:
            self.skip -= 1

    def handle_data(self, data):
        if self.skip:
            return
        for m in APOS.finditer(data):
            self.hits.append((self.getpos()[0] + data.count("\n", 0, m.start()), data[max(0, m.start() - 30):m.end() + 30].strip()))


def check_apostrophes_html(path, text):
    # KaTeX output (between <!--tex--> markers) is math, not prose; keep the line count
    text = re.sub(r"<!--tex-->.*?<!--/tex-->", lambda m: "\n" * m.group().count("\n"), text, flags=re.S)
    text = re.sub(r"\{%.*?%\}", "", text)
    sc = _TextScan()
    sc.feed(text)
    sc.close()
    for ln, ctx in sc.hits:
        err(path, "line %d: straight apostrophe in visible text (write \u2019): %s" % (ln, " ".join(ctx.split())[:90]))


JS_RE_BEFORE = set("(,=:[!&|?{};+-*%<>~^") | {"", "return", "typeof", "case", "in", "of", "delete", "void", "throw", "new", "else", "do"}


def js_strings(text):
    """Yield (offset, value) for every string and template literal; comments and regex literals are skipped."""
    i, n, prev = 0, len(text), ""
    while i < n:
        c = text[i]
        if c in " \t\r\n":
            i += 1
        elif text.startswith("//", i):
            j = text.find("\n", i)
            i = n if j < 0 else j
        elif text.startswith("/*", i):
            j = text.find("*/", i + 2)
            i = n if j < 0 else j + 2
        elif c in "'\"`":
            j, buf = i + 1, []
            while j < n and text[j] != c:
                if text[j] == "\\":
                    buf.append(text[j + 1:j + 2] if text[j + 1:j + 2] in "'\"`" else text[j:j + 2])
                    j += 2
                    continue
                if c != "`" and text[j] == "\n":
                    break
                buf.append(text[j])
                j += 1
            yield i, "".join(buf)
            i, prev = j + 1, "str"
        elif c == "/" and prev in JS_RE_BEFORE:
            j, cls = i + 1, False
            while j < n and text[j] != "\n":
                ch = text[j]
                if ch == "\\":
                    j += 2
                    continue
                if ch == "[":
                    cls = True
                elif ch == "]":
                    cls = False
                elif ch == "/" and not cls:
                    break
                j += 1
            i, prev = j + 1, "re"
        elif c.isalnum() or c in "_$":
            j = i
            while j < n and (text[j].isalnum() or text[j] in "_$"):
                j += 1
            i, prev = j, text[i:j]
        else:
            i, prev = i + 1, c


def check_apostrophes_js(path, text):
    for off, val in js_strings(text):
        for m in APOS.finditer(val):
            err(path, "line %d: straight apostrophe in a string (write \u2019): %s" % (line_of(text, off), val[max(0, m.start() - 30):m.end() + 30]))


def check_js(path, text):
    for m in re.finditer(r"console\.log\s*\(", text):
        err(path, "line %d: console.log" % line_of(text, m.start()))


def walk(base):
    for dp, dn, fn in os.walk(base):
        for f in fn:
            yield os.path.join(dp, f)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--section")
    a = ap.parse_args()
    inc = os.path.join(ROOT, "_includes", "corelocker")
    assets = os.path.join(ROOT, "assets", "corelocker")
    files = []
    if a.section:
        sid = a.section
        if sid not in IDS:
            sys.exit("unknown section " + sid)
        files.append(os.path.join(inc, sid + ".html"))
        files.append(os.path.join(assets, "css", sid + ".css"))
        for d in ("js", "data", "img"):
            base = os.path.join(assets, d)
            if os.path.isdir(base):
                for f in sorted(os.listdir(base)):
                    if f == sid + ".js" or f.startswith(sid + "-"):
                        files.append(os.path.join(base, f))
    else:
        files.append(os.path.join(ROOT, "SP24CoreLocker.html"))
        files += sorted(os.path.join(inc, f) for f in os.listdir(inc))
        files += sorted(walk(assets))
        files.append(os.path.join(ROOT, "_corelocker", "tools", "src", "core.js"))
    for p in files:
        if not os.path.exists(p):
            err(p, "missing")
            continue
        name = os.path.basename(p)
        if p.startswith(assets) and (name.startswith("_") or name.startswith(".")):
            if name == ".DS_Store":
                warn(p, "Finder metadata file (not published by Jekyll); delete it")
            else:
                err(p, "asset names must not start with _ or . (Jekyll will not publish it)")
            continue
        ext = os.path.splitext(p)[1].lower()
        if ext not in TEXT_EXT or "/vendor/" in p:
            continue
        text = read(p)
        check_dashes(p, text)
        check_doi(p, text)
        if p.startswith(inc) or ext == ".js" or p.endswith("SP24CoreLocker.html"):
            check_banned(p, re.sub(r"<!--tex-->.*?<!--/tex-->", "", text, flags=re.S))
        if p.endswith("SP24CoreLocker.html"):
            check_liquid(p, text, shell=True)
        elif p.startswith(inc):
            check_liquid(p, text)
            sid = os.path.splitext(name)[0]
            if sid in IDS:
                check_include(p, text, sid)
        if ext in (".js", ".mjs"):
            check_js(p, text)
            if name != "core.js" or "/src/" in p:
                check_apostrophes_js(p, text)
        if ext == ".html" and (p.startswith(inc) or p.endswith("SP24CoreLocker.html")):
            check_apostrophes_html(p, text)
        if ext == ".css" and os.path.basename(os.path.dirname(p)) == "css":
            sid = os.path.splitext(name)[0]
            if sid in IDS:
                check_section_css(p, text, sid)
    for w in warnings:
        print("warning:", w)
    for e in errors:
        print("ERROR:", e)
    print("lint: %d error(s), %d warning(s) in %d file(s)%s" % (len(errors), len(warnings), len(files), " [section %s]" % a.section if a.section else ""))
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
