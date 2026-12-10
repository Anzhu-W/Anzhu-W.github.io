/* guarantees.js: #guarantees (ticket T4, DESIGN.md 4.11).
   The Figure 5 fleet: 80 networks drawn once into an offscreen canvas; a scan line applies the key's effect
      (ink fades to max(.08, 1 - drop), a fixed 6 px --key-d hatch darkens with drop). Values come from CL_DATA.fig5 only. */
(function () {
  "use strict";
  var CL = window.CL, root = document.getElementById("guarantees");
  if (!CL || !root) return;
  var M = Math, D = window.CL_DATA || {}, api = {};

  /* ---------------- the fleet ---------------- */
  function fleet() {
    var F = D.fig5, fig = CL.$(".guarantees-fleet__fig", root), plot = fig && CL.$(".guarantees-fleet__plot", fig), cv = plot && CL.$("canvas", plot);
    if (!F || !cv) throw new Error("guarantees: no Figure 5 data or canvas");
    var NR = F.width.length, NC = F.depth.length, cells = [], i, r, c;
    for (r = 0; r < NR; r++) for (c = 0; c < NC; c++) {
      var wi = NR - 1 - r;   /* row 0 is the widest network (8,000) */
      cells.push({ r: r, c: c, depth: F.depth[c], width: F.width[wi], v: F.drop[wi][c], e: 0, rl: -1 });
    }
    /* the table behind the chart, rebuilt from CL_DATA.fig5 */
    var tb = CL.$(".guarantees-fleet__tbl tbody", fig);
    if (tb) {
      var rows = "";
      for (r = NR - 1; r >= 0; r--) {
        rows += "<tr><th scope=\"row\">" + CL.fmt.num(F.width[r]) + "</th>" + F.drop[r].map(function (v) { return "<td>" + v.toFixed(3) + "</td>"; }).join("") + "</tr>";
      }
      tb.innerHTML = rows;
    }

    var ctx = cv.getContext("2d"), ink = document.createElement("canvas"), hat = document.createElement("canvas"), base = document.createElement("canvas");
    var g = null, swept = false, scan = -1, sweepTw = null, sweepT0 = 0, handle = null;
    var cs = getComputedStyle(root), INK = cs.getPropertyValue("--ink").trim() || "#0F1A24", KEY = cs.getPropertyValue("--key-d").trim() || "#B0246F";
    var RULE = cs.getPropertyValue("--line").trim() || "#D3DBE2";
    function alpha(hex, a) {
      var h = hex.replace("#", ""), n = parseInt(h.length === 3 ? h.replace(/(.)/g, "$1$1") : h, 16);
      return "rgba(" + (n >> 16 & 255) + "," + (n >> 8 & 255) + "," + (n & 255) + "," + a + ")";
    }

    function build() {
      var fit = CL.fitCanvas(cv, { cap: 2 });
      if (fit.w < 20) return false;
      var dpr = fit.dpr, W = fit.pw, Hh = fit.ph, lite = fit.w < 520;
      g = { W: W, H: Hh, dpr: dpr, cw: W / NC, ch: Hh / NR, lite: lite };
      [ink, hat, base].forEach(function (x) { x.width = W; x.height = Hh; });
      var ic = ink.getContext("2d"), hc = hat.getContext("2d"), bc = base.getContext("2d");
      /* cell separators */
      bc.strokeStyle = RULE; bc.lineWidth = M.max(1, dpr * .75);
      for (c = 1; c < NC; c++) { var x = M.round(c * g.cw) + .5; bc.beginPath(); bc.moveTo(x, 0); bc.lineTo(x, Hh); bc.stroke(); }
      for (r = 1; r < NR; r++) { var y = M.round(r * g.ch) + .5; bc.beginPath(); bc.moveTo(0, y); bc.lineTo(W, y); bc.stroke(); }
      cells.forEach(function (cl) {
        var x0 = cl.c * g.cw, y0 = cl.r * g.ch;
        cl.x = M.round(x0); cl.y = M.round(y0); cl.w = M.round(x0 + g.cw) - cl.x; cl.h = M.round(y0 + g.ch) - cl.y;
        /* the mini network: input, {depth} hidden columns of width/1000 dots, output */
        var padX = cl.w * (lite ? .16 : .1), padY = cl.h * (lite ? .2 : .16), cols = cl.depth + 2, n = cl.width / 1000;
        var colX = function (k) { return cl.x + padX + k * (cl.w - 2 * padX) / (cols - 1); };
        var counts = [];
        for (var k = 0; k < cols; k++) counts.push(k === 0 ? 3 : k === cols - 1 ? 2 : n);
        var dotY = function (cnt, j) { return cnt === 1 ? cl.y + cl.h / 2 : cl.y + padY + j * (cl.h - 2 * padY) / (cnt - 1); };
        if (!lite) {
          ic.strokeStyle = INK; ic.globalAlpha = .32; ic.lineWidth = .5 * dpr;
          ic.beginPath();
          for (k = 0; k < cols - 1; k++) {
            for (var a = 0; a < counts[k]; a++) for (var b = 0; b < counts[k + 1]; b++) {
              ic.moveTo(colX(k), dotY(counts[k], a)); ic.lineTo(colX(k + 1), dotY(counts[k + 1], b));
            }
          }
          ic.stroke();
        }
        ic.globalAlpha = 1; ic.fillStyle = INK;
        var rad = M.max(.55 * dpr, M.min(1.5 * dpr, (cl.h - 2 * padY) / M.max(1, n - 1) * .26, (cl.w - 2 * padX) / (cols - 1) * .34));
        for (k = 0; k < cols; k++) for (var j = 0; j < counts[k]; j++) {
          ic.beginPath(); ic.arc(colX(k), dotY(counts[k], j), rad * (k === 0 || k === cols - 1 ? .8 : 1), 0, 2 * M.PI); ic.fill();
        }
        /* the key's hatch: 45 degree lines 6 px apart, opacity grows with the accuracy drop (0 to .55),
           phase shifted 3 px per column so neighbouring cells never line up into a moire */
        if (cl.v > .01) {
          hc.save();
          hc.beginPath(); hc.rect(cl.x, cl.y, cl.w, cl.h); hc.clip();
          hc.strokeStyle = KEY; hc.lineWidth = .9 * dpr; hc.globalAlpha = .55 * M.min(1, cl.v);
          var step = 6 * dpr * M.SQRT2, ph = (cl.c * 3 * dpr) % step;
          hc.beginPath();
          for (var s = -cl.h - step + ph; s < cl.w + cl.h; s += step) { hc.moveTo(cl.x + s, cl.y + cl.h); hc.lineTo(cl.x + s + cl.h, cl.y); }
          hc.stroke();
          hc.restore();
        }
      });
      draw(performance.now());
      return true;
    }
    function relight(cl, now) {
      if (cl.rl < 0 || CL.reduced) return 0;
      var dt = now - cl.rl;
      if (dt < 120) return dt / 120;
      if (dt < 520) return 1;
      if (dt < 1120) return 1 - CL.ease.inOut((dt - 520) / 600);
      cl.rl = -1;
      return 0;
    }
    function draw(now) {
      if (!g) return false;
      var busy = false;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, g.W, g.H);
      ctx.globalAlpha = 1;
      ctx.drawImage(base, 0, 0);
      cells.forEach(function (cl) {
        var e = cl.e, rl = relight(cl, now);
        if (rl > 0) busy = true;
        var hatchA = e * (1 - rl * .85);
        if (hatchA > .004 && cl.v > .01) { ctx.globalAlpha = hatchA; ctx.drawImage(hat, cl.x, cl.y, cl.w, cl.h, cl.x, cl.y, cl.w, cl.h); }
        var a = CL.lerp(1, M.max(.08, 1 - cl.v), e);
        a = CL.lerp(a, 1, rl);
        ctx.globalAlpha = a;
        ctx.drawImage(ink, cl.x, cl.y, cl.w, cl.h, cl.x, cl.y, cl.w, cl.h);
      });
      ctx.globalAlpha = 1;
      if (scan >= 0 && scan <= 1) {
        busy = true;
        var X = scan * g.W, band = 64 * g.dpr, grd = ctx.createLinearGradient(X - band, 0, X, 0);
        grd.addColorStop(0, alpha(KEY, 0));
        grd.addColorStop(1, alpha(KEY, .16));
        ctx.fillStyle = grd;
        ctx.fillRect(X - band, 0, band, g.H);
        ctx.fillStyle = KEY;
        ctx.fillRect(M.round(X), 0, M.max(1, g.dpr), g.H);
      }
      return busy;
    }
    function setEffects(sc) {
      cells.forEach(function (cl) {
        var k = CL.clamp((sc * g.W - cl.x) / (cl.w * 1.6));
        cl.e = CL.ease.out(k);
      });
    }
    function finish(fade) {
      if (swept) return;
      swept = true; scan = -1;
      if (sweepTw) { sweepTw.cancel(); sweepTw = null; }
      if (fade && !CL.reduced && g) {
        var from = cells.map(function (cl) { return cl.e; });
        CL.tween({ dur: 200, ease: CL.ease.linear, onUpdate: function (v) { cells.forEach(function (cl, k) { cl.e = CL.lerp(from[k], 1, v); }); draw(performance.now()); } });
      } else cells.forEach(function (cl) { cl.e = 1; });
      fig.classList.add("is-drawn");
      if (g) draw(performance.now());
    }
    function sweep(token) {
      if (swept || !g) { finish(false); return null; }
      sweepT0 = performance.now();
      sweepTw = CL.tween({
        dur: 1600, ease: CL.ease.linear, reducedSafe: true,
        onUpdate: function (v) { if (token.cancelled) return; scan = v; setEffects(v); draw(performance.now()); },
        onDone: function () { scan = -1; setEffects(1.7); swept = true; sweepTw = null; draw(performance.now()); setTimeout(function () { fig.classList.add("is-drawn"); }, 60); }
      });
      return function () { finish(true); };
    }
    handle = CL.ticker.add(function (t, dt, now) { if (!draw(now)) handle.stop(); }, { el: plot, autostart: false, name: "guarantees-fleet" });

    /* the keyboard grid of real buttons over the cells */
    var grid = CL.el("div", { "class": "guarantees-fleet__grid", role: "grid", "aria-label": "Figure 5 as a grid of 80 networks. Use the arrow keys to read each network’s accuracy drop." });
    var btns = [];
    for (r = 0; r < NR; r++) {
      var row = CL.el("div", { role: "row" });
      for (c = 0; c < NC; c++) {
        (function (cl) {
          var label = cl.depth + " hidden layers × " + CL.fmt.num(cl.width) + " neurons: accuracy drop " + cl.v.toFixed(3);
          var b = CL.el("button", { type: "button", tabindex: cl.r === 0 && cl.c === 0 ? "0" : "-1", "aria-label": label });
          b._cl = cl;
          btns.push(b);
          row.appendChild(CL.el("div", { role: "gridcell" }, b));
        })(cells[r * NC + c]);
      }
      grid.appendChild(row);
    }
    plot.appendChild(grid);
    function tip(b) {
      var cl = b._cl;
      CL.tip.show(b, CL.el("p", { "class": "cl-tip__label guarantees-tip" }, [
        cl.depth + " hidden layers × " + CL.fmt.num(cl.width) + " neurons: accuracy drop ", CL.el("span", { "class": "guarantees-tip__v", text: cl.v.toFixed(3) }),
        " ", CL.el("span", { "class": "guarantees-tip__src", text: "(decoded from Figure 5’s colours)" })
      ]));
      if (!CL.reduced && swept) { cl.rl = performance.now(); handle.start(); }
    }
    /* touch: the focus that a tap causes does not open the tip (the click does), and the click closes the tip only
       when it was already open before this tap began */
    var touchAt = -1e9, openAtDown = null;
    grid.addEventListener("pointerdown", function (e) {
      var b = e.target.closest && e.target.closest("button");
      if (e.pointerType === "touch" || e.pointerType === "pen") touchAt = performance.now();
      openAtDown = b && CL.tip.target === b ? b : null;
    }, true);
    grid.addEventListener("focusin", function (e) {
      var b = e.target.closest("button");
      if (b && b._cl && performance.now() - touchAt >= 500) tip(b);
    });
    grid.addEventListener("focusout", function (e) { var b = e.target.closest("button"); if (b && CL.tip.target === b) CL.tip.hide(); });
    grid.addEventListener("pointerover", function (e) { var b = e.target.closest && e.target.closest("button"); if (b && b._cl && e.pointerType !== "touch" && CL.tip.target !== b) tip(b); });
    grid.addEventListener("pointerleave", function (e) { if (e.pointerType !== "touch" && CL.tip.target && CL.tip.target._cl) CL.tip.hide(); });
    grid.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b || !b._cl) return;
      if (e.detail && openAtDown === b) CL.tip.hide(); else tip(b);
      openAtDown = null;
    });
    grid.addEventListener("keydown", function (e) {
      var b = e.target.closest("button");
      if (!b || !b._cl) return;
      var cl = b._cl, rr = cl.r, cc = cl.c;
      switch (e.key) {
        case "ArrowRight": cc = M.min(NC - 1, cc + 1); break;
        case "ArrowLeft": cc = M.max(0, cc - 1); break;
        case "ArrowDown": rr = M.min(NR - 1, rr + 1); break;
        case "ArrowUp": rr = M.max(0, rr - 1); break;
        case "Home": cc = 0; if (e.ctrlKey) rr = 0; break;
        case "End": cc = NC - 1; if (e.ctrlKey) rr = NR - 1; break;
        case "PageUp": rr = 0; break;
        case "PageDown": rr = NR - 1; break;
        default: return;
      }
      e.preventDefault();
      var nb = btns[rr * NC + cc];
      if (nb === b) return;
      b.tabIndex = -1; nb.tabIndex = 0; nb.focus();
    });

    var built = false;
    function size() { try { built = build() || built; } catch (e) { CL.report("guarantees fleet", e); } }
    if (window.ResizeObserver) new ResizeObserver(size).observe(plot); else CL.onResize(size);
    size();
    if (CL.reduced) finish(false);
    var demo = CL.demo(fig, function (token) { return sweep(token); });
    ["pointerdown", "keydown", "touchstart", "wheel"].forEach(function (n) {
      fig.addEventListener(n, function () { if (!swept && !sweepTw) finish(true); }, { capture: true, passive: true });
    });
    CL.onReduced(function (on) { if (on) finish(false); });
    api.fleet = { state: function () { return { swept: swept, touched: demo.touched, built: built }; }, finish: function () { finish(false); } };
  }

  try {
    CL.once(root, function () {
      try { fleet(); } catch (e) { root.classList.add("is-static"); CL.report("guarantees fleet", e); }
    }, { margin: "150% 0px" });
  } catch (err) {
    root.classList.add("is-static");
    CL.report("guarantees", err);
  }
  CL.sections = CL.sections || {};
  CL.sections.guarantees = api;
})();
