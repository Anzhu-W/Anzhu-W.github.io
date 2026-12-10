/* forget.js: #forget, Chapter V, Bounded (ticket T4, DESIGN.md 4.10).
   One scroll parameter s (track progress, damped 120ms) drives three drawings; the extraction parameter is t = s².
   A: a 4-5-5-5-3 network after Figure 1 (only the middle hidden layer is extracted, fidelity rule 13).
   B: Figure 2's decision space, geometry read from the PDF's vector paths (data/forget-fig2.json).
   C: Figure 4's proximity and disparity curves (CL_DATA.fig4). All three are drawings: no numeric axes. */
(function () {
  "use strict";
  var CL = window.CL, root = document.getElementById("forget");
  if (!CL || !root) return;
  var M = Math, D = window.CL_DATA || {}, api = {};
  var STEP_T = [0, .1, .3, .95], STEP_S = STEP_T.map(M.sqrt), STEP_AT = [0, .2, .44, .89];
  var LIFT_T = [.04, .09, .15], LIFT_N = [3, 1, 4];   /* middle hidden layer: neurons 4, 2 and 5 (one-based) */
  var LAYERS = [4, 5, 5, 5, 3], MID = 2, OFF = [0, 4, 9, 14, 19];
  var STEP_SAY = ["Step 1 of 4. The original network, f star.", "Step 2 of 4. Take out the largest weights.",
    "Step 3 of 4. The released subnetwork, f alpha.", "Step 4 of 4. The ideally unusable network, f zero."];
  var uid = 0;

  function svg(tag, attrs, parent) { return CL.svg(tag, attrs, parent); }
  function op(el, v) { v = v < .002 ? 0 : v > .998 ? 1 : +v.toFixed(3); if (el._o !== v) { el._o = v; el.setAttribute("opacity", v); } }
  function f2(v) { return +v.toFixed(2); }
  function bez(a, b, c, d, u) { var v = 1 - u; return v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d; }
  /* solve a cubic segment for the parameter where coordinate k (0 = x, 1 = y) equals v (monotonic segments) */
  function solve(s, k, v) {
    var lo = 0, hi = 1, inc = s.p1[k] >= s.p0[k];
    for (var i = 0; i < 36; i++) {
      var m = (lo + hi) / 2;
      if ((bez(s.p0[k], s.c1[k], s.c2[k], s.p1[k], m) < v) === inc) lo = m; else hi = m;
    }
    return (lo + hi) / 2;
  }
  /* y of an x-monotonic chain of cubics at x (clamped to its ends) */
  function yAt(segs, x) {
    if (x <= segs[0].p0[0]) return segs[0].p0[1];
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      if (x <= s.p1[0]) { var u = solve(s, 0, x); return bez(s.p0[1], s.c1[1], s.c2[1], s.p1[1], u); }
    }
    return segs[segs.length - 1].p1[1];
  }
  /* x of a y-monotonic chain at y (the decision boundary) */
  function xAt(segs, y) {
    if (y <= segs[0].p0[1]) return segs[0].p0[0];
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      if (y <= s.p1[1]) { var u = solve(s, 1, y); return bez(s.p0[0], s.c1[0], s.c2[0], s.p1[0], u); }
    }
    return segs[segs.length - 1].p1[0];
  }
  /* split a cubic at u (de Casteljau), keep the left part */
  function left(s, u) {
    function L(a, b) { return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; }
    var a = L(s.p0, s.c1), b = L(s.c1, s.c2), c = L(s.c2, s.p1), ab = L(a, b), bc = L(b, c), p = L(ab, bc);
    return { p0: s.p0, c1: a, c2: ab, p1: p };
  }
  /* SVG path of a chain of cubics mapped by fx, fy; optionally cut at x <= xmax */
  function cpath(segs, fx, fy, xmax, close) {
    var d = "", s, i;
    for (i = 0; i < segs.length; i++) {
      s = segs[i];
      if (xmax != null && s.p0[0] >= xmax) break;
      if (xmax != null && s.p1[0] > xmax) s = left(s, solve(s, 0, xmax));
      if (!d) d = "M" + f2(fx(s.p0[0])) + " " + f2(fy(s.p0[1]));
      d += "C" + f2(fx(s.c1[0])) + " " + f2(fy(s.c1[1])) + " " + f2(fx(s.c2[0])) + " " + f2(fy(s.c2[1])) + " " +
        f2(fx(s.p1[0])) + " " + f2(fy(s.p1[1]));
    }
    return d + (close && d ? "Z" : "");
  }
  var fig4 = D.fig4, P0 = fig4 ? yAt(fig4.a.curve, 0) : 1;
  /* p = P(t) / P(0): how far the outputs still reach, read off Figure 4a's drawn curve */
  function prox(t) { return fig4 ? CL.clamp(yAt(fig4.a.curve, t) / P0) : 1 - t; }
  var easeLift = CL.ease.lift;

  /* ================= panel A: the network ================= */
  function Net(el, o) {
    var self = {}, nodes = [], lift = [0, 0, 0], goal = [0, 0, 0], tw = [null, null, null], t = 0, w = 0, h = 0;
    svg("defs", null, el);
    var gBase = svg("g", null, el), gBaseG = svg("g", { opacity: 0 }, el);
    var K = LIFT_N.map(function () {
      return { solid: svg("g", null, el), key: svg("g", { opacity: 0 }, el), ghost: svg("g", { opacity: 0 }, el) };
    });
    var gNodes = svg("g", null, el), gNodesA = svg("g", { opacity: 0 }, el), gKN = svg("g", null, el);
    var l, i, j, n = 0;
    for (l = 0; l < LAYERS.length; l++) for (i = 0; i < LAYERS[l]; i++) nodes.push({ l: l, i: i, id: n++, k: l === MID ? LIFT_N.indexOf(i) : -1 });
    var edges = [];
    for (l = 0; l < LAYERS.length - 1; l++) {
      for (i = 0; i < LAYERS[l]; i++) for (j = 0; j < LAYERS[l + 1]; j++) {
        var a = nodes[OFF[l] + i], b = nodes[OFF[l + 1] + j], k = a.k > -1 ? a.k : b.k, e = { a: a, b: b, lines: [] };
        if (k > -1) {
          e.lines.push(svg("line", { "class": "forget-a__e" }, K[k].solid), svg("line", { "class": "forget-a__ek" }, K[k].key),
            svg("line", { "class": "forget-a__eg" }, K[k].ghost));
        } else e.lines.push(svg("line", { "class": "forget-a__e" }, gBase), svg("line", { "class": "forget-a__eg" }, gBaseG));
        edges.push(e);
      }
    }
    nodes.forEach(function (nd) {
      if (nd.k > -1) {
        nd.ghost = svg("circle", { "class": "forget-a__ng", opacity: 0 }, gKN);
        nd.g = svg("g", null, gKN);
        nd.halo = svg("circle", { "class": "forget-a__halo", opacity: 0 }, nd.g);
        nd.core = svg("circle", { "class": "forget-a__n" }, nd.g);
        nd.kc = svg("circle", { "class": "forget-a__nk", opacity: 0 }, nd.g);
      } else {
        nd.core = svg("circle", { "class": "forget-a__n" }, gNodes);
        nd.ash = svg("circle", { "class": "forget-a__na" }, gNodesA);
      }
    });
    var R = 4.5;
    self.layout = function (W, H) {
      if (W < 10 || H < 10) return;
      w = W; h = H;
      el.setAttribute("viewBox", "0 0 " + f2(w) + " " + f2(h));
      R = CL.clamp(w / 56, 4.5, 6);   /* 9 px nodes, a little larger on a wide desktop panel */
      var px = M.max(R + 6, w * .08), gapX = (w - 2 * px) / 4, gapY = M.min((h - 2 * (R + 10)) / 4, gapX * 1.02, 64);
      /* a short, wide panel (short phones): shrink the nodes so a layer of five never touches */
      if (gapY < R * 2.8) { R = M.max(3.2, M.min(R, (h - 12) / 13.2)); gapY = M.min((h - 2 * (R + 6)) / 4, gapX * 1.02, 64); }
      nodes.forEach(function (nd) {
        nd.x = px + nd.l * gapX;
        nd.y = h / 2 + (nd.i - (LAYERS[nd.l] - 1) / 2) * gapY;
        var c = { cx: f2(nd.x), cy: f2(nd.y), r: R };
        [nd.core, nd.ash, nd.kc, nd.ghost].forEach(function (x) { if (x) { x.setAttribute("cx", c.cx); x.setAttribute("cy", c.cy); x.setAttribute("r", R); } });
        if (nd.halo) { nd.halo.setAttribute("cx", c.cx); nd.halo.setAttribute("cy", c.cy); nd.halo.setAttribute("r", R * 2.3); }
      });
      edges.forEach(function (e) {
        e.lines.forEach(function (ln) {
          ln.setAttribute("x1", f2(e.a.x)); ln.setAttribute("y1", f2(e.a.y)); ln.setAttribute("x2", f2(e.b.x)); ln.setAttribute("y2", f2(e.b.y));
        });
      });
      paint();
    };
    function paint() {
      var g = CL.smoothstep(.85, .93, t);
      op(gBase, 1 - g); op(gBaseG, g);
      op(gNodes, 1 - g); op(gNodesA, g);
      for (var k = 0; k < 3; k++) {
        var u = lift[k], key = CL.clamp(u / .3), out = easeLift(CL.clamp((u - .3) / .7)), nd = nodes[OFF[MID] + LIFT_N[k]];
        op(K[k].solid, (1 - key) * (1 - g));
        op(K[k].key, key * (1 - out));
        op(K[k].ghost, M.max(out, g));
        op(nd.core, 1 - key);
        op(nd.kc, key);
        op(nd.halo, key * (1 - out) * .9);
        op(nd.g, (1 - out) * (1 - g * (1 - key)));
        op(nd.ghost, M.max(CL.clamp((out - .25) / .75), g));
        var dy = -22 * out, sc = 1 - .4 * out, tf = out > 0 ? "translate(" + f2(nd.x) + " " + f2(nd.y + dy) + ") scale(" + sc.toFixed(3) + ") translate(" + f2(-nd.x) + " " + f2(-nd.y) + ")" : "";
        if (nd._tf !== tf) { nd._tf = tf; if (tf) nd.g.setAttribute("transform", tf); else nd.g.removeAttribute("transform"); }
      }
    }
    self.set = function (tt, instant) {
      t = tt;
      for (var k = 0; k < 3; k++) {
        var to = t >= LIFT_T[k] ? 1 : 0;
        if (instant || CL.reduced) {
          if (tw[k]) { tw[k].cancel(); tw[k] = null; }
          goal[k] = to; lift[k] = to;
        } else if (to !== goal[k]) {
          goal[k] = to;
          if (tw[k]) tw[k].cancel();
          (function (k, from) {
            tw[k] = CL.tween({
              from: from, to: to, dur: 500 * M.max(.25, M.abs(to - from)), ease: CL.ease.linear,
              onUpdate: function (v) { lift[k] = v; paint(); }, onDone: function () { tw[k] = null; }
            });
          })(k, lift[k]);
        }
      }
      paint();
      if (pulses) pulses.wake();
    };
    self.removed = function () { return lift.reduce(function (a, v) { return a + (v > .5 ? 1 : 0); }, 0); };
    self.label = function () {
      return t >= .9 ? "Network with every weight at zero." : "Network with " + LIFT_T.filter(function (x) { return t >= x; }).length + " of 5 middle-layer neurons removed.";
    };

    /* ambient signal pulses: they travel input to output only through neurons still in place,
       and only while the drawing still reaches its outputs (rate follows Figure 4a's shape).
       They are HTML dots in a layer under the SVG (the viewBox is 1:1 with the box), moved with a composited
       transform, so a moving pulse never costs an SVG layout. */
    var pulses = null;
    if (o.pulses) {
      var layer = CL.el("div", { "class": "forget-a__pulses", "aria-hidden": "true" });
      el.parentNode.insertBefore(layer, el);
      var pool = [], acc = 0, rnd = CL.rng(20240520), lastMove = performance.now();
      for (i = 0; i < 9; i++) {
        var pd = CL.el("i", { "class": "forget-a__pl" });
        layer.appendChild(pd);
        pool.push({ g: pd, on: false });
      }
      var hide = function (p) { p.on = false; p.g.style.visibility = "hidden"; };
      var pick = function (arr) { return arr[M.floor(rnd() * arr.length)]; };
      var handle = CL.ticker.add(function (sec, dt, now) {
        /* ambient for about 3 s after the reader last moved the dial; then the pulses in flight fade within 0.4 s
           and the loop sleeps */
        var idle = now - lastMove - 3000, awake = idle < 0, fade = awake ? 1 : CL.clamp(1 - idle / 400);
        var rate = CL.reduced || !awake ? 0 : 4.2 * prox(t) * (1 - CL.smoothstep(.75, .85, t)), live = 0;
        acc += dt * rate;
        if (acc > 1.5) acc = 1.5;
        if (fade <= 0) { pool.forEach(hide); handle.stop(); return; }
        pool.forEach(function (p) {
          if (!p.on && acc >= 1 && w) {
            var mids = [];
            for (var m = 0; m < 5; m++) { var nd = nodes[OFF[MID] + m]; if (nd.k < 0 || lift[nd.k] < .02) mids.push(nd); }
            acc -= 1;
            if (!mids.length) return;
            p.path = [pick(nodes.slice(0, 4)), pick(nodes.slice(4, 9)), pick(mids), pick(nodes.slice(14, 19)), pick(nodes.slice(19, 22))];
            p.q = 0; p.v = 2.1 + rnd() * .8; p.on = true; p.g.style.visibility = "visible";
          }
          if (!p.on) return;
          p.q += dt * p.v;
          var mid = p.path[2];
          if (p.q >= 4 || (mid.k > -1 && lift[mid.k] > .02) || t >= .85) { hide(p); return; }
          live++;
          var s = M.floor(p.q), f = p.q - s, A = p.path[s], B = p.path[s + 1];
          var x = A.x + (B.x - A.x) * f, y = A.y + (B.y - A.y) * f;
          p.g.style.transform = "translate3d(" + f2(x) + "px," + f2(y) + "px,0)";
          p.g.style.opacity = (fade * M.max(0, M.min(1, p.q / .35, (4 - p.q) / .5))).toFixed(3);
        });
        if (!live && rate < .05) handle.stop();
      }, { el: el, margin: "0px", name: "forget-pulses", autostart: false });
      pulses = {
        wake: function () { lastMove = performance.now(); if (!CL.reduced && !handle.awake && prox(t) > .02 && t < .85) handle.start(); },
        stop: function () { handle.stop(); pool.forEach(hide); }
      };
      self.pulses = pulses;
    }
    return self;
  }

  /* ================= panel B: the decision space (Figure 2) ================= */
  function Space(el, fig, o) {
    var self = {}, S = 0, t = 0, pts = fig.points, bd = fig.boundary, f0 = fig.f0, c0 = fig.circle;
    var gReg = svg("g", null, el);
    var ra = svg("path", { "class": "forget-b__ra" }, gReg), rb = svg("path", { "class": "forget-b__rb" }, gReg);
    var bdp = svg("path", { "class": "forget-b__bd" }, el), frame = svg("rect", { "class": "forget-b__frame" }, el);
    var la = svg("text", { "class": "forget-b__la", text: "Label A" }, el), lb = svg("text", { "class": "forget-b__lb", text: "Label B", "text-anchor": "end" }, el);
    var circ0 = svg("circle", { "class": "forget-b__c0", opacity: 0 }, el), circ = svg("circle", { "class": "forget-b__c" }, el);
    function fl(name, sup, parent) {
      var tx = svg("text", { "class": "forget-it" }, parent);
      tx.appendChild(document.createTextNode(name));
      svg("tspan", { dy: "-6", text: sup }, tx);
      return tx;
    }
    var lab0 = fl("f", "*", el), labA = fl("f", "α", el), labZ = fl("f", "0", el);
    op(labA, 0); op(labZ, 0);
    var gGh = svg("g", null, el), gAr = svg("g", null, el), gPt = svg("g", null, el);
    var P = pts.map(function (p) {
      var c = p.cls;
      return {
        p: p, gh: svg("circle", { "class": "forget-b__gh" + c, opacity: 0 }, gGh), ar: svg("path", { "class": "forget-b__ar" + c, opacity: 0 }, gAr),
        g: svg("g", null, gPt), x: 0, y: 0, wrong: false
      };
    });
    P.forEach(function (q) {
      q.dot = svg("circle", { "class": "forget-b__p" + q.p.cls }, q.g);
      q.xh = svg("line", { "class": "forget-b__xh", opacity: 0 }, q.g);
      q.x1 = svg("line", { "class": "forget-b__x", opacity: 0 }, q.g);
    });
    var zero = svg("circle", { "class": "forget-b__f0", opacity: 0 }, el);
    /* circle labels sit just inside the dashed circle, upper left, as in the paper */
    function placeLab(tx, x, y, rr) {
      var a = -2.05, d = M.max(rr * .55, rr - 18);
      tx.setAttribute("x", f2(x + d * M.cos(a) - 4)); tx.setAttribute("y", f2(M.max(16, y + d * M.sin(a) + 5)));
    }
    var r = 6;
    self.layout = function (s) {
      if (s < 10) return;
      S = s;
      el.setAttribute("viewBox", "0 0 " + f2(S) + " " + f2(S));
      function X(v) { return v * S; }
      var edge = cpath(bd, X, X);
      ra.setAttribute("d", "M0 0L" + edge.slice(1) + "L0 " + f2(S) + "Z");
      rb.setAttribute("d", "M" + f2(S) + " 0L" + edge.slice(1) + "L" + f2(S) + " " + f2(S) + "Z");
      bdp.setAttribute("d", edge);
      frame.setAttribute("x", .5); frame.setAttribute("y", .5); frame.setAttribute("width", f2(S - 1)); frame.setAttribute("height", f2(S - 1));
      la.setAttribute("x", 10); la.setAttribute("y", f2(S - 11));
      lb.setAttribute("x", f2(S - 10)); lb.setAttribute("y", 19);
      r = CL.clamp(fig.pointR * S * .95, 4.5, 9);
      circ0.setAttribute("cx", f2(c0.cx * S)); circ0.setAttribute("cy", f2(c0.cy * S)); circ0.setAttribute("r", f2(c0.r * S));
      placeLab(lab0, c0.cx * S, c0.cy * S, c0.r * S);
      P.forEach(function (q) {
        q.gh.setAttribute("cx", f2(q.p.x * S)); q.gh.setAttribute("cy", f2(q.p.y * S)); q.gh.setAttribute("r", f2(r * .85));
        q.dot.setAttribute("r", f2(q.p.cls === "A" ? r : r - 1));
      });
      zero.setAttribute("cx", f2(f0.x * S)); zero.setAttribute("cy", f2(f0.y * S)); zero.setAttribute("r", f2(r + 1));
      labZ.setAttribute("x", f2(f0.x * S - 4)); labZ.setAttribute("y", f2(f0.y * S - r - 9));
      self.set(t);
    };
    self.set = function (tt) {
      t = tt;
      var p = prox(t), k = 0;
      if (!S) return { k: 0, p: p };
      var cx = c0.cx + (f0.x - c0.cx) * (1 - p), cy = c0.cy + (f0.y - c0.cy) * (1 - p), cr = c0.r * p;
      circ.setAttribute("cx", f2(cx * S)); circ.setAttribute("cy", f2(cy * S)); circ.setAttribute("r", f2(M.max(0, cr * S)));
      var away = 1 - CL.smoothstep(.9, .985, p), end = CL.smoothstep(.92, .95, t);
      op(circ0, away); op(circ, 1 - end);
      op(labA, away * (1 - end) * CL.smoothstep(12, 26, cr * S));
      placeLab(labA, cx * S, cy * S, cr * S);
      op(labZ, end);
      op(zero, end);
      P.forEach(function (q) {
        var x = f0.x + (q.p.x - f0.x) * p, y = f0.y + (q.p.y - f0.y) * p, X = x * S, Y = y * S;
        q.x = X; q.y = Y;
        q.wrong = (x < xAt(bd, y) ? "A" : "B") !== q.p.cls;
        if (q.wrong) k++;
        var dx = X - q.p.x * S, dy = Y - q.p.y * S, dist = M.sqrt(dx * dx + dy * dy);
        op(q.gh, CL.smoothstep(4, 14, dist));
        var vis = CL.smoothstep(10, 26, dist);
        op(q.ar, vis);
        if (vis > 0) {
          var ux = dx / dist, uy = dy / dist, sx = q.p.x * S + ux * (r * .9 + 2), sy = q.p.y * S + uy * (r * .9 + 2);
          var ex = X - ux * (r + 3), ey = Y - uy * (r + 3), hl = 6.5, c = .5;
          q.ar.setAttribute("d", "M" + f2(sx) + " " + f2(sy) + "L" + f2(ex) + " " + f2(ey) +
            "M" + f2(ex - hl * (ux * M.cos(c) - uy * M.sin(c))) + " " + f2(ey - hl * (uy * M.cos(c) + ux * M.sin(c))) +
            "L" + f2(ex) + " " + f2(ey) + "L" + f2(ex - hl * (ux * M.cos(c) + uy * M.sin(c))) + " " + f2(ey - hl * (uy * M.cos(c) - ux * M.sin(c))));
        }
        q.g.setAttribute("transform", "translate(" + f2(X) + " " + f2(Y) + ")");
        op(q.g, 1 - end);
        var a = (r + 3.5) / M.SQRT2;
        [q.xh, q.x1].forEach(function (ln) { ln.setAttribute("x1", f2(-a)); ln.setAttribute("y1", f2(a)); ln.setAttribute("x2", f2(a)); ln.setAttribute("y2", f2(-a)); });
        op(q.xh, q.wrong ? 1 : 0); op(q.x1, q.wrong ? 1 : 0);
      });
      return { k: k, p: p };
    };
    self.points = P;
    self.label = function () {
      var p = prox(t), k = P.reduce(function (a, q) { return a + (q.wrong ? 1 : 0); }, 0);
      return k + " of 6 points misclassified; in this drawing the outputs reach " + M.round(p * 100) + "% as far as the original.";
    };
    return self;
  }

  /* ================= panel C: the bounds (Figure 4) ================= */
  function Bounds(el, o) {
    var self = {}, t = 0, w = 0, h = 0, id = "forget-hatch-" + (++uid);
    var defs = svg("defs", null, el), pat = svg("pattern", { id: id, width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs);
    svg("line", { x1: 0, y1: 0, x2: 0, y2: 6, "class": "forget-c__hatch" }, pat);
    function chart(name, ymax) {
      var g = svg("g", null, el), c = { g: g, ymax: ymax };
      c.one = svg("line", { "class": "forget-c__one" }, g);
      c.ax = svg("path", { "class": "forget-c__ax" }, g);
      c.ttl = svg("text", { "class": "forget-c__ttl", "text-anchor": "middle", text: name }, g);
      c.o = svg("text", { "class": "forget-it", text: "O" }, g);
      c.l1 = svg("text", { "class": "forget-c__lab", "text-anchor": "middle", text: "1" }, g);
      c.guide = svg("path", { "class": "forget-c__guide", opacity: 0 }, g);
      return c;
    }
    var A = chart("Proximity", 1.08), B = chart("Disparity", .9);
    A.curve = svg("path", { "class": "forget-c__curve" }, A.g);
    A.bars = fig4.a.errorBars.map(function (e) { return { e: e, el: svg("path", { "class": "forget-c__eb", opacity: 0 }, A.g) }; });
    B.band = svg("path", { "class": "forget-c__band" }, B.g);
    B.band.style.fill = "url(#" + id + ")";
    B.lo = svg("path", { "class": "forget-c__G" }, B.g);
    B.up = svg("path", { "class": "forget-c__Ge" }, B.g);
    B.act = svg("path", { "class": "forget-c__act" }, B.g);
    B.tG = svg("text", { "class": "forget-c__lab", text: "G" }, B.g);
    B.tGe = svg("text", { "class": "forget-c__lab", text: "G + η" }, B.g);
    function marks(c) {
      c.mS = svg("circle", { "class": "forget-c__mS" }, c.g);
      c.m0 = svg("circle", { "class": "forget-c__m0" }, c.g);
      c.ring = svg("circle", { "class": "forget-c__ring", opacity: 0 }, c.g);
      c.mA = svg("circle", { "class": "forget-c__mA", opacity: 0 }, c.g);
    }
    marks(A); marks(B);
    var TTL_W = 7.6;   /* advance of one 11 px mono capital with .08em tracking */
    function box(c, x0, top, x1, y1) {
      /* the axis title runs up the y axis when the chart is tall enough; otherwise it sits above the plot box */
      var need = c.ttl.textContent.length * TTL_W + 10, tall = y1 - (top + 10) >= need, y0 = top + (tall ? 10 : 20);
      c.X = function (v) { return x0 + v * (x1 - x0); };
      c.Y = function (v) { return y1 - v / c.ymax * (y1 - y0); };
      c.b = [x0, y0, x1, y1];
      c.ax.setAttribute("d", "M" + f2(x0) + " " + f2(y0 - 6) + "L" + f2(x0) + " " + f2(y1) + "L" + f2(x1 + 12) + " " + f2(y1) +
        "M" + f2(x0 - 3.5) + " " + f2(y0 - 1.5) + "L" + f2(x0) + " " + f2(y0 - 6) + "L" + f2(x0 + 3.5) + " " + f2(y0 - 1.5) +
        "M" + f2(x1 + 7.5) + " " + f2(y1 - 3.5) + "L" + f2(x1 + 12) + " " + f2(y1) + "L" + f2(x1 + 7.5) + " " + f2(y1 + 3.5));
      c.one.setAttribute("x1", f2(x1)); c.one.setAttribute("x2", f2(x1)); c.one.setAttribute("y1", f2(y0)); c.one.setAttribute("y2", f2(y1));
      if (tall) {
        c.ttl.setAttribute("text-anchor", "middle");
        c.ttl.setAttribute("transform", "translate(" + f2(x0 - 9) + " " + f2((y0 + y1) / 2) + ") rotate(-90)");
      } else {
        c.ttl.setAttribute("text-anchor", "start");
        c.ttl.setAttribute("transform", "translate(" + f2(x0 + 10) + " " + f2(y0 - 8) + ")");
      }
      c.o.setAttribute("x", f2(x0 - 12)); c.o.setAttribute("y", f2(y1 + 13));
      c.l1.setAttribute("x", f2(x1)); c.l1.setAttribute("y", f2(y1 + 13));
      var R = CL.clamp((x1 - x0) / 46, 3.2, 4.6);
      [c.mS, c.m0, c.mA].forEach(function (m) { m.setAttribute("r", f2(R)); });
      c.ring.setAttribute("r", f2(R + 5));
    }
    self.layout = function (W, H) {
      if (W < 20 || H < 20) return;
      w = W; h = H;
      el.setAttribute("viewBox", "0 0 " + f2(w) + " " + f2(h));
      /* the right margin holds the end labels G and G + eta, outside the plot box */
      var L = 22, Rm = 46, Bm = 18, side = o.side || w > h * 2.4;
      if (side) {
        var cw = (w - 24) / 2;
        box(A, L, 0, cw - Rm, h - Bm);
        box(B, cw + 24 + L, 0, w - Rm, h - Bm);
      } else {
        var ch = (h - 14) / 2;
        box(A, L, 0, w - Rm, ch - Bm);
        box(B, L, ch + 14, w - Rm, h - Bm);
      }
      A.curve.setAttribute("d", cpath(fig4.a.curve, A.X, A.Y));
      A.mS.setAttribute("cx", f2(A.X(fig4.a.markers.fstar[0]))); A.mS.setAttribute("cy", f2(A.Y(fig4.a.markers.fstar[1])));
      A.m0.setAttribute("cx", f2(A.X(fig4.a.markers.fzero[0]))); A.m0.setAttribute("cy", f2(A.Y(fig4.a.markers.fzero[1])));
      A.bars.forEach(function (b) {
        var x = A.X(b.e.x), lo = A.Y(b.e.lo), hi = A.Y(b.e.hi);
        b.el.setAttribute("d", "M" + f2(x) + " " + f2(lo) + "V" + f2(hi) + "M" + f2(x - 4) + " " + f2(lo) + "h8M" + f2(x - 4) + " " + f2(hi) + "h8");
      });
      B.band.setAttribute("d", cpath(fig4.b.band, B.X, B.Y, null, true));
      B.lo.setAttribute("d", cpath(fig4.b.lower, B.X, B.Y));
      B.up.setAttribute("d", cpath(fig4.b.upper, B.X, B.Y));
      B.mS.setAttribute("cx", f2(B.X(fig4.b.markers.fstar[0]))); B.mS.setAttribute("cy", f2(B.Y(fig4.b.markers.fstar[1])));
      B.m0.setAttribute("cx", f2(B.X(fig4.b.markers.fzero[0]))); B.m0.setAttribute("cy", f2(B.Y(fig4.b.markers.fzero[1])));
      var yU = B.Y(yAt(fig4.b.upper, 1)) + 4, yL = B.Y(yAt(fig4.b.lower, 1)) + 4;
      if (yL - yU < 13) { var mid = (yU + yL) / 2; yU = mid - 6.5; yL = mid + 6.5; }
      B.tGe.setAttribute("x", f2(B.b[2] + 8)); B.tGe.setAttribute("y", f2(yU));
      B.tG.setAttribute("x", f2(B.b[2] + 8)); B.tG.setAttribute("y", f2(M.min(yL, B.b[3] - 6)));
      self.set(t);
    };
    self.set = function (tt) {
      t = tt;
      if (!w) return;
      A.bars.forEach(function (b) { op(b.el, CL.smoothstep(b.e.x - .015, b.e.x + .005, t)); });
      var on = CL.smoothstep(.002, .012, t);
      [[A, yAt(fig4.a.curve, t)], [B, yAt(fig4.b.actual, t)]].forEach(function (c) {
        var C = c[0], x = C.X(t), y = C.Y(c[1]);
        C.mA.setAttribute("cx", f2(x)); C.mA.setAttribute("cy", f2(y));
        C.ring.setAttribute("cx", f2(x)); C.ring.setAttribute("cy", f2(y));
        op(C.mA, on); op(C.ring, on);
        C.guide.setAttribute("d", "M" + f2(C.b[0]) + " " + f2(y) + "H" + f2(x) + "M" + f2(x) + " " + f2(y) + "V" + f2(C.b[3]));
        op(C.guide, on * .9);
      });
      B.act.setAttribute("d", t > .001 ? cpath(fig4.b.actual, B.X, B.Y, t) : "");
    };
    self.label = function () { return "Marker at " + t.toFixed(2) + " of the conceptual extraction axis."; };
    return self;
  }

  /* ================= wiring ================= */
  var track = CL.$(".forget-track", root), panels = CL.$(".forget-panels", root), still = CL.$(".forget-still", root);
  var range = CL.$("#forget-range"), prevB = CL.$(".forget-prev", root), nextB = CL.$(".forget-next", root);
  var stepEls = CL.$$(".forget-step", root), fEls = CL.$$(".forget-f", root), missEl = CL.$('[data-slot="miss"]', root);
  var tickEls = CL.$$(".forget-ctl__ticks li", root);
  var svgA = CL.$("#forget-a"), svgB = CL.$("#forget-b"), svgC = CL.$("#forget-c"), space = CL.$(".forget-space", root), ptsEl = CL.$(".forget-pts", root);
  var live = null, fig = null, s = 0, t = 0, step = -1, fIdx = 0, geo = null, busy = 0, rangeApi = null, settleT = 0, lastK = -1, stillBuilt = false, tracker = null;

  function stepOf(sv) { var k = 0; for (var i = 0; i < 4; i++) if (sv >= STEP_AT[i] - 1e-6) k = i; return k; }
  function valuetext(v) { return v + " of 100, step " + (stepOf(M.sqrt(v / 100)) + 1) + " of 4"; }
  function labels() {
    if (!live) return;
    svgA.setAttribute("aria-label", live.a.label());
    svgB.setAttribute("aria-label", live.b.label());
    svgC.setAttribute("aria-label", live.c.label());
  }
  function render() {
    if (!live) return;
    live.a.set(t);
    var res = live.b.set(t);
    live.c.set(t);
    if (res.k !== lastK) { lastK = res.k; if (missEl) missEl.textContent = String(res.k); }
    live.b.points.forEach(function (q, i) {
      var b = q.btn;
      if (!b) return;
      var tf = "translate(" + f2(q.x) + "px," + f2(q.y) + "px)";
      if (b._tf !== tf) { b._tf = tf; b.style.transform = tf; }
      var hide = t >= .93;
      if (b.hidden !== hide) b.hidden = hide;
      if (CL.tip.target === b && b._wrong !== q.wrong) showTip(b, i);
    });
    var fi = t < .05 ? 0 : t > .9 ? 2 : 1;
    if (fi !== fIdx) { fIdx = fi; fEls.forEach(function (e, i) { e.classList.toggle("is-on", i === fi); }); }
    var k = stepOf(s);
    if (k !== step) {
      step = k;
      stepEls.forEach(function (e, i) { e.classList.toggle("is-on", i === k); });
      tickEls.forEach(function (e, i) { e.classList.toggle("is-on", i === k); });
      /* short phones show the network (steps 1 and 2) or the bounds (steps 3 and 4) above the decision space */
      if (panels) panels.setAttribute("data-show", k >= 2 ? "c" : "a");
      labels();
    }
    if (rangeApi && performance.now() > busy) {
      var v = M.round(t * 100);
      if (+range.value !== v) rangeApi.set(v, true);
    }
    var hasPrev = s > STEP_S[0] + .012, hasNext = s < STEP_S[3] - .012;
    if (prevB && prevB._d !== !hasPrev) { prevB._d = !hasPrev; prevB.setAttribute("aria-disabled", hasPrev ? "false" : "true"); }
    if (nextB && nextB._d !== !hasNext) { nextB._d = !hasNext; nextB.setAttribute("aria-disabled", hasNext ? "false" : "true"); }
    clearTimeout(settleT);
    settleT = setTimeout(labels, 350);
  }
  function onScroll(v, info) {
    geo = info;
    if (CL.reduced) return;
    s = v; t = v * v;
    render();
  }
  function jumpT(tt) {
    if (!geo) return;
    var sv = M.sqrt(CL.clamp(tt));
    window.scrollTo({ top: M.round(geo.top + sv * (geo.height - CL.vh)), behavior: "instant" });
  }
  function go(dir) {
    if (!geo) return;
    var target = -1, i;
    if (dir > 0) { for (i = 0; i < 4; i++) if (STEP_S[i] > s + .012) { target = i; break; } }
    else { for (i = 3; i >= 0; i--) if (STEP_S[i] < s - .012) { target = i; break; } }
    if (target < 0) return;
    window.scrollTo({ top: M.ceil(geo.top + STEP_S[target] * (geo.height - CL.vh)), behavior: CL.reduced ? "instant" : "smooth" });
    CL.announce(STEP_SAY[target], { delay: 700 });
  }
  function showTip(b, i) {
    var q = live.b.points[i];
    b._wrong = q.wrong;
    CL.tip.show(b, CL.el("div", null, [
      CL.el("p", { "class": "cl-tip__meta", text: "Figure 2, p.4" }),
      CL.el("p", { "class": "cl-tip__label", text: (q.p.cls === "A" ? "Label A" : "Label B") + " point" }),
      CL.el("p", { "class": "cl-tip__note", text: q.wrong ? "Now on the wrong side of the decision boundary." : "On the correct side of the decision boundary." })
    ]));
  }
  function ptName(q) { return (q.p.cls === "A" ? "Label A" : "Label B") + " point"; }

  function buildLive() {
    live = { a: Net(svgA, { pulses: true }), b: Space(svgB, fig, {}), c: Bounds(svgC, {}) };
    live.b.points.forEach(function (q, i) {
      var touchAt = -1e9, openAtDown = false;
      var b = CL.el("button", {
        "class": "forget-pt", type: "button", "aria-label": ptName(q) + ", " + (i + 1) + " of 6",
        onpointerdown: function (e) {
          if (e.pointerType === "touch" || e.pointerType === "pen") touchAt = performance.now();
          openAtDown = CL.tip.target === b;
        },
        onfocus: function () { if (performance.now() - touchAt < 500) return; showTip(b, i); },
        onblur: function () { if (CL.tip.target === b) CL.tip.hide(); },
        onpointerenter: function (e) { if (e.pointerType !== "touch") showTip(b, i); },
        onpointerleave: function (e) { if (e.pointerType !== "touch" && CL.tip.target === b) CL.tip.hide(); },
        onclick: function (e) { if (e.detail && openAtDown) CL.tip.hide(); else showTip(b, i); openAtDown = false; }
      });
      q.btn = b;
      ptsEl.appendChild(b);
    });
    var drawA = svgA.parentNode, drawB = space.parentNode, drawC = svgC.parentNode;
    function sizeAll() {
      var ra = drawA.getBoundingClientRect(), rb = drawB.getBoundingClientRect(), rc = drawC.getBoundingClientRect();
      live.a.layout(ra.width, ra.height);
      var S = M.floor(M.min(rb.width, rb.height));
      if (S > 10) {
        space.style.width = S + "px"; space.style.height = S + "px";
        space.style.top = "0px";
        live.b.layout(S);
      }
      live.c.layout(rc.width, rc.height);
      render();
    }
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(function () { try { sizeAll(); } catch (e) { CL.report("forget resize", e); } });
      [drawA, drawB, drawC].forEach(function (d) { ro.observe(d); });
    } else CL.onResize(sizeAll);
    sizeAll();
    tracker = CL.progress(track, onScroll, { damp: 120 });
  }

  /* reduced motion: three composed stills (t = 0, 0.30, 1) and panel C at 0.30 */
  function buildStills() {
    if (stillBuilt || !fig) return;
    stillBuilt = true;
    var ST = [[0, "The original network", 0], [.3, "The released subnetwork", 1], [1, "The ideally unusable network", 2]];
    var cols = CL.el("div", { "class": "forget-still__cols" }), parts = [];
    ST.forEach(function (st) {
      var fClone = fEls[st[2]] ? fEls[st[2]].firstElementChild.cloneNode(true) : null;
      var sa = svg("svg", { "class": "forget-svg", role: "img" }), sb = svg("svg", { "class": "forget-svg", role: "img" });
      var a = Net(sa, {}), b = Space(sb, fig, {}), m = CL.el("p", { "class": "forget-still__m" });
      cols.appendChild(CL.el("div", { "class": "forget-still__col" }, [
        CL.el("p", { "class": "forget-still__h" }, [CL.el("span", { "class": "forget-still__t", text: st[1] }), fClone ? CL.el("span", { "class": "forget-still__f", "aria-hidden": "true" }, fClone) : null]),
        CL.el("div", { "class": "forget-still__a" }, sa), CL.el("div", { "class": "forget-still__b" }, sb), m
      ]));
      parts.push({ t: st[0], a: a, b: b, sa: sa, sb: sb, m: m });
    });
    var sc = svg("svg", { "class": "forget-svg", role: "img" }), c = Bounds(sc, { side: true });
    var cbox = CL.el("div", { "class": "forget-still__cbox" }, [
      CL.el("p", { "class": "forget-still__ct" }, [CL.el("strong", { text: "Bounds · after Figure 4" }), "Marker at 0.30 of the conceptual extraction axis."]),
      CL.el("div", { "class": "forget-still__c" }, sc)
    ]);
    still.appendChild(cols);
    still.appendChild(cbox);
    still.setAttribute("role", "group");
    function size() {
      parts.forEach(function (pt) {
        var ra = pt.sa.getBoundingClientRect(), rb = pt.sb.getBoundingClientRect();
        pt.a.layout(ra.width, ra.height); pt.a.set(pt.t, true);
        pt.b.layout(M.floor(M.min(rb.width, rb.height)));
        var res = pt.b.set(pt.t);
        pt.m.textContent = res.k + " of 6 points misclassified in this drawing.";
        pt.sa.setAttribute("aria-label", pt.a.label());
        pt.sb.setAttribute("aria-label", pt.b.label());
      });
      var rc = sc.getBoundingClientRect();
      c.layout(rc.width, rc.height); c.set(.3);
      sc.setAttribute("aria-label", c.label());
    }
    if (window.ResizeObserver) new ResizeObserver(function () { try { size(); } catch (e) { CL.report("forget still", e); } }).observe(still);
    size();
  }

  /* the flash into daylight: one luminance rise, scrubbed by the spacer's pass through the viewport */
  function wireFlash() {
    var flash = CL.$(".forget-flash", root), bloom = CL.$(".forget-flash__bloom", root), dot = bloom && bloom.firstElementChild, vis = false;
    var band = CL.$(".forget-band", root), bandO = -1;
    if (!flash || !dot) return;
    function fadeBand(v) {
      if (!band || v === bandO) return;
      bandO = v;
      band.style.opacity = v >= 1 ? "" : v.toFixed(3);
      band.style.visibility = v <= 0 ? "hidden" : "";
    }
    CL.progress(flash, function (p) {
      if (CL.reduced) { fadeBand(1); if (vis) { vis = false; bloom.style.visibility = "hidden"; } return; }
      /* the step text and buttons sit on a transparent stage: they are gone before the bloom brightens behind them */
      fadeBand(+(1 - CL.smoothstep(.005, .07, p)).toFixed(3));
      var sc = 4 * CL.ease.out(CL.invlerp(.06, .6, p)), o = .9 * CL.smoothstep(.08, .5, p) * (1 - CL.smoothstep(.66, 1, p));
      dot.style.transform = "scale(" + sc.toFixed(4) + ")";
      dot.style.opacity = o.toFixed(4);
      var v = o > .003;
      if (v !== vis) { vis = v; bloom.style.visibility = v ? "visible" : "hidden"; }
    }, { mode: "pass" });
  }

  function init() {
    CL.fetchJSON("/assets/corelocker/data/forget-fig2.json").then(function (j) {
      fig = j;
      try {
        buildLive();
        if (CL.reduced) buildStills();
      } catch (e) { root.classList.add("is-static"); CL.report("forget build", e); }
    }, function (e) { root.classList.add("is-static"); CL.report("forget data", e); });
  }

  try {
    if (!fig4 || !track) throw new Error("forget: missing Figure 4 data or track");
    if (range) {
      rangeApi = CL.range(range, function (v) { busy = performance.now() + 450; jumpT(v / 100); }, { valuetext: valuetext });
      range.addEventListener("keydown", function (e) {
        var d = { ArrowRight: 2, ArrowUp: 2, ArrowLeft: -2, ArrowDown: -2, PageUp: 10, PageDown: -10 }[e.key], v = +range.value;
        if (e.key === "Home") v = 0; else if (e.key === "End") v = 100; else if (d) v = CL.clamp(v + d, 0, 100); else return;
        e.preventDefault();
        rangeApi.set(v);
      });
      range.addEventListener("pointerdown", function () { busy = performance.now() + 100000; });
      window.addEventListener("pointerup", function () { if (busy > performance.now() + 1000) busy = performance.now() + 450; });
    }
    if (prevB) prevB.addEventListener("click", function () { go(-1); });
    if (nextB) nextB.addEventListener("click", function () { go(1); });
    wireFlash();
    CL.once(root, init, { margin: "150% 0px" });
    CL.onReduced(function (r) {
      if (!fig) return;
      if (r) { buildStills(); if (live && live.a.pulses) live.a.pulses.stop(); }
      else if (live) { step = -1; fIdx = -1; if (tracker) tracker.refresh(); render(); }
      CL.layoutChanged();
    });
  } catch (err) {
    root.classList.add("is-static");
    CL.report("forget", err);
  }

  api.state = function () { return { s: s, t: t, step: step, misclassified: lastK, removed: live ? live.a.removed() : 0 }; };
  api.go = go;
  api.jump = jumpT;
  CL.sections = CL.sections || {};
  CL.sections.forget = api;
})();
