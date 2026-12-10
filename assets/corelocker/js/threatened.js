(function () {
  "use strict";
  var CL = window.CL, root = document.getElementById("threatened");
  if (!CL || !root) return;
  var hooks = {};
  try {
    var D = window.CL_DATA || {}, M = D.motivation || { appsStudied: 1468, appsInsecurePct: 41 };

    /* ---------- A: the dot grid (DESIGN.md 4.5). 1,468 dots; the 602 rust ones are the first 602 indices of
       CL.shuffle(indices, CL.rng(54)), so every load draws the same grid. 602 = round(41% of 1,468): derived. */
    var N = M.appsStudied, RUST = Math.round(N * M.appsInsecurePct / 100);
    var isRust = new Uint8Array(N), order = [], i;
    for (i = 0; i < N; i++) order.push(i);
    CL.shuffle(order, CL.rng(54));
    for (i = 0; i < RUST; i++) isRust[order[i]] = 1;

    var gridFig = CL.$(".threatened__grid", root), dotsBox = CL.$(".threatened__dots", root);
    var numEl = CL.$(".threatened__digits", root);
    var canvas = CL.el("canvas", { "class": "threatened__canvas", "aria-hidden": "true" });
    dotsBox.appendChild(canvas);
    var ctx = canvas.getContext("2d"), G = null, baseImg = null, sweep = -1, sweepT0 = 0, sweepH = null;
    var SWEEP = 1200;

    function tok(n) { return getComputedStyle(root).getPropertyValue(n).trim(); }
    function layout() {
      var phone = CL.mq.phone.matches, cols = phone ? 28 : 49, dot = phone ? 5 : 7, gap = 4;
      var rows = Math.ceil(N / cols), avail = dotsBox.clientWidth || 300;
      var cell = dot + gap, s = Math.min(1, (avail + gap) / (cols * cell));
      var w = (cols * cell - gap) * s, h = (rows * cell - gap) * s;
      canvas.style.width = Math.floor(w) + "px"; canvas.style.height = Math.floor(h) + "px";
      var f = CL.fitCanvas(canvas, { cap: 2 });
      G = { cols: cols, rows: rows, cell: cell * s, r: dot * s / 2, w: f.w, h: f.h, dpr: f.dpr, pw: f.pw, ph: f.ph,
            base: tok("--vline"), rust: tok("--rust-l") };
      /* the neutral grid, drawn once */
      baseImg = baseImg || document.createElement("canvas");
      baseImg.width = f.pw; baseImg.height = f.ph;
      var b = baseImg.getContext("2d");
      b.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
      b.clearRect(0, 0, f.w, f.h);
      b.fillStyle = G.base;
      b.beginPath();
      for (var k = 0; k < N; k++) {
        var p = pos(k);
        b.moveTo(p[0] + G.r, p[1]); b.arc(p[0], p[1], G.r, 0, 6.2832);
      }
      b.fill();
    }
    function pos(k) { return [(k % G.cols) * G.cell + G.r, Math.floor(k / G.cols) * G.cell + G.r]; }
    /* front: x of the sweep in CSS px; Infinity = final frame */
    function draw(front) {
      if (!G) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, G.pw, G.ph);
      ctx.drawImage(baseImg, 0, 0);
      ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
      if (front < 0) return;
      ctx.fillStyle = G.rust;
      ctx.beginPath();
      var pop = [];
      for (var k = 0; k < N; k++) {
        if (!isRust[k]) continue;
        var p = pos(k), d = front - p[0];
        if (d < 0) continue;
        if (d < 26 && front !== Infinity) { pop.push([p[0], p[1], 1 + .55 * (1 - d / 26)]); continue; }
        ctx.moveTo(p[0] + G.r, p[1]); ctx.arc(p[0], p[1], G.r, 0, 6.2832);
      }
      ctx.fill();
      pop.forEach(function (q) { ctx.beginPath(); ctx.arc(q[0], q[1], G.r * q[2], 0, 6.2832); ctx.fill(); });
      if (front !== Infinity && front < G.w + 20) {
        /* the scan line, with a soft wake behind it */
        var wake = ctx.createLinearGradient(front - 60, 0, front, 0);
        wake.addColorStop(0, "transparent");
        wake.addColorStop(1, G.rust);
        ctx.globalAlpha = .16; ctx.fillStyle = wake; ctx.fillRect(front - 60, -2, 60, G.h + 4);
        ctx.globalAlpha = .9; ctx.fillStyle = G.rust; ctx.fillRect(front - 1, -6, 1.5, G.h + 12);
        ctx.globalAlpha = 1;
      }
    }
    function finish() { sweep = Infinity; if (sweepH) sweepH.stop(); draw(Infinity); }
    function runSweep() {
      sweep = 0; sweepT0 = performance.now();
      /* the 41% numeral rolls in alongside (core's odometer for the cited statistics) */
      if (numEl && !numEl.hasAttribute("data-count")) { numEl.setAttribute("data-count", String(M.appsInsecurePct)); CL.autowire(numEl.parentNode); }
      sweepH = sweepH || CL.ticker.add(function (t, dt, now) {
        var k = (now - sweepT0) / SWEEP;
        if (k >= 1) { finish(); return; }
        sweep = k;
        draw(CL.lerp(-10, G.w + 30, k));
      }, { el: canvas, autostart: false, name: "threatened-dots" });
      sweepH.start();
    }
    function initGrid() {
      layout();
      draw(CL.reduced ? Infinity : -1);
      if (CL.reduced) { sweep = Infinity; return; }
      CL.demo(gridFig, function () {
        runSweep();
        return function () { if (sweep !== Infinity) finish(); };
      });
    }

    /* ---------- C: the defence cards play once on first sight, again on hover or focus ---------- */
    var arts = [];
    CL.$$(".threatened__card", root).forEach(function (card, n) {
      var art = CL.$(".threatened__art", card), label = art.getAttribute("aria-label");
      arts.push(art);
      function play() {
        if (CL.reduced) return;
        art.classList.remove("is-play", "is-paused");
        void art.getBoundingClientRect();
        art.classList.add("is-play");
      }
      /* a replay control only where it can replay: under reduced motion the drawing stays an image (end frame) */
      art._roles = function () {
        if (CL.reduced) {
          art.setAttribute("role", "img"); art.removeAttribute("tabindex"); art.setAttribute("aria-label", label);
        } else {
          art.setAttribute("role", "button"); art.setAttribute("tabindex", "0"); art.setAttribute("aria-label", "Replay: " + label);
        }
      };
      art._roles();
      /* armed: held on its first frame until the demo plays it; touched first, it shows its end frame */
      function settle() { if (art.classList.contains("is-paused")) art.classList.remove("is-play", "is-paused"); }
      if (!CL.reduced) art.classList.add("is-play", "is-paused");
      CL.demo(card, function () {
        var t = setTimeout(play, n * 240);
        return function () { clearTimeout(t); settle(); };
      }, { threshold: .6 });
      card.addEventListener("pointerdown", settle, true);
      card.addEventListener("keydown", settle, true);
      card.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") play(); });
      art.addEventListener("focus", play);
      art.addEventListener("click", play);
      art.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); play(); }
      });
    });

    /* ---------- D: Table 4 as a filter ---------- */
    var T4 = D.table4, tbody = CL.$(".threatened__table tbody", root), fig4 = CL.$(".threatened__t4", root);
    var rows = CL.$$(".threatened__row", root), resultBox = CL.$(".threatened__result", root);
    var result = CL.$("[data-slot='result']", root), heads = CL.$$("thead th[data-col]", root);
    var on = [false, false, false], total = rows.length;
    rows.forEach(function (r, k) {
      var src = T4 && T4.rows[k];
      r._req = src ? src.req.slice() : r.getAttribute("data-req").split("").map(Number);
      r._ours = src ? !!src.ours : r.classList.contains("is-ours");
      r._name = src ? src.method : CL.$(".threatened__m", r).textContent;
      r._cells = CL.$$("td", r);
    });
    function text(n, sole) { return n === 1 ? "1 of " + total + " methods fits: " + sole + "." : n + " of " + total + " methods fit."; }
    function update(announce) {
      var first = rows.map(function (r) { return r.getBoundingClientRect().top; });
      var keep = [], out = [];
      rows.forEach(function (r) {
        var bad = r._req.some(function (v, c) { return v && on[c]; });
        r.classList.toggle("is-out", bad);
        (bad ? out : keep).push(r);
        r._cells.forEach(function (td, c) { td.classList.toggle("is-on", on[c]); });
      });
      heads.forEach(function (th) { th.classList.toggle("is-on", on[+th.getAttribute("data-col")]); });
      keep.concat(out).forEach(function (r) { tbody.appendChild(r); });
      var n = keep.length;
      rows.forEach(function (r) { r.classList.toggle("is-sole", n === 1 && r === keep[0]); });
      var msg = text(n, n === 1 ? keep[0]._name : "");
      result.textContent = msg;
      resultBox.classList.toggle("is-one", n === 1);
      if (!CL.reduced) {
        /* FLIP: rows slide to their new places */
        rows.forEach(function (r, k) {
          var dy = first[k] - r.getBoundingClientRect().top;
          r.classList.remove("is-flip");
          r.style.transform = dy ? "translateY(" + dy.toFixed(1) + "px)" : "";
        });
        void tbody.offsetHeight;
        rows.forEach(function (r) { r.classList.add("is-flip"); r.style.transform = ""; });
      }
      if (announce) CL.announce(msg);
    }
    var sw = CL.$$(".threatened__sw", root).map(function (btn) {
      var col = +btn.getAttribute("data-col");
      return CL["switch"](btn, function (v) { on[col] = v; update(true); });
    });
    /* demo once on first sight: the constraints switch on one by one (hardware, training, data), 600 ms apart */
    CL.demo(fig4, function (token) {
      var timers = [2, 1, 0].map(function (col, k) {
        return setTimeout(function () {
          if (token.cancelled) return;
          sw[col].set(true, true); on[col] = true; update(false);
        }, 500 + k * 600);
      });
      return function () { timers.forEach(clearTimeout); };
    });

    CL.once(root, initGrid, { margin: "150% 0px" });
    CL.onResize(function () { if (G) { layout(); draw(sweep === Infinity || CL.reduced ? Infinity : sweep < 0 ? -1 : CL.lerp(-10, G.w + 30, sweep)); } });
    CL.onReduced(function (r) {
      arts.forEach(function (a) { a._roles(); });
      if (!r) return;
      if (G) finish();
      arts.forEach(function (a) { a.classList.remove("is-play", "is-paused"); });
    });

    hooks.dots = function () { var r = 0; for (var q = 0; q < N; q++) r += isRust[q]; return { dots: N, rust: r, cols: G && G.cols }; };
    hooks.state = function (name) {
      if (name === "end" || name === "still") { if (!G) initGrid(); finish(); arts.forEach(function (a) { a.classList.remove("is-play", "is-paused"); }); }
      if (name === "filter") { sw.forEach(function (s, c) { s.set(true, true); on[c] = true; }); update(false); }
    };
  } catch (err) {
    root.classList.add("is-static");
    if (CL.report) CL.report("threatened", err); else if (CL.debug) console.warn("threatened", err);
  }
  CL.sections = CL.sections || {};
  CL.sections["threatened"] = hooks;
})();
