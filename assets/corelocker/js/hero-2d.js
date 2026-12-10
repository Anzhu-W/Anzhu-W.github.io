/* hero-2d.js: the Canvas2D fallback renderer of #hero (T1), used without WebGL2, after a failed WebGL probe or a
   lost context. A side view of CL.lattice.preset("side") from pos2(), running the same beats as the WebGL view:
   a vertical scan line, magenta selection, segments flying to the key tray, ash. */
(function () {
  "use strict";
  var CL = window.CL;
  if (!CL) return;
  var H = CL.sections.hero = CL.sections.hero || {};
  H.renderers = H.renderers || {};
  var M = Math;

  var cv = null, ctx = null, lat = null, K = null, O = null, size = { w: 1, h: 1, dpr: 1 };
  var P2 = null, EA = null, buckets = [], keyList = [], kRank = null, kTooth = null, kLand = null, pulses = [], C = {};
  var NB = 6;

  function rgb(name, fb) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fb, n = parseInt(v.replace("#", ""), 16);
    return [n >> 16 & 255, n >> 8 & 255, n & 255];
  }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function css(c) { return "rgb(" + M.round(c[0]) + "," + M.round(c[1]) + "," + M.round(c[2]) + ")"; }
  function inOut3(x) { return x < .5 ? 4 * x * x * x : 1 - M.pow(-2 * x + 2, 3) / 2; }
  function backOut(x) { var y = x - 1; return 1 + 2.70158 * y * y * y + 1.70158 * y * y; }

  function init(canvas, lattice, opts) {
    cv = canvas; lat = lattice; O = opts || {}; K = O.K;
    ctx = cv.getContext("2d", { alpha: false });
    if (!ctx) return false;
    C = { void: rgb("--void", "#05070A"), steel: rgb("--steel-l", "#93B2D6"), ash: rgb("--ash", "#8D98A4"),
      key: rgb("--key", "#E2459B"), keyl: rgb("--key-l", "#FF7AB8"), sig: rgb("--signal", "#3DDC97"), frost: rgb("--frost", "#E8EEF3") };
    P2 = lat.pos2({ w: 1000, h: 520, padX: 0, padY: 0 });
    var e = lat.edge, E = lat.edgeCount, i;
    EA = e; buckets = []; pulses = [];
    for (i = 0; i < NB * 3; i++) buckets.push([]);
    var keyIdx = [];
    for (i = 0; i < E; i++) {
      if (K.mask[i]) { keyIdx.push(i); continue; }
      var g = e.layer[i] === 0 ? 1 : e.layer[i] === lat.L - 2 ? 2 : 0;
      buckets[g * NB + M.min(NB - 1, M.floor(M.pow(e.mag[i], .8) * NB))].push(i);
    }
    keyIdx.sort(function (a, b) { return e.mag[b] - e.mag[a]; });
    kRank = {}; kTooth = {}; kLand = {};
    var m = keyIdx.length, jr = CL.rng(99);
    for (var q = 0; q < 24; q++) {
      var a0 = M.min(M.floor(q * m / 24), m - 1), b0 = M.max(a0 + 1, M.floor((q + 1) * m / 24));
      /* each of the 24 runs lands on the drawn tooth cut from it (hero.js H.landing, review DESK-2) */
      for (var z = a0; z < b0 && z < m; z++) {
        var L0 = H.landing ? H.landing(q, (z - a0 + .5) / (b0 - a0), jr() * 2 - 1) : { cut: q, x: (q + .5) / 24, len: .5 };
        kRank[keyIdx[z]] = m > 1 ? z / (m - 1) : 0; kTooth[keyIdx[z]] = L0.cut; kLand[keyIdx[z]] = L0;
      }
    }
    keyList = keyIdx;
    /* pulses: random walks from the input to the output, preferring strong weights */
    var outE = [], rnd = CL.rng(2024);
    for (i = 0; i < lat.nodeCount; i++) outE.push([]);
    for (i = 0; i < E; i++) outE[e.a[i]].push(i);
    for (var k = 0; k < 150; k++) {
      var node = M.floor(rnd() * lat.layers[0]), path = [];
      for (var s = 0; s < lat.L - 1; s++) {
        var list = outE[node], tot = 0, j;
        for (j = 0; j < list.length; j++) tot += e.mag[list[j]] * e.mag[list[j]];
        var r = rnd() * tot, pick = list[list.length - 1];
        for (j = 0; j < list.length; j++) { r -= e.mag[list[j]] * e.mag[list[j]]; if (r <= 0) { pick = list[j]; break; } }
        path.push(pick); node = e.b[pick];
      }
      pulses.push({ path: path, ph: rnd(), sp: .85 + rnd() * .3 });
    }
    resize();
    return true;
  }

  function resize() {
    if (!ctx) return;
    var r = CL.fitCanvas(cv, { cap: CL.mq.phone.matches ? 1.5 : 2 });
    size = { w: r.w, h: r.h, dpr: r.dpr };
  }

  /* the 2D "camera": where the 1000 x 520 network box sits on the stage, as a function of p */
  /* geometry is read live from hero.js on every frame (H.state().geometry is measured on each layout event), so a
     renderer that takes over after a lost WebGL context draws exactly what a fresh ?gl=0 load draws (review QA-12) */
  function view(s) {
    var W = size.w, Hh = size.h, phone = W < 760;
    var bw = M.min(W * (phone ? .9 : .62), 1000), sc = bw / 1000;
    var cx = W / 2, cy = Hh * (phone ? .4 : .46);
    var g = H.state ? H.state().geometry : null;
    var push = CL.ease.inOut(CL.clamp((s.p - .08) / .22)), shift = 1 - CL.ease.inOut(CL.clamp((s.p - .08) / .19));
    if (s.still != null) shift = 0;
    var zoom = .78 + .22 * push;
    /* RANK to COLLAPSE (while a beat card shows): the side view sits right of the cards, which hold the left column */
    var mid = CL.ease.inOut(CL.clamp((s.p - .30) / .1) * (1 - CL.clamp((s.p - .94) / .06)));
    if (!phone) {
      var pad = CL.clamp(W * .044, 20, 56), cardR = M.max(pad, (W - 1240) / 2) + M.min(420, W * (W < 1100 ? .46 : .34));
      var want = M.min(W - 24 - bw * zoom / 2, M.max(W / 2, cardR + 28 + bw * zoom / 2));
      cx += (want - cx) * mid; cy -= Hh * .05 * mid;
    }
    /* review DESK-12: the last frame fills about 70% of the stage height (as the WebGL camera does) */
    var end = CL.ease.inOut(CL.clamp((s.p - .94) / .06));
    if (!phone) zoom *= 1 + (M.min(1.45, .7 * Hh / (520 * sc)) - 1) * end;
    if (g && shift > 0) { cx += (g.kx - cx) * shift; cy += (g.ky - cy) * shift; }
    sc *= zoom;
    return { sc: sc, ox: cx - 500 * sc, oy: cy - 260 * sc };
  }
  function X(v, i) { return v.ox + P2[i * 2] * v.sc; }
  function Y(v, i) { return v.oy + P2[i * 2 + 1] * v.sc; }

  function drawScene(s, gain) {
    if (gain <= 0) return;
    var v = view(s), e = EA, L = lat.L, dim = (s.dim == null ? 1 : s.dim) * gain;
    var base = mix(C.steel, C.ash, s.ash), bmul = (1 - .45 * s.ash) * dim;
    /* review DESK-8: the unselected hidden weights dim to .8 at SELECT and a further .15 during LIFT */
    var hidF = (1 - .2 * (s.select || 0)) * (1 - .1875 * CL.smoothstep(0, .3, s.lift || 0));
    var scanX = v.ox + (-.06 + 1.12 * s.scan) * 1000 * v.sc;
    var waveX = s.wave == null || s.wave < 0 ? null : v.ox + (-.06 + 1.12 * s.wave) * 1000 * v.sc;
    ctx.lineCap = "round";
    ctx.lineWidth = 1;
    ctx.strokeStyle = css(base);
    for (var b = 0; b < buckets.length; b++) {
      var list = buckets[b];
      if (!list.length) continue;
      var grp = M.floor(b / NB), lvl = b % NB, io = grp > 0 ? 1 - .6 * s.io : 1;
      var lay = grp === 1 ? 0 : grp === 2 ? L - 2 : 1;
      var ig = CL.clamp((s.ignite == null ? 99 : s.ignite) - lay - .5);
      ctx.globalAlpha = CL.clamp((.07 + .5 * M.pow((lvl + .5) / NB, 1.6)) * io * bmul * (grp === 0 ? hidF : ig));
      ctx.beginPath();
      for (var i = 0; i < list.length; i++) {
        var q = list[i];
        if (grp === 0 && (s.ignite || 99) < e.layer[q] + .5) continue;
        ctx.moveTo(X(v, e.a[q]), Y(v, e.a[q])); ctx.lineTo(X(v, e.b[q]), Y(v, e.b[q]));
      }
      ctx.stroke();
    }
    /* heat behind the scan line, and the first signal wave of the cold open */
    if (s.scanOn > 0 || waveX != null) {
      for (var b2 = 0; b2 < buckets.length; b2++) {
        buckets[b2].forEach(function (q) {
          var xa = X(v, e.a[q]), xb = X(v, e.b[q]);
          if (s.scanOn > 0 && scanX > M.min(xa, xb) - 14 && scanX < M.max(xa, xb) + 14) {
            ctx.globalAlpha = CL.clamp(s.scanOn * e.mag[q] * 1.1 * dim);
            ctx.strokeStyle = css(C.frost);
            ctx.beginPath(); ctx.moveTo(xa, Y(v, e.a[q])); ctx.lineTo(xb, Y(v, e.b[q])); ctx.stroke();
          }
          if (waveX != null && waveX > M.min(xa, xb) - 20 && waveX < M.max(xa, xb) + 20) {
            ctx.globalAlpha = CL.clamp(.6 * (.3 + e.mag[q]) * dim);
            ctx.strokeStyle = css(C.sig);
            ctx.beginPath(); ctx.moveTo(xa, Y(v, e.a[q])); ctx.lineTo(xb, Y(v, e.b[q])); ctx.stroke();
          }
        });
      }
    }
    /* nodes */
    var nodeC = mix(mix(C.steel, C.frost, .35), C.ash, s.ash);
    ctx.fillStyle = css(nodeC);
    for (var n = 0; n < lat.nodeCount; n++) {
      var ly2 = lat.node.layer[n], io2 = ly2 === 0 || ly2 === L - 1 ? 1 - .6 * s.io : 1;
      var ig2 = CL.clamp((s.ignite == null ? 99 : s.ignite) - ly2);
      var r = (1.4 + 2.2 * lat.node.imp[n]) * (v.sc / .7 * .55 + .45);
      ctx.globalAlpha = CL.clamp((.35 + .65 * lat.node.imp[n]) * io2 * ig2 * (1 - .4 * s.ash) * dim);
      ctx.beginPath(); ctx.arc(X(v, n), Y(v, n), r, 0, 6.2832); ctx.fill();
    }
    /* pulses */
    if (s.pulses > 0) {
      ctx.fillStyle = css(mix(C.sig, C.ash, CL.clamp(M.sqrt(s.ash) * 1.8)));
      pulses.forEach(function (pu) {
        var ph = ((pu.ph + s.t * .1 * pu.sp) % 1) * (L - 1), seg = M.floor(ph), f2 = ph - seg, q = pu.path[seg];
        if (q == null) return;
        if (e.extractable[q] && s.select > .001 && e.rankTop[q] >= s.thr) return;
        var bri = (1 + (s.U - 1) * (seg + f2) / (L - 1)) * M.min(1, s.pulses) * CL.clamp((s.ignite == null ? 99 : s.ignite) - seg - 1);
        bri *= CL.smoothstep(0, .3, ph) * (1 - CL.smoothstep(L - 1.3, L - 1, ph));
        if (bri <= .01) return;
        var x = X(v, e.a[q]) + (X(v, e.b[q]) - X(v, e.a[q])) * f2, y = Y(v, e.a[q]) + (Y(v, e.b[q]) - Y(v, e.a[q])) * f2;
        ctx.globalAlpha = CL.clamp(bri * dim * .95);
        ctx.beginPath(); ctx.arc(x, y, 2.1, 0, 6.2832); ctx.fill();
        ctx.globalAlpha = CL.clamp(bri * dim * .18);
        ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 6.2832); ctx.fill();
      });
    }
    /* the key tray: darken the lattice behind it so the arriving weights read */
    if (s.tray > 0) {
      ctx.save(); ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = .78 * s.tray * gain;
      ctx.fillStyle = css(C.void); ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(s.keyRect.x - 20, s.keyRect.y - 18, s.keyRect.w + 42, s.keyRect.h + 34, 14);
      else ctx.rect(s.keyRect.x - 20, s.keyRect.y - 18, s.keyRect.w + 42, s.keyRect.h + 34);
      ctx.fill(); ctx.restore();
    }
    /* the key's weights: selection flash, flight to the tray, ghost sockets */
    var kr = s.keyRect, KB = H.keyBand ? H.keyBand() : { b0: 76, b1: 216 };
    var tx0 = kr.x + KB.b0 * kr.w / 240, tw = (KB.b1 - KB.b0) * kr.w / 240, ty = kr.y + 43 * kr.h / 80;
    keyList.forEach(function (q) {
      var rk = e.rankTop[q], sel = s.select > .001 && rk >= s.thr;
      var xa = X(v, e.a[q]), ya = Y(v, e.a[q]), xb = X(v, e.b[q]), yb = Y(v, e.b[q]);
      var st = .353 * M.pow(kRank[q], .6), f = CL.clamp((s.lift - st) / .647), igk = CL.clamp((s.ignite == null ? 99 : s.ignite) - e.layer[q] - .5);
      if (f > 0) {
        ctx.save(); ctx.setLineDash([6, 4]); ctx.globalAlpha = .22 * CL.smoothstep(0, .12, f) * dim * (s.hover === kTooth[q] ? 2.5 : 1);
        ctx.strokeStyle = css(C.keyl); ctx.beginPath(); ctx.moveTo(xa, ya); ctx.lineTo(xb, yb); ctx.stroke(); ctx.restore();
        if (f >= 1) return;
        var t = kTooth[q], LD = kLand[q], bx = tx0 + LD.x * tw, blen = LD.len * 26 * kr.h / 80;
        var mx = (xa + xb) / 2, my = (ya + yb) / 2, hx = (xb - xa) / 2, hy = (yb - ya) / 2;
        var ly = -10 * M.pow(CL.clamp(f / .164), 2.4), tt = CL.clamp((f - .164) / .636), g = inOut3(tt);
        var sx = bx, sy = ty + blen / 2 - blen * .9, cxp = (mx + sx) / 2, cyp = M.min(my, sy) - 90;
        /* lands as a bar from the blade (ty) down to the tooth's depth */
        var px = (1 - g) * (1 - g) * mx + 2 * (1 - g) * g * cxp + g * g * sx;
        var py = (1 - g) * (1 - g) * (my + ly) + 2 * (1 - g) * g * cyp + g * g * sy;
        var ts = CL.clamp((f - .8) / .2);
        if (ts > 0) { px = sx; py = sy + (blen * .9) * backOut(ts); }
        var k2 = CL.smoothstep(.1, .85, f);
        var hx2 = hx * (1 - k2), hy2 = hy * (1 - k2) + (blen / 2) * k2;
        ctx.globalAlpha = CL.clamp((.85 + .3 * M.sin(M.PI * g)) * (1 - CL.smoothstep(.9, 1, f)) * dim);
        ctx.strokeStyle = css(s.hover === t ? C.frost : mix(C.key, C.keyl, 1 - CL.smoothstep(0, .3, f)));
        ctx.lineWidth = 1.6 + 1.2 * M.sin(M.PI * g);
        ctx.beginPath(); ctx.moveTo(px - hx2, py - hy2); ctx.lineTo(px + hx2, py + hy2); ctx.stroke();
        ctx.lineWidth = 1;
        return;
      }
      if (sel) {
        var fl = (1 - CL.smoothstep(0, .0015, rk - s.thr)) * (1 - CL.smoothstep(.86, 1, s.select));
        ctx.globalAlpha = CL.clamp((.42 + .3 * e.mag[q]) * dim * (1 + .5 * fl));
        ctx.strokeStyle = css(s.hover === kTooth[q] ? C.frost : mix(C.key, C.keyl, fl));
        ctx.lineWidth = 1.15;
      } else {
        ctx.globalAlpha = CL.clamp((.07 + .5 * e.mag[q]) * bmul * igk);
        ctx.strokeStyle = css(base);
        ctx.lineWidth = 1;
      }
      ctx.beginPath(); ctx.moveTo(xa, ya); ctx.lineTo(xb, yb); ctx.stroke();
      ctx.lineWidth = 1;
    });
    /* the scan line */
    if (s.scanOn > 0) {
      ctx.globalAlpha = .55 * s.scanOn * dim; ctx.fillStyle = css(C.frost);
      ctx.fillRect(scanX - .75, v.oy - 30, 1.5, 520 * v.sc + 60);
      ctx.globalAlpha = .06 * s.scanOn * dim;
      ctx.fillRect(scanX - 22, v.oy - 30, 44, 520 * v.sc + 60);
    }
    ctx.globalAlpha = 1;
  }

  function setState(s) {
    if (!ctx) return;
    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = css(C.void);
    ctx.fillRect(0, 0, size.w, size.h);
    ctx.globalCompositeOperation = "lighter";
    if (s.fade && s.fade.from) { drawScene(s.fade.from, 1 - s.fade.k); drawScene(s, s.fade.k); }
    else drawScene(s, s.gain == null ? 1 : s.gain);
    ctx.globalCompositeOperation = "source-over";
  }

  function anchors(s) {
    var v = view(s), top0 = 1e9, top1 = 1e9, x0 = 0, x1 = 0, L = lat.L;
    for (var n = 0; n < lat.nodeCount; n++) {
      var ly = lat.node.layer[n], y = Y(v, n);
      if (ly === 0 && y < top0) { top0 = y; x0 = X(v, n); }
      if (ly === L - 1 && y < top1) { top1 = y; x1 = X(v, n); }
    }
    return [[x0, top0 - 6], [x1, top1 - 6]];
  }
  function hiddenBox(s) {
    var v = view(s), bx = [1e9, 1e9, -1e9, -1e9], L = lat.L;
    for (var n = 0; n < lat.nodeCount; n++) {
      var ly = lat.node.layer[n];
      if (ly === 0 || ly === L - 1) continue;
      var x = X(v, n), y = Y(v, n);
      bx = [M.min(bx[0], x), M.min(bx[1], y), M.max(bx[2], x), M.max(bx[3], y)];
    }
    return bx;
  }

  function destroy() { ctx = null; }

  H.renderers["2d"] = { init: init, setState: setState, resize: resize, destroy: destroy, anchors: anchors, hiddenBox: hiddenBox };
})();
