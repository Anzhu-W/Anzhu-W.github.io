(function () {
  "use strict";
  var CL = window.CL, root = document.getElementById("trained");
  if (!CL || !root) return;
  var hooks = {};
  try {
    /* The chapter card's ambient lattice: CL.lattice.preset("side") in a side view (pos2), drawn at 10% in
       --steel-l. It ignites column by column (1.2 s, once) when the TRAINED word ignites, then stays static.
       Canvas2D, aria-hidden, created here so it is absent without JS; static under reduced motion. */
    var head = CL.$(".trained__head", root), card = CL.$(".chapter", root);
    var canvas = CL.el("canvas", { "class": "trained__lattice", "aria-hidden": "true" });
    head.insertBefore(canvas, head.firstChild);
    var ctx = canvas.getContext("2d");
    var IGNITE = 1200, FLASH = 560, REST = 0.10;
    var lat = null, base = null, glow = null, fit = null, colX = [], x0 = 0, x1 = 1;
    var phase = "idle", t0 = 0, handle = null;

    function tok(name) { return getComputedStyle(root).getPropertyValue(name).trim(); }
    function layer() { return document.createElement("canvas"); }

    function build() {
      fit = CL.fitCanvas(canvas, { cap: 2 });
      if (!fit.w || !fit.h) return false;
      lat = lat || CL.lattice.preset("side");
      var dpr = fit.dpr, W = fit.pw, H = fit.ph, L = lat.L, n = lat.nodeCount, E = lat.edge, N = lat.node;
      var padX = Math.min(fit.w * 0.1, 120), padY = Math.max(18, fit.h * 0.14);
      var P = lat.pos2({ w: fit.w, h: fit.h, padX: padX, padY: padY });
      colX = [];
      for (var l = 0; l < L; l++) colX.push((padX + l / (L - 1) * (fit.w - 2 * padX)) * dpr);
      x0 = colX[0] - 24 * dpr; x1 = colX[L - 1] + 24 * dpr;
      var steel = tok("--steel-l"), signal = tok("--signal");

      base = base || layer(); glow = glow || layer();
      base.width = glow.width = W; base.height = glow.height = H;
      var b = base.getContext("2d"), g = glow.getContext("2d"), i, k;
      b.setTransform(dpr, 0, 0, dpr, 0, 0); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      b.clearRect(0, 0, fit.w, fit.h); g.clearRect(0, 0, fit.w, fit.h);
      /* edges, batched into four strength buckets */
      b.strokeStyle = steel; b.lineWidth = 0.8; b.lineCap = "round";
      for (k = 0; k < 4; k++) {
        b.globalAlpha = [0.22, 0.4, 0.62, 0.9][k];
        b.beginPath();
        for (i = 0; i < lat.edgeCount; i++) {
          var m = E.mag[i], bucket = m < 0.25 ? 0 : m < 0.45 ? 1 : m < 0.7 ? 2 : 3;
          if (bucket !== k) continue;
          var a = E.a[i], c = E.b[i];
          b.moveTo(P[a * 2], P[a * 2 + 1]); b.lineTo(P[c * 2], P[c * 2 + 1]);
        }
        b.stroke();
      }
      /* neurons: hidden ones sized by importance */
      b.globalAlpha = 1; b.fillStyle = steel;
      g.fillStyle = signal; g.shadowColor = signal; g.shadowBlur = 10 * dpr;
      for (i = 0; i < n; i++) {
        var ly = N.layer[i], r = ly === 0 ? 1.5 : ly === L - 1 ? 2.6 : 1.2 + 1.3 * N.imp[i];
        b.beginPath(); b.arc(P[i * 2], P[i * 2 + 1], r, 0, 6.2832); b.fill();
        g.beginPath(); g.arc(P[i * 2], P[i * 2 + 1], r + 0.6, 0, 6.2832); g.fill();
      }
      return true;
    }

    function slice(img, xa, xb, alpha) {
      if (alpha <= 0.002 || xb <= xa) return;
      ctx.save();
      ctx.beginPath(); ctx.rect(xa, 0, xb - xa, fit.ph); ctx.clip();
      ctx.globalAlpha = alpha; ctx.drawImage(img, 0, 0);
      ctx.restore();
    }
    function render(t) {
      if (!base) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, fit.pw, fit.ph);
      if (t >= IGNITE + FLASH) { slice(base, 0, fit.pw, REST); return; }
      var f = CL.clamp(t / IGNITE), front = CL.lerp(x0, x1, f), band = 110 * fit.dpr;
      slice(base, 0, front, REST);
      slice(base, front - band, front, 0.16 * (1 - f * 0.5));
      slice(base, front - band * 0.35, front, 0.14 * (1 - f * 0.5));
      var w = 16 * fit.dpr;
      colX.forEach(function (cx) {
        var k = (t - (cx - x0) / (x1 - x0) * IGNITE) / FLASH;
        if (k < 0 || k > 1) return;
        var a = (1 - k) * (1 - k);
        slice(glow, cx - w, cx + w, 0.85 * a);
        slice(base, cx - w, cx + w, 0.5 * a);
      });
    }
    function still() { phase = "done"; if (handle) handle.stop(); render(Infinity); }
    function tick(t, dt, now) {
      var e = now - t0;
      render(e);
      if (e >= IGNITE + FLASH) still();
    }
    function ignite() {
      if (phase !== "idle") return;
      if (CL.reduced || !base) { still(); return; }
      phase = "run";
      t0 = performance.now();
      handle = handle || CL.ticker.add(tick, { el: canvas, autostart: false, name: "trained-lattice" });
      handle.start();
    }

    function init() {
      if (!build()) return;
      render(phase === "done" || CL.reduced ? Infinity : -1);
      if (CL.reduced) { still(); return; }
      if (card.classList.contains("is-in")) { ignite(); return; }
      var mo = new MutationObserver(function () {
        if (card.classList.contains("is-in")) { mo.disconnect(); ignite(); }
      });
      mo.observe(card, { attributes: true, attributeFilter: ["class"] });
    }
    CL.once(root, init, { margin: "150% 0px" });
    /* depth: the lattice drifts a little slower than the page (none under reduced motion) */
    CL.progress(head, function (p) {
      canvas.style.transform = CL.reduced ? "" : "translate3d(0," + ((0.5 - p) * 44).toFixed(1) + "px,0)";
    }, { mode: "pass" });
    CL.onResize(function () {
      if (!lat) return;
      if (build()) render(phase === "run" ? performance.now() - t0 : phase === "done" ? Infinity : -1);
    });
    CL.onReduced(function (r) { if (r && lat) still(); });
    hooks.state = function (name) { if (!lat) init(); if (name === "still" || name === "end") still(); };
  } catch (err) {
    root.classList.add("is-static");
    if (CL.report) CL.report("trained", err); else if (CL.debug) console.warn("trained", err);
  }
  CL.sections = CL.sections || {};
  CL.sections["trained"] = hooks;
})();
