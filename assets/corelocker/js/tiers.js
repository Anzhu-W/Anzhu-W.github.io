/* tiers.js: #tiers, VI.2 Usage tiers (ticket T5). DESIGN.md 4.13.
   Figure 6's CIFAR-100 ResNet-164 line stretches and settles into Table 5's staircase; a band picker answers
   "which key releases this much utility"; four tier cards price the same model. */
(function () {
  "use strict";
  var CL = window.CL, root = document.getElementById("tiers");
  if (!CL || !root) return;
  var D = window.CL_DATA, M = Math, api = {}, uid = 0;
  var MODELS = ["ResNet-164", "DenseNet-40", "ViT"];
  var DEF = { "ResNet-164": [0, .003, .005, .01], "DenseNet-40": [0, .002, .005, .01], "ViT": [0, .01, .015, .02] };
  var TIERS = ["holder", "pro", "basic", "free"], PIN = { holder: "KEY HOLDER", pro: "PRO", basic: "BASIC", free: "FREE" };
  var FULL = { "ResNet-164": "ResNet-164", "DenseNet-40": "DenseNet-40", "ViT": "Vision Transformer (ViT)" };
  var st = { model: "ResNet-164", band: null };
  function $(s, r) { return CL.$(s, r || root); }
  function $$(s, r) { return CL.$$(s, r || root); }
  function tab(m) { return D.tiers[m || st.model]; }
  function rs(r) { return CL.fmt.ratio(r, 4); }
  function pct(v) { return CL.fmt.pct(v, 1); }
  function bkey(b) { return b ? b[0] + "-" + b[1] : ""; }
  function btext(k) { var p = k.split("-"); return p[0] + " to " + p[1] + "%"; }
  function bandsOf(m) {
    var out = [];
    tab(m).rows.forEach(function (r) { var k = bkey(r.band); if (k && out.indexOf(k) < 0) out.push(k); });
    return out.sort(function (a, b) { return +b.split("-")[0] - +a.split("-")[0]; });
  }
  function rowsIn(k, m) { return tab(m).rows.filter(function (r) { return bkey(r.band) === k; }); }
  function rowAt(r, m) { return tab(m).rows.filter(function (x) { return M.abs(x.r - r) < 1e-9; })[0]; }
  function bandR(m, band) { var q = band ? rowsIn(band, m) : []; return q.length ? q[0].r : null; }
  function movedTier(m, band) {
    var r = bandR(m, band), d = DEF[m];
    if (r == null) return null;
    return r <= d[1] ? "pro" : r >= d[3] ? "free" : "basic";
  }
  function tierR(tier, m, band) {
    var r = DEF[m][TIERS.indexOf(tier)];
    if (band && tier === movedTier(m, band)) r = bandR(m, band);
    return r;
  }
  function retrigger(el, cls) {
    if (!el || CL.reduced) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
  }

  /* ---------- the staircase (SVG) ---------- */
  var F6 = D.fig6["CIFAR-100"].corelocker["ResNet-164"], FX = D.fig6.x;
  function domainOf(m) {
    var step = m === "ViT" ? .005 : .0005, max = m === "ViT" ? .02 : .01;
    return { a: -step / 2, b: max + step / 2, step: step, max: max };
  }
  function Stairs(box, o) {
    o = o || {};
    var svg = null, geo = null, G = null, model = null, rows = null, ys = null, tag = o.tag || String(++uid);
    var ent = { draw: 1, d: 1, line: 0, stair: 1, band: 1 }, hover = null, sel = null;
    function geom(w) {
      var wide = w >= 480, ml = wide ? 44 : 34, mr = wide ? 88 : 76;
      var h = M.round(wide ? CL.clamp(w * .72, 380, 500) : CL.clamp(w * 1.1, 330, 420));
      return { w: w, h: h, wide: wide, p: { x: ml, y: 46, w: w - ml - mr, h: h - 46 - 50 } };
    }
    function Y(v) { var p = geo.p; return p.y + p.h * (1 - v / 85); }
    function X(v, d0, d1) { var p = geo.p, d = domainOf(model); d0 = d0 == null ? d.a : d0; d1 = d1 == null ? d.b : d1; return p.x + p.w * (v - d0) / (d1 - d0); }
    function svgEl(tagName, attrs, parent) { return CL.svg(tagName, attrs, parent); }
    function build(m, mode) {
      var w = M.round(o.width || box.clientWidth);
      if (!w) return;
      model = m; rows = tab(m).rows; geo = geom(w);
      var p = geo.p, d = domainOf(m), still = !!o.width, hid = "tiers-hatch-" + tag + (still ? "" : "-" + (++uid)), cid = "tiers-clip-" + tag + (still ? "" : "-" + uid);
      var s = svgEl("svg", { viewBox: "0 0 " + w + " " + geo.h, width: w, height: geo.h, "class": "tiers-sx", focusable: "false", "aria-hidden": "true" });
      G = { bands: {}, tread: [], rise: [], dot: [], pins: {}, ticksA: [] };
      var defs = svgEl("defs", {}, s), pat = svgEl("pattern", { id: hid, width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs);
      svgEl("line", { x1: 0, y1: 0, x2: 0, y2: 6, "class": "tiers-sx__hatch" }, pat);
      var cp = svgEl("clipPath", { id: cid }, defs);
      svgEl("rect", { x: p.x, y: p.y - 10, width: p.w + 1, height: p.h + 10 }, cp);
      var t = tab(m);
      svgEl("text", { x: p.x, y: 18, "class": "tiers-sx__ttl", text: (m === "ViT" ? "VIT" : m.toUpperCase()) + " · " + t.table.toUpperCase() + " · CIFAR-100" }, s);
      G.bandG = svgEl("g", {}, s);
      bandsOf(m).forEach(function (k, i) {
        var lo = +k.split("-")[0], hi = +k.split("-")[1], g = svgEl("g", { "class": "tiers-sx__band" + (i % 2 ? "" : " is-hatch"), "data-band": k }, G.bandG);
        svgEl("rect", { x: p.x, y: Y(hi).toFixed(1), width: p.w, height: (Y(lo) - Y(hi)).toFixed(1), "class": "tiers-sx__bg" }, g);
        if (!(i % 2)) svgEl("rect", { x: p.x, y: Y(hi).toFixed(1), width: p.w, height: (Y(lo) - Y(hi)).toFixed(1), fill: "url(#" + hid + ")" }, g);
        svgEl("text", { x: p.x + p.w + 8, y: (Y((lo + hi) / 2) + 3.5).toFixed(1), text: btext(k) }, g);
        G.bands[k] = g;
      });
      for (var v = 0; v <= 80; v += 20) {
        svgEl("line", { x1: p.x - 4, x2: p.x, y1: Y(v), y2: Y(v), "class": "tiers-sx__tick" }, s);
        svgEl("text", { x: p.x - 8, y: Y(v) + 3.5, "text-anchor": "end", text: v === 80 ? "80%" : String(v) }, s);
      }
      svgEl("line", { x1: p.x, x2: p.x + p.w, y1: Y(0), y2: Y(0), "class": "tiers-sx__base" }, s);
      G.tB = svgEl("g", {}, s);
      /* five steps on a wide chart; on a narrow one only 0, the middle and the end, so 12 px labels never touch */
      var nq = geo.wide ? 5 : 2;
      for (var q = 0; q <= nq; q++) {
        var tv = d.max * q / nq, tx = X(tv);
        svgEl("line", { x1: tx, x2: tx, y1: Y(0), y2: Y(0) + 4, "class": "tiers-sx__tick" }, G.tB);
        svgEl("text", { x: tx, y: Y(0) + 17, "text-anchor": "middle", text: q ? CL.fmt.ratio(tv, 3) : "0" }, G.tB);
      }
      svgEl("text", { x: p.x + p.w, y: Y(0) + 36, "text-anchor": "end", text: "Extraction ratio" }, s);
      if (mode === "entry") {
        G.tA = svgEl("g", {}, s);
        for (q = 0; q <= 5; q++) {
          var tg = svgEl("g", {}, G.tA);
          svgEl("line", { x1: 0, x2: 0, y1: Y(0), y2: Y(0) + 4, "class": "tiers-sx__tick" }, tg);
          svgEl("text", { x: 0, y: Y(0) + 17, "text-anchor": "middle", text: q ? (q / 100).toFixed(2) : "0" }, tg);
          G.ticksA.push(tg);
        }
        G.line = svgEl("path", { "class": "tiers-sx__line", "clip-path": "url(#" + cid + ")", pathLength: 1, "stroke-dasharray": "1 1" }, s);
      }
      G.stairs = svgEl("g", {}, s);
      rows.forEach(function (r, i) {
        if (i < rows.length - 1) G.rise.push(svgEl("line", { "class": "tiers-sx__rise" }, G.stairs));
      });
      rows.forEach(function () { G.tread.push(svgEl("line", { "class": "tiers-sx__tread" }, G.stairs)); });
      var dotR = p.w * d.step / (d.b - d.a) < 16 ? 0 : 2.4;
      rows.forEach(function () { G.dot.push(svgEl("circle", { r: dotR, "class": "tiers-sx__dot" }, G.stairs)); });
      G.pinG = svgEl("g", {}, G.stairs);
      TIERS.forEach(function (tier) {
        var g = svgEl("g", { "class": "tiers-sx__pin" + (tier === "basic" ? " is-basic" : ""), "data-tier": tier }, G.pinG);
        svgEl("line", { x1: 0, x2: 0, y1: -5, y2: -11 }, g);
        G.pins[tier] = { g: g, t: svgEl("text", { x: 0, y: -15, "class": "tiers-sx__pint", text: PIN[tier] }, g) };
      });
      if (!still) {
        G.plot = svgEl("rect", { x: p.x, y: p.y, width: p.w, height: p.h, "class": "tiers-sx__plot" }, s);
        G.drag = svgEl("rect", { x: 0, y: p.y, width: p.x, height: p.h, "class": "tiers-sx__drag" }, s);
        svgEl("rect", { x: p.x + p.w + 2, y: p.y, width: geo.w - p.x - p.w - 2, height: p.h, "class": "tiers-sx__drag" }, s);
      }
      ys = rows.map(function (r) { return r.acc; });
      if (svg && svg.parentNode === box && mode === "fade" && !CL.reduced) {
        var old = svg;
        old.classList.add("is-out");
        s.classList.add("is-in");
        box.appendChild(s);
        setTimeout(function () { if (old.parentNode) old.parentNode.removeChild(old); }, CL.dur.fade + 60);
      } else if (svg && svg.parentNode === box) box.replaceChild(s, svg);
      else { box.textContent = ""; box.appendChild(s); }
      svg = s;
      if (mode === "entry") { ent.draw = 0; ent.d = 0; ent.line = 1; ent.stair = 0; ent.band = 0; }
      else { ent.draw = 1; ent.d = 1; ent.line = 0; ent.stair = 1; ent.band = 1; }
      place();
      pins(false);
      apply();
      mark();
      if (!still) wire(s);
    }
    function place() {
      var d = domainOf(model), h = d.step / 2;
      rows.forEach(function (r, i) {
        var x0 = X(r.r - h), x1 = X(r.r + h), y = Y(ys[i]), tr = G.tread[i];
        tr.setAttribute("x1", (x0 + .5).toFixed(1)); tr.setAttribute("x2", (x1 - .5).toFixed(1));
        tr.setAttribute("y1", y.toFixed(1)); tr.setAttribute("y2", y.toFixed(1));
        G.dot[i].setAttribute("cx", X(r.r).toFixed(1)); G.dot[i].setAttribute("cy", y.toFixed(1));
        if (i < rows.length - 1) {
          var rz = G.rise[i];
          rz.setAttribute("x1", x1.toFixed(1)); rz.setAttribute("x2", x1.toFixed(1));
          rz.setAttribute("y1", y.toFixed(1)); rz.setAttribute("y2", Y(ys[i + 1]).toFixed(1));
        }
      });
    }
    function pins(animate) {
      if (!G) return;
      if (svg) svg.classList.toggle("is-anim", !!animate && !CL.reduced);
      var list = TIERS.map(function (tier) {
        var r = tierR(tier, model, sel), i = -1;
        rows.forEach(function (x, j) { if (M.abs(x.r - r) < 1e-9) i = j; });
        return { tier: tier, x: X(r), y: Y(ys[i]), w: PIN[tier].length * 7.5 + 8 };
      }).sort(function (a, b) { return a.x - b.x; });
      var lastR = -1e9, lift = 0, p = geo.p, em = movedTier(model, sel) || "basic";
      TIERS.forEach(function (tier) { G.pins[tier].g.classList.toggle("is-basic", tier === em); });
      list.forEach(function (it, j) {
        var anchor = j === 0 ? "start" : j === list.length - 1 && it.x > p.x + p.w - it.w / 2 ? "end" : "middle";
        var left = anchor === "start" ? it.x - 4 : anchor === "end" ? it.x - it.w : it.x - it.w / 2;
        lift = left < lastR ? lift + 14 : 0;
        lastR = left + it.w;
        var pn = G.pins[it.tier];
        pn.t.setAttribute("text-anchor", anchor);
        pn.t.setAttribute("x", anchor === "start" ? -4 : 0);
        pn.t.setAttribute("y", -15 - lift);
        pn.g.firstChild.setAttribute("y2", -11 - lift);
        pn.g.style.transform = "translate(" + it.x.toFixed(1) + "px," + it.y.toFixed(1) + "px)";
      });
    }
    function apply() {
      if (!G) return;
      var dd = domainOf(model), d0 = CL.lerp(0, dd.a, ent.d), d1 = CL.lerp(.05, dd.b, ent.d);
      G.bandG.style.opacity = ent.band;
      G.stairs.style.opacity = ent.stair;
      G.tB.style.opacity = ent.stair > 0 ? ent.stair : ent.d >= 1 ? 1 : M.max(0, (ent.d - .6) / .4);
      if (G.line) {
        var dstr = "";
        for (var k = 0; k < FX.length; k++) dstr += (k ? "L" : "M") + X(FX[k], d0, d1).toFixed(1) + " " + Y(F6[k]).toFixed(1);
        G.line.setAttribute("d", dstr);
        G.line.setAttribute("stroke-dashoffset", (1 - ent.draw).toFixed(4));
        G.line.style.opacity = ent.line;
        G.ticksA.forEach(function (tg, q) {
          var x = X(q / 100, d0, d1), out = x > geo.p.x + geo.p.w + 1;
          tg.setAttribute("transform", "translate(" + x.toFixed(1) + " 0)");
          tg.style.opacity = out ? 0 : M.max(0, 1 - ent.d * 1.6);
        });
      }
    }
    function mark() {
      if (!G) return;
      Object.keys(G.bands).forEach(function (k) {
        G.bands[k].classList.toggle("is-sel", k === sel);
        G.bands[k].classList.toggle("is-hover", k === hover && k !== sel);
      });
      rows.forEach(function (r, i) {
        var hit = !!sel && bkey(r.band) === sel;
        G.tread[i].classList.toggle("is-hit", hit);
        G.dot[i].classList.toggle("is-hit", hit);
      });
    }
    function bandAt(clientY, snap) {
      var r = svg.getBoundingClientRect(), y = (clientY - r.top) * geo.h / r.height, v = (1 - (y - geo.p.y) / geo.p.h) * 85;
      var keys = bandsOf(model), best = null, bd = 1e9;
      keys.forEach(function (k) {
        var lo = +k.split("-")[0], hi = +k.split("-")[1], dist = v < lo ? lo - v : v >= hi ? v - hi : 0;
        if (dist < bd) { bd = dist; best = k; }
      });
      return snap || bd === 0 ? best : null;
    }
    function treadNear(e) {
      var r = svg.getBoundingClientRect(), sc = geo.w / r.width, x = (e.clientX - r.left) * sc, y = (e.clientY - r.top) * sc, d = domainOf(model);
      for (var i = 0; i < rows.length; i++) {
        if (M.abs(x - X(rows[i].r)) <= (X(d.step) - X(0)) / 2 && M.abs(y - Y(ys[i])) < 14) {
          return { i: i, x: r.left + X(rows[i].r) / sc, y: r.top + Y(ys[i]) / sc };
        }
      }
      return null;
    }
    function tipFor(i) {
      var r = rows[i], t = tab(model);
      return CL.el("div", { "class": "tiers-tip" }, [
        CL.el("p", { "class": "tiers-tip__h", text: t.table + " · " + model }),
        CL.el("p", { "class": "tiers-tip__v", text: "Extraction ratio " + rs(r.r) + ": " + pct(r.acc) }),
        CL.el("p", { "class": "tiers-tip__b", text: r.band ? "Printed range " + r.band[0] + " to " + r.band[1] + "%" : "The full model" })
      ]);
    }
    function wire(s) {
      var dragging = false, last = null;
      function setHover(k) { if (k !== hover) { hover = k; mark(); } }
      G.plot.addEventListener("pointermove", function (e) {
        if (e.pointerType === "touch") return;
        var tn = treadNear(e);
        if (tn) { CL.tip.show({ x: tn.x, y: tn.y }, tipFor(tn.i)); setHover(null); }
        else { if (CL.tip.target && !CL.tip.target.getBoundingClientRect) CL.tip.hide(); setHover(bandAt(e.clientY, false)); }
      });
      G.plot.addEventListener("pointerleave", function () { setHover(null); if (CL.tip.target && !CL.tip.target.getBoundingClientRect) CL.tip.hide(); });
      G.plot.addEventListener("click", function (e) { var k = bandAt(e.clientY, false); if (k && o.onBand) o.onBand(k, true); });
      CL.$$(".tiers-sx__drag", s).forEach(function (dr) {
        dr.addEventListener("pointerdown", function (e) {
          e.preventDefault();
          dragging = true; last = null;
          try { dr.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
          var k = bandAt(e.clientY, true);
          if (k && o.onBand) { last = k; o.onBand(k, false); }
        });
        dr.addEventListener("pointermove", function (e) {
          if (!dragging) { setHover(bandAt(e.clientY, true)); return; }
          var k = bandAt(e.clientY, true);
          if (k && k !== last && o.onBand) { last = k; o.onBand(k, false); }
        });
        function up() { if (!dragging) return; dragging = false; if (last && o.onBand) o.onBand(last, true); }
        dr.addEventListener("pointerup", up);
        dr.addEventListener("pointercancel", up);
        dr.addEventListener("pointerleave", function () { if (!dragging) setHover(null); });
      });
    }
    var morph = null;
    function setModel(m) {
      if (morph) { morph.cancel(); morph = null; }
      var from = ys ? ys.slice() : null, prev = model;
      if (CL.reduced || !from || prev === "ViT" || m === "ViT") { build(m, CL.reduced ? "" : "fade"); return; }
      build(m, "");
      var to = ys.slice();
      ys = from.slice();
      place(); pins(false);
      morph = CL.tween({
        dur: CL.dur.data, ease: CL.ease.out,
        onUpdate: function (v) { for (var i = 0; i < ys.length; i++) ys[i] = from[i] + (to[i] - from[i]) * v; place(); pins(false); },
        onDone: function () { morph = null; ys = to; place(); pins(false); }
      });
    }
    var entryTw = null;
    function entry(token, done) {
      if (!G || !G.line) return;
      var steps = [
        [600, CL.ease.out, function (v) { ent.draw = v; }],
        [700, CL.ease.inOut, function (v) { ent.d = v; }],
        [500, CL.ease.inOut, function (v) { ent.line = 1 - v; ent.stair = v; }],
        [400, CL.ease.out, function (v) { ent.band = v; }]
      ], i = 0;
      function next() {
        if (token.cancelled) { entryTw = null; return; }
        if (i >= steps.length) { entryTw = null; if (done) done(); return; }
        var sp = steps[i++];
        entryTw = CL.tween({ dur: sp[0], ease: sp[1], delay: i === 1 ? 120 : 60, reducedSafe: false, onUpdate: function (v) { sp[2](v); apply(); }, onDone: next });
      }
      next();
    }
    function finish() {
      if (entryTw) { entryTw.cancel(); entryTw = null; }
      ent.draw = 1; ent.d = 1; ent.line = 0; ent.stair = 1; ent.band = 1;
      apply();
    }
    return {
      build: build, setModel: setModel, entry: entry, finish: finish,
      select: function (k) { sel = k; mark(); pins(true); },
      pending: function () { return !!(G && G.line && ent.stair < 1); },
      el: function () { return svg; }, relayout: function () { build(model, ent.stair < 1 && G && G.line ? "entry" : ""); }
    };
  }

  /* ---------- cards ---------- */
  function cardKey(slotEl, shank, animate) {
    var old = CL.$("svg", slotEl), sig = shank.toFixed(4) + "|" + CL.lock.teeth.join(",");
    if (old && old.getAttribute("data-sig") === sig) return;
    var s = CL.drawKey(null, CL.lock.teeth, { width: 190, height: 63, shank: shank });
    s.setAttribute("data-sig", sig);
    if (animate && !CL.reduced) s.classList.add("is-in");
    slotEl.textContent = "";
    slotEl.appendChild(s);
  }
  function cards(animate) {
    var m = st.model, rows = tab(m).rows, orig = rows[0].acc, maxR = DEF[m][3], moved = movedTier(m, st.band);
    TIERS.forEach(function (tier) {
      var li = $('.tiers-card[data-tier="' + tier + '"]');
      if (!li) return;
      var r = tierR(tier, m, st.band), row = rowAt(r, m), f = row.acc / orig;
      var acc = CL.$('[data-slot="acc"]', li), line = CL.$('[data-slot="line"]', li), bt = CL.$(".tiers-batt", li), fill = CL.$(".tiers-batt__fill", li);
      var txt = pct(row.acc), ln = tier === "holder" ? "the full model, with the key" : "key held back: extraction ratio " + rs(r);
      if (acc.textContent !== txt) { acc.textContent = txt; if (animate) retrigger(acc, "is-swap"); }
      if (line.textContent !== ln) { line.textContent = ln; if (animate) retrigger(line, "is-swap"); }
      fill.style.transform = "scaleX(" + f.toFixed(4) + ")";
      bt.classList.toggle("is-full", f >= .75);
      bt.classList.toggle("is-low", f < .75);
      if (tier !== "holder") cardKey(CL.$('[data-slot="key"]', li), r / maxR, animate);
      li.classList.toggle("is-moved", tier === moved);
    });
    var ol = $(".tiers-cards");
    if (ol) ol.setAttribute("aria-label", "Four usage tiers of " + FULL[m] + " on CIFAR-100");
  }

  function dots() {
    var ol = $(".tiers-cards");
    if (!ol || $(".tiers-dots")) return;
    var box = CL.el("div", { "class": "tiers-dots", "aria-hidden": "true" }, TIERS.map(function () { return CL.el("i"); }));
    ol.parentNode.insertBefore(box, ol.nextSibling);
    var items = CL.$$(".tiers-card", ol), cur = -1, raf = 0;
    function sync() {
      raf = 0;
      var r0 = ol.getBoundingClientRect().left + (parseFloat(getComputedStyle(ol).scrollPaddingLeft) || 0), best = 0, bd = 1e9;
      items.forEach(function (li, i) { var d = M.abs(li.getBoundingClientRect().left - r0); if (d < bd) { bd = d; best = i; } });
      if (best === cur) return;
      cur = best;
      CL.$$("i", box).forEach(function (d, i) { d.classList.toggle("is-on", i === best); });
    }
    ol.addEventListener("scroll", function () { if (!raf) raf = requestAnimationFrame(sync); }, { passive: true });
    CL.onResize(sync);
    sync();
  }

  function tables() {
    return '<div class="tiers-tbls">' + MODELS.map(function (m) {
      var t = tab(m), gr = m === "ViT" ? "" : "5% granularity, ";
      return '<div class="tbl-wrap"><table class="tbl" data-m="' + m + '"><caption>' + t.table + " (p." + t.page + "): granular utility control, " + gr +
        FULL[m] + " on CIFAR-100. Ranges as printed.</caption>" +
        '<thead><tr><th scope="col">Extraction ratio</th><th scope="col">Utility (accuracy)</th><th scope="col">Utility range (%)</th></tr></thead><tbody>' +
        t.rows.map(function (r) {
          return '<tr data-band="' + bkey(r.band) + '"><th scope="row">' + rs(r.r) + "</th><td>" + pct(r.acc) + "</td><td>" + (r.band ? r.band[0] + " to " + r.band[1] : "none") + "</td></tr>";
        }).join("") + "</tbody></table></div>";
    }).join("") + "</div>";
  }

  /* ---------- wiring ---------- */
  function init() {
    var inst = $(".tiers-inst"), box = $(".tiers-chart"), chipsEl = $(".tiers-bands"), answerEl = $('[data-slot="answer"]');
    var chips = $$(".tiers-chip", chipsEl), idle = answerEl.textContent, seg = null, settled = false;
    var stairs = Stairs(box, { onBand: function (k, final) { pick(k, final, false); } });
    var entryPending = !CL.reduced;
    stairs.build(st.model, entryPending ? "entry" : "");

    function answerText() {
      if (!st.band) return idle;
      var q = rowsIn(st.band).map(function (r) { return rs(r.r); });
      var list = q.length === 1 ? q[0] : q.slice(0, -1).join(", ") + " or " + q[q.length - 1];
      return "Release " + st.model + " at " + btext(st.band) + ": extraction ratio " + list + " (" + tab().table + ").";
    }
    function renderAnswer(animate) {
      var txt = answerText();
      answerEl.classList.toggle("is-idle", !st.band);
      if (answerEl.textContent === txt) return txt;
      answerEl.textContent = "";
      if (!st.band) answerEl.textContent = txt;
      else {
        var q = rowsIn(st.band).map(function (r) { return rs(r.r); });
        answerEl.appendChild(document.createTextNode("Release " + st.model + " at " + btext(st.band) + ": extraction ratio "));
        q.forEach(function (x, i) {
          if (i) answerEl.appendChild(document.createTextNode(i === q.length - 1 ? " or " : ", "));
          answerEl.appendChild(CL.el("b", { text: x }));
        });
        answerEl.appendChild(document.createTextNode(" (" + tab().table + ")."));
      }
      if (animate) retrigger(answerEl, "is-swap");
      return txt;
    }
    function syncChips() {
      var have = bandsOf(st.model), n = 0;
      chips.forEach(function (c) {
        var k = c.dataset.band, on = have.indexOf(k) > -1, cnt = on ? rowsIn(k).length : 0;
        c.hidden = !on; c.disabled = !on;
        c.setAttribute("aria-checked", k === st.band ? "true" : "false");
        if (on) n++;
        var dots = CL.$(".tiers-chip__n", c);
        if (dots.childElementCount !== cnt) { dots.textContent = ""; for (var i = 0; i < cnt; i++) dots.appendChild(document.createElement("i")); }
        c.setAttribute("aria-label", btext(k) + ", " + cnt + (cnt === 1 ? " qualifying key size" : " qualifying key sizes"));
      });
      chipsEl.style.setProperty("--tiers-rows", String(M.ceil(n / 2)));
      var vis = chips.filter(function (c) { return !c.hidden; }), cur = vis.filter(function (c) { return c.dataset.band === st.band; })[0] || vis[0];
      vis.forEach(function (c) { c.tabIndex = c === cur ? 0 : -1; });
      chips.forEach(function (c) { if (c.hidden) c.tabIndex = -1; });
    }
    function tablesHit() {
      $$(".tiers-tbls table").forEach(function (tb) {
        var mine = tb.dataset.m === st.model;
        CL.$$("tbody tr", tb).forEach(function (tr) { tr.classList.toggle("is-hit", mine && !!st.band && tr.dataset.band === st.band); });
      });
    }
    function update(animate, announce) {
      syncChips();
      stairs.select(st.band);
      cards(animate);
      tablesHit();
      var txt = renderAnswer(animate);
      if (announce) CL.announce(txt);
      box.setAttribute("aria-label", tab().table + " as a staircase: " + FULL[st.model] + " on CIFAR-100, accuracy at " + tab().rows.length +
        " extraction ratios from 0 to " + rs(domainOf(st.model).max) + ", with the printed " + (st.model === "ViT" ? "10" : "5") + "-point utility bands" +
        (st.band ? ". Selected band " + btext(st.band) + "." : "."));
    }
    function settle() { if (entryPending) { entryPending = false; stairs.finish(); } }
    function hscroll(row, el) {
      /* scroll a horizontal row (never the page) so el sits in its middle; a row that does not scroll is left alone */
      if (!row || !el || row.scrollWidth <= row.clientWidth + 1) return;
      var rr = row.getBoundingClientRect(), er = el.getBoundingClientRect();
      var left = row.scrollLeft + (er.left - rr.left) - (row.clientWidth - er.width) / 2;
      row.scrollTo({ left: M.max(0, left), behavior: CL.reduced ? "instant" : "smooth" });
    }
    function reveal() {
      hscroll(chipsEl, chips.filter(function (x) { return x.dataset.band === st.band; })[0]);
      var mv = movedTier(st.model, st.band), cardsEl = $(".tiers-cards");
      if (mv && cardsEl && cardsEl.scrollWidth > cardsEl.clientWidth + 1) {
        var li = $('.tiers-card[data-tier="' + mv + '"]'), cr = cardsEl.getBoundingClientRect(), lr = li.getBoundingClientRect();
        var pad = parseFloat(getComputedStyle(cardsEl).scrollPaddingLeft) || 0;
        cardsEl.scrollTo({ left: M.max(0, cardsEl.scrollLeft + lr.left - cr.left - pad), behavior: CL.reduced ? "instant" : "smooth" });
      }
    }
    function pick(k, final, focusChip) {
      settle();
      var changed = k !== st.band;
      st.band = k;
      if (changed) update(true, false);
      if (final) CL.announce(answerText());
      if (focusChip) { var c = chips.filter(function (x) { return x.dataset.band === k; })[0]; if (c) c.focus({ preventScroll: true }); }
      if (changed) reveal();
    }
    chipsEl.addEventListener("click", function (e) {
      var c = e.target.closest && e.target.closest(".tiers-chip");
      if (c && !c.disabled) pick(c.dataset.band, true, false);
    });
    chipsEl.addEventListener("keydown", function (e) {
      var vis = chips.filter(function (c) { return !c.hidden; }), i = vis.indexOf(document.activeElement);
      var step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key], j;
      if (step) j = i < 0 ? 0 : (i + step + vis.length) % vis.length;
      else if (e.key === "Home") j = 0;
      else if (e.key === "End") j = vis.length - 1;
      else return;
      e.preventDefault();
      pick(vis[j].dataset.band, true, true);
    });
    seg = CL.seg($(".tiers-models"), function (m) {
      settle();
      var keep = st.band && bandsOf(m).indexOf(st.band) > -1;
      st.model = m;
      if (!keep) st.band = null;
      stairs.setModel(m);
      update(true, true);
    }, { value: st.model });
    $(".tiers-preset").addEventListener("click", function () {
      settle();
      if (st.model !== "ResNet-164") { st.band = "50-55"; seg.set("ResNet-164"); reveal(); }
      else pick("50-55", false, false);
      CL.announce(answerText());
    });
    inst.addEventListener("pointerdown", settle, true);
    inst.addEventListener("keydown", settle, true);
    CL.on("lock", function () { cards(false); });
    CL.onResize(function () { stairs.relayout(); stairs.select(st.band); });
    CL.onReduced(function (r) { if (r) settle(); });
    update(false, false);
    dots();
    if (entryPending) {
      CL.once(inst, function () {
        if (!entryPending) return;
        stairs.entry({ get cancelled() { return !entryPending; } }, function () { entryPending = false; });
      }, { threshold: .5 });
    }
    api.state = function () { return { model: st.model, band: st.band, answer: answerText(), pending: stairs.pending() }; };
    api.pick = function (k) { pick(k, true, false); return api.state(); };
    api.model = function (m) { seg.set(m); return api.state(); };
    api.finish = settle;
  }

  /* snapshot for the no-JS fallback: _corelocker/tools/results-static.py writes these into the include */
  api.snapshot = function () {
    var out = {}, keep = { model: st.model, band: st.band };
    st.model = "ResNet-164"; st.band = null;
    [["stairs-wide", 700, "w"], ["stairs-narrow", 340, "n"]].forEach(function (v) {
      var box = document.createElement("div"), s = Stairs(box, { width: v[1], tag: v[2] });
      s.build("ResNet-164", "");
      var el = box.firstChild;
      el.removeAttribute("width"); el.removeAttribute("height");
      el.setAttribute("role", "img"); el.removeAttribute("aria-hidden");
      el.setAttribute("aria-label", "Table 5 as a staircase: ResNet-164 on CIFAR-100, accuracy falls from 76.0% at 0 to 24.4% at 0.0100 at 21 extraction ratios, inside the printed 5-point utility bands. Pro sits at 0.0030, Basic at 0.0050 and Free at 0.0100.");
      out[v[0]] = box.innerHTML;
    });
    [["key-pro", .3], ["key-basic", .5], ["key-free", 1]].forEach(function (k) {
      var s = CL.drawKey(null, CL.lock.teeth, { width: 190, height: 63, shank: k[1] });
      out[k[0]] = s.outerHTML;
    });
    out.tables = tables();
    st.model = keep.model; st.band = keep.band;
    return out;
  };

  try {
    var inst0 = $(".tiers-inst");
    if (inst0) CL.once(inst0, function () {
      try { init(); } catch (err) { root.classList.add("is-static"); CL.report("tiers", err); }
    }, { margin: "150% 0px" });
  } catch (err) {
    root.classList.add("is-static");
    CL.report("tiers", err);
  }
  CL.sections = CL.sections || {};
  CL.sections["tiers"] = api;
})();
