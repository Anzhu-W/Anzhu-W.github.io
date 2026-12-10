/* #attacks: now try to pick the lock (DESIGN.md 4.14, ticket T6).
   The console replays Tables 2 and 3 (p.12): the bars are the paper's mean ± std, the start is the protected
   average, the original is Table 1. The lock in the drawing never opens for the attacker; only the key turns it. */
(function () {
  "use strict";
  var CL = window.CL, root = document.getElementById("attacks");
  if (!CL || !root) return;
  var hooks = {};
  try {
    var D = window.CL_DATA, M = Math, doc = document;
    if (!D || !D.table2 || !D.table3 || !D.table1) throw new Error("attacks: CL_DATA missing");
    var fig = CL.$(".attacks__console", root), body = CL.$(".attacks__body", root);
    var rows = CL.$$(".attacks__g", root), ro = CL.$(".attacks__ro", root);
    var runBtn = CL.$(".attacks__run", root), insBtn = CL.$(".attacks__insert", root), insTxt = CL.$(".attacks__insert-t", root);
    var stateTxt = CL.$(".attacks__state", root), stateK = CL.$(".attacks__cyl-st", root), title = doc.getElementById("attacks-cyl-t");
    var svg = CL.$(".attacks__svg", root);
    function setState(open) {
      stateTxt.textContent = open ? "open" : "locked";
      if (stateK) stateK.textContent = open ? "Open" : "Locked";
    }
    /* the SVG labels keep 12 px on screen whatever the drawing's scale (DESIGN.md type floor) */
    function fitLabels() {
      var m = svg && svg.getScreenCTM && svg.getScreenCTM(), a = m ? M.abs(m.a) : 0;
      if (a > .05) svg.style.setProperty("--attacks-fs", (12 / a).toFixed(2) + "px");
    }
    var glyph = CL.$(".attacks__glyph", root), keySvg = CL.$(".attacks__key", root), rod = CL.$(".attacks__rod", root);
    var MODELS = D.models;

    /* the drawing: the key lifts pin i by exactly NEED[i] drawing units to the shear line (rekey() below recomputes
       NEED and the pin lengths from the key glyph; these are the authored no-JS values) */
    var NEED = [29.43, 24.44, 21.99, 20.19, 18.84];
    var stacks = CL.$$(".attacks__stack", root).map(function (g) {
      var spr = CL.$(".attacks__spr", g), m = /translate\(([\d.]+) ([\d.]+)\) scale\(1 ([\d.]+)\)/.exec(spr.getAttribute("transform") || "");
      return { spr: spr, drv: CL.$(".attacks__drv", g), kp: CL.$(".attacks__kp", g), cx: m ? +m[1] : 0, y0: m ? +m[2] : 50, len: m ? +m[3] : 60 };
    });
    var lift = [0, 0, 0, 0, 0];
    /* integration and review X-1: the pins are cut for the key actually drawn (CL.lock.teeth through CL.drawKey, the
       DESK-2 glyph). The key sits flipped in the keyway at 1.46× (key unit u, v -> drawing x = kx + 1.46u,
       y = ky - 1.46v); its bitting edge is at v = 43 + h(u), h the profile of svg.clCuts. Each key pin's tip
       (17 wide, 7.48 flat, 4.76 by 6 chamfers) rests on that edge with the key in, and its top then meets the shear
       line at y 140; with no key the tips hang at y 232. The key's place in the keyway (kx up to the keyway's end,
       ky raised as little as possible) is chosen so every pin is lifted at least 4 units. */
    var keyG = CL.$(".attacks__keyg", root), KS = 1.46, REST = 232, MIN_LIFT = 4;
    function rekey() {
      var cuts = keySvg.clCuts, info = keySvg.clBlade;
      if (!cuts || !cuts.length || !info) return;
      var hgt = function (u) {
        if (u < info.b0 || u > info.b1) return 0;
        for (var k = 0, b = 0; k < cuts.length; k++) b = M.max(b, cuts[k].depth - M.max(0, M.abs(u - cuts[k].c) - cuts[k].hb));
        return M.min(26, b);
      };
      var xs = stacks.map(function (s) { return +s.drv.getAttribute("x") + 8.5; });
      var tipsAt = function (kx) {
        return xs.map(function (x) {
          for (var dx = -8.5, tip = Infinity; dx <= 8.5; dx += .5) {
            tip = M.min(tip, 307 - KS * (43 + hgt((x + dx - kx) / KS)) + 6 * M.max(0, M.abs(dx) - 3.74) / 4.76);
          }
          return tip;
        });
      };
      var best = null, kxMax = 342 - KS * info.tip;
      for (var kx = -6; kx <= kxMax + 1e-9; kx += .5) {
        var t = tipsAt(kx), rise = M.max(0, M.max.apply(null, t) + MIN_LIFT - REST);
        if (!best || rise < best.rise - 1e-6 || (M.abs(rise - best.rise) < 1e-6 && M.abs(kx - 3) < M.abs(best.kx - 3))) best = { kx: kx, rise: rise, t: t };
      }
      if (!best) return;
      if (keyG) keyG.setAttribute("transform", "translate(" + best.kx + " " + (307 - best.rise).toFixed(2) + ") scale(1 -1)");
      for (var i = 0; i < stacks.length; i++) {
        var s = stacks[i], need = REST - (best.t[i] - best.rise), top = 140 + need, x = s.drv.getAttribute("x");
        NEED[i] = need;
        s.drv.setAttribute("y", (top - 46).toFixed(2));
        s.kp.setAttribute("d", "M" + x + " " + top.toFixed(2) + "h17v" + (REST - 6 - top).toFixed(2) + "l-4.76 6h-7.48l-4.76 -6Z");
        s.len = top - 96;
      }
      if (cur && cur.key && !anim) lift = NEED.slice();
      applyPins();
    }

    /* ---------- data and copy ---------- */
    function specs(att) {
      var ft = att.slice(0, 2) === "ft", r = att.slice(2), t = ft ? D.table2 : D.table3, ds = ft ? "CIFAR-10" : "Fashion-MNIST";
      return MODELS.map(function (m, i) {
        var v = t.rows[m][r];
        return { m: m, mean: v[0], sd: v[1], start: t.protectedAvg, orig: D.table1.original[ds][i], ft: ft, r: r };
      });
    }
    /* exact restoration by the key is our reading of p.2 ("can be fully restored after authorization"), so it is
       labelled once, after the per-model lines (fidelity rule 7) */
    var KEY_NOTE = "That the key restores each model exactly is our reading of p.2.";
    function sentence(s) {
      if (cur.key) return s.m + " with the key: " + s.orig.toFixed(2) + "%, its original top-1 accuracy (Table 1).";
      return s.ft
        ? s.m + ", fine-tuned with " + s.r + "% of the training data, wins back " + s.mean.toFixed(2) + " points on average. Its original accuracy was " +
          s.orig.toFixed(2) + "%."
        : s.m + ", pruned at " + s.r + "%, wins back " + s.mean.toFixed(2) + " points on average.";
    }
    /* said once for the whole pruning run, not once per model */
    var PRUNE_NOTE = "The paper reports less than 1% recovery on average, because the important parameters have already been excluded (p.12).";
    function sentences(list) {
      var a = list.map(sentence);
      if (cur.key) a.push(KEY_NOTE); else if (list.length && !list[0].ft) a.push(PRUNE_NOTE);
      return a;
    }
    function selected(list) { return list.filter(function (s) { return cur.model === "all" || cur.model === s.m; }); }
    function writeReadout(list, fresh) {
      ro.textContent = "";
      sentences(cur.key ? list : selected(list)).forEach(function (t, i, a) {
        ro.appendChild(CL.el("li", { text: t, "class": cur.key && i === a.length - 1 ? "attacks__ro-note" : null }));
      });
      if (fresh && !CL.reduced) { ro.classList.remove("is-fresh"); void ro.offsetWidth; ro.classList.add("is-fresh"); }
    }

    /* ---------- gauges ---------- */
    function setRows(list, animate) {
      root.style.setProperty("--attacks-stagger", cur.model === "all" ? "250ms" : "0ms");
      rows.forEach(function (row, i) {
        var s = list[i], on = cur.model === "all" || cur.model === s.m;
        row.classList.add("is-reset");
        if (animate) row.classList.remove("is-on");
        row.style.setProperty("--attacks-s", s.start.toFixed(2));
        row.style.setProperty("--attacks-m", s.mean.toFixed(2));
        row.style.setProperty("--attacks-sd", s.sd.toFixed(2));
        row.style.setProperty("--attacks-o", s.orig.toFixed(2));
        row.style.setProperty("--attacks-k", String(cur.model === "all" ? i : 0));
        CL.$(".attacks__gv-a", row).textContent = CL.fmt.pm(s.mean, s.sd);
        CL.$(".attacks__gv-k", row).textContent = s.orig.toFixed(2) + "%";
        CL.$(".attacks__orig b", row).textContent = s.orig.toFixed(2);
        CL.$(".attacks__miss", row).textContent = "still missing " + (s.orig - s.start - s.mean).toFixed(2) + " points";
        row.classList.toggle("is-dim", !on);
        row._on = on;
      });
      void body.offsetWidth;
      rows.forEach(function (row) {
        row.classList.remove("is-reset");
        row.classList.toggle("is-on", !!row._on);
      });
    }

    /* ---------- the cylinder ---------- */
    function applyPins() {
      for (var i = 0; i < stacks.length; i++) {
        var s = stacks[i], l = lift[i], tr = l ? "translate(0 " + (-l).toFixed(2) + ")" : "";
        s.kp.setAttribute("transform", tr);
        s.drv.setAttribute("transform", tr);
        s.spr.setAttribute("transform", "translate(" + s.cx + " " + s.y0 + ") scale(1 " + M.max(4, s.len - l).toFixed(2) + ")");
      }
    }
    var anim = null, loop = CL.ticker.add(function (t, dt, now) {
      if (!anim) { loop.stop(); return; }
      var k = (now - anim.t0) / anim.dur;
      if (k < 0) return;
      var kk = CL.clamp(k), e = CL.ease.out(kk), decay = M.pow(1 - kk, 1.4);
      for (var i = 0; i < 5; i++) {
        var j = anim.amp[i] * decay * (M.sin(now / 1000 * 2 * M.PI * (7 + i * 1.7) + i * 2.1) * .7 + M.sin(now / 1000 * 2 * M.PI * 13.3 + i) * .3);
        lift[i] = M.max(0, CL.lerp(anim.from[i], anim.to[i], e) + j);
      }
      applyPins();
      if (k >= 1) { anim = null; loop.stop(); }
    }, { el: body, autostart: false, name: "attacks" });
    function pinsTo(to, amp, dur, delay) {
      if (CL.reduced || !dur) { lift = to.slice(); applyPins(); anim = null; return; }
      anim = { from: lift.slice(), to: to, amp: amp, dur: dur, t0: performance.now() + (delay || 0) };
      loop.start();
    }

    /* ---------- runs ---------- */
    var cur = { attack: "ft10", model: "all", key: false }, timers = [];
    function later(fn, ms) { timers.push(setTimeout(function () { try { fn(); } catch (x) { CL.report("attacks", x); } }, ms)); }
    function clear() { timers.forEach(clearTimeout); timers = []; }
    function run(user) {
      clear();
      if (cur.key) setKey(false, true);
      var list = specs(cur.attack), ft = list[0].ft, sel = selected(list);
      glyph.setAttribute("href", "/assets/corelocker/img/icons.svg#" + (ft ? "sliders" : "shears"));
      /* the pick slides in */
      body.classList.add("is-pick-out");
      void body.offsetWidth;
      body.classList.remove("is-pick-out");
      if (!CL.reduced) { rod.classList.remove("is-rake"); void rod.getBBox(); rod.classList.add("is-rake"); }
      /* pins: two or three rise partway with fine-tuning, in proportion to what came back; with pruning they twitch */
      var f = M.max.apply(null, sel.map(function (s) { return s.mean / (s.orig - s.start); }));
      var movers = ft ? (f > .3 ? [2, 3, 4] : [3, 4]) : [];
      var to = [0, 0, 0, 0, 0], amp = [], i;
      for (i = 0; i < 5; i++) {
        var mv = movers.indexOf(i) > -1;
        to[i] = mv ? NEED[i] * f * (.82 + .1 * movers.indexOf(i)) : ft ? 0 : NEED[i] * f * .5;
        amp[i] = ft ? (mv ? 3.2 : .8) : 1.1;
      }
      pinsTo(to, amp, 1200, 120);
      setRows(list, true);
      writeReadout(list, true);
      if (user) later(function () { CL.announce(sentences(selected(list)).join(" ")); }, CL.reduced ? 0 : 1300);
    }
    function setKey(on, quiet) {
      cur.key = on;
      insBtn.setAttribute("aria-pressed", on ? "true" : "false");
      insTxt.textContent = on ? "Remove key" : "Insert key";
      var list = specs(cur.attack);
      if (on) {
        clear();
        body.classList.add("is-pick-out", "is-key");
        setState(false);
        pinsTo(NEED.slice(), [0, 0, 0, 0, 0], 300, 230);
        /* every pin meets the shear line, then the cylinder turns: 90 degrees, a clean click */
        later(function () {
          body.classList.add("is-open");
          setState(true);
          title.textContent = "The access key sits in the keyway and lifts every pin stack exactly to the shear line, so the cylinder turns.";
        }, CL.reduced ? 0 : 560);
        writeReadout(list, true);
        if (!quiet) later(function () { CL.announce("Key inserted. The cylinder turns: " + sentences(list).join(" ")); }, CL.reduced ? 0 : 700);
      } else {
        body.classList.remove("is-open", "is-key");
        setState(false);
        title.textContent = "A pin-tumbler lock in section, with a lock pick in its keyway. Every pin stack still crosses the shear line, so the cylinder cannot turn.";
        pinsTo([0, 0, 0, 0, 0], [0, 0, 0, 0, 0], 260, 0);
        if (!quiet) { body.classList.remove("is-pick-out"); writeReadout(list, true); }
      }
    }

    /* ---------- wiring (near the section; the no-JS markup is already the default still) ---------- */
    var segA, segM;
    function init() {
    CL.drawKey(keySvg, CL.lock.teeth, { width: 240 * 1.46, height: 80 * 1.46, lod: false });
    rekey();
    CL.on("lock", function (e) { if (e.source === "teeth" || e.state === e.prev) { CL.drawKey(keySvg, CL.lock.teeth, { width: 240 * 1.46, height: 80 * 1.46, lod: false }); rekey(); } });
    segA = CL.seg(CL.$('[data-seg="attack"]', root), function (v) { cur.attack = v; run(true); });
    segM = CL.seg(CL.$('[data-seg="model"]', root), function (v) { cur.model = v; run(true); });
    runBtn.addEventListener("click", function () { run(true); });
    insBtn.addEventListener("click", function () { setKey(!cur.key); });
    applyPins();
    fitLabels();
    CL.onResize(fitLabels);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(fitLabels);

    /* demonstrate once: fine-tuning 10% on all three, then pruning 40% on all three, then yield */
    CL.demo(fig, function (token) {
      segA.set("ft10", true); segM.set("all", true); cur.attack = "ft10"; cur.model = "all";
      run(false);
      var t = setTimeout(function () {
        if (token.cancelled) return;
        segA.set("pr40", true); cur.attack = "pr40";
        run(false);
      }, 3000);
      return function () { clearTimeout(t); };
    });
    hooks.ready = true;
    }
    CL.once(root, function () { try { init(); } catch (x) { fail(x); } }, { margin: "150% 0px" });

    hooks.state = function () { return { attack: cur.attack, model: cur.model, key: cur.key, lift: lift.slice(), open: body.classList.contains("is-open") }; };
    hooks.run = function (att, model) { if (!segA) return; if (att) { segA.set(att, true); cur.attack = att; } if (model) { segM.set(model, true); cur.model = model; } run(false); };
    hooks.key = function (on) { setKey(on !== false); };
  } catch (err) {
    fail(err);
  }
  function fail(err) {
    root.classList.add("is-static");
    if (CL.report) CL.report("attacks", err);
    if (CL.debug) console.warn("attacks", err);
  }
  CL.sections = CL.sections || {};
  CL.sections["attacks"] = hooks;
})();
