/* hero.js: #hero (T1). Cold open, push through the keyhole, The Cut. DESIGN.md 4.1.
   This file measures the title, builds the keyhole overlay, the HUD and the key, chooses a renderer
   (hero-gl.js, else hero-2d.js, else the static poster) and drives every layer from one CL.progress
   tracker. Renderers only draw the state object s that this file computes. */
(function () {
  "use strict";
  var CL = window.CL, root = document.getElementById("hero");
  if (!CL || !root) return;
  var d = document, M = Math, W = window;
  var H = CL.sections.hero = CL.sections.hero || {};
  H.renderers = H.renderers || {};

  /* ---------- constants ---------- */
  var BEATS = [0, .08, .30, .48, .60, .80, .94];          /* REST PUSH RANK SELECT LIFT COLLAPSE POCKET */
  var CARD_FROM = [.20, .30, .48, .60, .80, .94];          /* card k visible on [CARD_FROM[k-1], CARD_FROM[k]) */
  /* Archivo Title at wdth 125, wght 820 (from the font file): advances sum to 9.22 em; with -0.01 em tracking
     the ink runs from 0.053 em to 9.095 em. The first O: advance 1.012 em, ink centre 0.506 em from its origin and
     0.344 em above the baseline; the baseline sits 0.764 em below the top of a line box of height 0.86 em. */
  var INK_L = .053, O_ADV = 1.012, O_CX = .506, O_CY = .764 - .344, KH_R = .2 * O_ADV;
  var NODE_TAGS = { "in": [0, 3.05, -9.6], out: [0, .55, 9.6] };
  var KEY_W = 240, KEY_H = 80;
  /* the drawn key's bitting (CL.drawKey sets svg.clBlade and svg.clCuts); fallbacks match the 240 px key */
  var KG = { b0: 76, b1: 216, cuts: [] };

  var $ = function (s) { return root.querySelector(s); };
  var track = $(".hero__track"), stage = $(".hero__stage"), canvas = $(".hero__canvas"), irisSvg = $(".hero__iris");
  var head = $(".hero__head"), word = $(".hero__word"), porthole = $(".hero__porthole");
  var cards = CL.$$(".hero__card", root), beatsEl = $(".hero__beats"), hud = $(".hero__hud");
  var ros = CL.$$(".hero__ros", root), hcv = $(".hero__hcv"), ocv = $(".hero__ocv");
  var keyBox = $(".hero__key"), keySvg = $(".hero__keysvg"), tray = $(".hero__tray"), tagIn = $(".hero__tag--in"), tagOut = $(".hero__tag--out");
  var playBtn = $(".hero__play"), nav = d.getElementById("cl-nav");
  var smallPrint = CL.$$(".hero__split, .hero__venue", root);

  /* ---------- runtime state ---------- */
  var phone = CL.mq.phone.matches, tablet = CL.mq.tablet.matches;
  var G = { w: 1, h: 1, kx: 0, ky: 0, kr: 10, ring: 0, trayX: 0, trayY: 0, chip: null, trackTop: 0, span: 1 };
  var P = 0, beat = -1, card = -1, ro = -1, lastRo = -1;
  var R = null, rName = "none", lat = null, K = null;        /* renderer, lattice, lattice-derived numbers */
  var lettersDone = false, cold = null, clock = 0, idleAt = 0, lastInput = 0, frozen = false;
  var par = { x: 0, y: 0, tx: 0, ty: 0 }, hover = -1, dirty = true, tracker = null, tick = null;
  var irisEls = null, rimLen = 0, still = null, stillFrame = -1, fade = null, forced = null;
  var outs = { cls: 0, prev: null, cur: null, k: 1, next: 0, rnd: CL.rng(7) };
  var chipKey = null, pocketing = false, seated = false, lockSet = false, markW = -1;
  var hist = null, histKey = "", outKey = "";

  /* ---------- small math ---------- */
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function norm(a) { var l = M.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function lerp3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function beatOf(p) { for (var i = 6; i > 0; i--) if (p >= BEATS[i]) return i; return 0; }
  function cardOf(p) { for (var i = 5; i >= 0; i--) if (p >= CARD_FROM[i]) return i === 5 ? 0 : i + 1; return 0; }
  /* review DESK-7: from COLLAPSE the readout goes straight from the key to the locked model (never back to f*) */
  function roOf(p) { return p < .30 ? 0 : p < .48 ? 1 : p < .60 ? 2 : p < .80 ? 3 : p < .94 ? 4 : 5; }
  /* review FACT-A2: pulses run at rest, return as COLLAPSE begins and drain away by p .94 (a locked network is ash) */
  function pulseEnv(p) { return (1 - CL.smoothstep(.26, .31, p)) + CL.smoothstep(.785, .815, p) * (1 - CL.smoothstep(.88, .94, p)); }
  var inv = CL.invlerp, ease = CL.ease, EASE_IN = CL.ease.bezier(.42, 0, 1, 1);

  /* ---------- the camera (DESIGN.md 4.1): keyframes eased with CL.ease.inOut ---------- */
  var KF = [
    { p: .08, pos: [0, .4, -20], tg: [0, 0, 0], fov: 30 },
    { p: .30, pos: [0, 0, -14], tg: [0, 0, 0], fov: 50 },
    { p: .48, pos: [9, 3, -16], tg: [1.5, 0, 0], fov: 42, mpos: [5, 2, -17], mtg: [0, .3, 0], mfov: 48 },
    { p: .80, pos: [6, 2, -18], tg: [1.5, 0, 0], fov: 42, mpos: [4.5, 1.6, -18.5], mtg: [0, .3, 0], mfov: 47 },
    /* review DESK-12: the last frame (carried into In brief) fills about 70% of the stage height */
    { p: 1, pos: [0, 0, -18], tg: [0, 0, 0], fov: 38, mpos: [0, 0, -20], mtg: [0, .3, 0], mfov: 40 }
  ];
  /* review MOB-3: on phones, after the push the network's centre sits at 40% of the stage height (NDC y .2) */
  var PHONE_SY = .2;
  var DOLLY_C = M.tan(15 * M.PI / 180) * M.hypot(0, .4, -30);
  function camera(p, opt) {
    opt = opt || {};
    var mob = phone || (lat && lat.layers[1] === 64), i = 0, a, b, k, pos, tg, fov;
    if (p <= KF[0].p) { a = KF[0]; pos = a.pos; tg = a.tg; fov = a.fov; k = 0; i = -1; }
    else {
      while (i < KF.length - 2 && p > KF[i + 1].p) i++;
      a = KF[i]; b = KF[i + 1]; k = inv(a.p, b.p, p);
      var e = ease.inOut(k), pa = mob && a.mpos ? a.mpos : a.pos, pb = mob && b.mpos ? b.mpos : b.pos;
      var fa = mob && a.mfov ? a.mfov : a.fov, fb = mob && b.mfov ? b.mfov : b.fov;
      pos = lerp3(pa, pb, e); tg = lerp3(mob && a.mtg ? a.mtg : a.tg, mob && b.mtg ? b.mtg : b.tg, e);
      if (i === 0) {
        /* PUSH: a dolly zoom for the first 60% (tan(fov/2) x distance held constant), then open to 50 degrees */
        var dist = M.hypot(pos[0] - tg[0], pos[1] - tg[1], pos[2] - tg[2]);
        var f0 = 2 * M.atan(DOLLY_C / dist) * 180 / M.PI;
        if (k <= .6) fov = f0;
        else {
          var e6 = ease.inOut(.6), d6 = M.hypot(0, lerp3(pa, pb, e6)[1], lerp3(pa, pb, e6)[2]);
          var f6 = 2 * M.atan(DOLLY_C / d6) * 180 / M.PI;
          fov = f6 + (fb - f6) * ease.inOut(inv(.6, 1, k));
        }
      } else fov = fa + (fb - fa) * e;
    }
    /* portrait screens: widen the vertical field so the horizontal field stays useful */
    var asp = G.w / G.h;
    if (asp < 1) fov = 2 * M.atan(M.tan(fov * M.PI / 360) / M.pow(asp, .72)) * 180 / M.PI;
    /* lens shift: at rest the network's centre sits behind the keyhole; it slides home during PUSH */
    var sh = opt.noShift ? 0 : 1 - ease.inOut(inv(.08, .27, p));
    var sx = sh * (2 * G.kx / G.w - 1), sy = sh * (1 - 2 * G.ky / G.h) + (phone ? (1 - sh) * PHONE_SY : 0);
    /* pointer parallax: yaw and pitch around the target */
    if (!opt.noPar && (par.x || par.y)) {
      var rel = sub(pos, tg), yaw = par.x * 2 * M.PI / 180, pit = par.y * 1.2 * M.PI / 180;
      var cy = M.cos(yaw), sy2 = M.sin(yaw);
      rel = [rel[0] * cy + rel[2] * sy2, rel[1], -rel[0] * sy2 + rel[2] * cy];
      var hz = M.hypot(rel[0], rel[2]), ang = M.atan2(rel[1], hz) + pit;
      var len = M.hypot(rel[0], rel[1], rel[2]), s2 = hz ? M.cos(ang) * len / hz : 1;
      rel = [rel[0] * s2, M.sin(ang) * len, rel[2] * s2];
      pos = [tg[0] + rel[0], tg[1] + rel[1], tg[2] + rel[2]];
    }
    return makeCam(pos, tg, fov, asp, sx, sy);
  }
  function makeCam(pos, tg, fov, asp, sx, sy) {
    var fw = norm(sub(tg, pos)), rt = norm(cross(fw, [0, 1, 0])), up = cross(rt, fw);
    var f = 1 / M.tan(fov * M.PI / 360), n = .5, fa = 120;
    var V = [rt[0], up[0], -fw[0], 0, rt[1], up[1], -fw[1], 0, rt[2], up[2], -fw[2], 0,
      -(rt[0] * pos[0] + rt[1] * pos[1] + rt[2] * pos[2]), -(up[0] * pos[0] + up[1] * pos[1] + up[2] * pos[2]),
      fw[0] * pos[0] + fw[1] * pos[1] + fw[2] * pos[2], 1];
    var Pm = [f / asp, 0, 0, 0, 0, f, 0, 0, -sx, -sy, (fa + n) / (n - fa), -1, 0, 0, 2 * fa * n / (n - fa), 0];
    var VP = new Float32Array(16);
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) {
      VP[c * 4 + r] = Pm[r] * V[c * 4] + Pm[4 + r] * V[c * 4 + 1] + Pm[8 + r] * V[c * 4 + 2] + Pm[12 + r] * V[c * 4 + 3];
    }
    return { pos: pos, target: tg, fov: fov, aspect: asp, shiftX: sx, shiftY: sy, right: rt, up: up, fwd: fw, viewProj: VP, near: n, far: fa };
  }
  /* world point to stage CSS px (or null behind the camera) */
  function project(cam, x, y, z) {
    var m = cam.viewProj, cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    var cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= .01) return null;
    return [(cx / cw * .5 + .5) * G.w, (.5 - cy / cw * .5) * G.h];
  }
  H.project = project;
  H.camera = function (p, o) { return camera(p, o); };

  /* ---------- the state object s (a pure function of p, plus the clock) ---------- */
  function state(p) {
    var s = {
      p: p, t: clock, beat: beatOf(p), gain: 1, dim: 1, hover: hover, teeth: K ? K.teeth : CL.lock.teeth,
      push: inv(.08, .30, p),
      scan: inv(.30, .48, p),
      scanOn: CL.smoothstep(.30, .315, p) * (1 - CL.smoothstep(.465, .48, p)),
      select: ease.inOut(inv(.485, .575, p)),
      io: CL.smoothstep(.49, .53, p),
      lift: inv(.60, .80, p),
      ash: ease.inOut(inv(.80, .925, p)),
      U: 1 - inv(.80, .94, p),
      pulses: pulseEnv(p),
      ignite: cold ? cold.ignite : 99, wave: cold ? cold.wave : -1,
      keyRect: { x: G.trayX - KEY_W / 2, y: G.trayY - KEY_H / 2, w: KEY_W, h: KEY_H },
      tray: CL.smoothstep(.6, .64, p) * (1 - CL.smoothstep(.935, .975, p))
    };
    s.thr = 1 - .05 * s.select;
    s.scanZ = -11.6 + 23.2 * s.scan;
    s.gain = restGain(p);
    if (cold) s.pulses *= cold.pin;
    s.camera = camera(p);
    return s;
  }
  /* reduced motion: four composed stills (DESIGN.md 4.1 fallbacks) */
  function stillOf(f) {
    var cp = [0, .48, .80, 1][f], s = state(cp);
    s.camera = camera(cp, { noShift: f !== 0, noPar: true });
    s.t = 0; s.pulses = 0; s.ignite = 99; s.wave = -1; s.scanOn = 0; s.hover = -1;
    s.select = f > 0 ? 1 : 0; s.thr = 1 - .05 * s.select; s.io = f > 0 ? 1 : 0;
    s.lift = f > 1 ? 1 : 0; s.ash = f > 2 ? 1 : 0; s.tray = f > 1 ? 1 : 0; s.U = f > 2 ? 0 : 1; s.dim = 1;
    s.still = f;
    return s;
  }
  function frameOf(p) { return p < .30 ? 0 : p < .60 ? 1 : p < .80 ? 2 : 3; }

  /* ---------- geometry (measured on layout, never inside a frame) ---------- */
  function offsetIn(el, anc) {
    var x = 0, y = 0;
    while (el && el !== anc) { x += el.offsetLeft; y += el.offsetTop; el = el.offsetParent; }
    return [x, y];
  }
  function measure() {
    phone = CL.mq.phone.matches; tablet = CL.mq.tablet.matches;
    G.w = stage.clientWidth || CL.vw; G.h = stage.clientHeight || CL.svh;
    var F = parseFloat(getComputedStyle(word).fontSize) || 100, o = word.querySelector(".hero__l--o");
    if (phone && porthole && porthole.offsetWidth) {
      var po = offsetIn(porthole, stage), pw = porthole.offsetWidth, ph = porthole.offsetHeight;
      G.kr = M.round(pw * .2);
      G.ring = pw / 2;
      G.ringY = po[1] + ph / 2;
      G.kx = po[0] + pw / 2;
      G.ky = G.ringY - .675 * G.kr;
    } else if (o) {
      var oo = offsetIn(o, stage);
      G.kx = oo[0] + O_CX * F; G.ky = oo[1] + O_CY * F; G.kr = KH_R * F; G.ring = 0; G.ringY = G.ky;
      maskO(o, F);
    }
    var ho = offsetIn(head, stage);
    head.style.transformOrigin = (G.kx - ho[0]).toFixed(1) + "px " + (G.ky - ho[1]).toFixed(1) + "px";
    if (phone) {
      /* review MOB-3: on phones the key forms in the top band, under the plate, above the network, and then flies
         up to the chip docked in the nav bar */
      var ch = 0;
      cards.forEach(function (c) { ch = M.max(ch, c.offsetHeight); });
      var pl = $(".hero__plate"), plb = pl ? offsetIn(pl, stage)[1] + pl.offsetHeight : 120;
      G.trayX = G.w / 2;
      G.trayY = plb + 18 + 14 + KEY_H / 2;
      G.cardsTop = G.h - (hud ? hud.offsetHeight : 64) - 12 - ch;
      stage.style.setProperty("--hero-cards-h", ch + "px");
    } else { G.trayX = G.w * .72; G.trayY = G.h * .62; }
    var span = track.offsetHeight - CL.vh;
    G.trackTop = track.getBoundingClientRect().top + (W.scrollY || 0); G.span = M.max(1, span);
    if (tray) tray.style.transform = "translate(" + (G.trayX - KEY_W / 2).toFixed(1) + "px," + (G.trayY - KEY_H / 2).toFixed(1) + "px)";
    buildIris();
    measureChip();
    hctx = octx = null; histKey = outKey = "";
    if (R) R.resize();
    dirty = true;
  }
  /* the title's first O gets a keyhole-shaped cut, so the rim and the lattice read through the letter */
  function maskO(o, F) {
    if (phone && porthole && porthole.offsetWidth) { o.style.webkitMaskImage = o.style.maskImage = ""; return; }
    var w = o.offsetWidth, h = o.offsetHeight, r = KH_R * F;
    var path = "M0 0H" + w + "V" + h + "H0Z" + CL.keyholePath(O_CX * F, O_CY * F, r + 1.6);
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + " " + h + '" width="' + w + '" height="' + h +
      '"><path fill-rule="evenodd" d="' + path + '"/></svg>';
    var url = 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
    o.style.webkitMaskImage = o.style.maskImage = url;
  }
  function measureChip() {
    var ce = CL.chip && CL.chip.el;
    if (!ce || ce.hidden) return;
    var k = ce.querySelector(".cl-chip__key");
    if (!k) return;
    var r = k.getBoundingClientRect();
    if (r.width) chipKey = { x: r.left, y: r.top, w: r.width, h: r.height };
  }

  /* ---------- the keyhole overlay (one SVG for every renderer) ---------- */
  /* review DESK-11: outside the keyhole the lattice is not cut off at a flat 12%: it glows around the keyhole and
     fades into the void, gain(d) = .24 x (1 - smoothstep(FALL0, FALL1, d / stage width)), d the distance from the
     keyhole, so it never ends in a hard edge. The overlay paints the void over the lattice with opacity
     1 - gain(d) / restGain (the lattice itself is drawn restGain times brighter at rest). */
  var FALL0 = .06, FALL1 = .42, NSTOP = 14;
  function fallGain(f) { return .24 * (1 - CL.smoothstep(FALL0, FALL1, f)); }
  function buildIris() {
    if (!irisSvg) return;
    irisSvg.setAttribute("viewBox", "0 0 " + G.w + " " + G.h);
    if (!irisEls) {
      var defs = CL.svg("defs", null, irisSvg), gr = CL.svg("radialGradient", { id: "hero-fall", gradientUnits: "userSpaceOnUse" }, defs), stops = [];
      for (var i = 0; i < NSTOP; i++) stops.push(CL.svg("stop", { offset: (i / (NSTOP - 1)).toFixed(4), "stop-color": "#05070A" }, gr));
      irisEls = {
        grad: gr, stops: stops,
        dim: CL.svg("path", { "class": "hero__dim", "fill-rule": "evenodd", fill: "url(#hero-fall)" }, irisSvg),
        ring: CL.svg("circle", { "class": "hero__ring" }, irisSvg),
        rim: CL.svg("path", { "class": "hero__rim" }, irisSvg)
      };
    }
    var R = FALL1 * G.w;
    irisEls.grad.setAttribute("cx", G.kx); irisEls.grad.setAttribute("cy", G.ky); irisEls.grad.setAttribute("r", R.toFixed(1));
    irisEls.ring.setAttribute("cx", G.kx); irisEls.ring.setAttribute("cy", G.ringY || G.ky);
    irisEls.ring.setAttribute("r", G.ring || 0);
    irisEls.rim.setAttribute("d", CL.keyholePath(G.kx, G.ky, G.kr));
    rimLen = irisEls.rim.getTotalLength ? irisEls.rim.getTotalLength() : 400;
    irisEls.rim.style.strokeDasharray = rimLen + " " + rimLen;
    irisKey = ""; stopKey = "";
  }
  var irisKey = "", stopKey = "";
  function paintStops(rg) {
    var k = rg.toFixed(3);
    if (k === stopKey) return;
    stopKey = k;
    irisEls.stops.forEach(function (st, i) {
      st.setAttribute("stop-opacity", CL.clamp(1 - fallGain(FALL1 * i / (NSTOP - 1)) / rg).toFixed(4));
    });
  }
  /* at rest the lattice inside the keyhole is drawn a little hotter; the overlay compensates outside it */
  function restGain(p) { return CL.reduced ? 1 : 1 + .5 * (1 - CL.smoothstep(.08, .2, p)); }
  function paintIris(p, still) {
    if (!irisEls) return;
    var k = inv(.08, .30, p), s = still ? 1 : 1 + 70 * M.pow(k, 2.2);
    var out = still ? 1 : 1 - CL.smoothstep(.3, .8, k);
    /* review DESK-10: the rim is gone by p .13, before the title has cleared, so it never slices through the lede */
    var rim = still ? 1 : 1 - inv(.08, .13, p);
    var draw = cold && !still ? cold.rim : 1, rg = still ? 1 : restGain(p);
    var key = s.toFixed(3) + "|" + out.toFixed(3) + "|" + rim.toFixed(3) + "|" + draw.toFixed(3) + "|" + rg.toFixed(3);
    if (key === irisKey) return;
    irisKey = key;
    irisSvg.style.display = out <= .002 && rim <= .002 ? "none" : "";
    if (out > .002) {
      paintStops(rg);
      irisEls.dim.setAttribute("d", "M-2 -2H" + (G.w + 2) + "V" + (G.h + 2) + "H-2Z" + CL.keyholePath(G.kx, G.ky, G.kr * s));
      irisEls.dim.style.opacity = out.toFixed(3);
    } else irisEls.dim.style.opacity = "0";
    irisEls.rim.setAttribute("d", CL.keyholePath(G.kx, G.ky, G.kr * s));
    irisEls.rim.style.opacity = (rim * (cold && !still ? M.min(1, draw * 3) : 1)).toFixed(3);
    irisEls.rim.style.strokeDashoffset = ((1 - draw) * rimLen).toFixed(1);
    irisEls.ring.style.opacity = (rim * draw * .7).toFixed(3);
  }

  /* ---------- HUD: histogram of |w| and the OUTPUTS bars (drawings) ---------- */
  function prepHist() {
    if (!lat) return;
    var e = lat.edge, n = lat.edgeCount, mx = 0, i, v = [];
    for (i = 0; i < n; i++) if (e.extractable[i]) { v.push(e.mag[i]); if (e.mag[i] > mx) mx = e.mag[i]; }
    var bins = new Float32Array(32), top = 0;
    v.forEach(function (m) { bins[M.min(31, M.floor(m / mx * 32))]++; });
    for (i = 0; i < 32; i++) { bins[i] = M.sqrt(bins[i]); top = M.max(top, bins[i]); }
    v.sort(function (a, b) { return a - b; });
    hist = { bins: bins, top: top, thr: v[M.floor(v.length * .95)] / mx };
    histKey = "";
  }
  function fitSmall(c) {
    var r = CL.fitCanvas(c, { cap: 2 }), x = c.getContext("2d");
    x.setTransform(r.dpr, 0, 0, r.dpr, 0, 0);
    return { x: x, w: r.w, h: r.h };
  }
  var hctx = null, octx = null;
  function drawHist(p) {
    if (!hcv || !hist || (p < .30 || p >= .60)) return;
    var scan = inv(.30, .48, p), sel = ease.inOut(inv(.485, .575, p));
    if (CL.reduced) { scan = 1; sel = 1; }
    var key = scan.toFixed(3) + sel.toFixed(3);
    if (key === histKey) return;
    histKey = key;
    if (!hctx) hctx = fitSmall(hcv);
    var x = hctx.x, w = hctx.w, h = hctx.h, bw = w / 32, cs = getStyle();
    x.clearRect(0, 0, w, h);
    var thrX = w * (1 - (1 - hist.thr) * sel);
    for (var i = 0; i < 32; i++) {
      var f = CL.clamp(scan * 34 - i), bh = M.max(1, (h - 3) * hist.bins[i] / hist.top) * f;
      if (f <= 0) continue;
      var x0 = i * bw;
      x.fillStyle = sel > 0 && x0 + bw * .5 >= thrX ? cs.key : cs.bar;
      x.fillRect(x0 + .5, h - 1 - bh, bw - 1, bh);
    }
    x.fillStyle = cs.rule; x.fillRect(0, h - 1, w, 1);
    if (sel > 0) {
      x.fillStyle = cs.keyl; x.fillRect(M.round(thrX) - 1, 0, 1.5, h);
    }
  }
  var styleCache = null;
  function getStyle() {
    if (styleCache) return styleCache;
    var cs = getComputedStyle(root), g = function (n) { return cs.getPropertyValue(n).trim(); };
    styleCache = { key: g("--key"), keyl: g("--key-l"), bar: g("--frost-3"), rule: g("--vline"), sig: g("--signal"), ash: g("--ash"), frost: g("--frost-2") };
    return styleCache;
  }
  /* outputs: a peaked answer per input while the model works; one constant shape once it is locked */
  var FLAT = [.1, .085, .115, .09, .105, .095, .11, .085, .12, .095];
  function newOut() {
    var c = M.floor(outs.rnd() * 10), a = [], i;
    for (i = 0; i < 10; i++) a.push(i === c ? .62 + outs.rnd() * .3 : .02 + outs.rnd() * .12);
    return a;
  }
  function stepOutputs(dt, live) {
    if (!outs.cur) { outs.cur = newOut(); outs.prev = outs.cur; }
    if (!live) return false;
    outs.next -= dt;
    if (outs.next <= 0) { outs.prev = curOut(); outs.cur = newOut(); outs.k = 0; outs.next = 1.05 + outs.rnd() * .5; }
    if (outs.k < 1) outs.k = M.min(1, outs.k + dt / .24);
    return true;
  }
  function curOut() {
    var e = ease.out(outs.k), a = [];
    for (var i = 0; i < 10; i++) a.push(outs.prev[i] + (outs.cur[i] - outs.prev[i]) * e);
    return a;
  }
  function drawOutputs(U) {
    if (!ocv || !outs.cur) return;
    var live = curOut(), key = U.toFixed(3) + live.map(function (v) { return v.toFixed(3); }).join("");
    if (key === outKey) return;
    outKey = key;
    if (!octx) octx = fitSmall(ocv);
    var x = octx.x, w = octx.w, h = octx.h, cs = getStyle(), bw = w / 10;
    x.clearRect(0, 0, w, h);
    x.fillStyle = cs.rule; x.fillRect(0, h - 1, w, 1);
    /* review FACT-A2: signal green only while the model works; ash from U < .5 on (the frozen shape stays) */
    var g = CL.smoothstep(.5, 1, U);
    for (var i = 0; i < 10; i++) {
      var v = FLAT[i] + (live[i] - FLAT[i]) * U, bh = M.max(1, v * (h - 2));
      x.globalAlpha = .55 + .45 * g;
      x.fillStyle = g > .002 ? mixHex(cs.ash, cs.sig, g) : cs.ash;
      x.fillRect(i * bw + 1.5, h - 1 - bh, bw - 3, bh);
    }
    x.globalAlpha = 1;
  }
  function hex(c) { var n = parseInt(c.replace("#", ""), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function mixHex(a, b, t) {
    var A = hex(a), B = hex(b);
    return "rgb(" + M.round(A[0] + (B[0] - A[0]) * t) + "," + M.round(A[1] + (B[1] - A[1]) * t) + "," + M.round(A[2] + (B[2] - A[2]) * t) + ")";
  }

  /* ---------- the key in the tray, and its flight to the chip ---------- */
  var cutClips = [], keyKey = "";
  function drawTrayKey() {
    if (!keySvg) return;
    CL.drawKey(keySvg, K ? K.teeth : CL.lock.teeth, { width: KEY_W, height: KEY_H, lod: false });
    if (keySvg.clBlade) KG = { b0: keySvg.clBlade.b0, b1: keySvg.clBlade.b1, cuts: keySvg.clCuts || [] };
    /* each tooth of the drawn key grows down from the blade as the weights of its run land (one clip rect per tooth) */
    var tp = keySvg.querySelector(".cl-key__teeth");
    cutClips = [];
    if (tp) {
      var defs = CL.svg("defs", null, keySvg), cp = CL.svg("clipPath", { id: "hero-teeth-clip" }, defs);
      KG.cuts.forEach(function (c, k) {
        var a = k ? c.x0 : c.x0 - 30, b = k === KG.cuts.length - 1 ? c.x1 + 30 : c.x1;
        cutClips.push(CL.svg("rect", { x: a, y: 42, width: b - a, height: 0 }, cp));
      });
      tp.setAttribute("clip-path", "url(#hero-teeth-clip)");
    }
    keyKey = "";
  }
  /* where the weights of run q (0 to 23, largest first) land: on the drawn tooth cut from them (review DESK-2).
     frac (0 to 1) spreads a run's weights over the tooth's flat bottom; returns the tooth, the landing x as a
     fraction of the bitting band (b0 to b1) and the bar length as a fraction of the band's depth (26 units). */
  H.landing = function (q, frac, jit) {
    var cs = KG.cuts, k, c = null;
    for (k = 0; k < cs.length; k++) if (q >= cs[k].i0 && q < cs[k].i1) { c = cs[k]; break; }
    if (!c) return { cut: -1, x: (q + .5) / 24, len: .5 };
    var sub = ((q - c.i0) + CL.clamp(frac)) / M.max(1, c.i1 - c.i0);
    var x = c.c + (sub * 2 - 1) * c.hb * .85 + (jit || 0) * c.hb * .1;
    return { cut: k, x: (x - KG.b0) / M.max(1, KG.b1 - KG.b0), len: c.depth / 26 };
  };
  H.keyBand = function () { return KG; };
  /* a tooth appears as its run's weights seat: from the first seat (f = .8 of the flight) of its largest weight to
     the landing of its smallest (the flight timing of hero-gl.js: start .353 x rank^.6, length .647 of LIFT) */
  function cutProgress(lift, c) {
    var a = .353 * M.pow(c.i0 / 24, .6) + .8 * .647, b = .353 * M.pow(c.i1 / 24, .6) + .647;
    return CL.smoothstep(a, b, lift);
  }
  function paintKey(p) {
    if (!keyBox) return;
    var lift = inv(.60, .80, p), red = CL.reduced, k = ease.inOut(inv(.94, 1, p));
    var vis = red ? (p >= .60 && p < .94 ? 1 : 0) : (p < .60 ? 0 : p < .995 ? 1 : 0);
    var grow = KG.cuts.map(function (c) { return red ? 1 : cutProgress(lift, c); });
    var outline = red ? 1 : CL.smoothstep(.0, .12, lift);
    var solid = red ? 1 : CL.smoothstep(.82, 1, lift);
    var x = G.trayX - KEY_W / 2, y = G.trayY - KEY_H / 2, sc = 1;
    if (!red && k > 0 && chipKey) {
      x += (chipKey.x - x) * k; y += (chipKey.y - y) * k; sc = 1 + (chipKey.w / KEY_W - 1) * k;
    }
    var key = [vis, grow.map(function (g) { return g.toFixed(3); }).join(","), outline.toFixed(3), solid.toFixed(3), x.toFixed(1), y.toFixed(1), sc.toFixed(4)].join("|");
    if (key === keyKey) return;
    keyKey = key;
    keyBox.style.opacity = vis ? "1" : "0";
    keyBox.style.visibility = vis ? "visible" : "hidden";
    keyBox.style.transform = "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px) scale(" + sc.toFixed(4) + ")";
    keyBox.style.setProperty("--hero-outline", outline.toFixed(3));
    keyBox.style.setProperty("--hero-solid", solid.toFixed(3));
    keyBox.classList.toggle("is-flying", !red && k > 0);
    cutClips.forEach(function (r, k) { r.setAttribute("height", (30 * (grow[k] || 0)).toFixed(2)); });
    if (tray) {
      var tv = red ? (p >= .60 && p < .94 ? 1 : 0) : CL.smoothstep(.6, .64, p) * (1 - CL.smoothstep(.935, .975, p));
      tray.style.opacity = tv.toFixed(3);
      tray.style.visibility = tv > 0 ? "visible" : "hidden";
    }
  }

  /* ---------- lock state, chip hand-off, nav wordmark clamp echo ---------- */
  function paintLock(p) {
    var locked = p >= .94;
    if (locked && !lockSet) {
      lockSet = true;
      if (K) CL.lock.setTeeth(K.teeth, "hero");
      CL.lock.set("locked", "hero");
    } else if (!locked && lockSet) {
      lockSet = false;
      if (CL.lock.state !== "restored") CL.lock.set("intact", "hero");
    }
    var fly = !CL.reduced && p >= .94 && p < .995;
    if (fly !== pocketing) {
      pocketing = fly;
      var ck = CL.chip && CL.chip.el && CL.chip.el.querySelector(".cl-chip__key");
      if (ck) ck.style.opacity = fly ? "0" : "";
    }
    var home = p >= .995;
    if (home && !seated) { seated = true; if (!CL.reduced && CL.chip && CL.chip.flash && P > 0 && trackerMoved) CL.chip.flash(); }
    else if (!home && seated) seated = false;
    var wd = M.round(125 - 37 * ease.inOut(inv(.80, .94, p)));
    if (wd !== markW && nav) { markW = wd; nav.style.setProperty("--cl-mark-wdth", wd); }
  }
  var trackerMoved = false;

  /* ---------- DOM per p ---------- */
  function paintDom(p) {
    var b = beatOf(p);
    if (b !== beat) { beat = b; stage.setAttribute("data-beat", b); }
    var c = cardOf(p);
    if (c !== card) {
      card = c;
      cards.forEach(function (el, i) { el.classList.toggle("is-on", i + 1 === c); });
      /* review QA-10: controls in a card that is not showing leave the Tab order (card 1's Play button stays: it is
         the keyboard entry to the animation, and :focus-within shows its card) */
      CL.$$("button, a[href]", beatsEl).forEach(function (bt) {
        var li = bt.closest(".hero__card"), k = cards.indexOf(li) + 1;
        if (k === 1 || root.classList.contains("is-static")) bt.removeAttribute("tabindex");
        else bt.setAttribute("tabindex", k === c ? "0" : "-1");
      });
    }
    var r = roOf(p);
    if (r !== ro) {
      /* review DESK-13.A: the outgoing readout lifts away, then the incoming one rises in (no double exposure) */
      var prevRo = ro;
      ro = r;
      ros.forEach(function (el, i) { el.classList.toggle("is-on", i === r); el.classList.toggle("is-out", i === prevRo && prevRo !== r); });
    }
    /* review DESK-10: the title block clears fast (ease-in over p .08 to .17) while it drifts up and grows slightly
       from the keyhole, so the push reads as a camera move, not a disabled overlay */
    var red = CL.reduced, t = inv(.08, .22, p), fo = inv(.08, .17, p), fs = inv(.08, .13, p);
    if (red) t = fo = fs = p < .20 ? 0 : 1;
    var hk = t.toFixed(4) + "|" + fo.toFixed(4) + "|" + fs.toFixed(4);
    if (hk !== paintDom.hk) {
      paintDom.hk = hk;
      var op = red ? (fo ? 0 : 1) : 1 - EASE_IN(fo), et = ease.inOut(t);
      /* the small print goes first (by p .13, with the rim), so the opening keyhole never slices through the lede */
      var os = red ? 1 : 1 - EASE_IN(fs);
      smallPrint.forEach(function (el) { el.style.opacity = os >= 1 ? "" : os.toFixed(4); });
      head.style.opacity = op >= 1 ? "" : op.toFixed(4);
      head.style.transform = red || !t ? "" : "translate3d(0," + (-6 * et).toFixed(3) + "svh,0) scale(" + (1 + .06 * et).toFixed(4) + ")";
      /* review QA-3: the h1 and the text stay in the accessibility tree; only the links and the drawn word hide */
      head.classList.toggle("is-gone", op <= .001);
    }
    /* beat sub-progress for the card's progress hairline */
    var bk = 0;
    if (c > 0) { var a = CARD_FROM[c - 1], z = CARD_FROM[c]; bk = inv(a, z, p); }
    var bks = bk.toFixed(3);
    if (bks !== paintDom.bk) { paintDom.bk = bks; stage.style.setProperty("--hero-k", bks); }
    stage.classList.toggle("is-past", p > .025);
    stage.classList.toggle("is-clear", p > .2);
    stage.classList.toggle("is-hud", p >= .22);
    paintKey(p);
    paintLock(p);
    /* review TRI-1: under reduced motion the intact still shows through a fixed keyhole (the porthole on phones, the
       title's O elsewhere) with the same radial falloff outside it, so the text keeps its contrast; no iris motion */
    var port = red && frameOf(p) === 0 && !!R;
    root.classList.toggle("is-porthole", port);
    if (!red) paintIris(p);
    else if (port) paintIris(0, true);
    else if (irisSvg) { irisSvg.style.display = "none"; irisKey = ""; }
    drawHist(p);
  }

  function paintTags(s) {
    if (!tagIn || !R) return;
    var v = CL.smoothstep(.50, .54, s.p) * (1 - CL.smoothstep(.76, .80, s.p));
    if (s.still != null) v = s.still === 1 || s.still === 2 ? 1 : 0;
    if (phone) v = 0;  /* review MOB-3: no tags on phones (card 3 says it) */
    var A = v > 0 && R.anchors ? R.anchors(s) : null, box = A && R.hiddenBox ? R.hiddenBox(s) : null, placed = [];
    [tagIn, tagOut].forEach(function (el, i) {
      var a = A && A[i];
      if (!el._w) { el._w = el.offsetWidth || 120; el._h = el.offsetHeight || 20; }
      /* the tag hangs on a leader (24 px, longer when it has to clear the hidden layers) above its plane's outer
         corner, so it never sits over the selected weights */
      var x = a ? CL.clamp(a[0], el._w / 2 + 12, G.w - el._w / 2 - 12) : 0, y = a ? a[1] - 24 : 0;
      if (a && box && x + el._w / 2 > box[0] && x - el._w / 2 < box[2] && y > box[1] - 10) y = box[1] - 10;
      /* two tags never overlap: the second one stacks above the first on a longer leader */
      placed.forEach(function (q) { if (M.abs(q[0] - x) < (q[2] + el._w) / 2 + 8 && M.abs(q[1] - y) < el._h + 6) y = q[1] - el._h - 8; });
      var off = !a || v <= 0 || a[0] < 0 || a[0] > G.w || y - el._h < 130 || y > G.h - 120;
      if (off) { if (el.style.opacity !== "0") el.style.opacity = "0"; return; }
      placed.push([x, y, el._w]);
      el.style.opacity = v.toFixed(3);
      el.style.setProperty("--hero-leader", M.max(12, a[1] - y).toFixed(1) + "px");
      el.style.transform = "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px)";
    });
  }

  /* ---------- the renderer ---------- */
  function render() {
    if (!R) return;
    var s;
    if (CL.reduced) {
      var f = frameOf(P);
      if (forced) s = forced;
      else {
        if (f !== stillFrame) {
          var prevS = stillFrame >= 0 ? stillOf(stillFrame) : null;
          stillFrame = f;
          if (prevS && fade !== false) fade = { from: prevS, t0: performance.now() };
        }
        s = stillOf(f);
        if (fade && fade.from) {
          var k = CL.clamp((performance.now() - fade.t0) / 200);
          s.fade = { from: fade.from, k: k };
          if (k >= 1) fade = null;
        }
      }
    } else {
      s = forced || state(P);
      stillFrame = -1;
    }
    R.setState(s);
    paintTags(s);
    return s;
  }
  H.render = function () { dirty = true; if (tick) tick.start(); };

  /* ---------- the one frame loop (CL.ticker) ---------- */
  function animating() {
    if (!R || CL.reduced) return false;
    return pulseEnv(P) > 0 && !frozen;
  }
  function frame(t, dt, now) {
    var busy = false;
    if (!frozen && R && !CL.reduced && now - lastInput > 20000) frozen = true;
    if (animating()) { clock += dt; busy = true; }
    if (cold) { busy = stepCold(now) || busy; }
    if (!CL.reduced && !phone && !CL.mq.coarse.matches) {
      var nx = CL.damp(par.x, par.tx, 300, dt), ny = CL.damp(par.y, par.ty, 300, dt);
      if (M.abs(nx - par.x) > 1e-4 || M.abs(ny - par.y) > 1e-4) { par.x = nx; par.y = ny; busy = true; }
      else if (par.x !== par.tx || par.y !== par.ty) { par.x = par.tx; par.y = par.ty; dirty = true; }
    }
    if (fade) busy = true;
    var live = animating() && P < .80 + .14;
    if (stepOutputs(dt, live && !CL.reduced)) busy = busy || live;
    if (busy || dirty) { render(); dirty = false; }
    if (fade) busy = true;  /* a still-frame crossfade may have started inside render() */
    drawOutputs(CL.reduced ? (frameOf(P) === 3 ? 0 : 1) : (1 - inv(.80, .94, P)));
    if (!busy) tick.stop();
  }

  function onP(p, info) {
    if (forced) return;
    if (M.abs(p - P) > 1e-5) { lastInput = performance.now(); frozen = false; if (P !== 0 || p !== 0) trackerMoved = true; }
    P = p;
    G.trackTop = info.top; G.span = M.max(1, info.height - info.vh);
    paintDom(p);
    dirty = true;
    if (tick) tick.start();
  }

  /* ---------- cold open (time-based, once) ---------- */
  function startCold() {
    cold = { t0: performance.now(), rim: 0, ignite: 0, wave: -1, pin: 0 };
    clock = 0;
    irisKey = "";
    if (tick) tick.start();
  }
  function stepCold(now) {
    var t = now - cold.t0;
    cold.rim = ease.inOut(CL.clamp(t / 300));
    cold.ignite = ((lat ? lat.L : 7) + .6) * CL.clamp((t - 300) / 1300) + (t > 1600 ? 2 : 0);
    cold.wave = t < 1600 ? -1 : CL.clamp((t - 1600) / 800);
    cold.pin = CL.smoothstep(1900, 2500, t);
    irisKey = "";
    paintIris(P);
    dirty = true;
    if (t >= 2500) { cold = null; irisKey = ""; paintIris(P); return false; }
    return true;
  }

  /* ---------- renderer choice (DESIGN.md 4.1 and the T1 ticket) ---------- */
  var BASE = "/assets/corelocker/js/";
  function pickPreset(kind) {
    if (kind === "2d") return "side";
    return phone || CL.quality === "low" ? "hero-mobile" : "hero";
  }
  function prepLattice(name) {
    lat = CL.lattice.preset(name);
    var mask = lat.mask(.05, "top"), n = 0;
    for (var i = 0; i < mask.length; i++) n += mask[i];
    K = { name: name, mask: mask, n: n, N: lat.extractableCount, teeth: lat.teeth(mask, 24) };
    CL.$$('[data-slot="n"]', root).forEach(function (el) { el.textContent = CL.fmt.num(n); });
    CL.$$('[data-slot="N"]', root).forEach(function (el) { el.textContent = CL.fmt.num(K.N); });
    prepHist();
    drawTrayKey();
    if (lockSet) CL.lock.setTeeth(K.teeth, "hero");
  }
  function tryRenderer(kind) {
    var file = kind === "gl" ? "hero-gl.js" : "hero-2d.js";
    return CL.load(BASE + file).then(function () {
      var r = H.renderers[kind];
      if (!r) throw new Error("renderer " + kind + " missing");
      prepLattice(pickPreset(kind));
      if (!r.init(canvas, lat, { K: K, onLost: onLost, root: root })) throw new Error("init " + kind + " failed");
      R = r; rName = kind;
      var s0 = CL.reduced ? stillOf(frameOf(P)) : state(P);
      /* warm up first (shader compilation and buffer uploads happen on the first draws), then probe */
      R.setState(s0);
      return new Promise(function (res) { W.requestAnimationFrame(function () { R.setState(s0); W.requestAnimationFrame(res); }); })
        .then(function () { return CL.perf.probe(function () { s0.t += 1 / 60; R.setState(s0); }, { frames: 5, budgetMs: kind === "gl" ? 40 : 32 }); })
        .then(function (res) {
          H.probe = { kind: kind, ok: res.ok, avgMs: res.avgMs };
          if (!res.ok) {
            R.destroy(); R = null;
            var pe = new Error("probe " + kind + " " + res.avgMs.toFixed(1) + "ms");
            pe.probe = true;  /* a slow device is a fallback, not a bug: never reported to CL.errors */
            throw pe;
          }
          return kind;
        });
    });
  }
  /* a canvas that once held a WebGL context can never give a 2D one (or a second WebGL one): swap in a clone */
  function freshCanvas() {
    var c = canvas.cloneNode(false);
    canvas.parentNode.replaceChild(c, canvas);
    canvas = c;
  }
  function onLost() {
    if (rName !== "gl") return;
    try { R.destroy(); } catch (e) { /* already gone */ }
    R = null; rName = "none";
    freshCanvas();
    root.classList.remove("is-gl");
    /* review QA-12: after the 2D probe, measure again on the next layout tick and draw (ready() also measures) */
    tryRenderer("2d").then(function (k) { ready(k); CL.layoutChanged(); }, toStatic);
  }
  function ready(kind) {
    root.classList.add("is-gl");
    root.setAttribute("data-renderer", kind);
    measure();
    keyKey = ""; irisKey = ""; histKey = "";
    paintDom(P);
    var canCold = !CL.reduced && coldEligible && W.scrollY < 10 && P < .01;
    if (canCold) startCold(); else irisKey = "";
    dirty = true;
    tick.start();
  }
  function toStatic(err) {
    H.staticReason = String(err && err.message || err || "");
    if (err && !err.probe) CL.report("hero renderer", err);
    R = null; rName = "static";
    root.classList.add("is-static");
    CL.$$("button, a[href]", beatsEl).forEach(function (bt) { bt.removeAttribute("tabindex"); });
    root.setAttribute("data-renderer", "static");
    if (tracker) { tracker.remove(); tracker = null; }
    CL.layoutChanged();
    CL.onVisible(root, function (vis, e) {
      var past = !vis && e && e.boundingClientRect.bottom <= 0;
      if (past && CL.lock.state === "intact") { if (K) CL.lock.setTeeth(K.teeth, "hero"); CL.lock.set("locked", "hero"); }
      else if (vis && CL.lock.state === "locked") CL.lock.set("intact", "hero");
    });
  }
  function initRenderer() {
    var first = CL.gl.supported() ? tryRenderer("gl") : Promise.reject(new Error("no webgl2"));
    first.catch(function (e) {
      H.glError = String(e && e.message || e);
      R = null;
      if (CL.gl.supported()) freshCanvas();
      return tryRenderer("2d");
    }).then(ready, toStatic);
  }

  /* ---------- "Play the extraction" ---------- */
  var playTw = null, PLAY_EASE = ease.bezier(.3, .12, .7, .88);  /* near-linear with soft ends: every beat gets its share */
  function stopPlay() {
    if (playTw) { playTw.cancel(); playTw = null; }
    ["wheel", "touchstart", "keydown", "pointerdown"].forEach(function (n) { W.removeEventListener(n, stopPlay, true); });
  }
  function play() {
    stopPlay();
    var y0 = G.trackTop + .30 * G.span + 1, y1 = G.trackTop + G.span;
    root.setAttribute("tabindex", "-1");
    root.focus({ preventScroll: true });
    if (CL.reduced) {
      /* stills only: step through the three remaining frames, no motion */
      var stops = [.30, .60, .80, 1], i = 0;
      var go = function () {
        if (i >= stops.length) { playTw = null; return; }
        W.scrollTo({ top: G.trackTop + stops[i++] * G.span + 1, behavior: "instant" });
        var to = setTimeout(go, 2200);
        playTw = { cancel: function () { clearTimeout(to); } };
      };
      go();
    } else {
      W.scrollTo({ top: y0, behavior: "instant" });
      playTw = CL.tween({ from: y0, to: y1, dur: 7000, ease: PLAY_EASE, reducedSafe: false,
        onUpdate: function (v) { W.scrollTo({ top: v, behavior: "instant" }); }, onDone: function () { playTw = null; } });
    }
    setTimeout(function () {
      ["wheel", "touchstart", "keydown", "pointerdown"].forEach(function (n) { W.addEventListener(n, stopPlay, { capture: true, passive: true }); });
    }, 0);
  }

  /* ---------- title letters ---------- */
  function splitTitle() {
    if (!word || word.querySelector(".hero__l")) return;
    var txt = word.textContent.trim();
    word.textContent = "";
    Array.prototype.forEach.call(txt, function (ch, i) {
      word.appendChild(CL.el("span", { "class": "hero__l" + (i === 1 ? " hero__l--o" : ""), style: { "--i": String(i) }, text: ch }));
    });
  }
  var coldEligible = false;

  /* ---------- boot ---------- */
  try {
    splitTitle();
    var hash = location.hash;
    coldEligible = !CL.reduced && (W.scrollY || 0) < 10 && (!hash || hash === "#hero" || hash === "#main");
    root.classList.add(coldEligible ? "is-cold" : "is-shown");
    var fontsP = d.fonts && d.fonts.load ? d.fonts.load('820 100px "Archivo Title"') : Promise.resolve();
    var timeout = new Promise(function (res) { setTimeout(res, 2500); });
    Promise.race([fontsP, timeout]).then(function () {
      measure();
      if ((W.scrollY || 0) >= 10) coldEligible = false;  /* the browser may have restored a scroll position meanwhile */
      if (coldEligible && !CL.reduced) { root.classList.add("is-open"); setTimeout(function () { lettersDone = true; root.classList.add("is-shown"); }, 1700); }
      else root.classList.add("is-shown");
    }, function () { root.classList.add("is-shown"); });

    tick = CL.ticker.add(frame, { el: stage, margin: "0px", autostart: false, name: "hero" });
    tracker = CL.progress(track, onP, { mode: "sticky", damp: phone ? 140 : 110 });
    lastInput = performance.now();

    CL.on("layout", function () { measure(); dirty = true; if (tick) tick.start(); });
    CL.onResize(function () {
      var wasPhone = phone;
      measure();
      if (tracker) tracker.damp = CL.mq.phone.matches ? 140 : 110;
      if (wasPhone !== CL.mq.phone.matches && R) {
        /* crossing the phone breakpoint changes the drawn lattice: rebuild the renderer */
        var kind = rName;
        R.destroy(); R = null;
        freshCanvas();
        tryRenderer(kind).then(ready, toStatic);
      }
    });
    var markTw = null;
    CL.on("lock", function (e) {
      if (e.source === "hero" || e.state !== e.prev) setTimeout(measureChip, 0);
      if (e.source !== "finale" || e.state === e.prev) return;
      /* integration: the finale's turn widens the nav wordmark back to wdth 125 (a re-lock clamps it to 88 again) */
      if (nav && (e.state === "restored" || e.state === "locked")) {
        var to = e.state === "restored" ? 125 : 88, from = markW < 0 ? 125 : markW;
        markW = to;
        if (markTw) markTw.cancel();
        markTw = CL.tween({ from: from, to: to, dur: CL.dur.word, ease: ease.out,
          onUpdate: function (v) { nav.style.setProperty("--cl-mark-wdth", M.round(v)); } });
      }
      /* the finale re-locks after a short tween; if the reader has meanwhile jumped back above the cut, the key is not out */
      if (e.state === "locked" && P < .94 && tick && tick.visible) {
        setTimeout(function () {
          if (CL.lock.state !== "locked" || P >= .94) return;
          lockSet = false;
          CL.lock.set("intact", "hero");
          if (markTw) markTw.cancel();
          markW = -1;
          paintLock(P);
        }, 0);
      }
    });
    if (CL.chip && CL.chip.el) CL.chip.el.addEventListener("animationend", measureChip);
    CL.onReduced(function (r) {
      irisKey = ""; keyKey = ""; stillFrame = -1; fade = false;
      if (r) { cold = null; root.classList.add("is-shown"); }
      CL.layoutChanged();
      paintDom(P);
      dirty = true;
      if (tick) tick.start();
      setTimeout(function () { fade = null; }, 0);
    });
    W.addEventListener("pointermove", function (e) {
      lastInput = performance.now();
      if (frozen) { frozen = false; }
      if (e.pointerType === "mouse" && !phone) {
        par.tx = (e.clientX / (CL.vw || 1) - .5) * 2;
        par.ty = (e.clientY / (CL.vh || 1) - .5) * 2;
      }
      if (tick && R && P < 1) tick.start();
    }, { passive: true });
    if (keyBox) {
      keyBox.addEventListener("pointermove", function (e) {
        if (e.pointerType !== "mouse" || P < .70 || P >= .94) return;
        var r = keyBox.getBoundingClientRect(), x = (e.clientX - r.left) / (r.width / KEY_W), h = -1;
        KG.cuts.forEach(function (c, k) { if (x >= c.x0 && x < c.x1) h = k; });
        if (h !== hover) { hover = h; dirty = true; tick.start(); }
      });
      keyBox.addEventListener("pointerleave", function () { if (hover !== -1) { hover = -1; dirty = true; tick.start(); } });
    }
    if (playBtn) playBtn.addEventListener("click", play);

    if (DATA()) {
      var t1 = DATA().table1;
      CL.$$('[data-slot="acc0"]', root).forEach(function (el) { el.textContent = CL.fmt.pct(t1.original["CIFAR-10"][1], 2); });
      CL.$$('[data-slot="acc1"]', root).forEach(function (el) { el.textContent = CL.fmt.pct(t1.l1["CIFAR-10"][1], 2); });
    }
    drawTrayKey();

    /* WebGL after first paint, in idle time (DESIGN.md T1: requestIdleCallback with a 1,200 ms timeout) */
    var idle = W.requestIdleCallback ? function (f) { W.requestIdleCallback(f, { timeout: 1200 }); } : function (f) { setTimeout(f, 200); };
    CL.once(root, function () { idle(function () { try { initRenderer(); } catch (e) { toStatic(e); } }); }, { margin: "150% 0px" });
  } catch (err) {
    root.classList.add("is-static");
    CL.report("hero", err);
  }
  function DATA() { return W.CL_DATA; }

  /* ---------- hooks (debugging, the poster and og.png authoring script) ---------- */
  H.state = function () {
    return { p: P, beat: beat, card: card, renderer: rName, probe: H.probe, cold: !!cold, lock: CL.lock.state,
      n: K && K.n, N: K && K.N, preset: K && K.name, teeth: K && K.teeth, geometry: G, chipKey: chipKey };
  };
  /* compose(opts): freeze the stage on a hand-picked state for stills (tools/hero-stills.py). opts.p, opts.cam
     (a p for the camera), opts.overlay {s, out, rim}, opts.hide (CSS selectors), opts.gain. compose(null) releases. */
  H.compose = function (o) {
    if (!o) { forced = null; root.classList.remove("is-composed"); dirty = true; tick.start(); return; }
    root.classList.add("is-composed");
    var s = state(o.p);
    if (o.cam != null) s.camera = camera(o.cam, { noShift: !o.shift, noPar: true });
    if (o.camera) { var c = o.camera; s.camera = makeCam(c.pos, c.tg, c.fov, G.w / G.h, c.sx || 0, c.sy || 0); }
    s.t = o.t || 12.5; s.pulses = o.pulses == null ? s.pulses : o.pulses;
    ["select", "lift", "ash", "U", "io", "scanOn", "gain", "dim", "tray", "ignite", "wave"].forEach(function (k) { if (o[k] != null) s[k] = o[k]; });
    s.thr = 1 - .05 * s.select;
    if (o.keyRect) s.keyRect = o.keyRect;
    forced = s;
    clock = s.t;
    R.setState(s);
    paintTags(s);
    return s;
  };
  H.paintIrisAt = function (cx, cy, r, s, out, rim) {
    G.kx = cx; G.ky = cy; G.kr = r; buildIris();
    irisSvg.style.display = "";
    irisEls.dim.setAttribute("d", "M-2 -2H" + (G.w + 2) + "V" + (G.h + 2) + "H-2Z" + CL.keyholePath(cx, cy, r * s));
    irisEls.dim.style.opacity = out;
    irisEls.rim.setAttribute("d", CL.keyholePath(cx, cy, r * s));
    irisEls.rim.style.opacity = rim; irisEls.rim.style.strokeDashoffset = "0";
  };
  H.measure = measure;
})();
