/* #finale: Chapter VII, Restored. The Return (DESIGN.md 4.16, ticket T6).
   The key comes back from the chip, goes into the lock (the emblem above the title) and turns; its weights fly back
   to their sockets (the hero's extraction played backwards, smallest first), the dashed sockets fill in, the network
   relights outward from them, and the title opens. The key stays seated in the lock.
   The act runs on its own clock, and scrolling can only push that clock forward (it is complete by p = .80), so a
   fast scroller still sees the restored frame while the stage is pinned. Scrolling back up across p = .25 re-locks,
   so the act can be replayed. */
(function () {
  "use strict";
  var CL = window.CL, root = document.getElementById("finale");
  if (!CL || !root) return;
  var hooks = {};
  try {
    var M = Math, D = window.CL_DATA, doc = document;
    var track = CL.$(".finale__track", root), stage = CL.$(".finale__stage", root);
    var cv = CL.$(".finale__cv", root), keyEl = CL.$(".finale__key", root), slotIn = CL.$(".finale__slot-in", root);
    var btn = CL.$(".finale__turn", root), btnTxt = CL.$(".finale__turn-txt", root), after = CL.$(".finale__after", root);
    var khw = CL.$(".finale__khw", root), khs = CL.$$(".finale__khw", root);
    var roL = CL.$(".finale__ro--locked", root), roR = CL.$(".finale__ro--restored", root), tray = CL.$(".finale__tray", root);

    /* numbers from Table 1 (ResNet-164, CIFAR-10): locked with l1 at 0.05, and the original */
    if (D && D.table1) {
      var setSlot = function (n, v) { var s = CL.$('[data-slot="' + n + '"]', root); if (s) s.textContent = v; };
      setSlot("locked", CL.fmt.pct(D.table1.l1["CIFAR-10"][1], 2));
      setSlot("orig", CL.fmt.pct(D.table1.original["CIFAR-10"][1], 2));
    }

    /* ---------- timeline (act time in ms from the trigger) ---------- */
    var T_INS = 600, T_FLY = 360, T_TURN = 220, T_REL = T_INS + T_TURN, REL = 1600, OPEN_AT = T_REL + 1000, END = OPEN_AT + 900;
    var DEP = 400, FLIGHT = 520, SEAT = 160, HOP = 180, LIGHT = 300;
    /* scroll: the act starts at p .35 and is complete by p .80 (the restored frame stays pinned from .80 to 1);
       scrolling back up across .25 re-locks */
    var P_ON = .35, P_FULL = .80, P_RELOCK = .25;

    /* ---------- the key glyph's geometry (CL.keyGeom): the pivot is where the blade leaves the collar ---------- */
    var KX = 60, KY = 38, KTIP = 226;
    function keyGeom(svg) {
      var b = svg && svg.clBlade;
      if (b && isFinite(b.x0) && isFinite(b.tip)) { KX = b.x0; KTIP = b.tip; KY = 38; }
      else { KX = 64; KTIP = 232; KY = 36; }
      keyEl.style.transformOrigin = (KX / 240 * 100).toFixed(4) + "% " + (KY / 80 * 100).toFixed(4) + "%";
    }

    /* ---------- the network (prepared in init, near the section) ---------- */
    var lat, E, N, ea, eb, mag, nl, imp, sockMask, socks, S, dep, seatT, edgeT, nodeT, maxT = 0, baseA, litA, wide;
    function prep() {
    lat = CL.lattice.preset("side"); E = lat.edgeCount; N = lat.nodeCount;
    ea = lat.edge.a; eb = lat.edge.b; mag = lat.edge.mag; nl = lat.node.layer; imp = lat.node.imp;
    sockMask = lat.mask(0.05, "top"); socks = [];
    var e;
    for (e = 0; e < E; e++) if (sockMask[e]) socks.push(e);
    socks.sort(function (a, b) { return mag[b] - mag[a]; });              /* rank 0 = largest */
    S = socks.length; dep = new Float32Array(S); seatT = new Float32Array(E).fill(Infinity); edgeT = new Float32Array(E);
    socks.forEach(function (eI, r) {
      /* reverse extraction: the smallest weight leaves the key first, the largest last */
      dep[r] = DEP * (1 - M.pow(r / M.max(1, S - 1), .6));
      seatT[eI] = dep[r] + FLIGHT;
    });
    /* relight order: multi-source shortest paths from every seated socket, one hop = HOP ms */
    nodeT = new Float32Array(N).fill(Infinity);
    socks.forEach(function (eI) { var t = seatT[eI] + SEAT; if (t < nodeT[ea[eI]]) nodeT[ea[eI]] = t; if (t < nodeT[eb[eI]]) nodeT[eb[eI]] = t; });
    for (var it = 0, ch = true; ch && it < 32; it++) {
      ch = false;
      for (e = 0; e < E; e++) {
        var a = ea[e], b = eb[e];
        if (nodeT[a] + HOP < nodeT[b]) { nodeT[b] = nodeT[a] + HOP; ch = true; }
        if (nodeT[b] + HOP < nodeT[a]) { nodeT[a] = nodeT[b] + HOP; ch = true; }
      }
    }
    for (e = 0; e < E; e++) {
      edgeT[e] = sockMask[e] ? seatT[e] + SEAT : M.min(nodeT[ea[e]], nodeT[eb[e]]) + HOP * .5;
      if (edgeT[e] > maxT) maxT = edgeT[e];
    }
    baseA = new Float32Array(E); litA = new Float32Array(E); wide = new Uint8Array(E);
    for (e = 0; e < E; e++) {
      var m5 = M.pow(mag[e], .55);
      baseA[e] = .05 + .2 * m5;
      litA[e] = .05 + .4 * m5;
      wide[e] = mag[e] > .45 ? 1 : 0;
    }
    }

    /* ---------- state ---------- */
    var st = {
      mode: "idle",            /* idle (not entered), locked, run, restored, relock */
      shown: false, e: 0, trigger: "", u: 0, p: 0, visible: false, lastInput: 0, timers: [],
      pose: null, from: null, flip: null, drag: null, deg: 0, flashed: false, fast: false
    };
    var G = { W: 0, H: 0, kw: 240, kh: 80, kx: 0, ky: 0, kr: 12, P: null, sIn: .7, tray: null, phone: false, dirty: true };
    var ctx = null, fit = null, baseC = null, litC = null, colors = {}, sprite = null;
    var base = { valid: false, gk: NaN, t: 0, n: -1 };

    function css(name) { return getComputedStyle(root).getPropertyValue(name).trim(); }
    function rel(r, sr) { return { x: r.left - sr.left, y: r.top - sr.top, w: r.width, h: r.height }; }

    /* ---------- geometry ---------- */
    function fitTitle() {
      /* the restored title (wdth 125, wght 820) spans 90% of the wrap; measured on a hidden probe */
      var pr = CL.el("span", { style: { position: "absolute", left: "-9999px", top: "0", visibility: "hidden", whiteSpace: "nowrap",
        fontFamily: "var(--font-title)", fontSize: "100px", letterSpacing: "-.01em", fontVariationSettings: '"wdth" 125, "wght" 820' } }, "CORELOCKER");
      doc.body.appendChild(pr);
      var ratio = pr.getBoundingClientRect().width / 100;
      pr.remove();
      var wrapW = after ? after.clientWidth : CL.vw * .9;
      if (ratio > 1) root.style.setProperty("--finale-fs", (wrapW * .9 / ratio).toFixed(2) + "px");
    }
    function measure() {
      G.phone = CL.mq.phone.matches;
      G.W = stage.clientWidth; G.H = stage.clientHeight;
      var kw = parseFloat(css("--finale-kw")) || 240;
      G.kw = kw; G.kh = kw / 3;
      var sr = stage.getBoundingClientRect();
      /* the keyhole's circle centre: the wrapper turns about it, so its box centre never moves; its layout width
         (not the hover scale) gives the circle's radius (10 of the 60-unit viewBox) */
      if (khw && khw.getClientRects().length) {
        var r = rel(khw.getBoundingClientRect(), sr);
        G.kx = r.x + r.w / 2; G.ky = r.y + r.h / 2; G.kr = khw.offsetWidth / 6;
      }
      var so = rel(CL.$(".finale__slot", root).getBoundingClientRect(), sr);
      G.tray = { x: so.x + so.w / 2 - kw / 2 + kw * KX / 240, y: so.y + so.h / 2 - G.kh / 2 + G.kh * KY / 80, a: 0, s: 1 };
      /* scale at which the blade fills the keyhole's slot; never below .55, so the bow stays legible */
      G.sIn = CL.clamp(G.kr * .62 / (10 * kw / 240), .55, 1.4);
      var padX = M.max(24, G.W * (G.phone ? .07 : .055)), padY = G.H * (G.phone ? .11 : .13);
      G.P = lat.pos2({ w: G.W, h: G.H, padX: padX, padY: padY });
      G.dirty = false;
    }
    function setupCanvas() {
      fit = CL.fitCanvas(cv, { cap: 1.5 });
      ctx = ctx || cv.getContext("2d");
      baseC = baseC || doc.createElement("canvas");
      baseC.width = fit.pw; baseC.height = fit.ph;
      if (litC) { litC.width = 0; litC.height = 0; litC = null; }
      base.valid = false;
      ensureBase(st.mode === "restored" ? Infinity : -Infinity, 1);
    }
    function makeSprite() {
      var c = doc.createElement("canvas"), s = 32, x = c.getContext("2d"), g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      c.width = c.height = s;
      g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(.18, colors.signal); g.addColorStop(.5, colors.signalA); g.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = g; x.fillRect(0, 0, s, s);
      return c;
    }
    function hexA(hex, a) {
      var h = hex.replace("#", ""), n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
      return "rgba(" + (n >> 16 & 255) + "," + (n >> 8 & 255) + "," + (n & 255) + "," + a + ")";
    }

    /* ---------- drawing ---------- */
    var LV = 14, bk = [];
    for (var q = 0; q < LV * 2; q++) bk.push([]);
    function strokeBuckets(c, color, maxAlpha, w0, w1) {
      c.strokeStyle = color;
      for (var i = 0; i < LV * 2; i++) {
        var list = bk[i];
        if (!list.length) continue;
        c.globalAlpha = M.min(1, ((i % LV) + 1) / LV * maxAlpha);
        c.lineWidth = i >= LV ? w1 : w0;
        c.beginPath();
        for (var j = 0; j < list.length; j++) {
          var ed = list[j], A = ea[ed] * 2, B = eb[ed] * 2;
          c.moveTo(G.P[A], G.P[A + 1]); c.lineTo(G.P[B], G.P[B + 1]);
        }
        c.stroke();
        list.length = 0;
      }
      c.globalAlpha = 1;
    }
    function seated(i, cut) { return seatT[i] + SEAT <= cut; }
    /* the ash network. A socket whose weight has been seated (act time >= its seat time + SEAT, "cut") is a solid ash
       edge like its neighbours; the others are faint dashed ghosts in --key-d (gk scales them for the crossfades) */
    function drawBase(cut, gk) {
      var c = baseC.getContext("2d"), P = G.P, s = fit.dpr, i, n = 0;
      base.valid = true; base.gk = gk; base.t = performance.now();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, baseC.width, baseC.height);
      c.setTransform(s, 0, 0, s, 0, 0);
      for (i = 0; i < E; i++) {
        var a = baseA[i];
        if (sockMask[i]) { if (seated(i, cut)) n++; else a *= 1 - gk; }
        if (a <= .004) continue;
        bk[M.min(LV - 1, M.floor(a / .3 * LV)) + (wide[i] ? LV : 0)].push(i);
      }
      base.n = n;
      strokeBuckets(c, colors.ash, .3, .7, 1.05);
      if (gk > .01 && n < S) {
        c.setLineDash([4, 3.5]); c.lineCap = "round";
        c.strokeStyle = colors.keyD; c.globalAlpha = .18 * gk; c.lineWidth = 1.25;
        c.beginPath();
        socks.forEach(function (ed) { if (seated(ed, cut)) return; var A = ea[ed] * 2, B = eb[ed] * 2; c.moveTo(P[A], P[A + 1]); c.lineTo(P[B], P[B + 1]); });
        c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
      }
      c.fillStyle = colors.ash;
      for (i = 0; i < N; i++) {
        c.globalAlpha = .28 + .4 * imp[i];
        c.beginPath(); c.arc(P[i * 2], P[i * 2 + 1], 1 + 1.3 * imp[i], 0, 6.2832); c.fill();
      }
      c.globalAlpha = 1;
    }
    function seatCount(cut) { var n = 0; for (var r = 0; r < S; r++) if (seated(socks[r], cut)) n++; return n; }
    /* the base depends only on how many sockets have seated (they seat in a fixed order) and on gk */
    function ensureBase(cut, gk) {
      if (!baseC || !fit) return;
      if (base.valid && base.gk === gk && base.n === seatCount(cut)) return;
      drawBase(cut, gk);
    }
    function heat(k) { return k <= 0 ? 0 : k < .3 ? k / .3 * 1.9 : k < 1 ? 1.9 - .9 * CL.ease.out((k - .3) / .7) : 1; }
    /* the lit network at relight time rt (ms after the turn), scaled by u */
    function drawLit(c, rt, u) {
      var P = G.P, i;
      c.globalCompositeOperation = "lighter";
      for (i = 0; i < E; i++) {
        var k = (rt - edgeT[i]) / LIGHT;
        if (k <= 0) continue;
        var a = litA[i] * heat(k) * u;
        if (a <= .01) continue;
        bk[M.min(LV - 1, M.floor(a / 1.2 * LV)) + (wide[i] ? LV : 0)].push(i);
      }
      strokeBuckets(c, colors.signal, 1.2, .8, 1.3);
      c.fillStyle = colors.signal;
      for (i = 0; i < N; i++) {
        var kn = (rt - nodeT[i]) / LIGHT;
        if (kn <= 0 || !isFinite(nodeT[i])) continue;
        c.globalAlpha = M.min(1, (.2 + .5 * imp[i]) * heat(kn) * u);
        c.beginPath(); c.arc(P[i * 2], P[i * 2 + 1], 1.2 + 1.6 * imp[i], 0, 6.2832); c.fill();
      }
      c.globalAlpha = 1;
      c.globalCompositeOperation = "source-over";
    }
    /* the weights flying home, and the flash where each one seats */
    function drawFlights(c, rt) {
      var P = G.P, kx = G.kx, ky = G.ky;
      c.lineCap = "round";
      for (var r = 0; r < S; r++) {
        var ed = socks[r], A = ea[ed] * 2, B = eb[ed] * 2, mx = (P[A] + P[B + 0]) / 2, my = (P[A + 1] + P[B + 1]) / 2;
        var k = (rt - dep[r]) / FLIGHT;
        if (k <= 0) continue;
        var ang = M.atan2(P[B + 1] - P[A + 1], P[B] - P[A]), len = M.hypot(P[B] - P[A], P[B + 1] - P[A + 1]);
        if (k < 1) {
          var q2 = CL.ease.inOut(k), dx = mx - kx, dy = my - ky, d = M.hypot(dx, dy) || 1;
          /* quadratic arc, bowed away from the title */
          var cx = (kx + mx) / 2 + (-dy / d) * d * .28 * (dx > 0 ? -1 : 1), cy = (ky + my) / 2 - M.abs(dx / d) * d * .22 - 30;
          var x = (1 - q2) * (1 - q2) * kx + 2 * (1 - q2) * q2 * cx + q2 * q2 * mx;
          var y = (1 - q2) * (1 - q2) * ky + 2 * (1 - q2) * q2 * cy + q2 * q2 * my;
          var aa = CL.lerp(M.PI / 2, ang, q2), L = CL.lerp(3, 10, q2);
          var ux = M.cos(aa) * L, uy = M.sin(aa) * L;
          c.globalAlpha = .28; c.strokeStyle = colors.key; c.lineWidth = 6;
          c.beginPath(); c.moveTo(x - ux, y - uy); c.lineTo(x + ux, y + uy); c.stroke();
          c.globalAlpha = 1; c.strokeStyle = colors.keyL; c.lineWidth = 2;
          c.beginPath(); c.moveTo(x - ux, y - uy); c.lineTo(x + ux, y + uy); c.stroke();
        } else {
          var ks = (rt - dep[r] - FLIGHT) / (SEAT + LIGHT);
          if (ks < 1) {
            /* seated: the edge snaps in solid magenta, then hands over to the relight */
            var sn = CL.ease.snap(M.min(1, (rt - dep[r] - FLIGHT) / SEAT)), Lh = M.max(10, len * sn / 2);
            c.globalAlpha = 1 - ks * ks; c.strokeStyle = colors.keyL; c.lineWidth = 1.8;
            c.beginPath(); c.moveTo(mx - M.cos(ang) * Lh, my - M.sin(ang) * Lh); c.lineTo(mx + M.cos(ang) * Lh, my + M.sin(ang) * Lh); c.stroke();
            c.globalAlpha = (1 - ks) * .6; c.lineWidth = 1;
            c.beginPath(); c.arc(mx, my, 2 + 11 * CL.ease.out(ks), 0, 6.2832); c.stroke();
          }
        }
      }
      c.globalAlpha = 1;
    }
    function drawShock(c, e) {
      var k = (e - T_REL) / 650;
      if (k <= 0 || k >= 1) return;
      c.strokeStyle = colors.keyL; c.globalAlpha = (1 - k) * .55; c.lineWidth = 1.5;
      c.beginPath(); c.arc(G.kx, G.ky, 6 + CL.ease.out(k) * M.min(G.W, G.H) * .22, 0, 6.2832); c.stroke();
      c.globalAlpha = 1;
    }

    /* pulses: utility flowing input to output once the model works again */
    var pulses = [], NP = 0, outOf = [];
    function buildPulses() {
      outOf = []; for (var i = 0; i < N; i++) outOf.push([]);
      for (var ed = 0; ed < E; ed++) outOf[ea[ed]].push(ed);
      NP = G.phone || CL.quality === "low" ? 34 : 64;
      pulses = [];
      var rnd = CL.rng(7);
      for (var j = 0; j < NP; j++) pulses.push({ e: -1, k: 0, wait: rnd() * 2.4, rnd: CL.rng(100 + j) });
    }
    function nextEdge(pu, node) {
      var list = outOf[node];
      if (!list || !list.length) return -1;
      /* stronger weights carry more of the signal */
      var tot = 0, i;
      for (i = 0; i < list.length; i++) tot += mag[list[i]];
      var r = pu.rnd() * tot;
      for (i = 0; i < list.length; i++) { r -= mag[list[i]]; if (r <= 0) return list[i]; }
      return list[list.length - 1];
    }
    function stepPulses(dt, fade) {
      var c = ctx, P = G.P, sp = 1.05, sz = G.phone ? 16 : 20;
      c.globalCompositeOperation = "lighter";
      for (var j = 0; j < NP; j++) {
        var pu = pulses[j];
        if (pu.wait > 0) { pu.wait -= dt; continue; }
        if (pu.e < 0) { pu.e = nextEdge(pu, M.floor(pu.rnd() * lat.layers[0])); pu.k = 0; }
        pu.k += dt * sp;
        while (pu.k >= 1 && pu.e >= 0) {
          var nb = eb[pu.e];
          pu.k -= 1;
          pu.e = nl[nb] >= lat.L - 1 ? -1 : nextEdge(pu, nb);
          if (pu.e < 0) { pu.wait = .2 + pu.rnd() * 1.6; break; }
        }
        if (pu.e < 0 || pu.wait > 0) continue;
        var A = ea[pu.e] * 2, B = eb[pu.e] * 2, x = CL.lerp(P[A], P[B], pu.k), y = CL.lerp(P[A + 1], P[B + 1], pu.k);
        c.globalAlpha = fade * (.55 + .45 * mag[pu.e]);
        c.drawImage(sprite, x - sz / 2, y - sz / 2, sz, sz);
      }
      c.globalAlpha = 1;
      c.globalCompositeOperation = "source-over";
    }

    /* ---------- the key (DOM) ---------- */
    function drawKeys() {
      var svg = CL.drawKey(CL.$("svg", keyEl) || keyEl, CL.lock.teeth, { width: G.kw, height: G.kh });
      CL.drawKey(CL.$("svg", slotIn) || slotIn, CL.lock.teeth, { width: G.kw, height: G.kh });
      keyGeom(svg);
    }
    /* p: the pivot's position (stage px), angle (deg) and scale; clipX hides the key beyond that x (key units) */
    function setPose(p, clipX, op) {
      st.pose = p;
      var Ax = G.kw * KX / 240, Ay = G.kh * KY / 80;
      keyEl.style.transform = "translate3d(" + (p.x - Ax).toFixed(2) + "px," + (p.y - Ay).toFixed(2) + "px,0) rotate(" + p.a.toFixed(2) + "deg) scale(" + p.s.toFixed(4) + ")";
      var cx = clipX != null && clipX < 240 ? (clipX / 240 * 100).toFixed(2) + "%" : "";
      keyEl.style.clipPath = cx ? "polygon(-40% -60%, " + cx + " -60%, " + cx + " 160%, -40% 160%)" : "";
      if (op != null) keyEl.style.opacity = op;
    }
    function lerpPose(a, b, k, lift) {
      var x = CL.lerp(a.x, b.x, k), y = CL.lerp(a.y, b.y, k);
      if (lift) y -= M.sin(k * M.PI) * lift;
      return { x: x, y: y, a: CL.lerp(a.a, b.a, k), s: CL.lerp(a.s, b.s, k) };
    }
    function readyPose() { return { x: G.kx, y: G.ky - (KTIP - KX) * G.sIn * G.kw / 240, a: 90, s: G.sIn }; }
    function inPose() { return { x: G.kx, y: G.ky, a: 90, s: G.sIn }; }
    /* turned a quarter: the blade in the lock, the bow ring standing out of the keyhole */
    function seatedPose() { return { x: G.kx, y: G.ky, a: 180, s: G.sIn }; }
    function rotateKeyholes(deg) { st.deg = deg; khs.forEach(function (k) { k.style.transform = deg ? "rotate(" + deg.toFixed(2) + "deg)" : ""; }); }
    function seatKey() { setPose(seatedPose(), KX, 1); rotateKeyholes(90); }

    function setOpen(on) {
      root.classList.toggle("is-open", on);
      if (roL) roL.setAttribute("aria-hidden", on ? "true" : "false");
      if (roR) roR.setAttribute("aria-hidden", on ? "false" : "true");
    }
    /* keyboard and screen-reader users stay in the stage: the restored readout takes focus (never off-screen) */
    function focusHud() { if (roR && doc.activeElement !== roR) { try { roR.focus({ preventScroll: true }); } catch (x) { roR.focus(); } } }
    function trayHasFocus() { return tray && tray.contains(doc.activeElement); }

    /* ---------- the loop ---------- */
    var loop = null;
    function wake() { st.lastInput = performance.now(); if (loop && !loop.awake && (st.mode === "run" || st.mode === "relock" || (st.mode === "restored" && !CL.reduced))) loop.start(); }
    function frame(t, dt, now) {
      if (G.dirty) layout();
      var c = ctx, s = fit.dpr;
      if (st.flip) { stepFlip(now); }
      if (st.mode === "run") {
        /* act time: its own clock, pushed forward (never back) by the scroll position */
        var nat = st.e + dt * 1000, push = END * CL.clamp((st.p - P_ON) / (P_FULL - P_ON));
        if (push > nat + 80) st.fast = true;
        var e = st.e = M.max(nat, push);
        stepKey(e);
        var rt = e - T_REL;
        if (rt > 0 && !st.flashed) { st.flashed = true; if (CL.chip && CL.chip.flash) CL.chip.flash(); }
        if (e >= OPEN_AT && !root.classList.contains("is-open")) openTitle();
        if (e >= END) { finish(); return; }
        /* the base loses a socket's ghost once its weight has seated (redrawn at most every 120 ms) */
        var cut = rt - FLIGHT - DEP - SEAT > 0 ? Infinity : rt;
        if (cut === Infinity || now - base.t >= 120) ensureBase(cut, 1);
        c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, fit.pw, fit.ph); c.drawImage(baseC, 0, 0);
        c.setTransform(s, 0, 0, s, 0, 0);
        drawShock(c, e);
        if (rt > 0) { drawLit(c, rt, 1); drawFlights(c, rt); }
        if (rt > 1100) stepPulses(dt, CL.clamp((rt - 1100) / 600));
        return;
      }
      if (st.mode === "relock") {
        ensureBase(-Infinity, CL.clamp(1 - st.u));
        c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, fit.pw, fit.ph); c.drawImage(baseC, 0, 0);
        c.setTransform(s, 0, 0, s, 0, 0);
        drawLit(c, Infinity, st.u);
        return;
      }
      if (st.mode === "restored") {
        if (!litC) cacheLit();
        c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, fit.pw, fit.ph); c.drawImage(litC, 0, 0);
        c.setTransform(s, 0, 0, s, 0, 0);
        if (!CL.reduced) stepPulses(dt, 1);
        if (CL.reduced || now - st.lastInput > 20000) { if (!st.flip) loop.stop(); }
        return;
      }
      if (!st.flip && !st.drag) loop.stop();
    }
    function cacheLit() {
      ensureBase(Infinity, 1);
      litC = doc.createElement("canvas");
      litC.width = fit.pw; litC.height = fit.ph;
      var c = litC.getContext("2d");
      c.drawImage(baseC, 0, 0);
      c.setTransform(fit.dpr, 0, 0, fit.dpr, 0, 0);
      drawLit(c, Infinity, 1);
    }
    /* u = 0: the locked still (ghosts); 1: restored (no ghosts, lit); between: the reduced-motion crossfade */
    function paintStill(u) {
      if (!ctx) return;
      var s = fit.dpr;
      ensureBase(u >= 1 ? Infinity : -Infinity, u >= 1 ? 1 : 1 - u);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, fit.pw, fit.ph); ctx.drawImage(baseC, 0, 0);
      if (u > 0) { ctx.setTransform(s, 0, 0, s, 0, 0); drawLit(ctx, Infinity, u); }
    }

    /* the key's choreography inside the run: INSERT (fly, then slide in), TURN with the keyhole; then it stays */
    function stepKey(e) {
      var rp = readyPose(), ip = inPose();
      if (e < T_FLY) {
        var k = CL.ease.inOut(e / T_FLY);
        var dist = M.hypot(rp.x - st.from.x, rp.y - st.from.y);
        setPose(lerpPose(st.from, rp, k, M.min(140, dist * .25)), null, 1);
        if (st.deg) rotateKeyholes(0);
      } else if (e < T_INS) {
        var k2 = CL.ease.inOut((e - T_FLY) / (T_INS - T_FLY)), p = lerpPose(rp, ip, k2);
        setPose(p, KX + (G.ky - p.y) / (p.s * G.kw / 240), 1);
      } else if (e < T_REL) {
        var k3 = CL.ease.snap((e - T_INS) / T_TURN), deg = 90 * k3;
        setPose({ x: ip.x, y: ip.y, a: 90 + deg, s: ip.s }, KX, 1);
        rotateKeyholes(deg);
      } else if (st.deg !== 90 || st.pose.a !== 180) seatKey();
    }

    /* ---------- the sequence ---------- */
    function later(fn, ms) { st.timers.push(setTimeout(function () { try { fn(); } catch (x) { CL.report("finale", x); } }, ms)); }
    function clearTimers() { st.timers.forEach(clearTimeout); st.timers = []; }
    function start(trigger) {
      if (st.mode !== "locked" || !st.shown) return;
      if (G.dirty) layout();
      st.trigger = trigger;
      cancelFlip();
      root.classList.remove("is-near");
      btn.setAttribute("aria-disabled", "true");
      if (CL.reduced) {
        /* a short crossfade between the locked and the restored stills; the key is simply seated; no wave */
        st.mode = "restored";
        keyEl.style.transition = "";
        seatKey();
        setOpen(true);
        if (trayHasFocus()) focusHud();
        CL.tween({ from: 0, to: 1, dur: CL.dur.fade, ease: CL.ease.linear, reducedSafe: false, onUpdate: function (v) { paintStill(v); } });
        later(finish, CL.dur.fade);
        return;
      }
      st.mode = "run";
      root.classList.remove("is-fast");
      root.classList.add("is-run");
      st.from = st.pose || G.tray;
      st.e = 0; st.flashed = false; st.fast = false;
      keyEl.style.transition = "";
      loop.start();
    }
    function openTitle() {
      if (st.fast) root.classList.add("is-fast");
      setOpen(true);
      /* the tray (and the button in it) fades out now, so focus must not stay in it */
      if (trayHasFocus()) focusHud();
    }
    function finish() {
      if (st.mode !== "run" && st.mode !== "restored") return;
      var wasRun = st.mode === "run";
      st.mode = "restored";
      root.classList.remove("is-run");
      st.lastInput = performance.now();
      ensureBase(Infinity, 1);
      seatKey();
      setOpen(true);
      if (wasRun || CL.lock.state !== "restored") CL.lock.set("restored", "finale");
      btnTxt.textContent = "Restored";
      if (st.trigger === "button" || trayHasFocus()) focusHud();
      btn.disabled = true;
      btn.removeAttribute("aria-disabled");
      CL.announce("Key inserted. The network is restored to full utility.");
      if (loop) loop.start();
    }
    /* the stage left the screen mid-act (a jump elsewhere): complete it unseen */
    function completeUnseen() {
      if (st.mode !== "run") return;
      st.e = END;
      finish();
      paintStill(1);
    }
    function relock() {
      if (st.mode !== "run" && st.mode !== "restored") return;
      clearTimers();
      var from = st.pose ? { x: st.pose.x, y: st.pose.y, a: st.pose.a, s: st.pose.s } : seatedPose(), deg0 = st.deg;
      from.inLock = st.mode === "restored" || st.e >= T_INS;
      st.mode = "relock";
      root.classList.remove("is-run", "is-fast");
      root.classList.add("is-relock");
      setOpen(false);
      if (litC) { litC.width = 0; litC.height = 0; litC = null; }
      btn.disabled = false;
      btn.removeAttribute("aria-disabled");
      btnTxt.textContent = "Turn the key";
      var dur = CL.reduced ? CL.dur.fade : 420;
      keyEl.style.transition = "";
      if (CL.reduced) { rotateKeyholes(0); setPose(G.tray, null, 1); }
      st.u = 1;
      loop.start();
      CL.tween({ from: 1, to: 0, dur: dur, ease: CL.ease.inOut, reducedSafe: false,
        onUpdate: function (v) { st.u = v; if (CL.reduced) paintStill(v); else keyBack(1 - v, from, deg0); },
        onDone: function () {
          st.mode = "locked"; st.u = 0;
          root.classList.remove("is-relock");
          rotateKeyholes(0);
          if (G.dirty) layout();
          setPose(G.tray, null, 1);
          paintStill(0);
          CL.lock.set("locked", "finale");
        } });
    }
    /* the turn undone, then the key slides out of the lock and goes back to the tray */
    function keyBack(k, from, deg0) {
      if (!from.inLock) { setPose(lerpPose(from, G.tray, CL.ease.inOut(k), 40), null, 1); if (st.deg) rotateKeyholes(0); return; }
      if (k < .3) {
        var q1 = CL.ease.inOut(k / .3);
        setPose({ x: from.x, y: from.y, a: CL.lerp(from.a, M.min(from.a, 90), q1), s: from.s }, KX, 1);
        rotateKeyholes(deg0 * (1 - q1));
      } else {
        if (st.deg) rotateKeyholes(0);
        var ip = { x: from.x, y: from.y, a: M.min(from.a, 90), s: from.s };
        setPose(lerpPose(ip, G.tray, CL.ease.inOut((k - .3) / .7), 60), null, 1);
      }
    }

    /* the key arrives: from the chip if it is showing the locked key, otherwise it fades in at the tray */
    function enter() {
      if (st.mode !== "idle" && st.shown) return;
      if (G.dirty) layout();
      var chip = CL.chip && CL.chip.el, fromChip = !CL.reduced && chip && !chip.hidden && CL.lock.state === "locked";
      if (CL.lock.state === "intact") CL.lock.set("locked", "finale");
      if (CL.lock.state === "restored" && st.mode === "idle") {
        /* restored elsewhere in this visit: show the restored still, the key in the lock */
        st.mode = "restored"; st.shown = true; setOpen(true);
        btnTxt.textContent = "Restored"; btn.disabled = true;
        seatKey();
        paintStill(1);
        loop.start();
        return;
      }
      st.mode = "locked";
      st.shown = true;
      var g = fromChip ? CL.$(".cl-chip__key", chip) : null, gr = g && g.getBoundingClientRect();
      if (gr && gr.width) {
        var sr = stage.getBoundingClientRect();
        st.flip = {
          from: { x: gr.left - sr.left + gr.width * KX / 240, y: gr.top - sr.top + gr.height * KY / 80, a: 0, s: gr.width / G.kw },
          t0: performance.now(), dur: 600
        };
        setPose(st.flip.from, null, 1);
        loop.start();
      } else {
        keyEl.style.transition = "opacity " + CL.dur.fade + "ms linear";
        setPose(G.tray, null, 0);
        void keyEl.offsetWidth;
        keyEl.style.opacity = "1";
        maybeScrollTrigger();
      }
    }
    function checkEnter() { if (!st.shown && st.visible && st.enterV >= .72) enter(); }
    function stepFlip(now) {
      var f = st.flip, k = CL.clamp((now - f.t0) / f.dur);
      setPose(lerpPose(f.from, G.tray, CL.ease.inOut(k), -40), null, 1);
      if (k >= 1) { st.flip = null; maybeScrollTrigger(); }
    }
    function cancelFlip() { if (st.flip) { st.flip = null; } }
    function maybeScrollTrigger() { if (st.p >= P_ON && st.mode === "locked") start("scroll"); }

    /* ---------- drag (not on phones) ---------- */
    function onDown(ev) {
      if (st.mode !== "locked" || !st.shown || G.phone || ev.button > 0) return;
      cancelFlip();
      if (G.dirty) layout();
      ev.preventDefault();
      keyEl.setPointerCapture && keyEl.setPointerCapture(ev.pointerId);
      var p = st.pose || G.tray;
      st.drag = { id: ev.pointerId, sx: ev.clientX, sy: ev.clientY, p0: { x: p.x, y: p.y, a: p.a, s: p.s }, vx: 0, lx: ev.clientX, tilt: 0 };
      keyEl.classList.add("is-drag");
      if (st.spring) { st.spring.cancel(); st.spring = null; }
    }
    function tipOf(p) { var r = p.a * M.PI / 180, d = (KTIP - KX) * p.s * G.kw / 240; return { x: p.x + M.cos(r) * d, y: p.y + M.sin(r) * d }; }
    function onMove(ev) {
      var dg = st.drag;
      if (!dg || ev.pointerId !== dg.id) return;
      var x = dg.p0.x + ev.clientX - dg.sx, y = dg.p0.y + ev.clientY - dg.sy;
      dg.tilt = CL.clamp(CL.lerp(dg.tilt, (ev.clientX - dg.lx) * .6, .3), -10, 10); dg.lx = ev.clientX;
      var R = .09 * M.min(G.W, G.H);
      /* the key turns towards the lock as it comes close */
      var pull = CL.smoothstep(R * 3.2, R * .8, M.hypot(x - G.kx, y - G.ky));
      setPose({ x: x, y: y, a: dg.tilt * (1 - pull) + 90 * pull * .25, s: CL.lerp(1, .85, pull) }, null, 1);
      var tip = tipOf(st.pose), mid = tipOf({ x: st.pose.x, y: st.pose.y, a: st.pose.a, s: st.pose.s * .45 });
      dg.near = M.hypot(tip.x - G.kx, tip.y - G.ky) < .6 * R || M.hypot(mid.x - G.kx, mid.y - G.ky) < .6 * R;
      root.classList.toggle("is-near", dg.near);
    }
    function onUp(ev) {
      var dg = st.drag;
      if (!dg || ev.pointerId !== dg.id) return;
      st.drag = null;
      keyEl.classList.remove("is-drag");
      root.classList.remove("is-near");
      if (dg.near) { start("drag"); return; }
      var from = st.pose;
      st.spring = CL.tween({ from: 0, to: 1, dur: 460, ease: CL.ease.snap, onUpdate: function (v) { setPose(lerpPose(from, G.tray, v), null, 1); },
        onDone: function () { st.spring = null; } });
    }

    /* ---------- wiring ---------- */
    function layout() {
      measure();
      drawKeys();
      setupCanvas();
      buildPulses();
      if (st.mode === "locked" && st.shown && !st.drag && !st.flip) setPose(G.tray, null, 1);
      if (st.mode === "restored") { seatKey(); cacheLit(); paintStill(1); }
    }
    function init() {
      prep();
      colors = { ash: css("--ash"), signal: css("--signal"), key: css("--key"), keyL: css("--key-l"), keyD: css("--key-d") || css("--key") };
      colors.signalA = hexA(colors.signal, .28);
      sprite = makeSprite();
      fitTitle();
      G.kw = parseFloat(css("--finale-kw")) || 240; G.kh = G.kw / 3;
      drawKeys();
      measure();
      setupCanvas();
      buildPulses();
      setOpen(false);
      setPose(G.tray, null, 0);
      loop = CL.ticker.add(frame, { el: stage, autostart: false, name: "finale" });
      CL.progress(track, function (p) {
        var prev = st.p;
        st.p = p;
        if (st.mode === "restored" || st.mode === "run") wake();
        /* re-lock only when the reader scrolls back up across .25 (an early restore by button or drag stays) */
        if (prev >= P_RELOCK && p < P_RELOCK && (st.mode === "run" || st.mode === "restored")) relock();
        else if (p >= P_ON && st.mode === "locked" && st.shown && !st.flip && !st.drag) start("scroll");
      }, { mode: "sticky" });
      CL.progress(track, function (v) {
        /* the stage is mostly in view: the key arrives */
        st.enterV = v;
        checkEnter();
      }, { mode: "enter" });
      CL.onVisible(stage, function (vis) {
        st.visible = vis;
        checkEnter();
        root.classList.toggle("is-live", vis);
        if (!vis && st.mode === "run") completeUnseen();
        if (!vis && st.mode === "locked" && !st.flip && st.p < .05) {
          /* left upwards: the key goes back to the chip, and comes out again next time */
          st.shown = false; st.mode = "idle"; setPose(G.tray, null, 0);
        }
        if (vis) wake();
      });
      keyEl.addEventListener("pointerdown", onDown);
      keyEl.addEventListener("pointermove", onMove);
      keyEl.addEventListener("pointerup", onUp);
      keyEl.addEventListener("pointercancel", onUp);
      stage.addEventListener("pointermove", wake, { passive: true });
      btn.addEventListener("click", function () {
        if (btn.getAttribute("aria-disabled") === "true") return;
        if (!st.shown) enter();
        if (st.flip) { st.flip = null; setPose(G.tray, null, 1); }
        start("button");
      });
      CL.on("lock", function (ev) {
        if (ev.source === "teeth" || ev.state === ev.prev) drawKeys();
        /* the hero put the key back to intact while the finale shows it: hide it until the next visit */
        if (ev.state === "intact" && ev.source !== "finale" && st.mode === "locked" && !st.visible) { st.shown = false; st.mode = "idle"; setPose(G.tray, null, 0); }
      });
      CL.onResize(function () { G.dirty = true; fitTitle(); if (st.mode !== "run") { layout(); paintStill(st.mode === "restored" ? 1 : 0); } });
      CL.on("layout", function () { if (st.mode !== "run") { var w = stage.clientWidth, h = stage.clientHeight; if (w !== G.W || h !== G.H) { layout(); paintStill(st.mode === "restored" ? 1 : 0); } } });
      CL.onReduced(function (r) {
        if (r && st.mode === "run") { st.mode = "locked"; root.classList.remove("is-run"); start(st.trigger || "scroll"); }
      });
      paintStill(0);
      if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(function () { fitTitle(); G.dirty = true; if (st.mode !== "run") { layout(); paintStill(st.mode === "restored" ? 1 : 0); } });
      hooks.ready = true;
    }

    root.classList.add("is-armed");
    CL.once(root, function () { try { init(); } catch (x) { fail(x); } }, { margin: "150% 0px" });

    hooks.state = function () {
      return { mode: st.mode, shown: st.shown, p: st.p, e: st.e, open: root.classList.contains("is-open"), lock: CL.lock.state, sockets: S,
        seated: base.n, ghosts: base.gk > .01 ? S - base.n : 0, maxRelight: maxT };
    };
    hooks.turn = function () { if (!st.shown) enter(); st.flip = null; setPose(G.tray, null, 1); start("button"); };
    hooks.relock = relock;
    hooks.geom = function () { return { W: G.W, H: G.H, kx: G.kx, ky: G.ky, kr: G.kr, sIn: G.sIn, kw: G.kw, tray: G.tray, pose: st.pose, deg: st.deg }; };
  } catch (err) {
    fail(err);
  }
  function fail(err) {
    root.classList.add("is-static");
    CL.$$ && CL.$$(".finale__ro", root).forEach(function (r) { r.removeAttribute("aria-hidden"); });
    if (CL.report) CL.report("finale", err);
    if (CL.debug) console.warn("finale", err);
  }
  CL.sections = CL.sections || {};
  CL.sections["finale"] = hooks;
})();
