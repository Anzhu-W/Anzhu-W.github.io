#!/usr/bin/env python3
"""Browser tests for window.CL and the chrome (run against a dev server).

    python3 _corelocker/tools/core-browser.py --port 8801 [--out "$WORK/build/T0/core-browser"]

Exercises the binding API of DESIGN.md 5.5 in Chrome on the assembled page: utilities, events, ticker,
progress, tween (normal and reduced), demo, seg, switch, range, tip, announce, el, svg, drawKey, f16,
fetchJSON, load, lattice timing, lock and chip, the motion toggle and its persistence, the menu sheet
focus trap, the skip links and the tone tracking. Prints one line per check; exits 1 on any failure.
"""
import argparse
import os
import sys

from playwright.sync_api import sync_playwright

FIXTURE = r"""() => {
  const host = document.createElement('section');
  host.id = 'zz-test'; host.className = 'cl-section'; host.setAttribute('data-tone', 'porcelain');
  host.innerHTML = `<div class="wrap">
    <div class="seg" role="radiogroup" aria-label="Test"><button type="button" role="radio" data-value="a" aria-checked="true">A</button><button type="button" role="radio" data-value="b">B</button><button type="button" role="radio" data-value="c">C</button></div>
    <button class="switch" type="button" role="switch" aria-checked="false">No training data</button>
    <input class="range" type="range" min="0" max="9" step="1" value="3" data-role="key" aria-label="Ratio">
    <p>Receipt <button class="rcpt" data-src="t1 p11">Table 1 · p.11</button></p>
    <div id="zz-demo" style="height:300px">demo</div>
    <div class="track" id="zz-track" style="--track: 300vh"><div class="track__stage">stage</div></div>
  </div>`;
  document.getElementById('main').appendChild(host);
  CL.autowire(host);
  CL.layoutChanged();
  return true;
}"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, required=True)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--out")
    a = ap.parse_args()
    url = "http://%s:%d/SP24CoreLocker.html" % (a.host, a.port)
    fails = []

    def ok(cond, msg):
        print(("ok    " if cond else "FAIL  ") + msg)
        if not cond:
            fails.append(msg)

    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome")
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.on("response", lambda r: errs.append("HTTP %d %s" % (r.status, r.url)) if r.status >= 400 and not r.url.endswith("/nope.js") else None)
        pg.goto(url, wait_until="load")
        pg.evaluate("document.fonts.ready.then(() => 1)")
        pg.wait_for_timeout(300)

        ok(pg.evaluate("document.documentElement.classList.contains('js') && !document.documentElement.classList.contains('no-js')"), "html.js set, no-js removed")
        ok(pg.evaluate("typeof CL === 'object' && typeof CL_DATA === 'object' && CL_DATA.table1.original['CIFAR-10'][1] === 94.71"), "CL and CL_DATA present")
        # utilities
        ok(pg.evaluate("CL.clamp(2) === 1 && CL.clamp(-1) === 0 && CL.lerp(0, 10, .25) === 2.5 && CL.invlerp(.3, .48, .39) > .499 && CL.smoothstep(0, 1, .5) === .5"), "clamp, lerp, invlerp, smoothstep")
        ok(pg.evaluate("CL.$('#main') === document.getElementById('main') && Array.isArray(CL.$$('.cl-section')) && CL.$$('.cl-section').length === 17"), "$ and $$ (17 sections)")
        ok(pg.evaluate("Math.abs(CL.damp(0, 1, 100, .1) - .5) < 1e-9 && CL.damp(0, 1, 0, .1) === 1"), "damp")
        ok(pg.evaluate("['linear','out','inOut','snap','lift','out3','inOut3','out5'].every(k => Math.abs(CL.ease[k](1) - 1) < 1e-9 && Math.abs(CL.ease[k](0)) < 1e-9) && typeof CL.ease.bezier(.1,.2,.3,.4) === 'function'"), "ease functions")
        ok(pg.evaluate("(() => { const r = CL.rng(1); return [r(), r(), r()].join() === '0.6270739405881613,0.002735721180215478,0.5274470399599522'; })()"), "rng(1) vector")
        ok(pg.evaluate("Number.isFinite(CL.gauss(CL.rng(3))) && CL.shuffle([1,2,3,4], CL.rng(54)).length === 4"), "gauss, shuffle")
        ok(pg.evaluate("CL.fmt.pct(94.7) === '94.7%' && CL.fmt.num(13824) === '13,824' && CL.fmt.ratio(.0049) === '0.0049' && CL.fmt.signed(29.52) === '+29.52' && CL.fmt.pm(29.52, 9.05) === '+29.52 ± 9.05'"), "fmt")
        ok(pg.evaluate("CL.dur.unlock === 1400 && CL.dur.fade === 300 && CL.params instanceof URLSearchParams && typeof CL.debug === 'boolean'"), "dur, params, debug")
        ok(pg.evaluate("CL.store.set('t0test', 'x'), CL.store.get('t0test') === 'x' && localStorage.getItem('cl-t0test') === 'x' && CL.store.get('nope', 7) === 7"), "store")
        ok(pg.evaluate("['phone','tablet','desktop','coarse'].every(k => 'matches' in CL.mq[k]) && (CL.quality === 'high' || CL.quality === 'low') && CL.vw === innerWidth && CL.vh === innerHeight && CL.svh > 0"), "mq, quality, vw, vh, svh")
        # events
        ok(pg.evaluate("(() => { let n = 0; const off = CL.on('zz', (d) => { n += d; }); CL.emit('zz', 2); off(); CL.emit('zz', 5); return n === 2; })()"), "on, emit, off")
        # lattice in the browser
        t = pg.evaluate("(() => { const t0 = performance.now(); const L = CL.lattice({ layers: [64,144,144,144,144,144,10], fanout: 24 }); return [performance.now() - t0, L.edgeCount, L.extractableCount]; })()")
        ok(t[1] == 16800 and t[2] == 13824 and t[0] < 15, "lattice hero in browser: %d edges, %d extractable, %.1f ms" % (t[1], t[2], t[0]))
        ok(pg.evaluate("(() => { const L = CL.lattice.preset('hero'); const m = L.mask(.05, 'top'); const t = L.teeth(m, 24); return t.map(v => Math.round(v * 1000) / 1000).join() === CL.lock.teeth.join(); })()"), "DEFAULT_TEETH equals hero teeth in the browser")
        # fixture
        pg.evaluate(FIXTURE)
        pg.wait_for_timeout(200)
        # seg
        r = pg.evaluate("""(() => { const log = []; const s = CL.seg(document.querySelector('#zz-test .seg'), (v) => log.push(v));
            const bs = document.querySelectorAll('#zz-test .seg button'); bs[1].click();
            bs[1].focus(); bs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
            bs[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
            bs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
            s.set('a', true);
            return [log.join(), s.value, bs[0].getAttribute('aria-checked'), bs[0].tabIndex, bs[1].tabIndex, document.activeElement === bs[2]]; })()""")
        ok(r[0] == "b,c,a,c" and r[1] == "a" and r[2] == "true" and r[3] == 0 and r[4] == -1, "seg: click, arrows wrap, End, set silent " + str(r))
        r = pg.evaluate("""(() => { const log = []; const btn = document.querySelector('#zz-test .switch'); const sw = CL.switch(btn, (on) => log.push(on));
            btn.click(); sw.set(false); sw.set(true, true); return [log.join(), sw.on, btn.getAttribute('aria-checked')]; })()""")
        ok(r == ["true,false", True, "true"], "switch " + str(r))
        r = pg.evaluate("""(() => { const log = []; const inp = document.querySelector('#zz-test input.range');
            const rg = CL.range(inp, (v) => log.push(v), { valuetext: (v) => 'ratio ' + v }); rg.set(9);
            return [log.join(), inp.style.getPropertyValue('--v'), inp.getAttribute('aria-valuetext'), rg.value]; })()""")
        ok(r[0] == "9" and r[1] == "100.000%" and r[2] == "ratio 9" and r[3] == 9, "range " + str(r))
        # el, svg, drawKey, f16
        ok(pg.evaluate("(() => { const e = CL.el('div', { class: 'a b', text: 'hi', style: { color: 'red', '--x': '1' }, 'data-k': 'v', 'aria-label': 'L', onClick: () => {} }, [CL.el('span', null, 'x')]); return e.className === 'a b' && e.dataset.k === 'v' && e.getAttribute('aria-label') === 'L' && e.style.getPropertyValue('--x') === '1' && e.lastChild.textContent === 'x'; })()"), "el")
        ok(pg.evaluate("CL.svg('circle', { r: 2 }).namespaceURI === 'http://www.w3.org/2000/svg'"), "svg")
        ok(pg.evaluate("(() => { const d = document.createElement('div'); const s = CL.drawKey(d, CL.lock.teeth, { width: 120, height: 40, title: 'Key' }); const s2 = CL.drawKey(s, [1, .5], { shank: .5 }); return s === s2 && d.firstChild === s && s.getAttribute('viewBox') === '0 0 240 80' && s.getAttribute('fill') === 'currentColor' && !s.querySelector('title') && s.getAttribute('aria-hidden') === 'true'; })()"), "drawKey (append, replace, title, aria)")
        ok(pg.evaluate("(() => { const b = new ArrayBuffer(4); new DataView(b).setUint16(0, 0x3c00, true); new DataView(b).setUint16(2, 0xc000, true); const f = CL.f16(b, 0, 2); return f[0] === 1 && f[1] === -2; })()"), "f16")
        ok(pg.evaluate("CL.fetchJSON('/assets/corelocker/img/rcpt/../../data/paper.js').then(() => false, () => true)"), "fetchJSON rejects on bad JSON")
        ok(pg.evaluate("CL.fetchBin('/assets/corelocker/fonts/archivo-title.woff2').then((b) => b.byteLength > 1000 && CL.fetchBin('/assets/corelocker/fonts/archivo-title.woff2') === CL.fetchBin('/assets/corelocker/fonts/archivo-title.woff2'))"), "fetchBin (memoised)")
        ok(pg.evaluate("CL.load('/assets/corelocker/js/scope.js').then(() => CL.load('/assets/corelocker/js/scope.js')).then(() => document.querySelectorAll('script[src=\"/assets/corelocker/js/scope.js\"]').length === 2)"), "load (once per src)")
        ok(pg.evaluate("CL.load('/assets/corelocker/js/nope.js').then(() => false, () => true)"), "load rejects on 404")
        ok(pg.evaluate("CL.gl.supported() === true || CL.gl.supported() === false"), "gl.supported (cached boolean): %s" % pg.evaluate("CL.gl.supported()"))
        ok(pg.evaluate("CL.perf.probe(() => {}, { frames: 5 }).then((r) => r.ok === true && r.avgMs > 0)"), "perf.probe")
        ok(pg.evaluate("(() => { const c = document.createElement('canvas'); c.style.cssText = 'width:100px;height:50px;display:block'; document.body.appendChild(c); const r = CL.fitCanvas(c, { cap: 2 }); const r2 = CL.fitCanvas(c, { cap: 2 }); c.remove(); return r.w === 100 && r.h === 50 && r.pw === 100 * r.dpr && r.changed && !r2.changed; })()"), "fitCanvas")
        # ticker
        r = pg.evaluate("""new Promise((res) => { let n = 0, dts = []; const h = CL.ticker.add((t, dt) => { n++; dts.push(dt); if (n === 5) { h.stop(); setTimeout(() => res([n, h.awake, Math.max(...dts) <= .05]), 120); } }, { name: 'zz' }); })""")
        ok(r == [5, False, True], "ticker add, stop, dt capped " + str(r))
        r = pg.evaluate("""new Promise((res) => { let n = 0; const el = document.getElementById('zz-demo'); window.scrollTo({ top: 0, behavior: 'instant' });
            const h = CL.ticker.add(() => { n++; }, { el, margin: '0px' }); setTimeout(() => { const a = n; h.remove(); res([a, h.visible]); }, 300); })""")
        ok(r[0] == 0 and r[1] is False, "ticker sleeps while its element is off screen " + str(r))
        ok(pg.evaluate("new Promise((res) => CL.nextFrame((t) => res(typeof t === 'number')))"), "nextFrame")
        # tween
        r = pg.evaluate("""new Promise((res) => { const vs = []; const tw = CL.tween({ from: 0, to: 10, dur: 200, onUpdate: (v) => vs.push(v), onDone: () => vs.push('done') });
            tw.done.then((ok) => res([ok, vs[vs.length - 2], vs[vs.length - 1], vs.length > 3])); })""")
        ok(r == [True, 10, "done", True], "tween runs to the end " + str(r))
        r = pg.evaluate("""(() => { const vs = []; const tw = CL.tween({ dur: 500, onUpdate: (v) => vs.push(v), onDone: () => vs.push('done') }); tw.cancel(); return tw.done.then((ok) => [ok, vs.length]); })()""")
        ok(r == [False, 0], "tween cancel " + str(r))
        r = pg.evaluate("""(() => { const vs = []; const tw = CL.tween({ dur: 5000, onUpdate: (v) => vs.push(v), onDone: () => vs.push('done') }); tw.finish(); return tw.done.then((ok) => [ok, vs.join()]); })()""")
        ok(r == [True, "1,done"], "tween finish " + str(r))
        # progress (sticky) and scroll reversal
        r = pg.evaluate("""new Promise((res) => { const tr = document.getElementById('zz-track'); const seen = [];
            const p = CL.progress(tr, (v, info) => seen.push([v, info.height]), { mode: 'sticky' });
            const top = tr.getBoundingClientRect().top + scrollY, span = tr.offsetHeight - innerHeight;
            setTimeout(() => { window.scrollTo({ top: top + span / 2, behavior: 'instant' });
              setTimeout(() => { const mid = p.value; window.scrollTo({ top: top + span + 50, behavior: 'instant' });
                setTimeout(() => { const end = p.value; window.scrollTo({ top: top + span / 2, behavior: 'instant' });
                  setTimeout(() => { const back = p.value; p.remove(); res([seen.length > 0, Math.round(mid * 1000) / 1000, end, Math.round(back * 1000) / 1000]); }, 150); }, 150); }, 150); }, 50); })""")
        ok(r[0] and r[1] == 0.5 and r[2] == 1 and r[3] == 0.5, "progress sticky: initial call, mid .5, end 1, back .5 " + str(r))
        # demo: plays once when visible, cancelled by touch
        r = pg.evaluate("""new Promise((res) => { const el = document.getElementById('zz-demo'); let runs = 0, cleaned = 0;
            const st = CL.demo(el, (tok) => { runs++; return () => { cleaned++; }; });
            window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 100, behavior: 'instant' });
            setTimeout(() => { el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
              setTimeout(() => res([runs, cleaned, st.touched, st.token.cancelled, el.dataset.touched]), 50); }, 400); })""")
        ok(r == [1, 1, True, True, "1"], "demo: once on sight, touch cancels and cleans up " + str(r))
        # tooltip receipts
        pg.hover("#zz-test button.rcpt")
        pg.wait_for_timeout(500)
        r = pg.evaluate("(() => { const t = document.getElementById('cl-tip'); return [!t.hidden, t.classList.contains('is-on'), t.querySelectorAll('.cl-tip__src').length, !!t.querySelector('img'), document.querySelector('#zz-test button.rcpt').getAttribute('aria-describedby'), document.querySelector('#zz-test button.rcpt').dataset.kind]; })()")
        ok(r == [True, True, 2, True, "cl-tip", "paper"], "receipt tooltip: two sources, crop image, aria-describedby " + str(r))
        if a.out:
            os.makedirs(a.out, exist_ok=True)
            pg.screenshot(path=os.path.join(a.out, "receipt-tip.png"))
        pg.keyboard.press("Escape")
        ok(pg.evaluate("document.getElementById('cl-tip').hidden"), "Escape hides the tooltip")
        ok(pg.evaluate("(() => { CL.tip.show({ x: 200, y: 300 }, 'hello'); const t = document.getElementById('cl-tip'); const ok = t.textContent === 'hello' && !t.hidden; CL.tip.hide(); return ok && t.hidden; })()"), "tip.show at a point, tip.hide")
        r = pg.evaluate("new Promise((res) => { CL.announce('first', { delay: 10 }); CL.announce('Accuracy 10 percent.', { delay: 20 }); setTimeout(() => res(document.getElementById('cl-live').textContent), 200); })")
        ok(r == "Accuracy 10 percent.", "announce (debounced) " + repr(r))
        # lock and chip
        # the earlier steps scroll past the hero, which locks the model: start this check from intact
        r = pg.evaluate("""(() => { CL.lock.set('intact', 'test'); const ev = []; CL.on('lock', (e) => ev.push(e.state + ':' + e.prev + ':' + e.source));
            const chip = document.querySelector('.cl-chip'); const hid0 = chip.hidden; const r0 = CL.chip.rect();
            CL.lock.set('locked', 'test'); CL.lock.set('locked', 'test');
            const vis = !chip.hidden, txt = chip.textContent.trim(), lbl = chip.getAttribute('aria-label'), paths = chip.querySelectorAll('svg path').length;
            CL.lock.set('restored', 'test'); const txt2 = chip.textContent.trim(); CL.chip.flash(); const fl = chip.classList.contains('is-flash');
            CL.lock.set('intact', 'test');
            return [hid0, r0.width > 0, vis, txt, lbl, paths, txt2, fl, chip.hidden, ev.join(' '), document.documentElement.dataset.lock]; })()""")
        ok(r[0] and r[1] and r[2] and r[3] == "KEY OUT · LOCKED" and r[4].startswith("Key out, locked") and r[5] >= 3 and r[6] == "KEY IN · RESTORED" and r[7] and r[8]
           and r[9] == "locked:intact:test restored:locked:test intact:restored:test" and r[10] == "intact", "lock states, chip text, rect while hidden, flash " + str(r))
        # tone tracking and reel
        r = pg.evaluate("""new Promise((res) => { const m = document.getElementById('method'); const ev = []; CL.on('section', (e) => ev.push(e.id));
            window.scrollTo({ top: m.getBoundingClientRect().top + scrollY + 400, behavior: 'instant' });
            setTimeout(() => res([document.documentElement.dataset.tone, ev[ev.length - 1], document.querySelector('.reel__item[data-chapter="4"] a').getAttribute('aria-current'),
              document.querySelector('.reel__item[data-chapter="3"]').dataset.state]), 300); })""")
        ok(r == ["porcelain", "method", "step", "past"], "tone tracking, section event, reel current and past " + str(r))
        if a.out:
            pg.keyboard.press("Tab")
            pg.screenshot(path=os.path.join(a.out, "focus-porcelain.png"), clip={"x": 0, "y": 0, "width": 1440, "height": 120})
        # motion toggle and persistence
        r = pg.evaluate("""(() => { const b = document.querySelector('.cl-nav__motion'); const ev = []; CL.onReduced((v) => ev.push(v));
            b.click(); return [document.documentElement.classList.contains('is-reduced'), CL.reduced, CL.dur.unlock, CL.dur.fade, localStorage.getItem('cl-motion'), b.getAttribute('aria-pressed'), b.getAttribute('aria-label'), ev.join()]; })()""")
        # review QA-16: a constant name ("Motion"); aria-pressed carries the state
        ok(r == [True, True, 0, 200, "off", "false", "Motion", "true"], "motion toggle off " + str(r))
        pg.reload(wait_until="load")
        r = pg.evaluate("[document.documentElement.classList.contains('is-reduced'), CL.reduced, document.querySelector('.cl-nav__motion').getAttribute('aria-pressed')]")
        ok(r == [True, True, "false"], "motion off persists across reload " + str(r))
        r = pg.evaluate("(() => { CL.tween({ dur: 900, onUpdate: (v, k) => { window.__k = k; } }); return new Promise((res) => setTimeout(() => res(window.__k), 30)); })()")
        ok(r == 1, "tween is instant under reduced motion")
        pg.click(".cl-nav__motion")
        r = pg.evaluate("[document.documentElement.classList.contains('is-reduced'), localStorage.getItem('cl-motion')]")
        ok(r == [False, "on"], "motion toggle back on " + str(r))
        ctx.close()

        # OS reduced motion and the stored "on" override
        ctx = b.new_context(viewport={"width": 1280, "height": 800}, reduced_motion="reduce")
        pg = ctx.new_page()
        pg.goto(url, wait_until="load")
        ok(pg.evaluate("document.documentElement.classList.contains('is-reduced') && CL.reduced"), "OS reduced motion sets html.is-reduced")
        pg.click(".cl-nav__motion")
        pg.reload(wait_until="load")
        ok(pg.evaluate("!document.documentElement.classList.contains('is-reduced') && !CL.reduced"), "explicit Motion on overrides the OS setting and persists")
        pg.goto(url + "?motion=off", wait_until="load")
        ok(pg.evaluate("CL.reduced"), "?motion=off forces reduced")
        ctx.close()

        # menu sheet at tablet width: focus trap, Escape, focus return
        ctx = b.new_context(viewport={"width": 768, "height": 1024}, has_touch=True)
        pg = ctx.new_page()
        pg.goto(url, wait_until="load")
        pg.click(".cl-menu-btn")
        pg.wait_for_timeout(350)
        r = pg.evaluate("[!document.getElementById('cl-sheet').hidden, document.activeElement.className, document.getElementById('main').hasAttribute('inert'), document.querySelector('.cl-menu-btn').getAttribute('aria-expanded')]")
        ok(r[0] and "cl-sheet__close" in r[1] and r[2] and r[3] == "true", "sheet opens, focus on close, page inert " + str(r))
        if a.out:
            pg.screenshot(path=os.path.join(a.out, "sheet-768.png"))
        names = []
        for _ in range(14):
            pg.keyboard.press("Tab")
            names.append(pg.evaluate("document.activeElement.closest('#cl-sheet') ? 'in' : 'OUT:' + document.activeElement.className"))
        ok(all(n == "in" for n in names), "Tab stays inside the sheet")
        pg.keyboard.press("Shift+Tab")
        ok(pg.evaluate("!!document.activeElement.closest('#cl-sheet')"), "Shift+Tab stays inside the sheet")
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(350)
        r = pg.evaluate("[document.getElementById('cl-sheet').hidden, document.activeElement.className, document.getElementById('main').hasAttribute('inert')]")
        ok(r[0] and "cl-menu-btn" in r[1] and not r[2], "Escape closes and returns focus to the menu button " + str(r))
        pg.click(".cl-menu-btn")
        pg.wait_for_timeout(300)
        pg.click('#cl-sheet a[href="#forget"]')
        pg.wait_for_function("Math.abs(document.getElementById('forget').getBoundingClientRect().top - 72) < 4", timeout=8000)
        r = pg.evaluate("[document.getElementById('cl-sheet').hidden, Math.round(document.getElementById('forget').getBoundingClientRect().top), document.activeElement.id]")
        ok(r[0] and 0 <= r[1] <= 120 and r[2] == "forget", "sheet chapter link closes the sheet and goes to the chapter " + str(r))
        ctx.close()

        # skip links and tab order at desktop
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        pg = ctx.new_page()
        pg.goto(url, wait_until="load")
        order = []
        for _ in range(14):
            pg.keyboard.press("Tab")
            order.append(pg.evaluate("(() => { const e = document.activeElement; return (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 25); })()"))
        print("      tab order:", " | ".join(order))
        ok(order[0] == "Skip to the paper in brie" and order[1] == "Skip to the citation" and "I · Trained" in order[2] and "Paper" in order[9], "Tab order: skip links, reel, tools")
        if a.out:
            pg.keyboard.press("Shift+Tab")
            pg.screenshot(path=os.path.join(a.out, "focus-dark.png"), clip={"x": 0, "y": 0, "width": 1440, "height": 120})
        pg.goto(url, wait_until="load")
        pg.keyboard.press("Tab")
        if a.out:
            pg.screenshot(path=os.path.join(a.out, "skip-link.png"), clip={"x": 0, "y": 0, "width": 600, "height": 80})
        pg.keyboard.press("Enter")
        pg.wait_for_timeout(1200)
        r = pg.evaluate("[location.hash, Math.round(document.getElementById('brief').getBoundingClientRect().top)]")
        ok(r[0] == "#brief" and 0 <= r[1] <= 120, "skip link goes to #brief " + str(r))
        ctx.close()
        b.close()
    errs = [e for e in errs if "404" not in e or "HTTP" in e]
    ok(not errs, "no console errors, page errors or failed requests (the deliberate nope.js 404 aside) " + str(errs[:3]))
    print("%d failure(s)" % len(fails) if fails else "all browser checks passed")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
