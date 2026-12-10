/* CoreLocker chrome: nav tone and reel, the key chip, the motion toggle, the menu sheet (T0). */
(function () {
  "use strict";
  var CL = window.CL, d = document, html = d.documentElement;
  if (!CL) return;
  var $ = CL.$, $$ = CL.$$;

  try {
    var nav = d.getElementById("cl-nav"), main = d.getElementById("main"), foot = $(".cl-foot");
    var chip = $(".cl-chip"), sheet = d.getElementById("cl-sheet"), menuBtn = $(".cl-menu-btn");
    var bar = $(".cl-nav__progress > i"), reelItems = $$(".reel__item"), sheetItems = $$(".cl-sheet__list li");
    var NAV_Y = 28, CHAP_Y = 120;

    /* ---------- the key chip ---------- */
    var CHIP = {
      /* review QA-16: the accessible name contains the visible text */
      locked: ["KEY OUT · LOCKED", "Key out, locked. Go to the finale to put the key back."],
      restored: ["KEY IN · RESTORED", "Key in, restored."]
    };
    function drawChip() { if (chip) CL.drawKey($(".cl-chip__key", chip), CL.lock.teeth, { width: 48, height: 16 }); }
    function chipState() {
      if (!chip) return;
      var s = CL.lock.state, t = CHIP[s], was = chip.hidden;
      chip.setAttribute("data-state", s);
      if (t) {
        $(".cl-chip__text", chip).textContent = t[0];
        chip.setAttribute("aria-label", t[1]);
      }
      var hide = s === "intact";
      if (hide === was) return;
      /* review DESK-20: the other tools slide to their new places (FLIP, 240 ms) instead of jumping when the chip
         appears or leaves; the chip itself plays its entrance */
      var items = chip.parentNode ? $$(":scope > *", chip.parentNode).filter(function (el) { return el !== chip && el.offsetParent; }) : [];
      var before = items.map(function (el) { return el.getBoundingClientRect().left; });
      chip.hidden = hide;
      if (!hide) { chip.classList.remove("is-in"); void chip.offsetWidth; chip.classList.add("is-in"); }
      if (CL.reduced || !items.length || !items[0].animate) return;
      items.forEach(function (el, i) {
        var dx = before[i] - el.getBoundingClientRect().left;
        if (Math.abs(dx) > .5) el.animate([{ transform: "translateX(" + dx.toFixed(1) + "px)" }, { transform: "none" }], { duration: CL.dur.ui, easing: "cubic-bezier(.16, 1, .3, 1)" });
      });
    }
    var flashT = 0;
    CL.chip = {
      el: chip,
      rect: function () {
        if (!chip) return null;
        var hid = chip.hidden;
        if (hid) chip.hidden = false;
        var r = chip.getBoundingClientRect();
        if (hid) chip.hidden = true;
        return r;
      },
      flash: function () {
        if (!chip) return;
        chip.classList.remove("is-flash");
        void chip.offsetWidth;
        chip.classList.add("is-flash");
        clearTimeout(flashT);
        flashT = setTimeout(function () { chip.classList.remove("is-flash"); }, 650);
      }
    };
    drawChip();
    chipState();
    CL.on("lock", function (e) { if (e.source === "teeth" || e.state === e.prev) drawChip(); chipState(); });
    if (chip) chip.addEventListener("click", function () { goTo("finale"); });

    /* ---------- review X-2: the heaviest sections below the fold load their scripts on approach ----------
       bench, forget, results, tiers and finale are not in the head: CL.load fetches each one when its section comes
       within 150% of the viewport, or at start when the address (or a nav jump) targets that section or a later one.
       Each script wires itself with CL.once, so it starts the same way whenever it runs. */
    var LAZY = ["bench", "forget", "results", "tiers", "finale"];
    function loadSection(id) {
      CL.load("/assets/corelocker/js/" + id + ".js").catch(function (x) { CL.report("load " + id, x); });
    }
    function loadUpTo(t) {
      LAZY.forEach(function (id) {
        var el = d.getElementById(id);
        if (el && t && (el === t || (el.compareDocumentPosition(t) & 20))) loadSection(id);
      });
    }
    (function () {
      var id = (location.hash || "").slice(1), t = null;
      try { t = id ? d.getElementById(decodeURIComponent(id)) : null; } catch (x) { t = null; }
      loadUpTo(t);
      LAZY.forEach(function (sid) {
        var el = d.getElementById(sid);
        if (el) CL.once(el, function () { loadSection(sid); }, { margin: "150% 0px" });
      });
    })();

    function goTo(id) {
      var t = d.getElementById(id);
      if (!t) return;
      loadUpTo(t);
      t.scrollIntoView({ behavior: CL.reduced ? "auto" : "smooth", block: "start" });
      if (!t.hasAttribute("tabindex")) t.setAttribute("tabindex", "-1");
      t.focus({ preventScroll: true });
      settle(t);
    }

    /* integration: sections above the target initialise lazily and can grow while a smooth anchor scroll is under
       way, so the landing fell short (by 108 px for #forget on desktop). When the scroll ends, check the target and
       finish the trip; give up after three tries, at the end of the page, or as soon as the reader scrolls. */
    var settleTok = null;
    function settle(t) {
      var tok = settleTok = { n: 0, off: false };
      var stop = function () { tok.off = true; };
      ["wheel", "touchstart", "keydown"].forEach(function (ev) { window.addEventListener(ev, stop, { once: true, passive: true }); });
      (function wait() {
        var done = false, to = 0;
        var fin = function () {
          if (done) return;
          done = true; window.removeEventListener("scrollend", fin); clearTimeout(to);
          setTimeout(function () {
            if (tok.off || tok !== settleTok) return;
            var want = (parseFloat(getComputedStyle(html).scrollPaddingTop) || 0) + (parseFloat(getComputedStyle(t).scrollMarginTop) || 0);
            var top = t.getBoundingClientRect().top, atEnd = (window.scrollY || 0) + window.innerHeight >= html.scrollHeight - 2;
            if (Math.abs(top - want) <= 4 || (atEnd && top > want) || ++tok.n > 3) return;
            t.scrollIntoView({ behavior: CL.reduced ? "auto" : "smooth", block: "start" });
            wait();
          }, 80);
        };
        window.addEventListener("scrollend", fin);
        to = setTimeout(fin, 2000);
      })();
    }
    /* review QA-13: a page opened on a #hash lands short once the sections above it grow on lazy init: settle on
       the target after the fonts and the first layout tick, and once more about 600 ms later */
    (function () {
      var id = (location.hash || "").slice(1), t = id && d.getElementById(id);
      if (!t || !t.closest || !t.closest("main") || id === "hero" || id === "main") return;
      var moved = false, mark = function () { moved = true; };
      ["wheel", "touchstart", "keydown"].forEach(function (ev) { window.addEventListener(ev, mark, { once: true, passive: true }); });
      var go = function () {
        if (moved) return;
        var want = (parseFloat(getComputedStyle(html).scrollPaddingTop) || 0) + (parseFloat(getComputedStyle(t).scrollMarginTop) || 0);
        if (Math.abs(t.getBoundingClientRect().top - want) > 4) t.scrollIntoView({ behavior: "auto", block: "start" });
        settle(t);
        CL.layoutChanged();  /* re-measure the sections so the reel and the nav tone match where the page landed */
      };
      var fontsReady = d.fonts && d.fonts.ready ? d.fonts.ready : Promise.resolve();
      fontsReady.then(function () {
        var off = CL.on("layout", function () { off(); setTimeout(go, 0); setTimeout(go, 600); });
        CL.layoutChanged();
      });
    })();
    d.addEventListener("click", function (e) {
      var a = !e.defaultPrevented && e.target.closest && e.target.closest('a[href^="#"]');
      var t = a && a.getAttribute("href").length > 1 && d.getElementById(a.getAttribute("href").slice(1));
      if (t) { loadUpTo(t); settle(t); }
    });

    /* ---------- the motion toggle ---------- */
    var toggles = $$(".cl-motion");
    /* review QA-16: a constant name ("Motion") with aria-pressed carrying the state */
    function paintMotion() {
      var on = !CL.reduced, label = on ? "Motion on" : "Motion off";
      toggles.forEach(function (b) {
        b.setAttribute("aria-pressed", on ? "true" : "false");
        b.setAttribute("aria-label", "Motion");
        var tx = $(".cl-motion__text", b);
        if (tx) tx.textContent = label;
      });
    }
    toggles.forEach(function (b) { b.addEventListener("click", function () { CL.setMotion(CL.reduced); }); });
    CL.onReduced(paintMotion);
    paintMotion();

    /* ---------- sections: tone under the nav, the chapter reel, page progress ---------- */
    var secs = [], zones = [], chapters = {}, heroG = null, docH = 0, curId = null, curChapter = -2, curTone = null;
    function measure() {
      var sy = window.scrollY || window.pageYOffset || 0;
      secs = $$("main > .cl-section").concat(foot ? [foot] : []).map(function (el) {
        var r = el.getBoundingClientRect();
        return {
          el: el, id: el.id || "", top: r.top + sy, bottom: r.bottom + sy, tone: el.getAttribute("data-tone") || "vault",
          chapter: el.hasAttribute("data-chapter") ? +el.getAttribute("data-chapter") : 7
        };
      });
      /* nav tone overrides: the first half of a tone bridge keeps the previous tone; any element with
         data-nav-tone="..." sets the nav tone while it sits under the nav */
      zones = $$("main .tone-bridge[data-from]").map(function (el) {
        var r = el.getBoundingClientRect();
        return { top: r.top + sy, bottom: r.top + sy + r.height / 2, tone: el.getAttribute("data-from") };
      }).concat($$("main [data-nav-tone]").map(function (el) {
        var r = el.getBoundingClientRect();
        return { top: r.top + sy, bottom: r.bottom + sy, tone: el.getAttribute("data-nav-tone") };
      }));
      chapters = {};
      secs.forEach(function (s) {
        var c = chapters[s.chapter] || (chapters[s.chapter] = { top: s.top, bottom: s.bottom });
        c.top = Math.min(c.top, s.top); c.bottom = Math.max(c.bottom, s.bottom);
      });
      var hero = d.getElementById("hero");
      if (hero) {
        var tr = $(".track", hero) || hero, hr = tr.getBoundingClientRect();
        heroG = { top: hr.top + sy, height: hr.height, track: tr !== hero };
      } else heroG = null;
      docH = Math.max(d.documentElement.scrollHeight, d.body.scrollHeight);
      update();
    }
    function update() {
      var sy = window.pageYOffset || CL.scrollY, y = sy + NAV_Y, i, s = null, vh = CL.vh;
      for (i = 0; i < secs.length; i++) if (y >= secs[i].top && y < secs[i].bottom) { s = secs[i]; break; }
      if (!s && secs.length) { i = y < secs[0].top ? 0 : secs.length - 1; s = secs[i]; }
      if (s) {
        var tone = s.tone;
        for (var z = 0; z < zones.length; z++) if (y >= zones[z].top && y < zones[z].bottom) { tone = zones[z].tone; break; }
        if (tone !== curTone) { curTone = tone; html.setAttribute("data-tone", tone); }
        if (s.id !== curId) { curId = s.id; CL.emit("section", { id: s.id, chapter: s.chapter, tone: s.tone }); }
      }
      /* the chapter is read lower than the tone, just under the scroll padding (nav + 16 px), so a jump to a section
         (which lands its top there) lights that section's chapter, not the one above it (review QA-13) */
      var y2 = sy + CHAP_Y, s2 = null;
      for (i = 0; i < secs.length; i++) if (y2 >= secs[i].top && y2 < secs[i].bottom) { s2 = secs[i]; break; }
      var ch = s2 ? s2.chapter : s ? s.chapter : 0;
      var c = chapters[ch], frac = c ? CL.clamp((y2 - c.top) / Math.max(1, c.bottom - c.top)) : 0;
      if (ch !== curChapter) {
        curChapter = ch;
        reelItems.concat(sheetItems).forEach(function (li) {
          var n = +li.getAttribute("data-chapter"), st = ch >= 1 ? (n < ch ? "past" : n === ch ? "current" : "future") : "future";
          li.setAttribute("data-state", st);
          li.classList.toggle("is-current", st === "current");
          var a = $("a", li);
          if (st === "current") a.setAttribute("aria-current", "step"); else a.removeAttribute("aria-current");
          if (li.classList.contains("reel__item")) li.style.setProperty("--fill", st === "past" ? "1" : "0");
        });
      }
      if (ch >= 1 && reelItems[ch - 1]) reelItems[ch - 1].style.setProperty("--fill", frac.toFixed(4));
      if (bar) bar.style.transform = "scaleX(" + CL.clamp(sy / Math.max(1, docH - vh)).toFixed(4) + ")";
      /* hero: the nav stays clear until the hero track is 90% through; the wordmark waits for the title to leave */
      var hp = 1;
      if (heroG) hp = CL.clamp(heroG.track ? (sy - heroG.top) / Math.max(1, heroG.height - vh) : (sy - heroG.top) / Math.max(1, heroG.height));
      html.classList.toggle("cl-nav-solid", !heroG || hp >= .9);
      html.classList.toggle("cl-mark-on", !heroG || hp >= .25);
    }
    measure();
    CL.on("layout", measure);
    /* a section can change height without main changing (scroll anchoring keeps the reader's place while a section
       above grows on lazy init): re-measure when any section resizes */
    if (window.ResizeObserver) {
      var roT = 0, ro = new ResizeObserver(function () { clearTimeout(roT); roT = setTimeout(measure, 100); });
      $$("main > .cl-section").forEach(function (el) { ro.observe(el); });
    }
    if (main) CL.progress(main, update, { mode: "pass", margin: 1000 });
    CL.onResize(update, { height: true });

    /* ---------- the menu sheet ---------- */
    var lastFocus = null, closeT = 0;
    function focusables() { return $$('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])', sheet).filter(function (e) { return e.offsetParent !== null; }); }
    function setInert(on) {
      [main, foot, $(".cl-nav__bar", nav)].concat($$(".cl-skip")).forEach(function (el) {
        if (!el) return;
        if (on) el.setAttribute("inert", ""); else el.removeAttribute("inert");
      });
    }
    function openSheet() {
      if (!sheet || !sheet.hidden) return;
      clearTimeout(closeT);
      lastFocus = d.activeElement;
      sheet.hidden = false;
      menuBtn.setAttribute("aria-expanded", "true");
      html.classList.add("cl-sheet-open");
      setInert(true);
      void sheet.offsetWidth;
      sheet.classList.add("is-open");
      var f = $(".cl-sheet__close", sheet);
      if (f) f.focus();
    }
    function closeSheet(restore) {
      if (!sheet || sheet.hidden) return;
      sheet.classList.remove("is-open");
      menuBtn.setAttribute("aria-expanded", "false");
      html.classList.remove("cl-sheet-open");
      setInert(false);
      clearTimeout(closeT);
      closeT = setTimeout(function () { sheet.hidden = true; }, CL.dur.ui);
      if (restore !== false && (lastFocus || menuBtn)) (menuBtn.offsetParent ? menuBtn : lastFocus || menuBtn).focus();
    }
    if (sheet && menuBtn) {
      menuBtn.addEventListener("click", openSheet);
      $(".cl-sheet__close", sheet).addEventListener("click", function () { closeSheet(); });
      sheet.addEventListener("keydown", function (e) {
        if (e.key === "Escape") { e.preventDefault(); closeSheet(); return; }
        if (e.key !== "Tab") return;
        var f = focusables();
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && d.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && d.activeElement === last) { e.preventDefault(); first.focus(); }
      });
      sheet.addEventListener("click", function (e) {
        var a = e.target.closest && e.target.closest("a[href]");
        if (!a) return;
        var href = a.getAttribute("href");
        closeSheet(false);
        if (href.charAt(0) === "#") { e.preventDefault(); goTo(href.slice(1)); }
      });
      CL.mq.desktop.addEventListener && CL.mq.desktop.addEventListener("change", function (m) { if (m.matches) closeSheet(false); });
    }

    /* ---------- print: open every numbers table ---------- */
    window.addEventListener("beforeprint", function () {
      $$("details").forEach(function (el) { if (!el.open) { el.open = true; el.setAttribute("data-cl-print", ""); } });
    });
    window.addEventListener("afterprint", function () {
      $$("details[data-cl-print]").forEach(function (el) { el.open = false; el.removeAttribute("data-cl-print"); });
    });
  } catch (err) {
    CL.report("chrome", err);
  }
})();
