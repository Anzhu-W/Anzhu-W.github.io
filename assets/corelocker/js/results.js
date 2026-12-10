/* results.js: #results, Chapter VI Measured (ticket T5). DESIGN.md 4.12.
   Block 1: Table 1 dot plot (HTML marks, CSS motion). Block 2: the Dial (twins on Canvas2D, Figure 6 in SVG,
   a 63-detent dial over a native range input). Block 3: Table 7 dumbbells. */
(function () {
  "use strict";
  var CL = window.CL, root = document.getElementById("results");
  if (!CL || !root) return;
  var D = window.CL_DATA, M = Math, api = {};
  var LEG = ["ResNet-164", "DenseNet-40", "VGG-19"];             /* Figure 6 legend order */
  var MI = { "DenseNet-40": 0, "ResNet-164": 1, "VGG-19": 2 };     /* CL_DATA.models order */
  var SHAPE = { "ResNet-164": "d", "DenseNet-40": "s", "VGG-19": "t" };
  var DASH = { "ResNet-164": null, "DenseNet-40": "6 3", "VGG-19": "1.5 3.5" };
  var MARKS = [0, 12, 25, 37, 50, 62];
  var SUP = { l1: "CoreLocker¹", sf: "CoreLocker²" };
  var X = D.fig6.x, K = X.length - 1;
  function $(s, r) { return CL.$(s, r || root); }
  function $$(s, r) { return CL.$$(s, r || root); }
  function slot(el, name) { return CL.$('[data-slot="' + name + '"]', el); }
  function pct(v, d) { return CL.fmt.pct(v, d == null ? 1 : d); }
  function num(v, d) { return CL.fmt.ratio(v, d == null ? 1 : d); }
  function retrigger(el, cls, ms) {
    if (!el || CL.reduced) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    clearTimeout(el._rt); el._rt = setTimeout(function () { el.classList.remove(cls); }, ms || 900);
  }
  function setText(el, txt, fade) {
    if (!el || el.textContent === txt) return;
    el.textContent = txt;
    if (fade) retrigger(el, "is-swap", 400);
  }

  /* first sight: marks start at the original and slide left (CSS does the motion) */
  function firstSight(fig, watch, total, thr) {
    if (CL.reduced) { fig.classList.add("is-live"); return; }
    fig.classList.add("is-armed");
    var done = false;
    function finish() { if (done) return; done = true; fig.classList.remove("is-armed", "is-sliding"); fig.classList.add("is-live"); }
    var off = CL.once(watch, function () {
      fig.classList.add("is-sliding");
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { fig.classList.remove("is-armed"); setTimeout(finish, total + 500); });
      });
    }, { threshold: thr });
    CL.onReduced(function (r) { if (r) { off(); finish(); } });
  }

  /* ================= Block 1: Table 1 dot plot ================= */
  function initDots() {
    var fig = $(".results-dots");
    if (!fig) return;
    var plot = $(".results-dots__plot", fig), rows = $$(".results-row", fig), seg = $(".seg", fig), ind = "l1";
    function vals(row) {
      var ds = row.dataset.ds, i = MI[row.dataset.m], T = D.table1;
      return { o: T.original[ds][i], r: T.random[ds][i], c: T[ind][ds][i] };
    }
    function line(cls, label, v) {
      return CL.el("p", { "class": "results-tip__row" }, [
        CL.el("span", {}, [CL.el("i", { "class": cls, "aria-hidden": "true" }), label]), CL.el("b", { text: pct(v, 2) })]);
    }
    function tip(row) {
      var v = vals(row);
      return CL.el("div", { "class": "results-tip" }, [
        CL.el("p", { "class": "results-tip__h", text: row.dataset.ds + " · " + row.dataset.m }),
        line("results-tip__o", "Original", v.o), line("results-tip__r", "Random, average of five", v.r),
        line("results-tip__c", SUP[ind], v.c)
      ]);
    }
    function show(row) { rows.forEach(function (r) { r.classList.toggle("is-hot", r === row); }); CL.tip.show(row, tip(row)); }
    function hide(row) { row.classList.remove("is-hot"); if (CL.tip.target === row) CL.tip.hide(); }
    rows.forEach(function (row) {
      row.tabIndex = 0;
      row.addEventListener("pointerenter", function (e) { if (e.pointerType !== "touch") show(row); });
      row.addEventListener("pointerleave", function () { hide(row); });
      row.addEventListener("click", function () { show(row); });
      row.addEventListener("focus", function () { show(row); });
      row.addEventListener("blur", function () { hide(row); });
    });
    document.addEventListener("pointerdown", function (e) {
      var t = CL.tip.target;
      if (t && rows.indexOf(t) > -1 && !t.contains(e.target)) hide(t);
    }, { passive: true });
    if (seg) CL.seg(seg, function (v) {
      ind = v;
      plot.setAttribute("data-ind", v);
      rows.forEach(function (row) {
        var x = vals(row);
        setText(slot(row, "c"), pct(x.c, 2), true);
        slot(row, "sr").textContent = ": original " + pct(x.o, 2) + ", random average of five " + pct(x.r, 2) + ", " + SUP[ind] + " " + pct(x.c, 2);
      });
      retrigger(fig, "is-ping", 1000);
      var t = CL.tip.target;
      if (t && rows.indexOf(t) > -1) CL.tip.show(t, tip(t));
    });
    firstSight(fig, plot, 900 + 8 * 50, .3);
  }

  /* ================= Block 3: Table 7 dumbbells ================= */
  function initT7() {
    var fig = $(".results-t7");
    if (fig) firstSight(fig, $(".results-t7__rows", fig), 800 + 2 * 80, .45);
  }

  /* ================= Block 2: the Dial ================= */
  var st = { k: 6, ds: "CIFAR-100", model: "ResNet-164", metric: "top1" };
  function ser(kind, model, ds, metric) {
    ds = ds || st.ds; model = model || st.model; metric = metric || st.metric;
    if (metric === "top3") return kind === "c" ? D.fig7[ds][model] : null;
    return D.fig6[ds][kind === "c" ? "corelocker" : "random"][model];
  }
  function chanceOf(ds, metric) { return D.chance[ds] * (metric === "top3" ? 3 : 1); }
  function utility(v, model, ds, metric) {
    var ch = chanceOf(ds, metric), o = metric === "top3" ? D.fig7[ds][model][0] : D.table1.original[ds][MI[model]];
    return CL.clamp((v - ch) / (o - ch));
  }
  function xs(k) { return CL.fmt.ratio(X[k], 4); }
  function gap(v) { var r = M.round(v * 10) / 10; return r === 0 ? "0.0" : CL.fmt.signed(r, 1); }
  /* which plotted point the dial sits on; the last one is 0.0497, not Table 1's 0.05 */
  function where(k) { return k === K ? "the last plotted point" + (st.metric === "top3" ? "" : " (Table 1 uses 0.05)") : "point " + (k + 1) + " of " + (K + 1); }
  function sentence() {
    var a = pct(ser("c")[st.k]);
    if (st.metric === "top3") return "At an extraction ratio of " + xs(st.k) + ", CoreLocker leaves " + st.model + " at " + a + " top-3 accuracy (read from Figure 7).";
    return "At an extraction ratio of " + xs(st.k) + ", CoreLocker leaves " + st.model + " at " + a +
      ", while removing the same share at random leaves it at " + pct(ser("r")[st.k]) + " (read from Figure 6).";
  }
  function valuetext(k) {
    k = CL.clamp(M.round(+k), 0, K);
    var a = num(ser("c")[k]);
    if (st.metric === "top3") return "Extraction ratio " + xs(k) + ". " + st.model + " on " + st.ds + ": CoreLocker top-3 " + a + " percent, read from Figure 7.";
    return "Extraction ratio " + xs(k) + ". " + st.model + " on " + st.ds + ": CoreLocker " + a + " percent, random " + num(ser("r")[k]) + " percent, read from Figure 6.";
  }

  /* ---------- the twins: one drawn network, two cuts ---------- */
  function hex(s) {
    s = (s || "#888").replace("#", "");
    if (s.length === 3) s = s.replace(/./g, "$&$&");
    var n = parseInt(s, 16);
    return [n >> 16 & 255, n >> 8 & 255, n & 255];
  }
  function rgba(c, a) { return "rgba(" + M.round(c[0]) + "," + M.round(c[1]) + "," + M.round(c[2]) + "," + (+a).toFixed(3) + ")"; }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

  function Twins(box) {
    var lat = CL.lattice.preset("side"), E = lat.edgeCount, N = lat.nodeCount, L = lat.L;
    var ea = lat.edge.a, eb = lat.edge.b, mag = lat.edge.mag, nl = lat.node.layer;
    var cs = getComputedStyle(document.documentElement);
    function tok(n) { return hex(cs.getPropertyValue(n).trim()); }
    var C = { ash: tok("--ash"), steel: tok("--steel-l"), key: tok("--key"), keyL: tok("--key-l"), sig: tok("--signal"), frost: tok("--frost") };
    var outS = new Int32Array(N).fill(-1), outC = new Int32Array(N), bucket = new Uint8Array(E), e, i;
    for (e = 0; e < E; e++) {
      if (outS[ea[e]] < 0) outS[ea[e]] = e;
      outC[ea[e]]++;
      bucket[e] = mag[e] > .5 ? 2 : mag[e] > .24 ? 1 : 0;
    }
    var nIn = lat.layers[0], rnd = CL.rng(20240521), P = null, w = 0, h = 0, dpr = 1, pw = 1, ph = 1, k = -1, handle = null, sprite = null;
    /* ambient pulses run for a while after the twins come into view or are used, then fade and the loop sleeps */
    var AWAKE_MS = 7000, liveUntil = 0;
    function stir() { liveUntil = performance.now() + AWAKE_MS; }
    var perf = { n: 0, ms: 0 };
    var tw = CL.$$("canvas", box).map(function (cv, side) {
      return {
        side: side, cv: cv, ctx: cv.getContext("2d"), layer: document.createElement("canvas"), prev: document.createElement("canvas"),
        mask: new Uint8Array(E), U: 1, live: true, fade: 1, pulses: [], flash: []
      };
    });
    tw.forEach(function (t) { t.lctx = t.layer.getContext("2d"); t.pctx = t.prev.getContext("2d"); for (i = 0; i < 40; i++) t.pulses.push({ e: -1, s: 0, v: 1, d: 0 }); });

    function makeSprite() {
      var s = M.ceil(2 * CL.clamp(w / 72, 4, 7.5) * dpr), c = document.createElement("canvas"), g, x = c.getContext("2d");
      c.width = c.height = s;
      g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, rgba(mix(C.sig, C.frost, .55), 1));
      g.addColorStop(.14, rgba(C.sig, .95));
      g.addColorStop(.38, rgba(C.sig, .24));
      g.addColorStop(1, rgba(C.sig, 0));
      x.fillStyle = g; x.fillRect(0, 0, s, s);
      sprite = c;
    }
    function pick(t, n) {
      var s = outS[n], c = outC[n], q, tries;
      if (s < 0) return -1;
      for (tries = 0; tries < 12; tries++) {
        q = s + ((rnd() * c) | 0);
        if (!t.mask[q] && rnd() < .2 + mag[q] * 1.6) return q;
      }
      for (q = s; q < s + c; q++) if (!t.mask[q]) return q;
      return -1;
    }
    function spawn(t, p, scatter) {
      p.e = pick(t, (rnd() * nIn) | 0); p.s = scatter ? rnd() : 0; p.v = 1.35 + rnd() * .7; p.d = scatter ? 0 : rnd() * 1.4;
      var hops = scatter ? (rnd() * (L - 1)) | 0 : 0;
      while (hops-- > 0 && p.e > -1 && nl[eb[p.e]] < L - 1) p.e = pick(t, eb[p.e]);
    }
    function drawLayer(t) {
      var c = t.lctx, U = t.U, col = mix(C.ash, C.steel, U), lum = .32 + .68 * U, mask = t.mask, b, q, n;
      var widths = [.5, .8, 1.2], alphas = [.11, .22, .42];
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);
      c.lineCap = "round";
      for (b = 0; b < 3; b++) {
        c.beginPath();
        for (q = 0; q < E; q++) {
          if (mask[q] || bucket[q] !== b) continue;
          c.moveTo(P[ea[q] * 2], P[ea[q] * 2 + 1]); c.lineTo(P[eb[q] * 2], P[eb[q] * 2 + 1]);
        }
        c.strokeStyle = rgba(col, alphas[b] * lum); c.lineWidth = widths[b]; c.stroke();
      }
      /* removed edges as dashed ghosts: magenta (the key) on the CoreLocker twin only; random extraction is steel, dashed 6 4 */
      c.setLineDash(t.side ? [6, 4] : [3, 3]);
      c.beginPath();
      for (q = 0; q < E; q++) {
        if (!mask[q]) continue;
        c.moveTo(P[ea[q] * 2], P[ea[q] * 2 + 1]); c.lineTo(P[eb[q] * 2], P[eb[q] * 2 + 1]);
      }
      c.strokeStyle = rgba(t.side ? C.steel : C.key, .35); c.lineWidth = 1.15; c.stroke();
      c.setLineDash([]);
      c.beginPath();
      for (n = 0; n < N; n++) {
        if (nl[n] === L - 1) continue;
        var r = nl[n] === 0 ? 1.6 : 1.25;
        c.moveTo(P[n * 2] + r, P[n * 2 + 1]); c.arc(P[n * 2], P[n * 2 + 1], r, 0, 6.2832);
      }
      c.fillStyle = rgba(col, .45 + .4 * U); c.fill();
      for (n = 0; n < N; n++) {
        if (nl[n] !== L - 1) continue;
        var x = P[n * 2], y = P[n * 2 + 1];
        if (U > .02) {
          var g = c.createRadialGradient(x, y, 0, x, y, 9);
          g.addColorStop(0, rgba(C.sig, .55 * U)); g.addColorStop(1, rgba(C.sig, 0));
          c.fillStyle = g; c.fillRect(x - 9, y - 9, 18, 18);
        }
        c.beginPath(); c.arc(x, y, 2.4, 0, 6.2832);
        c.fillStyle = rgba(mix(C.ash, C.sig, U), .35 + .65 * U); c.fill();
      }
    }
    function drawFrame(dt) {
      var t0 = CL.debug ? performance.now() : 0, busy = false, amb = CL.clamp((liveUntil - performance.now()) / 1200);
      tw.forEach(function (t) {
        var c = t.ctx;
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.globalCompositeOperation = "source-over";
        c.clearRect(0, 0, pw, ph);
        if (t.fade < 1) { c.globalAlpha = 1 - t.fade; c.drawImage(t.prev, 0, 0); c.globalAlpha = t.fade; busy = true; }
        c.drawImage(t.layer, 0, 0);
        c.globalAlpha = 1;
        if (t.flash.length && !CL.reduced) {
          var nowT = performance.now();
          t.flash = t.flash.filter(function (f) { return nowT - f.t < 520; });
          if (t.flash.length) {
            busy = true;
            c.setTransform(dpr, 0, 0, dpr, 0, 0);
            c.lineCap = "round";
            t.flash.forEach(function (f) {
              var age = (nowT - f.t) / 520, q = f.e;
              c.strokeStyle = rgba(f.cut ? (t.side ? C.steel : C.keyL) : C.frost, (1 - age) * (1 - age) * .95);
              c.lineWidth = f.cut ? 1.8 : 1.3;
              c.beginPath(); c.moveTo(P[ea[q] * 2], P[ea[q] * 2 + 1]); c.lineTo(P[eb[q] * 2], P[eb[q] * 2 + 1]); c.stroke();
            });
            c.setTransform(1, 0, 0, 1, 0, 0);
          }
        }
        if (CL.reduced || !t.live || t.U < .03 || !dt || amb <= 0) return;
        busy = true;
        c.globalCompositeOperation = "lighter";
        var ss = sprite.width, hs = ss / 2, a = M.min(1, .25 + t.U * .9) * amb;
        t.pulses.forEach(function (p) {
          if (p.d > 0) { p.d -= dt; return; }
          if (p.e < 0 || t.mask[p.e]) { spawn(t, p, false); return; }
          p.s += dt * p.v;
          while (p.s >= 1) {
            p.s -= 1;
            var nb = eb[p.e];
            if (nl[nb] === L - 1) { spawn(t, p, false); return; }
            p.e = pick(t, nb);
            if (p.e < 0) { spawn(t, p, false); return; }
          }
          var A = ea[p.e] * 2, B = eb[p.e] * 2;
          for (var j = 0; j < 3; j++) {
            var s = p.s - j * .07;
            if (s < 0) break;
            var x = (P[A] + (P[B] - P[A]) * s) * dpr, y = (P[A + 1] + (P[B + 1] - P[A + 1]) * s) * dpr;
            c.globalAlpha = a * (j ? .35 / j : 1) * t.U;
            c.drawImage(sprite, x - hs, y - hs);
          }
        });
        c.globalAlpha = 1;
        c.globalCompositeOperation = "source-over";
      });
      if (CL.debug) { perf.n++; perf.ms += performance.now() - t0; }
      return busy;
    }
    function tick(time, dt) { if (!drawFrame(dt)) handle.stop(); }
    function wake(fresh) {
      if (fresh) stir();
      if (CL.reduced) { drawFrame(0); return; }
      if (!handle) handle = CL.ticker.add(tick, { el: box, name: "results-twins" });
      else handle.start();
    }
    function layout() {
      var f = CL.fitCanvas(tw[0].cv, { cap: 2 });
      CL.fitCanvas(tw[1].cv, { cap: 2 });
      w = f.w; h = f.h; dpr = f.dpr; pw = f.pw; ph = f.ph;
      if (!w || !h) return;
      P = lat.pos2({ w: w, h: h, padX: M.max(14, w * .07), padY: M.max(10, h * .12) });
      makeSprite();
      tw.forEach(function (t) {
        t.layer.width = t.prev.width = pw; t.layer.height = t.prev.height = ph; t.fade = 1;
        drawLayer(t);
        t.pulses.forEach(function (p) { spawn(t, p, true); });
      });
      drawFrame(0);
      wake(true);
    }
    function set(kk, uL, uR, top3, crossfade) {
      if (kk !== k) {
        var first = k < 0, nm = [lat.mask(X[kk], "top"), lat.mask(X[kk], "random")], now0 = performance.now();
        k = kk;
        tw.forEach(function (t, side) {
          var m = nm[side];
          if (!first && !CL.reduced && P) {
            for (var q = 0; q < E; q++) if (m[q] !== t.mask[q]) t.flash.push({ e: q, t: now0, cut: !!m[q] });
            if (t.flash.length > 240) t.flash.splice(0, t.flash.length - 240);
          }
          t.mask = m;
        });
      }
      tw.forEach(function (t) {
        if (crossfade && !CL.reduced && P) {
          t.pctx.setTransform(1, 0, 0, 1, 0, 0); t.pctx.clearRect(0, 0, pw, ph); t.pctx.drawImage(t.layer, 0, 0);
          t.fade = 0;
        }
      });
      tw[0].U = uL; tw[1].U = uR; tw[1].live = !top3;
      if (!P) return;
      tw.forEach(drawLayer);
      if (crossfade && !CL.reduced) {
        CL.tween({ dur: CL.dur.fade, ease: CL.ease.out, onUpdate: function (v) { tw[0].fade = tw[1].fade = v; } });
      }
      drawFrame(0);
      wake(true);
    }
    function cutCount(kk) {
      var n = 0;
      lat.matrices.forEach(function (m) { if (m.extractable) n += M.round(X[kk] * m.count); });
      return n;
    }
    CL.onReduced(function () { if (P) { drawFrame(0); wake(true); } });
    CL.onVisible(box, function (v) { if (v && P) wake(true); }, { threshold: .2 });
    box.addEventListener("pointermove", function () { if (P && liveUntil - performance.now() < AWAKE_MS - 500) wake(true); }, { passive: true });
    return {
      layout: layout, set: set, cutCount: cutCount, total: lat.extractableCount,
      check: function () {
        for (var q = 0, bad = 0; q <= K; q++) {
          var a = lat.mask(X[q], "top"), b = lat.mask(X[q], "random"), na = 0, nb = 0;
          for (var z = 0; z < E; z++) { na += a[z]; nb += b[z]; }
          if (na !== nb || na !== cutCount(q)) bad++;
        }
        return bad;
      },
      perf: function () { return perf.n ? { frames: perf.n, avgMs: +(perf.ms / perf.n).toFixed(3) } : null; },
      awake: function () { return !!(handle && handle.awake); }
    };
  }

  /* ---------- Figure 6 / Figure 7 chart (SVG) ---------- */
  function shape(kind, s) {
    if (kind === "d") return "M0 " + (-s) + "L" + s + " 0L0 " + s + "L" + (-s) + " 0Z";
    if (kind === "s") { var q = s * .78; return "M" + (-q) + " " + (-q) + "H" + q + "V" + q + "H" + (-q) + "Z"; }
    return "M0 " + (-s * 1.05) + "L" + (s * .95) + " " + (s * .68) + "H" + (-s * .95) + "Z";
  }
  function Chart(box, opt) {
    opt = opt || {};
    var g = {}, svg = null, geo = null, cur = { c: {}, r: {} }, morph = null, live = !opt.still;
    function geom(w) {
      if (w >= 540) {
        var h = M.round(CL.clamp(w * .68, 340, 460)), ml = 40, mr = 88, gut = 92, mt = 34, mb = 50;
        var pwid = (w - ml - gut - mr) / 2;
        return { w: w, h: h, stacked: false, p: [{ x: ml, y: mt, w: pwid, h: h - mt - mb, yl: true }, { x: ml + pwid + gut, y: mt, w: pwid, h: h - mt - mb, yl: false }] };
      }
      var ml2 = 34, mr2 = 84, bh = 250, ph2 = bh - 34 - 48;
      return { w: w, h: bh * 2 + 10, stacked: true, p: [{ x: ml2, y: 34, w: w - ml2 - mr2, h: ph2, yl: true }, { x: ml2, y: bh + 10 + 34, w: w - ml2 - mr2, h: ph2, yl: true }] };
    }
    function sx(p, v) { return p.x + p.w * v / .05; }
    function sy(p, v) { return p.y + p.h * (1 - CL.clamp(v, 0, 100) / 100); }
    function T(x, y) { return "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px)"; }
    function build() {
      var w = M.round(opt.width || box.clientWidth);
      if (!w) return;
      geo = geom(w);
      var s = CL.svg("svg", { viewBox: "0 0 " + w + " " + geo.h, width: w, height: geo.h, "class": "results-fx", focusable: "false", "aria-hidden": "true" });
      g = { pk: {} };
      ["c", "r"].forEach(function (pk, pi) {
        var p = geo.p[pi], G = CL.svg("g", { "class": "results-fx__p results-fx__p--" + pk }, s), o = { p: p, ln: {}, mk: {}, end: {} };
        g.pk[pk] = o;
        CL.svg("line", { x1: p.x, x2: p.x + 18, y1: p.y - 20, y2: p.y - 20, stroke: "currentColor", "class": "results-fx__sw", "stroke-dasharray": pk === "r" ? "4 2.5" : null }, G);
        o.ttl = CL.svg("text", { x: p.x + 26, y: p.y - 16, "class": "results-fx__ttl", text: pk === "c" ? "CORELOCKER" : "RANDOM EXTRACTION" }, G);
        for (var v = 20; v <= 100; v += 20) {
          CL.svg("line", { x1: p.x, x2: p.x + p.w, y1: sy(p, v), y2: sy(p, v), "class": "results-fx__grid" }, G);
        }
        for (v = 0; v <= 100; v += 20) {
          if (p.yl) CL.svg("text", { x: p.x - 8, y: sy(p, v) + 3.5, "text-anchor": "end", text: v === 100 ? "100%" : String(v) }, G);
        }
        CL.svg("line", { x1: p.x, x2: p.x + p.w, y1: sy(p, 0), y2: sy(p, 0), "class": "results-fx__base" }, G);
        for (var t = 0; t <= 5; t++) {
          var xv = sx(p, t / 100);
          CL.svg("line", { x1: xv, x2: xv, y1: sy(p, 0), y2: sy(p, 0) + 4, "class": "results-fx__tick" }, G);
          CL.svg("text", { x: xv, y: sy(p, 0) + 17, "text-anchor": t === 0 ? "start" : "middle", text: t ? (t / 100).toFixed(2) : "0" }, G);
        }
        CL.svg("text", { x: p.x + p.w, y: sy(p, 0) + 35, "text-anchor": "end", text: "Extraction ratio" }, G);
        o.ch = CL.svg("line", { x1: p.x, x2: p.x + p.w, y1: 0, y2: 0, "class": "results-fx__ch" }, G);
        o.chl = CL.svg("text", { x: p.x + 6, y: 0, "class": "results-fx__chl", text: "" }, G);
        o.lines = CL.svg("g", {}, G);
        LEG.forEach(function (m) {
          o.ln[m] = CL.svg("path", { "class": "results-fx__ln", "stroke-dasharray": DASH[m] }, o.lines);
          var mg = CL.svg("g", {}, o.lines);
          o.mk[m] = MARKS.map(function () { return CL.svg("path", { d: shape(SHAPE[m], 3.6), "class": "results-fx__mk" }, mg); });
          o.mk[m].g = mg;
          o.end[m] = CL.svg("text", { x: p.x + p.w + 8, y: 0, "class": "results-fx__end", text: m }, G);
        });
        o.cur = CL.svg("g", { "class": "results-fx__cur" }, G);
        CL.svg("line", { x1: 0, x2: 0, y1: p.y - 4, y2: sy(p, 0), "class": "results-fx__curl" }, o.cur);
        o.bead = CL.svg("g", { "class": "results-fx__bead-g" }, G);
        CL.svg("circle", { r: 4.5, cx: 0, cy: 0, "class": "results-fx__bead" }, o.bead);
        o.bv = CL.svg("text", { x: 9, y: -8, "class": "results-fx__bv", text: "" }, o.bead);
        if (pk === "r") {
          o.none = CL.svg("g", { "class": "results-fx__none" }, s);
          CL.svg("text", { x: p.x + p.w / 2, y: p.y + p.h / 2, "text-anchor": "middle", "class": "results-fx__nonet", text: "NO RANDOM BASELINE" }, o.none);
          CL.svg("text", { x: p.x + p.w / 2, y: p.y + p.h / 2 + 16, "text-anchor": "middle", "class": "results-fx__nonet", text: "IN FIGURE 7" }, o.none);
        }
      });
      if (svg && svg.parentNode === box) box.replaceChild(s, svg); else { box.textContent = ""; box.appendChild(s); }
      svg = s;
      draw(true);
      if (live) requestAnimationFrame(function () { if (svg === s) s.classList.add("is-ready"); });
    }
    function seriesFor(pk, m) { return pk === "r" && st.metric === "top3" ? ser("r", m, st.ds, "top1") : ser(pk, m); }
    function draw(sync) {
      if (!svg) return;
      ["c", "r"].forEach(function (pk) {
        var o = g.pk[pk], p = o.p, ends = [], ch = chanceOf(st.ds, pk === "c" ? st.metric : "top1");
        o.ch.setAttribute("y1", sy(p, ch)); o.ch.setAttribute("y2", sy(p, ch));
        o.chl.setAttribute("y", sy(p, ch) - 5);
        o.chl.textContent = (pk === "c" && st.metric === "top3" ? "top-3 chance " : "chance ") + ch + "%";
        o.ttl.textContent = pk === "c" ? (st.metric === "top3" ? "CORELOCKER · TOP-3" : "CORELOCKER") : "RANDOM EXTRACTION";
        LEG.forEach(function (m) {
          if (sync || !cur[pk][m]) cur[pk][m] = seriesFor(pk, m).slice();
          var v = cur[pk][m], d = "", sel = m === st.model;
          for (var i = 0; i <= K; i++) d += (i ? "L" : "M") + sx(p, X[i]).toFixed(1) + " " + sy(p, v[i]).toFixed(1);
          o.ln[m].setAttribute("d", d);
          o.ln[m].classList.toggle("is-sel", sel);
          o.mk[m].forEach(function (mk, j) {
            mk.setAttribute("transform", "translate(" + sx(p, X[MARKS[j]]).toFixed(1) + " " + sy(p, v[MARKS[j]]).toFixed(1) + ")");
            mk.classList.toggle("is-sel", sel);
          });
          o.end[m].classList.toggle("is-sel", sel);
          ends.push({ m: m, y: sy(p, v[K]) + 3.5 });
        });
        o.lines.appendChild(o.ln[st.model]); o.lines.appendChild(o.mk[st.model].g);
        ends.sort(function (a, b) { return a.y - b.y; });
        for (var i = 1; i < ends.length; i++) if (ends[i].y < ends[i - 1].y + 13) ends[i].y = ends[i - 1].y + 13;
        var over = ends[ends.length - 1].y - (sy(p, 0) + 3);
        if (over > 0) ends.forEach(function (e) { e.y -= over; });
        ends.forEach(function (e) { o.end[e.m].setAttribute("y", e.y.toFixed(1)); });
      });
      cursor();
    }
    function cursor() {
      if (!svg) return;
      ["c", "r"].forEach(function (pk) {
        var o = g.pk[pk], p = o.p, v = cur[pk][st.model][st.k], x = sx(p, X[st.k]), y = sy(p, v);
        o.cur.style.transform = T(x, 0);
        o.bead.style.transform = T(x, y);
        o.bv.textContent = pct(seriesFor(pk, st.model)[st.k]);
        var right = x > p.x + p.w * .62;
        o.bv.setAttribute("x", right ? -9 : 9);
        o.bv.setAttribute("text-anchor", right ? "end" : "start");
      });
    }
    function data(animate) {
      if (morph) { morph.cancel(); morph = null; }
      if (!svg) return;
      if (!animate || CL.reduced) { draw(true); return; }
      var from = { c: {}, r: {} }, to = { c: {}, r: {} };
      ["c", "r"].forEach(function (pk) { LEG.forEach(function (m) { from[pk][m] = cur[pk][m].slice(); to[pk][m] = seriesFor(pk, m); }); });
      svg.classList.add("is-morph");
      morph = CL.tween({
        dur: CL.dur.data, ease: CL.ease.out,
        onUpdate: function (v) {
          ["c", "r"].forEach(function (pk) {
            LEG.forEach(function (m) { var a = from[pk][m], b = to[pk][m], c = cur[pk][m]; for (var i = 0; i <= K; i++) c[i] = a[i] + (b[i] - a[i]) * v; });
          });
          draw(false);
        },
        onDone: function () { morph = null; if (svg) svg.classList.remove("is-morph"); draw(true); }
      });
    }
    function kAt(clientX, clientY) {
      if (!svg || !geo) return null;
      var r = svg.getBoundingClientRect(), sc = geo.w / r.width, x = (clientX - r.left) * sc, y = (clientY - r.top) * sc, best = null;
      geo.p.forEach(function (p) {
        if (y < p.y - 20 || y > p.y + p.h + 24 || x < p.x - 12 || x > p.x + p.w + 12) return;
        var v = CL.clamp((x - p.x) / p.w, 0, 1) * .05;
        best = CL.clamp(M.round((v - X[0]) / (X[1] - X[0])), 0, K);
      });
      return best;
    }
    return { build: build, data: data, cursor: cursor, draw: draw, kAt: kAt, el: function () { return svg; } };
  }

  /* ---------- the dial face (SVG over a native range input) ---------- */
  var A0 = -135, SW = 270;
  function angK(k) { return A0 + SW * k / K; }
  function angV(v) { return A0 + SW * (v - X[0]) / (X[K] - X[0]); }
  function pt(r, a) { var t = a * M.PI / 180; return [120 + r * M.sin(t), 120 - r * M.cos(t)]; }
  function arc(r, a0, a1) {
    var p0 = pt(r, a0), p1 = pt(r, a1);
    return "M" + p0[0].toFixed(2) + " " + p0[1].toFixed(2) + "A" + r + " " + r + " 0 " + (a1 - a0 > 180 ? 1 : 0) + " 1 " + p1[0].toFixed(2) + " " + p1[1].toFixed(2);
  }
  function Dial(face) {
    var s = CL.svg("svg", { viewBox: "0 0 240 240", "class": "results-dk", focusable: "false" }, face), dets = [], i;
    CL.svg("circle", { cx: 120, cy: 120, r: 117, "class": "results-dk__bez" }, s);
    CL.svg("path", { d: arc(108, A0, A0 + SW), "class": "results-dk__trk" }, s);
    var ar = CL.svg("path", { d: arc(108, A0, A0 + SW), "class": "results-dk__arc", pathLength: 1000, "stroke-dasharray": "1000 1000" }, s);
    for (i = 0; i <= K; i++) {
      var a = angK(i), p0 = pt(95, a), p1 = pt(101, a);
      dets.push(CL.svg("line", { x1: p0[0].toFixed(2), y1: p0[1].toFixed(2), x2: p1[0].toFixed(2), y2: p1[1].toFixed(2), "class": "results-dk__det" }, s));
    }
    [.01, .02, .03, .04, .05].forEach(function (v) {
      var a = angV(v), q0 = pt(91, a), q1 = pt(103, a), lp = pt(77, a);
      CL.svg("line", { x1: q0[0].toFixed(2), y1: q0[1].toFixed(2), x2: q1[0].toFixed(2), y2: q1[1].toFixed(2), "class": "results-dk__maj" }, s);
      CL.svg("text", { x: lp[0].toFixed(2), y: (lp[1] + 3.5).toFixed(2), "text-anchor": "middle", text: v.toFixed(2) }, s);
    });
    var lp0 = pt(77, A0 + 4);
    CL.svg("text", { x: lp0[0].toFixed(2), y: (lp0[1] + 3.5).toFixed(2), "text-anchor": "middle", text: "0.0001" }, s);
    CL.svg("circle", { cx: 120, cy: 120, r: 61, "class": "results-dk__knob" }, s);
    var rot = CL.svg("g", { "class": "results-dk__rot" }, s), kn = "";
    for (i = 0; i < 72; i++) { var k0 = pt(56, i * 5), k1 = pt(61, i * 5); kn += "M" + k0[0].toFixed(2) + " " + k0[1].toFixed(2) + "L" + k1[0].toFixed(2) + " " + k1[1].toFixed(2); }
    CL.svg("path", { d: kn, "class": "results-dk__knurl" }, rot);
    CL.svg("line", { x1: 120, y1: 120 - 49, x2: 120, y2: 120 - 61, "class": "results-dk__ptr" }, rot);
    CL.svg("text", { x: 120, y: 111, "text-anchor": "middle", "class": "results-dk__cap", text: "ratio" }, s);
    var val = CL.svg("text", { x: 120, y: 136, "text-anchor": "middle", "class": "results-dk__val", text: "" }, s);
    rot.style.transformOrigin = "120px 120px";
    var shown = null, tw = null, lastK = -1;
    function paint(a) { rot.style.transform = "rotate(" + a.toFixed(2) + "deg)"; ar.setAttribute("stroke-dashoffset", (1000 * (1 - (a - A0) / SW)).toFixed(1)); }
    function set(k) {
      var target = angK(k);
      val.textContent = xs(k);
      if (k !== lastK) dets.forEach(function (d, j) { d.classList.toggle("is-on", j <= k); });
      lastK = k;
      if (tw) { tw.cancel(); tw = null; }
      if (shown === null || CL.reduced) { shown = target; paint(shown); return; }
      var from = shown;
      tw = CL.tween({ from: 0, to: 1, dur: CL.dur.snap, ease: CL.ease.snap, onUpdate: function (v) { shown = from + (target - from) * v; paint(shown); }, onDone: function () { tw = null; } });
    }
    return { set: set };
  }

  /* ---------- tables behind the chart (static in the include; built here for the snapshot tool) ---------- */
  function figTables() {
    return ["CIFAR-10", "CIFAR-100"].map(function (ds) {
      var M3 = D.models, h = '<div class="tbl-wrap"><table class="tbl results-figtbl"><caption>' + ds +
        ": accuracy (%) at each plotted extraction ratio, read from the vector paths of Figure 6 (top-1, p.11) and Figure 7 (top-3, p.12), ±0.1 point. The random curves are a single run.</caption>" +
        '<thead><tr><th scope="col" rowspan="2">Ratio</th><th scope="colgroup" colspan="3">CoreLocker, top-1</th><th scope="colgroup" colspan="3">Random, top-1</th><th scope="colgroup" colspan="3">CoreLocker, top-3</th></tr><tr>' +
        [0, 1, 2].map(function () { return M3.map(function (m) { return '<th scope="col">' + m + "</th>"; }).join(""); }).join("") + "</tr></thead><tbody>";
      for (var k = 0; k <= K; k++) {
        h += '<tr><th scope="row">' + xs(k) + "</th>" +
          M3.map(function (m) { return "<td>" + num(D.fig6[ds].corelocker[m][k]) + "</td>"; }).join("") +
          M3.map(function (m) { return "<td>" + num(D.fig6[ds].random[m][k]) + "</td>"; }).join("") +
          M3.map(function (m) { return "<td>" + num(D.fig7[ds][m][k]) + "</td>"; }).join("") + "</tr>";
      }
      return h + "</tbody></table></div>";
    }).join("");
  }

  function initDial() {
    var fig = $(".results-dial");
    if (!fig) return;
    var input = $(".results-range", fig), face = $(".results-knob__face", fig), knob = $(".results-knob", fig);
    var twins = Twins($(".results-twins", fig)), chart = Chart($(".results-chart__live", fig)), dial = Dial(face);
    var rng = null, settleT = 0, demo = null;
    var segs = {};
    st.k = CL.reduced ? 6 : 0;
    slot(fig, "cuttotal").textContent = CL.fmt.num(twins.total);

    function readouts(fadeNums) {
      var k = st.k, a = ser("c")[k], top3 = st.metric === "top3";
      setText(slot(fig, "x"), xs(k));
      setText(slot(fig, "cut"), String(twins.cutCount(k)));
      setText(slot(fig, "ta"), pct(a), fadeNums);
      setText(slot(fig, "tb"), top3 ? "not in Figure 7" : pct(ser("r")[k]), fadeNums);
      setText(slot(fig, "readcap"), "At extraction ratio " + xs(k) + ", " + where(k) + ", on " + st.ds + ", " + (top3 ? "top-3, read from Figure 7." : "top-1, read from Figure 6."));
      CL.$$(".results-read__t tbody tr", fig).forEach(function (tr) {
        var m = tr.dataset.m, ca = ser("c", m)[k];
        tr.classList.toggle("is-sel", m === st.model);
        setText(slot(tr, "a"), pct(ca), fadeNums);
        if (!top3) {
          var rb = ser("r", m)[k];
          setText(slot(tr, "b"), pct(rb), fadeNums);
          setText(slot(tr, "g"), gap(rb - ca), fadeNums);
        }
      });
      var t1 = slot(fig, "t1line"), at = k === K;
      if (at) {
        var i = MI[st.model];
        t1.textContent = "Table 1 at 0.05, five-trial average for random: CoreLocker² " + pct(D.table1.sf[st.ds][i], 2) + ", random " + pct(D.table1.random[st.ds][i], 2) + ".";
      }
      t1.hidden = !at;
      slot(fig, "t3note").hidden = !top3;
    }
    function twinState(crossfade) {
      var k = st.k, top3 = st.metric === "top3";
      twins.set(k, utility(ser("c")[k], st.model, st.ds, st.metric), utility(ser("r", st.model, st.ds, "top1")[k], st.model, st.ds, "top1"), top3, crossfade);
    }
    function say(announce) {
      var el = slot(fig, "say"), txt = sentence();
      if (el.textContent === txt) return;
      if (announce) { el.setAttribute("aria-live", "polite"); el.textContent = txt; return; }
      el.setAttribute("aria-live", "off");
      el.textContent = txt;
      setTimeout(function () { el.setAttribute("aria-live", "polite"); }, 60);
    }
    function settle() { clearTimeout(settleT); settleT = setTimeout(function () { say(true); }, 320); }
    function setK(k, src) {
      k = CL.clamp(M.round(k), 0, K);
      if (k === st.k && src !== "force") return;
      st.k = k;
      if (rng) rng.set(k, true);
      dial.set(k);
      readouts(false);
      chart.cursor();
      twinState(false);
      if (src === "user") settle(); else if (src !== "demo") say(false);
    }
    function label() {
      var live = $(".results-chart__live", fig);
      live.setAttribute("aria-label", (st.metric === "top3" ? "Figure 7, " + st.ds + ": top-3 accuracy of CoreLocker" : "Figure 6, " + st.ds + ": top-1 accuracy of CoreLocker and of random extraction") +
        " against extraction ratio, 0 to 0.05, for ResNet-164, DenseNet-40 and VGG-19. The cursor marks " + xs(st.k) + ".");
      slot(fig, "plate").textContent = st.metric === "top3" ? "figure · Figure 7 · p.12" : "figure · Figure 6 · p.11";
      var grid = slot(fig, "grid");
      if (grid) grid.textContent = (st.metric === "top3" ? "Figure 7" : "Figure 6") + " is plotted every 0.0008, from 0.0001 to 0.0497.";
    }
    function onSeg(key) {
      return function (v) {
        if (demo && !demo.touched) { fig.dataset.touched = "1"; demo.cancel(); }
        st[key] = v;
        fig.setAttribute("data-metric", st.metric);
        if (key !== "model") chart.data(true); else chart.draw(false);
        chart.cursor();
        readouts(true);
        twinState(true);
        label();
        if (rng) rng.set(st.k, true);
        say(true);
      };
    }
    CL.$$(".results-ctl .seg", fig).forEach(function (el) { segs[el.dataset.key] = CL.seg(el, onSeg(el.dataset.key), { value: st[el.dataset.key] }); });

    rng = CL.range(input, function (v) { setK(v, "user"); }, { valuetext: valuetext });
    input.addEventListener("keydown", function (e) {
      if (e.key !== "PageUp" && e.key !== "PageDown") return;
      e.preventDefault();
      setK(st.k + (e.key === "PageUp" ? 8 : -8), "user");
    });
    /* pointer on the face: angle to the nearest detent; the dead zone at the bottom clamps to the nearer end */
    var dragging = false;
    function fromPointer(e) {
      var r = face.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      if (dx * dx + dy * dy < 100) return;
      var a = M.atan2(dx, -dy) * 180 / M.PI;
      setK(a < A0 || a > A0 + SW ? (st.k >= K / 2 ? K : 0) : M.round((a - A0) / SW * K), "user");
    }
    face.addEventListener("pointerdown", function (e) {
      if (e.button) return;
      e.preventDefault();
      input.focus({ preventScroll: true });
      dragging = true;
      try { face.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
      face.classList.add("is-drag");
      fromPointer(e);
    });
    face.addEventListener("pointermove", function (e) { if (dragging) fromPointer(e); });
    function up() { if (!dragging) return; dragging = false; face.classList.remove("is-drag"); settle(); }
    face.addEventListener("pointerup", up);
    face.addEventListener("pointercancel", up);
    face.addEventListener("lostpointercapture", up);

    /* the chart is a second scrubber: press and drag across either panel */
    var liveBox = $(".results-chart__live", fig), scrub = false;
    liveBox.addEventListener("pointerdown", function (e) {
      if (e.button) return;
      var k = chart.kAt(e.clientX, e.clientY);
      if (k == null) return;
      scrub = true;
      try { liveBox.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
      liveBox.classList.add("is-scrub");
      setK(k, "user");
    });
    liveBox.addEventListener("pointermove", function (e) {
      if (!scrub) return;
      var k = chart.kAt(e.clientX, e.clientY);
      if (k != null) setK(k, "user");
    });
    function scrubEnd() { if (!scrub) return; scrub = false; liveBox.classList.remove("is-scrub"); settle(); }
    liveBox.addEventListener("pointerup", scrubEnd);
    liveBox.addEventListener("pointercancel", scrubEnd);
    liveBox.addEventListener("lostpointercapture", scrubEnd);

    function layout() { twins.layout(); chart.build(); }
    layout();
    setK(st.k, "force");
    label();
    CL.onResize(function () { layout(); twinState(false); });
    CL.onReduced(function (r) { if (r && st.k === 0) setK(6, "force"); });

    /* demonstrate once: sweep every detent, 0 to 62 over 2,600 ms, then yield */
    demo = CL.demo(knob, function (token) {
      var last = st.k, t = CL.tween({
        from: st.k, to: K, dur: 2600, ease: CL.ease.inOut, reducedSafe: false,
        onUpdate: function (v) { if (token.cancelled) return; var k = M.round(v); if (k !== last) { last = k; setK(k, "demo"); } },
        onDone: function () { if (!token.cancelled) say(false); }
      });
      return function () { t.cancel(); };
    });
    fig.addEventListener("pointerdown", function (e) { if (!knob.contains(e.target) && demo && !demo.touched) { fig.dataset.touched = "1"; knob.dataset.touched = "1"; demo.cancel(); } }, true);
    fig.addEventListener("keydown", function () { if (demo && !demo.touched) { knob.dataset.touched = "1"; demo.cancel(); } }, true);

    api.state = function (name) {
      if (name === "end") setK(K, "force");
      else if (name === "start") setK(0, "force");
      return { k: st.k, x: X[st.k], ds: st.ds, model: st.model, metric: st.metric };
    };
    api.set = function (o) {
      o = o || {};
      ["ds", "model", "metric"].forEach(function (key) { if (o[key] && segs[key]) segs[key].set(o[key]); });
      if (o.k != null) setK(o.k, "force");
      return api.state();
    };
    api.check = twins.check;
    api.perf = twins.perf;
    api.awake = twins.awake;
    api.sentence = function () { return slot(fig, "say").textContent; };
  }

  /* snapshot for the no-JS fallback: _corelocker/tools/results-static.py writes these into the include */
  api.snapshot = function () {
    var keep = { k: st.k, ds: st.ds, model: st.model, metric: st.metric }, out = {};
    st.k = 6; st.ds = "CIFAR-100"; st.model = "ResNet-164"; st.metric = "top1";
    [["fig6-wide", 700], ["fig6-narrow", 340]].forEach(function (v) {
      var box = document.createElement("div"), ch = Chart(box, { width: v[1], still: true });
      ch.build();
      var s = box.firstChild;
      s.removeAttribute("width"); s.removeAttribute("height");
      s.setAttribute("role", "img"); s.removeAttribute("aria-hidden");
      s.setAttribute("aria-label", "Figure 6, CIFAR-100: top-1 accuracy against extraction ratio, 0 to 0.05. CoreLocker falls to chance; random extraction stays high. The cursor marks 0.0049, where ResNet-164 is at 52.4% with CoreLocker and 75.8% at random.");
      out[v[0]] = box.innerHTML;
    });
    out["fig-tables"] = figTables();
    st.k = keep.k; st.ds = keep.ds; st.model = keep.model; st.metric = keep.metric;
    return out;
  };

  try {
    initDots();
    initT7();
    var dialFig = $(".results-dial");
    if (dialFig) CL.once(dialFig, function () {
      try { initDial(); } catch (err) { root.classList.add("is-static"); CL.report("results dial", err); }
    }, { margin: "150% 0px" });
  } catch (err) {
    root.classList.add("is-static");
    CL.report("results", err);
  }
  CL.sections = CL.sections || {};
  CL.sections["results"] = api;
})();
