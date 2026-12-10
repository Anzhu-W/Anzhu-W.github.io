/* CoreLocker page runtime: window.CL. DESIGN.md 5.5 and 5.7. Plain ES2017, no dependencies.
   Pure helpers and CL.lattice also load in node (no document) for the tools. */
(function (w) {
  "use strict";
  var d = w.document, html = d && d.documentElement;
  var CL = w.CL = w.CL || {};
  CL.sections = CL.sections || {};
  CL.errors = [];
  var M = Math, ABS = M.abs;

  /* ---------- small utilities ---------- */
  function clamp(v, lo, hi) { lo = lo == null ? 0 : lo; hi = hi == null ? 1 : hi; return v < lo ? lo : v > hi ? hi : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  CL.clamp = clamp;
  CL.lerp = lerp;
  CL.invlerp = function (a, b, v) { return clamp(a === b ? (v >= b ? 1 : 0) : (v - a) / (b - a)); };
  CL.smoothstep = function (e0, e1, x) { var t = CL.invlerp(e0, e1, x); return t * t * (3 - 2 * t); };
  CL.damp = function (cur, target, halfLifeMs, dtSec) {
    return halfLifeMs <= 0 ? target : target + (cur - target) * M.pow(2, -dtSec * 1000 / halfLifeMs);
  };
  CL.$ = function (sel, root) { return (root || d).querySelector(sel); };
  CL.$$ = function (sel, root) { return Array.prototype.slice.call((root || d).querySelectorAll(sel)); };
  function report(where, err) {
    CL.errors.push({ where: where, message: String(err && err.message || err) });
    if (CL.debug && w.console) w.console.warn("[CL] " + where, err);
  }
  CL.report = report;

  /* cubic-bezier like CSS: Newton, then bisection */
  function bezier(x1, y1, x2, y2) {
    var cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    var cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    function sx(t) { return ((ax * t + bx) * t + cx) * t; }
    function solve(x) {
      var t = x, i, e, dd, lo = 0, hi = 1;
      for (i = 0; i < 8; i++) {
        e = sx(t) - x;
        if (ABS(e) < 1e-7) return t;
        dd = (3 * ax * t + 2 * bx) * t + cx;
        if (ABS(dd) < 1e-6) break;
        t -= e / dd;
      }
      t = x;
      for (i = 0; i < 40; i++) {
        e = sx(t);
        if (ABS(e - x) < 1e-7) break;
        if (x > e) lo = t; else hi = t;
        t = (lo + hi) / 2;
      }
      return t;
    }
    return function (x) { if (x <= 0) return 0; if (x >= 1) return 1; var t = solve(x); return ((ay * t + by) * t + cy) * t; };
  }
  CL.ease = {
    linear: function (t) { return t; },
    out: bezier(.16, 1, .3, 1),
    inOut: bezier(.65, 0, .35, 1),
    snap: bezier(.34, 1.56, .64, 1),
    lift: bezier(.55, 0, 1, .45),
    out3: function (t) { return 1 - M.pow(1 - t, 3); },
    inOut3: function (t) { return t < .5 ? 4 * t * t * t : 1 - M.pow(-2 * t + 2, 3) / 2; },
    out5: function (t) { return 1 - M.pow(1 - t, 5); },
    bezier: bezier
  };

  /* mulberry32, exactly as DESIGN.md 5.5 */
  CL.rng = function (seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      var t = M.imul(s ^ (s >>> 15), 1 | s);
      t = (t + M.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  CL.gauss = function (rnd) {
    var u = 0;
    while (u === 0) u = rnd();
    var v = rnd();
    return M.sqrt(-2 * M.log(u)) * M.cos(2 * M.PI * v);
  };
  CL.shuffle = function (arr, rnd) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = M.floor(rnd() * (i + 1)), t = arr[i];
      arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  };

  /* formatting; a leading minus is always U+2212 */
  function minus(s) { return s.charAt(0) === "-" ? "−" + s.slice(1) : s; }
  CL.fmt = {
    pct: function (v, dd) { return minus((+v).toFixed(dd == null ? 1 : dd)) + "%"; },
    num: function (v, dd) {
      dd = dd == null ? 0 : dd;
      return minus((+v).toLocaleString("en-US", { minimumFractionDigits: dd, maximumFractionDigits: dd }));
    },
    ratio: function (v, dd) { return minus((+v).toFixed(dd == null ? 4 : dd)); },
    signed: function (v, dd) { return (v < 0 ? "−" : "+") + ABS(v).toFixed(dd == null ? 2 : dd); },
    pm: function (mean, std, dd) { dd = dd == null ? 2 : dd; return CL.fmt.signed(mean, dd) + " ± " + ABS(std).toFixed(dd); }
  };

  /* params and storage */
  CL.params = new URLSearchParams(w.location ? w.location.search : "");
  CL.debug = CL.params.has("debug");
  CL.store = {
    get: function (key, fallback) {
      var v = null;
      try { v = w.localStorage.getItem("cl-" + key); } catch (e) { /* private mode */ }
      if (v == null) return fallback;
      try { var j = JSON.parse(v); return typeof j === "string" ? v : j; } catch (e) { return v; }
    },
    set: function (key, value) {
      try { w.localStorage.setItem("cl-" + key, typeof value === "string" ? value : JSON.stringify(value)); } catch (e) { /* ignore */ }
    }
  };

  /* events */
  var hand = {};
  CL.on = function (name, cb) { (hand[name] = hand[name] || []).push(cb); return function () { CL.off(name, cb); }; };
  CL.off = function (name, cb) { var a = hand[name], i = a ? a.indexOf(cb) : -1; if (i > -1) a.splice(i, 1); };
  CL.emit = function (name, detail) {
    var a = hand[name];
    if (!a) return;
    a.slice().forEach(function (cb) { try { cb(detail); } catch (e) { report("on " + name, e); } });
  };

  /* float16 little-endian decode */
  var P2 = [];
  for (var pe = 0; pe < 31; pe++) P2.push(M.pow(2, pe - 15));
  CL.f16 = function (buffer, byteOffset, count) {
    var dv = new DataView(buffer, byteOffset || 0, count * 2), out = new Float32Array(count);
    for (var i = 0; i < count; i++) {
      var h = dv.getUint16(i * 2, true), e = (h >> 10) & 31, f = h & 1023, s = h & 32768 ? -1 : 1;
      out[i] = e === 0 ? s * f * 5.960464477539063e-8 : e === 31 ? (f ? NaN : s * Infinity) : s * (1 + f / 1024) * P2[e];
    }
    return out;
  };

  /* keyhole outline (DESIGN.md 1.8): circle of radius r centred (cx, cy), slot below it */
  CL.keyholePath = function (cx, cy, r) {
    function p(x, y) { return (+(cx + x * r).toFixed(3)) + " " + (+(cy + y * r).toFixed(3)); }
    return "M" + p(-.3322, .9432) + "A" + r + " " + r + " 0 1 1 " + p(.3322, .9432) +
      "L" + p(.55, 2.35) + "L" + p(-.55, 2.35) + "Z";
  };

  /* ---------- CL.lattice: the one drawn network (DESIGN.md 5.7) ---------- */
  function lattice(o) {
    o = o || {};
    var seed = o.seed == null ? 20240520 : o.seed, layers = o.layers.slice(), fan = o.fanout;
    var sigma = o.sigmaCells == null ? 2.2 : o.sigmaCells, longR = o.longRange == null ? 4 : o.longRange;
    var L = layers.length, off = [], side = [], n = 0, l, i, j, k, e;
    for (l = 0; l < L; l++) {
      off.push(n); n += layers[l];
      side.push(l < L - 1 ? M.round(M.sqrt(layers[l])) : 0);
      if (l < L - 1 && side[l] * side[l] !== layers[l]) throw new Error("lattice: layer " + l + " is not a perfect square");
    }
    var nLayer = new Uint8Array(n), nIndex = new Uint16Array(n), gx = new Float32Array(n), gy = new Float32Array(n), imp = new Float32Array(n);
    for (l = 0; l < L; l++) {
      var c = layers[l], S = side[l];
      for (i = 0; i < c; i++) {
        k = off[l] + i; nLayer[k] = l; nIndex[k] = i;
        if (l < L - 1) {
          gx[k] = S > 1 ? (i % S) / (S - 1) * 2 - 1 : 0;
          gy[k] = S > 1 ? M.floor(i / S) / (S - 1) * 2 - 1 : 0;
        } else { gx[k] = c > 1 ? i / (c - 1) * 2 - 1 : 0; gy[k] = 0; }
      }
    }
    var E = 0;
    for (l = 0; l < L - 1; l++) E += layers[l] * (l === L - 2 ? layers[l + 1] : M.min(fan, layers[l + 1]));
    var ea = new Uint32Array(E), eb = new Uint32Array(E), el = new Uint8Array(E), ex = new Uint8Array(E);
    var rnd = CL.rng(seed), maxN = M.max.apply(null, layers), stamp = new Int32Array(maxN).fill(-1), tmp = new Int32Array(maxN), tag = 0, nt;
    var matrices = [];
    e = 0;
    /* 1. topology: Gaussian neighbourhood links first, then uniform long-range links */
    for (l = 0; l < L - 1; l++) {
      var na = layers[l], nb = layers[l + 1], start = e, xab = l > 0 && l < L - 2 ? 1 : 0;
      if (l === L - 2) {
        for (i = 0; i < na; i++) for (j = 0; j < nb; j++) { ea[e] = off[l] + i; eb[e] = off[l + 1] + j; el[e] = l; e++; }
      } else {
        var Sa = side[l], Sb = side[l + 1], kk = M.min(fan, nb), local = M.max(0, kk - longR);
        for (i = 0; i < na; i++) {
          tag++; nt = 0;
          var mx = ((i % Sa) + .5) / Sa * Sb - .5, my = (M.floor(i / Sa) + .5) / Sa * Sb - .5, tries = 0, t, tx, ty;
          while (nt < local) {
            if (tries++ < 64) {
              /* isotropic 2D Gaussian offset from one Box-Muller pair (u, then v) */
              var u = 0;
              while (u === 0) u = rnd();
              var rr = sigma * M.sqrt(-2 * M.log(u)), th = 2 * M.PI * rnd();
              tx = M.round(mx + rr * M.cos(th)); ty = M.round(my + rr * M.sin(th));
              t = (ty < 0 ? 0 : ty >= Sb ? Sb - 1 : ty) * Sb + (tx < 0 ? 0 : tx >= Sb ? Sb - 1 : tx);
            } else t = M.floor(rnd() * nb);
            if (stamp[t] !== tag) { stamp[t] = tag; tmp[nt++] = t; }
          }
          while (nt < kk) { t = M.floor(rnd() * nb); if (stamp[t] !== tag) { stamp[t] = tag; tmp[nt++] = t; } }
          for (j = 1; j < nt; j++) { t = tmp[j]; for (k = j - 1; k >= 0 && tmp[k] > t; k--) tmp[k + 1] = tmp[k]; tmp[k + 1] = t; }
          for (j = 0; j < kk; j++) { ea[e] = off[l] + i; eb[e] = off[l + 1] + tmp[j]; el[e] = l; e++; }
        }
      }
      if (xab) ex.fill(1, start, e);
      matrices.push({ layer: l, start: start, count: e - start, extractable: xab });
    }
    /* 2. weights: w ~ N(0, 2 / fanIn), clipped at 3 sigma */
    var fanIn = new Uint16Array(n), W = new Float32Array(E), A = new Float32Array(E), maxA = 0;
    for (e = 0; e < E; e++) fanIn[eb[e]]++;
    for (e = 0; e < E; e++) {
      var gz = CL.gauss(rnd);
      W[e] = (gz < -3 ? -3 : gz > 3 ? 3 : gz) * M.sqrt(2 / fanIn[eb[e]]);
      A[e] = ABS(W[e]);
      if (A[e] > maxA) maxA = A[e];
    }
    var mag = new Float32Array(E), rTop = new Int32Array(E), rRand = new Int32Array(E);
    var rankTop = new Float32Array(E), rankRand = new Float32Array(E), extractable = 0;
    for (e = 0; e < E; e++) mag[e] = A[e] / maxA;
    /* 3. ranks within each matrix: rankTop = (r + .5) / count, r = 0 for the smallest |w|.
       Sort keys pack the float32 bits of |w| (order-preserving for |w| >= 0) above the local index. */
    var bits = new Uint32Array(A.buffer);
    matrices.forEach(function (m) {
      var keys = new Float64Array(m.count), q, z;
      for (q = 0; q < m.count; q++) keys[q] = bits[m.start + q] * 65536 + q;
      keys.sort();
      for (q = 0; q < m.count; q++) { z = m.start + keys[q] % 65536; rTop[z] = q; rankTop[z] = (q + .5) / m.count; }
      if (m.extractable) extractable += m.count;
    });
    /* 4. seeded random ranks, one Fisher-Yates permutation per matrix */
    matrices.forEach(function (m) {
      var perm = [], q;
      for (q = 0; q < m.count; q++) perm.push(q);
      CL.shuffle(perm, rnd);
      for (q = 0; q < m.count; q++) { rRand[m.start + q] = perm[q]; rankRand[m.start + q] = (perm[q] + .5) / m.count; }
    });
    /* node importance: l1 of incoming |w| (input layer: outgoing), divided by the layer max */
    for (e = 0; e < E; e++) { imp[eb[e]] += A[e]; if (el[e] === 0) imp[ea[e]] += A[e]; }
    for (l = 0; l < L; l++) {
      var mxI = 0;
      for (k = off[l]; k < off[l] + layers[l]; k++) mxI = M.max(mxI, imp[k]);
      for (k = off[l]; k < off[l] + layers[l]; k++) imp[k] = mxI ? imp[k] / mxI : 0;
    }

    var lat = {
      seed: seed, layers: layers, L: L, nodeCount: n, edgeCount: E, extractableCount: extractable,
      node: { layer: nLayer, index: nIndex, gx: gx, gy: gy, imp: imp },
      edge: { a: ea, b: eb, layer: el, w: W, mag: mag, rankTop: rankTop, rankRand: rankRand, extractable: ex },
      matrices: matrices,
      mask: function (ratio, mode) {
        var out = new Uint8Array(E), R = mode === "random" ? rRand : rTop;
        ratio = clamp(+ratio || 0);
        matrices.forEach(function (m) {
          if (!m.extractable) return;
          var thr = m.count - M.round(ratio * m.count);
          for (var q = m.start; q < m.start + m.count; q++) if (R[q] >= thr) out[q] = 1;
        });
        return out;
      },
      teeth: function (mask, nT) {
        nT = nT || 24;
        var v = [], q, out = [];
        for (q = 0; q < E; q++) if (mask[q]) v.push(A[q]);
        v.sort(function (a, b) { return b - a; });
        var m = v.length;
        for (q = 0; q < nT; q++) {
          if (!m) { out.push(0); continue; }
          var a0 = M.min(M.floor(q * m / nT), m - 1), b0 = M.max(a0 + 1, M.floor((q + 1) * m / nT)), s = 0;
          for (var z = a0; z < b0; z++) s += v[z];
          out.push(s / (b0 - a0));
        }
        var top = out[0] || 1;
        return out.map(function (x) { return x / top; });
      },
      pos3: function (out) {
        var P = out || new Float32Array(n * 3), jr = CL.rng((seed ^ 0x5BD1E995) >>> 0);
        for (var q = 0; q < n; q++) {
          var ly = nLayer[q], x, y, z = (ly - (L - 1) / 2) * 3.2;
          if (ly === 0) { x = gx[q] * 2.4; y = -gy[q] * 2.4; }
          else if (ly === L - 1) { x = gx[q] * 3; y = 0; }
          else {
            x = gx[q] * 3 + (jr() - .5) * .24;
            y = -gy[q] * 3 + (jr() - .5) * .24;
            z += .25 * (x * x - y * y) / 9;
          }
          P[q * 3] = x; P[q * 3 + 1] = y; P[q * 3 + 2] = z;
        }
        return P;
      },
      pos2: function (o2) {
        o2 = o2 || {};
        var Wd = o2.w || 600, H = o2.h || 300, px = o2.padX == null ? 24 : o2.padX, py = o2.padY == null ? 24 : o2.padY;
        var P = new Float32Array(n * 2);
        for (var q = 0; q < n; q++) {
          P[q * 2] = px + nLayer[q] / (L - 1) * (Wd - 2 * px);
          P[q * 2 + 1] = H / 2 + (gy[q] * .78 + gx[q] * .22) * (H / 2 - py);
        }
        return P;
      }
    };
    return lat;
  }
  var PRESETS = {
    "hero": { layers: [64, 144, 144, 144, 144, 144, 10], fanout: 24 },
    "hero-mobile": { layers: [36, 64, 64, 64, 64, 64, 10], fanout: 12 },
    "side": { layers: [16, 36, 36, 36, 36, 36, 10], fanout: 10 },
    "mini": { layers: [9, 16, 16, 16, 4], fanout: 6 }
  }, made = {};
  lattice.preset = function (name) {
    if (!PRESETS[name]) throw new Error("lattice: unknown preset " + name);
    return made[name] || (made[name] = lattice(PRESETS[name]));
  };
  CL.lattice = lattice;

  /* ---------- the key glyph geometry (pure; CL.drawKey draws it) ----------
     viewBox 0 0 240 80, filled evenodd (review DESK-2 replaces the comb of DESIGN.md 1.8).
     Bow: an open ring centred (32, 40), r 20 outside and 11 inside (no keyhole cut, so it reads at any size and
     survives flips). Collar: x 52 to 60, y 30 to 50. Blade: x 60 to 60 + 166 * shank, y 33 to 43, ending in a
     bevelled point 8 units long at y 38, with a 1.5-unit groove when the key is drawn at least 120 px wide.
     Bitting: a band under the blade (y 43 to 69, x 76 to the tip minus 10) carved into n contiguous cuts,
     n = max(2, round(6 * shank)), and n = 4 below 64 px (lod: false keeps the shank rule at any size).
     Each tooth has a flat bottom and 45-degree flanks; neighbouring flanks meet in V cuts, so there are no gaps.
     Depths: split the sorted teeth array (the extracted magnitudes, largest first) into n contiguous runs, average
     each run, normalise u = (v - min) / (max - min) (u = 1 if all are equal), depth = 26 * (0.18 + 0.82 u).
     So each tooth is still one run of the sorted extracted magnitudes, and a larger run hangs deeper. The runs sit in
     a fixed interleaved order (halves alternating: n = 6 gives runs 0 3 1 4 2 5, n = 4 gives 0 2 1 3) so the bitting
     has a rhythm instead of a monotone ramp. cuts[k] = {x0, x1, c, hb, depth, run, i0, i1}: tooth k (left to right)
     in viewBox units, i0 to i1 its run's indices in the sorted teeth array. */
  var KEY_BOW = "M12 40a20 20 0 1 0 40 0a20 20 0 1 0 -40 0ZM21 40a11 11 0 1 0 22 0a11 11 0 1 0 -22 0Z";
  var KEY_COLLAR = "M53.5 30H58.5Q60 30 60 31.5V48.5Q60 50 58.5 50H53.5Q52 50 52 48.5V31.5Q52 30 53.5 30Z";
  function keyOrder(n) {
    var h = M.ceil(n / 2), o = [];
    for (var i = 0; i < h; i++) { o.push(i); if (i + h < n) o.push(i + h); }
    return o;
  }
  CL.keyGeom = function (teeth, o) {
    o = o || {};
    teeth = Array.prototype.slice.call(teeth || []).map(function (v) { return +v || 0; });
    teeth.sort(function (a, b) { return b - a; });
    function f2(v) { return +v.toFixed(2); }
    var W = o.width || 240, sh = clamp(o.shank == null ? 1 : +o.shank, .15, 1), bow = o.bow !== false;
    var tip = 60 + 166 * sh, m = teeth.length;
    var n = M.min(m, o.lod !== false && W < 64 ? 4 : M.max(2, M.round(6 * sh)));
    var b1 = tip - 10, b0 = M.max(61, M.min(76, b1 - 6 * n));
    var blade = "M60 33H" + f2(tip - 8) + "L" + f2(tip) + " 38L" + f2(tip - 8) + " 43H60Z";
    if (W >= 120 && tip - 14 > 66) blade += "M64 37.25H" + f2(tip - 14) + "V38.75H64Z";
    if (bow) blade += KEY_COLLAR;
    var cuts = [], tp = "";
    if (n > 0) {
      var runs = [], lo = Infinity, hi = -Infinity, r, i;
      for (r = 0; r < n; r++) {
        var a0 = M.floor(r * m / n), a1 = M.max(a0 + 1, M.floor((r + 1) * m / n)), s = 0;
        for (i = a0; i < a1; i++) s += teeth[i];
        runs.push({ v: s / (a1 - a0), i0: a0, i1: a1 });
        lo = M.min(lo, s / (a1 - a0)); hi = M.max(hi, s / (a1 - a0));
      }
      var cw = (b1 - b0) / n, hb = cw * .22, order = keyOrder(n);
      for (var q = 0; q < n; q++) {
        var run = runs[order[q]], u = hi > lo ? (run.v - lo) / (hi - lo) : 1;
        cuts.push({ x0: f2(b0 + q * cw), x1: f2(b0 + (q + 1) * cw), c: f2(b0 + (q + .5) * cw), hb: f2(hb),
          depth: f2(26 * (.18 + .82 * u)), run: order[q], i0: run.i0, i1: run.i1 });
      }
      /* the profile is the upper envelope of the trapezoids, exactly piecewise linear: evaluate it at every possible
         breakpoint (flat ends, flank feet, flank to flank and flank to flat crossings) */
      var hang = function (x) {
        var best = 0;
        for (var k = 0; k < n; k++) best = M.max(best, cuts[k].depth - M.max(0, M.abs(x - cuts[k].c) - cuts[k].hb));
        return M.min(26, best);
      };
      var xs = [b0, b1];
      cuts.forEach(function (A, k) {
        xs.push(A.c - A.hb, A.c + A.hb, A.c - A.hb - A.depth, A.c + A.hb + A.depth);
        for (var j = k + 1; j < n; j++) {
          var B = cuts[j];
          xs.push((A.depth - B.depth + A.c + B.c) / 2, A.c + A.hb + A.depth - B.depth, B.c - B.hb - (B.depth - A.depth));
        }
      });
      xs = xs.filter(function (x) { return x >= b0 && x <= b1; }).sort(function (a, b) { return a - b; });
      var pts = [[b0, 42.5]];
      xs.forEach(function (x) {
        var pt = [f2(x), f2(43 + hang(x))], a = pts[pts.length - 1], b = pts[pts.length - 2];
        if (pt[0] === a[0] && pt[1] === a[1]) return;
        /* drop the middle of three collinear points */
        if (b && M.abs((a[0] - b[0]) * (pt[1] - b[1]) - (a[1] - b[1]) * (pt[0] - b[0])) < .05) pts.pop();
        pts.push(pt);
      });
      tp = "M" + pts.map(function (q) { return q[0] + " " + q[1]; }).join("L") + "L" + f2(b1) + " 42.5Z";
    }
    return { bow: bow ? KEY_BOW : "", blade: blade, teeth: tp, cuts: cuts,
      info: { x0: 60, tip: f2(tip), b0: f2(b0), b1: f2(b1), n: cuts.length, groove: W >= 120 } };
  };

  /* ---------- shared lock state ---------- */
  /* DEFAULT_TEETH = lattice.preset("hero").teeth(mask(0.05, "top"), 24), 3 decimals (_corelocker/tools/core-test.mjs) */
  var DEFAULT_TEETH = [1, .914, .876, .849, .819, .793, .771, .754, .74, .727, .717, .706, .694, .684, .672, .664, .656, .65, .642, .636, .629, .622, .617, .606];
  var lock = CL.lock = {
    state: "intact",
    teeth: DEFAULT_TEETH.slice(),
    set: function (state, source) {
      if (state !== "intact" && state !== "locked" && state !== "restored") return;
      var prev = lock.state;
      if (prev === state) return;
      lock.state = state;
      if (html) html.setAttribute("data-lock", state);
      CL.emit("lock", { state: state, prev: prev, source: source });
    },
    setTeeth: function (arr, source) {
      lock.teeth = Array.prototype.slice.call(arr);
      CL.emit("lock", { state: lock.state, prev: lock.state, source: source || "teeth" });
    }
  };

  if (!d) return; /* node: stop here */

  /* ================= browser runtime ================= */
  if (html.classList.contains("no-js")) { html.classList.remove("no-js"); html.classList.add("js"); }
  html.classList.add("cl-ready");
  html.setAttribute("data-lock", "intact");
  var hasIO = "IntersectionObserver" in w;
  function now() { return w.performance ? w.performance.now() : Date.now(); }
  function mm(q) {
    return w.matchMedia ? w.matchMedia(q) : { matches: false, addEventListener: function () {}, removeEventListener: function () {} };
  }
  function onMQ(m, fn) { if (m.addEventListener) m.addEventListener("change", fn); else if (m.addListener) m.addListener(fn); }

  /* motion */
  var mqRed = mm("(prefers-reduced-motion: reduce)");
  function calcReduced() {
    var p = CL.params.get("motion"), s = CL.store.get("motion");
    if (p === "off" || s === "off") return true;
    if (p === "force") return false;
    return !!mqRed.matches && s !== "on";
  }
  var reduced = calcReduced();
  html.classList.toggle("is-reduced", reduced);
  function syncReduced() {
    var r = calcReduced();
    if (r === reduced) return;
    reduced = r;
    html.classList.toggle("is-reduced", r);
    CL.emit("reduced", r);
  }
  onMQ(mqRed, syncReduced);
  Object.defineProperty(CL, "reduced", { get: function () { return reduced; }, enumerable: true });
  CL.onReduced = function (cb) { return CL.on("reduced", cb); };
  CL.setMotion = function (on) { CL.store.set("motion", on ? "on" : "off"); syncReduced(); };
  var DUR = { hover: 160, ui: 240, snap: 220, fade: 300, data: 600, reveal: 700, word: 900, flight: 700, unlock: 1400, relight: 1600 };
  var DUR0 = {};
  Object.keys(DUR).forEach(function (k) { DUR0[k] = k === "fade" ? 200 : 0; });
  Object.freeze(DUR); Object.freeze(DUR0);
  Object.defineProperty(CL, "dur", { get: function () { return reduced ? DUR0 : DUR; }, enumerable: true });

  CL.mq = {
    phone: mm("(max-width: 759px)"), tablet: mm("(min-width: 760px) and (max-width: 1099px)"),
    desktop: mm("(min-width: 1100px)"), coarse: mm("(pointer: coarse)")
  };
  var nav = w.navigator || {}, qp = CL.params.get("q");
  CL.quality = qp === "low" || qp === "high" ? qp :
    (CL.mq.phone.matches || CL.mq.coarse.matches || (nav.deviceMemory && nav.deviceMemory < 4) ||
      (nav.hardwareConcurrency && nav.hardwareConcurrency < 4)) ? "low" : "high";
  CL.vw = w.innerWidth; CL.vh = w.innerHeight; CL.svh = CL.vh;
  CL.scrollY = w.scrollY || w.pageYOffset || 0;
  var probe = null;
  function measureSvh() {
    if (!d.body) return;
    if (!probe) {
      probe = d.createElement("div");
      probe.setAttribute("aria-hidden", "true");
      probe.style.cssText = "position:fixed;left:0;top:0;width:0;height:100vh;height:100svh;visibility:hidden;pointer-events:none";
      d.body.appendChild(probe);
    }
    CL.svh = probe.offsetHeight || CL.vh;
  }
  measureSvh();

  /* ---------- the scheduler: one requestAnimationFrame for the page ---------- */
  var handles = [], trackers = [], tweens = [], nexts = [], raf = 0, T0 = now(), layoutDirty = false;
  function kick() { if (!raf && !d.hidden) raf = w.requestAnimationFrame(frame); }
  function frame(t) {
    raf = 0;
    var i, work = false;
    CL.scrollY = w.scrollY || w.pageYOffset || 0;
    if (layoutDirty) { layoutDirty = false; trackers.forEach(measure); CL.emit("layout"); }
    for (i = 0; i < trackers.length; i++) if (stepTracker(trackers[i], t)) work = true;
    for (i = 0; i < handles.length; i++) {
      var h = handles[i];
      if (!h.awake || !h.visible) continue;
      var dt = h._last ? M.min((t - h._last) / 1000, .05) : 1 / 60;
      h._last = t;
      try { h.fn((t - T0) / 1000, dt, t); } catch (e) { report("ticker " + (h.name || i), e); h.stop(); }
      if (h.awake && h.visible) work = true;
    }
    if (tweens.length) {
      tweens.slice().forEach(function (tw) { tw.step(t); });
      if (tweens.length) work = true;
    }
    if (nexts.length) {
      var q = nexts; nexts = [];
      q.forEach(function (fn) { try { fn(t); } catch (e) { report("nextFrame", e); } });
    }
    if (tipTarget) placeTip();
    if (work || nexts.length) kick();
  }
  w.addEventListener("scroll", kick, { passive: true });
  d.addEventListener("visibilitychange", function () {
    if (d.hidden) { if (raf) w.cancelAnimationFrame(raf); raf = 0; } else kick();
  });

  CL.ticker = {
    add: function (fn, o) {
      o = o || {};
      var h = {
        fn: fn, name: o.name || "", awake: o.autostart !== false, visible: !o.el || !hasIO, _last: 0, _io: null,
        start: function () { h.awake = true; kick(); },
        stop: function () { h.awake = false; h._last = 0; },
        remove: function () { h.awake = false; var i = handles.indexOf(h); if (i > -1) handles.splice(i, 1); if (h._io) h._io.disconnect(); }
      };
      if (o.el && hasIO) {
        h._io = new IntersectionObserver(function (es) {
          var v = es[es.length - 1].isIntersecting;
          if (v !== h.visible) { h.visible = v; h._last = 0; if (v) kick(); }
        }, { rootMargin: o.margin || "100px 0px" });
        h._io.observe(o.el);
      }
      handles.push(h);
      kick();
      return h;
    }
  };
  CL.nextFrame = function (fn) { nexts.push(fn); kick(); };

  /* ---------- scroll progress ---------- */
  function measure(tr) {
    var r = tr.el.getBoundingClientRect();
    tr.top = r.top + (w.scrollY || w.pageYOffset || 0);
    tr.height = r.height;
  }
  function rawP(tr) {
    var vh = CL.vh, sy = CL.scrollY, p;
    if (tr.mode === "pass") p = (sy + vh - tr.top) / (tr.height + vh);
    else if (tr.mode === "enter") p = (sy + vh - tr.top) / vh;
    else { var span = tr.height - vh; p = span > 0 ? (sy - tr.top) / span : (sy >= tr.top ? 1 : 0); }
    return clamp(p);
  }
  function stepTracker(tr, t) {
    var raw = rawP(tr), dt = tr._t ? M.min((t - tr._t) / 1000, .1) : 0, vh = CL.vh, sy = CL.scrollY;
    tr._t = t;
    tr.velocity = dt > 0 ? (raw - tr.raw) / dt : 0;
    tr.raw = raw;
    var near = sy + vh >= tr.top - tr.margin * vh && sy <= tr.top + tr.height + tr.margin * vh;
    var hl = reduced ? 0 : tr.damp;
    tr.value = !near || hl <= 0 ? raw : CL.damp(tr.value, raw, hl, dt);
    if (ABS(tr.value - raw) < 1e-4) tr.value = raw;
    deliver(tr, near, false);
    return tr.value !== raw;
  }
  function deliver(tr, near, force) {
    var v = tr.value, edge = (v === 0 || v === 1) && v !== tr.last;
    if (!force && !(ABS(v - tr.last) > .0002 || edge)) return;
    if (!force && !near && !edge) return;
    tr.last = v;
    var info = tr.info;
    info.raw = tr.raw; info.velocity = tr.velocity; info.top = tr.top; info.height = tr.height; info.vh = CL.vh;
    try { tr.cb(v, info); } catch (e) { report("progress", e); }
  }
  CL.progress = function (el, cb, o) {
    o = o || {};
    var tr = {
      el: el, cb: cb, mode: o.mode || "sticky", damp: o.damp || 0, margin: o.margin == null ? .5 : o.margin,
      top: 0, height: 0, raw: 0, value: 0, velocity: 0, last: -1, _t: 0,
      info: { raw: 0, velocity: 0, top: 0, height: 0, vh: CL.vh },
      refresh: function () { measure(tr); tr.raw = tr.value = rawP(tr); deliver(tr, true, true); },
      remove: function () { var i = trackers.indexOf(tr); if (i > -1) trackers.splice(i, 1); }
    };
    measure(tr);
    CL.scrollY = w.scrollY || w.pageYOffset || 0;
    tr.raw = tr.value = rawP(tr);
    var i = 0;
    while (i < trackers.length && (trackers[i].el.compareDocumentPosition(el) & 4)) i++;
    trackers.splice(i, 0, tr);
    Promise.resolve().then(function () { if (trackers.indexOf(tr) > -1) deliver(tr, true, true); });
    return tr;
  };
  var layoutT = 0;
  CL.layoutChanged = function () { layoutDirty = true; kick(); };
  function layoutSoon() { clearTimeout(layoutT); layoutT = setTimeout(CL.layoutChanged, 120); }

  /* ---------- visibility, demos, resize ---------- */
  CL.onVisible = function (el, cb, o) {
    o = o || {};
    if (!hasIO) { cb(true, null); return function () {}; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { try { cb(e.isIntersecting, e); } catch (x) { report("onVisible", x); } });
    }, { rootMargin: o.margin || "0px", threshold: o.threshold || 0 });
    io.observe(el);
    return function () { io.disconnect(); };
  };
  CL.once = function (el, cb, o) {
    o = o || {};
    if (!hasIO) { try { cb(null); } catch (x) { report("once", x); } return function () {}; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting || !io) return;
        io.disconnect(); io = null;
        try { cb(e); } catch (x) { report("once", x); }
      });
    }, { rootMargin: o.margin || "0px 0px -15% 0px", threshold: o.threshold || 0 });
    io.observe(el);
    return function () { if (io) io.disconnect(); io = null; };
  };
  var DEMO_EV = ["pointerdown", "keydown", "wheel", "touchstart"], THR = [];
  for (var ti = 0; ti <= 20; ti++) THR.push(ti / 20);
  CL.demo = function (root, run, o) {
    var thr = o && o.threshold != null ? o.threshold : .35, token = { cancelled: false }, cleanup = null, io = null;
    var state = {
      token: token, played: false,
      get touched() { return root.dataset.touched === "1"; },
      cancel: stop
    };
    function stop() {
      token.cancelled = true;
      if (io) { io.disconnect(); io = null; }
      var c = cleanup; cleanup = null;
      if (typeof c === "function") { try { c(); } catch (e) { report("demo cleanup", e); } }
    }
    function touch() {
      root.dataset.touched = "1";
      stop();
      DEMO_EV.forEach(function (n) { root.removeEventListener(n, touch, true); });
    }
    DEMO_EV.forEach(function (n) { root.addEventListener(n, touch, { capture: true, passive: true }); });
    var offR = CL.on("reduced", function (r) { if (r) { stop(); offR(); } });
    if (root.dataset.touched === "1" || reduced || !hasIO) { token.cancelled = true; return state; }
    io = new IntersectionObserver(function (es) {
      var e = es[es.length - 1], rb = e.rootBounds, need = thr * M.min(e.boundingClientRect.height, rb ? rb.height : CL.vh);
      if (!e.isIntersecting || e.intersectionRect.height < need - .5 || state.played || token.cancelled) return;
      if (reduced || root.dataset.touched === "1") return;
      state.played = true;
      io.disconnect(); io = null;
      try { cleanup = run(token); } catch (x) { report("demo", x); }
    }, { threshold: THR });
    io.observe(root);
    return state;
  };
  var rsT = 0, lastW = CL.vw, lastH = CL.vh;
  w.addEventListener("resize", function () {
    CL.vw = w.innerWidth; CL.vh = w.innerHeight;
    kick();
    clearTimeout(rsT);
    rsT = setTimeout(function () {
      var wc = CL.vw !== lastW, hc = CL.vh !== lastH;
      lastW = CL.vw; lastH = CL.vh;
      if (!wc && !hc) return;
      if (wc) { measureSvh(); CL.layoutChanged(); }
      CL.emit("resize", { vw: CL.vw, vh: CL.vh, widthChanged: wc, heightChanged: hc });
    }, 120);
  }, { passive: true });
  CL.onResize = function (cb, o) {
    var hh = o && o.height;
    return CL.on("resize", function (e) { if (e.widthChanged || (hh && e.heightChanged)) cb(e); });
  };

  /* ---------- tweens ---------- */
  CL.tween = function (o) {
    o = o || {};
    var from = o.from == null ? 0 : o.from, to = o.to == null ? 1 : o.to, dur = o.dur == null ? 600 : o.dur;
    var ease = o.ease || CL.ease.out, resolve, alive = true, start = now() + (o.delay || 0);
    var done = new Promise(function (r) { resolve = r; });
    function call(v, k) { if (o.onUpdate) { try { o.onUpdate(v, k); } catch (e) { report("tween", e); } } }
    function end(ok) {
      if (!alive) return;
      alive = false;
      var i = tweens.indexOf(tw);
      if (i > -1) tweens.splice(i, 1);
      if (ok) { call(to, 1); if (o.onDone) { try { o.onDone(); } catch (e) { report("tween done", e); } } }
      resolve(ok);
    }
    var tw = {
      step: function (t) {
        if (t < start) return;
        var k = dur > 0 ? clamp((t - start) / dur) : 1;
        if (k >= 1) end(true); else call(lerp(from, to, ease(k)), k);
      }
    };
    if (reduced && o.reducedSafe !== false) Promise.resolve().then(function () { end(true); });
    else { tweens.push(tw); kick(); }
    return { cancel: function () { end(false); }, finish: function () { end(true); }, done: done };
  };

  /* ---------- canvas and WebGL ---------- */
  CL.dpr = function (cap) { return M.min(w.devicePixelRatio || 1, cap == null ? 2 : cap); };
  CL.fitCanvas = function (c, o) {
    o = o || {};
    var dpr = CL.dpr(o.cap == null ? 2 : o.cap), sc = o.scale || 1, cw = c.clientWidth, ch = c.clientHeight;
    var pw = M.max(1, M.round(cw * dpr * sc)), ph = M.max(1, M.round(ch * dpr * sc)), changed = false;
    if (c.width !== pw) { c.width = pw; changed = true; }
    if (c.height !== ph) { c.height = ph; changed = true; }
    return { w: cw, h: ch, dpr: dpr, pw: pw, ph: ph, changed: changed };
  };
  var glOK = null;
  CL.gl = {
    supported: function () {
      if (glOK !== null) return glOK;
      glOK = false;
      if (CL.params.get("gl") === "0") return glOK;
      try {
        var c = d.createElement("canvas");
        c.width = c.height = 1;
        var g = c.getContext("webgl2", { failIfMajorPerformanceCaveat: true });
        if (g) { glOK = true; var x = g.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); }
      } catch (e) { glOK = false; }
      return glOK;
    },
    create: function (canvas, attrs) {
      if (CL.params.get("gl") === "0") return null;
      var a = { antialias: true, alpha: false, premultipliedAlpha: true, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true };
      Object.keys(attrs || {}).forEach(function (k) { a[k] = attrs[k]; });
      try { return canvas.getContext("webgl2", a) || null; } catch (e) { return null; }
    },
    program: function (gl, vs, fs) {
      function sh(type, src) {
        var s = gl.createShader(type);
        gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error("shader: " + gl.getShaderInfoLog(s));
        return s;
      }
      var p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("program: " + gl.getProgramInfoLog(p));
      return p;
    }
  };
  CL.perf = {
    probe: function (draw, o) {
      var frames = o && o.frames || 5, budget = o && o.budgetMs || 40;
      if (CL.params.get("motion") === "force") return Promise.resolve({ ok: true, avgMs: 0 });
      return new Promise(function (res) {
        var times = [];
        function f(t) {
          try { draw(); } catch (e) { report("probe", e); res({ ok: false, avgMs: Infinity }); return; }
          times.push(t);
          if (times.length < frames + 2) { w.requestAnimationFrame(f); return; }
          var s = 0;
          for (var i = 2; i < times.length; i++) s += times[i] - times[i - 1];
          var avg = s / (times.length - 2);
          res({ ok: avg <= budget, avgMs: avg });
        }
        w.requestAnimationFrame(f);
      });
    }
  };

  /* ---------- UI helpers ---------- */
  CL.seg = function (root, onChange, o) {
    var btns = CL.$$('button[role="radio"][data-value]', root), api = { value: null, set: set };
    function set(v, silent) {
      var b = btns.filter(function (x) { return x.dataset.value === String(v); })[0];
      if (!b) return;
      var changed = api.value !== b.dataset.value;
      api.value = b.dataset.value;
      btns.forEach(function (x) { var on = x === b; x.setAttribute("aria-checked", on ? "true" : "false"); x.tabIndex = on ? 0 : -1; });
      if (changed && !silent && onChange) onChange(api.value, b);
    }
    root.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest('button[role="radio"]');
      if (b && btns.indexOf(b) > -1 && !b.disabled) set(b.dataset.value);
    });
    root.addEventListener("keydown", function (e) {
      var k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: "a", End: "z" }[e.key];
      if (!k) return;
      var en = btns.filter(function (b) { return !b.disabled; });
      if (!en.length) return;
      var i = en.indexOf(d.activeElement);
      if (i < 0) i = en.map(function (b) { return b.dataset.value; }).indexOf(api.value);
      var j = k === "a" ? 0 : k === "z" ? en.length - 1 : (i + k + en.length) % en.length;
      e.preventDefault();
      en[j].focus();
      set(en[j].dataset.value);
    });
    var init = o && o.value != null ? o.value : null;
    if (init == null) {
      var on = btns.filter(function (b) { return b.getAttribute("aria-checked") === "true"; })[0] || btns[0];
      init = on ? on.dataset.value : null;
    }
    if (init != null) set(init, true);
    return api;
  };
  CL["switch"] = function (btn, onChange) {
    var api = { on: btn.getAttribute("aria-checked") === "true", set: set };
    function set(on, silent) {
      on = !!on;
      var changed = on !== api.on;
      api.on = on;
      btn.setAttribute("aria-checked", on ? "true" : "false");
      if (changed && !silent && onChange) onChange(on, btn);
    }
    btn.addEventListener("click", function () { set(!api.on); });
    return api;
  };
  function paintRange(input, vt) {
    var mn = input.min === "" ? 0 : +input.min, mx = input.max === "" ? 100 : +input.max, v = +input.value;
    var f = mx > mn ? clamp((v - mn) / (mx - mn)) : 0;
    input.style.setProperty("--v", (f * 100).toFixed(3) + "%");
    input.style.setProperty("--vn", f.toFixed(5));
    if (vt) input.setAttribute("aria-valuetext", vt(v));
  }
  CL.range = function (input, onInput, o) {
    var vt = o && o.valuetext, api = { value: +input.value, set: set };
    input._clRange = true;
    function set(v, silent) {
      input.value = v;
      api.value = +input.value;
      paintRange(input, vt);
      if (!silent && onInput) onInput(api.value);
    }
    input.addEventListener("input", function () {
      api.value = +input.value;
      paintRange(input, vt);
      if (onInput) onInput(api.value);
    });
    paintRange(input, vt);
    return api;
  };

  /* tooltip */
  var tipEl = null, tipTarget = null, tipSide = "top", tipDescr = null;
  function placeTip() {
    if (!tipEl || tipEl.hidden || !tipTarget) return;
    var r;
    if (tipTarget.getBoundingClientRect) {
      if (!tipTarget.isConnected) { CL.tip.hide(); return; }
      r = tipTarget.getBoundingClientRect();
    } else r = { left: tipTarget.x, right: tipTarget.x, top: tipTarget.y, bottom: tipTarget.y, width: 0 };
    var tw = tipEl.offsetWidth, th = tipEl.offsetHeight, g = 10, m = 8, vw = d.documentElement.clientWidth || CL.vw, vh = CL.vh;
    var below = tipSide === "bottom", y = below ? r.bottom + g : r.top - g - th;
    if (!below && y < m) { y = r.bottom + g; below = true; } else if (below && y + th > vh - m) { y = r.top - g - th; below = false; }
    var x = clamp(r.left + r.width / 2 - tw / 2, m, M.max(m, vw - tw - m));
    y = clamp(y, m, M.max(m, vh - th - m));
    tipEl.style.transform = "translate(" + M.round(x) + "px," + M.round(y) + "px)";
    tipEl.setAttribute("data-side", below ? "bottom" : "top");
  }
  CL.tip = {
    show: function (target, content, o) {
      tipEl = tipEl || d.getElementById("cl-tip");
      if (!tipEl || !target) return;
      CL.tip.hide(true);
      tipSide = o && o.side === "bottom" ? "bottom" : "top";
      tipEl.textContent = "";
      if (typeof content === "string") tipEl.textContent = content;
      else if (content) tipEl.appendChild(content);
      tipTarget = target;
      if (target.setAttribute) { tipDescr = target.getAttribute("aria-describedby"); target.setAttribute("aria-describedby", "cl-tip"); }
      tipEl.hidden = false;
      placeTip();
      tipEl.classList.add("is-on");
      CL.$$("img", tipEl).forEach(function (im) { if (!im.complete) im.addEventListener("load", placeTip, { once: true }); });
    },
    hide: function (quiet) {
      if (!tipEl) return;
      if (tipTarget && tipTarget.setAttribute) {
        if (tipDescr) tipTarget.setAttribute("aria-describedby", tipDescr); else tipTarget.removeAttribute("aria-describedby");
      }
      tipTarget = null; tipDescr = null;
      tipEl.classList.remove("is-on");
      if (quiet) return;
      tipEl.hidden = true;
    },
    get target() { return tipTarget; }
  };
  d.addEventListener("keydown", function (e) { if (e.key === "Escape" && tipTarget) CL.tip.hide(); });

  var liveT = 0, liveT2 = 0;
  CL.announce = function (text, o) {
    var delay = o && o.delay != null ? o.delay : 400, live = d.getElementById("cl-live");
    if (!live) return;
    clearTimeout(liveT); clearTimeout(liveT2);
    liveT = setTimeout(function () { live.textContent = ""; liveT2 = setTimeout(function () { live.textContent = text; }, 60); }, delay);
  };

  CL.el = function (tag, attrs, children) {
    var e = d.createElement(tag), k, v, s;
    for (k in attrs || {}) {
      v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k === "html") e.innerHTML = v;
      else if (k === "style" && typeof v === "object") {
        for (s in v) { if (s.indexOf("--") === 0) e.style.setProperty(s, v[s]); else e.style[s] = v[s]; }
      } else if (k.slice(0, 2) === "on" && typeof v === "function") e.addEventListener(k.slice(2).toLowerCase(), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    [].concat(children == null ? [] : children).forEach(function (c) {
      if (c == null || c === false) return;
      e.appendChild(typeof c === "object" ? c : d.createTextNode(String(c)));
    });
    return e;
  };
  var SVGNS = "http://www.w3.org/2000/svg";
  CL.svg = function (tag, attrs, parent) {
    var e = d.createElementNS(SVGNS, tag);
    for (var k in attrs || {}) {
      if (attrs[k] == null) continue;
      if (k === "text") e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]);
    }
    if (parent) parent.appendChild(e);
    return e;
  };
  CL.copy = function (text) {
    function fallback() {
      var prev = d.activeElement, ta = d.createElement("textarea"), ok = false;
      ta.value = text; ta.setAttribute("readonly", ""); ta.setAttribute("aria-hidden", "true");
      ta.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none";
      d.body.appendChild(ta); ta.select();
      try { ok = d.execCommand("copy"); } catch (e) { ok = false; }
      d.body.removeChild(ta);
      if (prev && prev.focus) prev.focus({ preventScroll: true });
      return ok;
    }
    if (w.navigator.clipboard && w.isSecureContext) {
      return w.navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallback(); });
    }
    return Promise.resolve(fallback());
  };
  var scripts = {}, memo = {};
  CL.load = function (src) {
    if (scripts[src]) return scripts[src];
    return (scripts[src] = new Promise(function (res, rej) {
      var s = d.createElement("script");
      s.src = src; s.async = true;
      s.onload = function () { res(); };
      s.onerror = function () { delete scripts[src]; rej(new Error("CL.load failed: " + src)); };
      d.head.appendChild(s);
    }));
  };
  function fetchMemo(url, kind) {
    var key = kind + url;
    if (memo[key]) return memo[key];
    var p = w.fetch(url).then(function (r) {
      if (!r.ok) throw new Error(r.status + " " + url);
      return kind === "j" ? r.json() : r.arrayBuffer();
    });
    p.catch(function () { delete memo[key]; });
    return (memo[key] = p);
  }
  CL.fetchJSON = function (url) { return fetchMemo(url, "j"); };
  CL.fetchBin = function (url) { return fetchMemo(url, "b"); };

  /* the key glyph: CL.keyGeom (above, pure) gives the paths; this draws them, fill currentColor */
  CL.drawKey = function (target, teeth, o) {
    o = o || {};
    var isSvg = target && target.namespaceURI === SVGNS && target.nodeName.toLowerCase() === "svg";
    var svg = isSvg ? target : d.createElementNS(SVGNS, "svg"), g = CL.keyGeom(teeth, o);
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    svg.setAttribute("viewBox", "0 0 240 80");
    svg.setAttribute("width", o.width || 240);
    svg.setAttribute("height", o.height || 80);
    svg.setAttribute("fill", "currentColor");
    svg.setAttribute("focusable", "false");
    svg.classList.add("cl-key");
    if (o.title) {
      svg.setAttribute("role", "img"); svg.removeAttribute("aria-hidden");
      CL.svg("title", { text: o.title }, svg);
    } else { svg.setAttribute("aria-hidden", "true"); svg.removeAttribute("role"); }
    if (g.bow) CL.svg("path", { d: g.bow, "fill-rule": "evenodd", "class": "cl-key__bow" }, svg);
    CL.svg("path", { d: g.blade, "fill-rule": "evenodd", "class": "cl-key__blade" }, svg);
    if (g.teeth) CL.svg("path", { d: g.teeth, "class": "cl-key__teeth" }, svg);
    svg.clCuts = g.cuts;
    svg.clBlade = g.info;
    if (!isSvg && target) target.appendChild(svg);
    return svg;
  };

  /* ---------- auto behaviours ---------- */
  var KIND = { paper: "Paper", figure: "Figure", toy: "Toy", derived: "Derived", drawing: "Drawing" };
  function sources() { return (w.CL_DATA && w.CL_DATA.sources) || {}; }
  function rcptContent(btn) {
    var S = sources(), box = CL.el("div", { "class": "cl-tip__rc" }), imgDone = false;
    (btn.getAttribute("data-src") || "").split(/\s+/).forEach(function (id) {
      var s = S[id];
      if (!s) return;
      var item = CL.el("div", { "class": "cl-tip__src", "data-kind": s.kind }, [
        CL.el("p", { "class": "cl-tip__meta" }, [
          CL.el("span", { "class": "cl-tip__kind", text: KIND[s.kind] || s.kind }),
          s.page ? " · p." + s.page : null, s.exact && s.exact !== s.kind ? " · " + s.exact : null
        ]),
        CL.el("p", { "class": "cl-tip__label", text: s.label }),
        s.note ? CL.el("p", { "class": "cl-tip__note", text: s.note }) : null
      ]);
      if (s.img && !imgDone) {
        imgDone = true;
        item.appendChild(CL.el("img", { src: s.img, width: s.w, height: s.h, alt: "Crop of the paper: " + s.label, decoding: "async" }));
      }
      box.appendChild(item);
    });
    return box;
  }
  /* receipts (review MOB-1.A): a mouse hover shows the tip and a click pins it (a second click unpins and hides);
     a tap shows and pins it (a second tap hides); keyboard focus shows it, Enter toggles, Escape closes. Focus that
     comes from a touch or pen press does not show the tip (the click that follows does), so one tap never opens
     and closes it in the same gesture. */
  var rcptHideT = 0, lastDown = { type: "", t: -1e9 };
  d.addEventListener("pointerdown", function (e) { lastDown = { type: e.pointerType || "mouse", t: now() }; }, true);
  function rcptShow(btn, pin) {
    clearTimeout(rcptHideT);
    if (CL.tip.target !== btn) { CL.tip.show(btn, rcptContent(btn)); btn._tipAt = now(); btn._pin = false; }
    if (pin) btn._pin = true;
  }
  function rcptHide(btn, force) {
    clearTimeout(rcptHideT);
    rcptHideT = setTimeout(function () {
      if (CL.tip.target === btn && (force || !btn._pin)) { btn._pin = false; CL.tip.hide(); }
    }, 90);
  }
  function closestRcpt(e) { return e.target && e.target.closest ? e.target.closest("button.rcpt[data-src]") : null; }
  d.addEventListener("pointerover", function (e) { var b = closestRcpt(e); if (b && e.pointerType === "mouse") rcptShow(b); });
  d.addEventListener("pointerout", function (e) { var b = closestRcpt(e); if (b && e.pointerType === "mouse" && !b.contains(e.relatedTarget)) rcptHide(b); });
  d.addEventListener("focusin", function (e) {
    var b = closestRcpt(e);
    if (b && !((lastDown.type === "touch" || lastDown.type === "pen") && now() - lastDown.t < 500)) rcptShow(b);
  });
  d.addEventListener("focusout", function (e) { var b = closestRcpt(e); if (b) rcptHide(b, true); });
  d.addEventListener("click", function (e) {
    var b = closestRcpt(e);
    if (b) {
      e.preventDefault();
      var open = CL.tip.target === b;
      if (!e.detail) { if (open) { b._pin = false; CL.tip.hide(); } else rcptShow(b); return; }
      var before = open && (b._tipAt || 0) < lastDown.t, mouse = lastDown.type === "mouse";
      if (before && (b._pin || !mouse)) { clearTimeout(rcptHideT); b._pin = false; CL.tip.hide(); }
      else rcptShow(b, true);
    }
    else if (tipTarget && tipTarget.matches && tipTarget.matches("button.rcpt") && !(e.target.closest && e.target.closest("#cl-tip"))) CL.tip.hide();
  });
  d.addEventListener("input", function (e) {
    var t = e.target;
    if (t && t.matches && t.matches("input.range") && !t._clRange) paintRange(t);
  });

  function odometer(el) {
    if (el.hasAttribute("data-cl-odo")) return;
    el.setAttribute("data-cl-odo", "");
    CL.once(el, function () {
      if (reduced) return;
      var txt = el.textContent, nd = (txt.match(/\d/g) || []).length, seen = 0, cols = [];
      var vis = CL.el("span", { "class": "cl-odo", "aria-hidden": "true" });
      Array.prototype.forEach.call(txt, function (ch) {
        if (!/\d/.test(ch)) { vis.appendChild(d.createTextNode(ch)); return; }
        var loops = nd - 1 - seen++ === 0 ? 2 : 1, s = "";
        for (var q = 0; q < 30; q++) s += (q % 10) + (q < 29 ? "\n" : "");
        var strip = CL.el("span", { "class": "cl-odo__s", text: s });
        vis.appendChild(CL.el("span", { "class": "cl-odo__c" }, [CL.el("span", { "class": "cl-odo__g", text: ch }), strip]));
        cols.push([strip, loops * 10 + +ch]);
      });
      el.textContent = "";
      el.appendChild(CL.el("span", { "class": "sr-only", text: txt }));
      el.appendChild(vis);
      void vis.offsetWidth;
      cols.forEach(function (c, i) {
        c[0].style.transition = "transform 900ms var(--ease-out) " + i * 45 + "ms";
        c[0].style.transform = "translateY(" + (-c[1] / 30 * 100).toFixed(4) + "%)";
      });
      setTimeout(function () { el.textContent = txt; }, 1000 + cols.length * 45);
    });
  }
  function chapter(h) {
    var word = CL.$(".chapter__word", h);
    if (!word || h.classList.contains("is-split")) return;
    var txt = word.textContent.trim(), box = CL.el("span", { "class": "chapter__letters", "aria-hidden": "true" });
    Array.prototype.forEach.call(txt, function (ch, i) {
      box.appendChild(CL.el("span", { "class": "chapter__l", style: { "--i": String(i) }, text: ch === " " ? " " : ch }));
    });
    box.style.setProperty("--n", String(txt.length));
    word.textContent = "";
    word.appendChild(CL.el("span", { "class": "sr-only", text: txt }));
    word.appendChild(box);
    h.classList.add("is-split");
    if (!hasIO) { h.classList.add("is-in"); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { h.classList.add("is-in"); io.disconnect(); } });
    }, { threshold: .4 });
    io.observe(h);
  }
  CL.autowire = function (root) {
    root = root || d;
    CL.$$(".rv", root).forEach(function (el) {
      if (el.hasAttribute("data-cl-rv")) return;
      el.setAttribute("data-cl-rv", "");
      if (reduced || !hasIO) el.classList.add("is-in");
      else CL.once(el, function () { el.classList.add("is-in"); });
    });
    CL.$$("[data-count]", root).forEach(odometer);
    CL.$$("header.chapter[data-kinetic]", root).forEach(chapter);
    var S = sources();
    CL.$$("button.rcpt[data-src]", root).forEach(function (b) {
      var s = S[(b.getAttribute("data-src") || "").split(/\s+/)[0]];
      if (s && !b.hasAttribute("data-kind")) b.setAttribute("data-kind", s.kind);
      if (!b.hasAttribute("type")) b.setAttribute("type", "button");
    });
    CL.$$("input.range", root).forEach(function (i) { if (!i._clRange) paintRange(i); });
  };
  CL.onReduced(function (r) { if (r) CL.$$(".rv").forEach(function (el) { el.classList.add("is-in"); }); });

  var booted = false;
  function boot() {
    if (booted) return;
    booted = true;
    try { CL.autowire(d); } catch (e) { report("autowire", e); }
    if (w.ResizeObserver) {
      var main = d.getElementById("main");
      if (main) new w.ResizeObserver(layoutSoon).observe(main);
    }
    if (d.fonts && d.fonts.ready) d.fonts.ready.then(CL.layoutChanged);
    w.addEventListener("load", CL.layoutChanged);
    kick();
  }
  if (d.readyState === "complete") setTimeout(boot, 0);
  else { d.addEventListener("DOMContentLoaded", boot); w.addEventListener("load", boot); }
})(window);
