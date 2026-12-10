/* bench.js: #bench, "Cut a key yourself." (ticket T3, DESIGN.md 4.9).
   A real toy network (bench-specimen.json, bench-weights.bin, bench-eval.bin, made by bench-train.py):
   the reader cuts a key from its 36,864 hidden-to-hidden weights and watches it collapse, then puts the key back.
   Every number shown comes from the data files (toy); nothing is interpolated between detents. */
(function () {
  "use strict";
  var CL = window.CL, root = document.getElementById("bench");
  if (!CL || !root) return;

  var NM = 9, H = 64, D = 4096, NW = NM * D, NS = 18, EVN = 600;
  var LAB = ["0", "0.005", "0.01", "0.02", "0.03", "0.05", "0.075", "0.10", "0.15", "0.20"];
  var RULES = ["largest", "random", "smallest"];
  var DATA = "/assets/corelocker/data/";
  var api = {};

  try {
    var $ = function (s) { return CL.$(s, root); };
    var inst = $("#bench-inst"), range = $("#bench-ratio"), insertBtn = $("#bench-insert");
    var tabs = CL.$$('[role="tab"]', root), numbers = $(".bench__numbers");

    if (numbers) numbers.removeAttribute("open");
    range.disabled = true;
    insertBtn.disabled = true;

    /* ---------- panel tabs (phones) ---------- */
    var panels = { out: $("#bench-panel-out"), pred: $("#bench-panel-pred"), rack: $("#bench-panel-rack") };
    function setTab(name, focus) {
      inst.dataset.panel = name;
      tabs.forEach(function (t) {
        var on = t.getAttribute("aria-controls") === "bench-panel-" + name;
        t.setAttribute("aria-selected", on ? "true" : "false");
        t.tabIndex = on ? 0 : -1;
        if (on && focus) t.focus();
      });
    }
    function tabRoles() {
      var ph = CL.mq.phone.matches;
      Object.keys(panels).forEach(function (k) {
        var p = panels[k];
        if (ph) { p.setAttribute("role", "tabpanel"); p.setAttribute("aria-labelledby", "bench-tab-" + k); }
        else { p.removeAttribute("role"); p.removeAttribute("aria-labelledby"); }
      });
    }
    tabs.forEach(function (t, i) {
      t.addEventListener("click", function () { setTab(t.getAttribute("aria-controls").slice(12)); });
      t.addEventListener("keydown", function (e) {
        var k = { ArrowRight: 1, ArrowLeft: -1, Home: "a", End: "z" }[e.key];
        if (!k) return;
        e.preventDefault();
        var j = k === "a" ? 0 : k === "z" ? tabs.length - 1 : (i + k + tabs.length) % tabs.length;
        setTab(tabs[j].getAttribute("aria-controls").slice(12), true);
      });
    });
    tabRoles();

    CL.once(inst, load, { margin: "150% 0px" });
  } catch (err) {
    root.classList.add("is-static");
    CL.report("bench", err);
  }

  /* =============================== the live bench =============================== */
  function load() {
    Promise.all([
      CL.fetchJSON(DATA + "bench-specimen.json"), CL.fetchBin(DATA + "bench-weights.bin"), CL.fetchBin(DATA + "bench-eval.bin")
    ]).then(function (r) {
      try { start(r[0], r[1], r[2]); } catch (e) { root.classList.add("is-static"); CL.report("bench init", e); }
    }, function (e) { root.classList.add("is-static"); CL.report("bench data", e); });
  }

  function start(S, wbuf, ebuf) {
    var M = Math, K = S.k, CLS = S.classes, now = function () { return performance.now(); }, T00 = now();
    var $ = function (s) { return CL.$(s, root); };
    var inst = $("#bench-inst"), top = $("#bench-top"), stage = $("#bench-stage");
    var cvs = CL.$$(".bench__canvas", stage), fly = $(".bench__fly"), thumb = $(".bench__thumb");
    var classesEl = $(".bench__classes"), hud = $('[data-slot="hud"]'), controls = $("#bench-controls");
    var range = $("#bench-ratio"), keySvg = $(".bench__key"), ratioEl = $('[data-slot="ratio"]');
    var insertBtn = $("#bench-insert"), insertTxt = $('[data-slot="insert"]');
    var accEl = $('[data-slot="acc"]'), accNote = $('[data-slot="accnote"]'), keyLine = $('[data-slot="keyline"]');
    var defLine = $('[data-slot="defline"]'), restoreEl = $('[data-slot="restore"]'), collapseEl = $('[data-slot="collapse"]');
    var gauge = $(".bench__gauge"), outSvg = $(".bench__out"), outLabel = $(".bench__o-label");
    var barsEl = $(".bench__bars"), chart = $(".bench__chart"), rackEl = $(".bench__rack"), status = $("#bench-status");
    var drAcc = $('[data-slot="dr-acc"]'), drCls = $('[data-slot="dr-cls"]'), ruleNow = $('[data-slot="rulenow"]'), drawName = $('[data-slot="drawname"]');
    var RULE_SHORT = { largest: "Largest |w|", random: "Random", smallest: "Smallest |w|" };

    /* ---------- decode ---------- */
    var W = CL.f16(wbuf, 0, NW), A = new Float32Array(NW), maxA = 0, g, m, q;
    for (g = 0; g < NW; g++) { A[g] = M.abs(W[g]); if (A[g] > maxA) maxA = A[g]; }
    /* thread alpha is proportional to (|w| / max)^2.2, scaled so the strongest 0.5% are fully opaque: the strong paths
       stand out of the curtain, so the reader sees which ones the key takes */
    /* ghost sockets: 14% (12% in grey was invisible; 30% in magenta turned the whole curtain pink at 0.10) */
    var GA = .14;
    var EXP = 2.2, srt = Float32Array.from(A).sort(), AL = M.pow(maxA / srt[M.floor(NW * .995)], EXP), BA = [];
    for (var bi = 0; bi < 8; bi++) BA.push(.018 + M.pow((bi + .5) / 8, 1.25) * .82);
    function bucket(gg) { return M.min(7, (M.min(1, AL * M.pow(A[gg] / maxA, EXP)) * 8) | 0); }
    /* sort keys pack the float32 bits of |w| (order-preserving for |w| >= 0) above the index, so ties go to the lower index */
    var BITS = new Uint32Array(A.buffer), keys = new Float64Array(D);
    function sorted(desc) {
      var out = [];
      for (m = 0; m < NM; m++) {
        var base = m * D, o = new Int16Array(D);
        for (q = 0; q < D; q++) keys[q] = (desc ? 4294967295 - BITS[base + q] : BITS[base + q]) * 4096 + q;
        keys.sort();
        for (q = 0; q < D; q++) o[q] = keys[q] % 4096;
        out.push(o);
      }
      return out;
    }
    var ORD = { largest: [sorted(true)], smallest: [sorted(false)], random: [] };
    for (var s = 1; s <= 5; s++) {
      var per = [];
      for (m = 0; m < NM; m++) {
        var p = new Array(D);
        for (q = 0; q < D; q++) p[q] = q;
        per.push(Int16Array.from(CL.shuffle(p, CL.rng(s * 1000 + m))));
      }
      ORD.random.push(per);
    }
    function ord(rule, draw) { return rule === "random" ? ORD.random[(draw || 1) - 1] : ORD[rule][0]; }
    function maskOf(rule, draw, d) {
      var mk = new Uint8Array(NW), o = ord(rule, draw);
      for (var mm = 0; mm < NM; mm++) for (var qq = 0; qq < K[d]; qq++) mk[mm * D + o[mm][qq]] = 1;
      return mk;
    }
    /* ?debug: the browser's masks must select exactly the weights whose removal produced the numbers */
    if (CL.debug) {
      var bad = [];
      RULES.forEach(function (rule) {
        (rule === "random" ? [1, 2, 3, 4, 5] : [1]).forEach(function (dr) {
          var o = ord(rule, dr), want = rule === "random" ? S.checksums.random[dr - 1] : S.checksums[rule];
          for (var d = 0; d < 10; d++) {
            var sum = 0;
            for (var mm = 0; mm < NM; mm++) for (var qq = 0; qq < K[d]; qq++) sum += mm * D + o[mm][qq];
            if (sum !== want[d]) bad.push(rule + dr + "@" + LAB[d]);
          }
        });
      });
      if (bad.length) CL.report("bench checksums", new Error("mask mismatch " + bad.join(" ")));
      else if (window.console) window.console.info("[bench] masks match the Python checksums (" + (2 + 5) * 10 + " of 70)");
      var checksumsOK = !bad.length;
    }
    /* the key's teeth: each detent cuts two teeth; tooth depth = mean |w| of the weights it holds */
    var SLOTS = {};
    function slotsFor(rule, draw) {
      var key = rule + (rule === "random" ? draw : "");
      if (SLOTS[key]) return SLOTS[key];
      var o = ord(rule, draw), slot = new Int8Array(NW).fill(-1), depth = new Float32Array(NS), cnt = new Int32Array(NS);
      for (var i = 1; i < 10; i++) {
        var n0 = 0, ks = new Float64Array(NM * (K[i] - K[i - 1])), ids = [];
        for (var mm = 0; mm < NM; mm++) for (var qq = K[i - 1]; qq < K[i]; qq++) { var gq = mm * D + o[mm][qq]; ks[n0++] = (4294967295 - BITS[gq]) * 65536 + gq; }
        ks.sort();
        for (n0 = 0; n0 < ks.length; n0++) ids.push(ks[n0] % 65536);
        var half = M.ceil(ids.length / 2);
        ids.forEach(function (gg, n) { var sl = 2 * (i - 1) + (n < half ? 0 : 1); slot[gg] = sl; depth[sl] += A[gg]; cnt[sl]++; });
      }
      for (var k = 0; k < NS; k++) depth[k] = cnt[k] ? depth[k] / cnt[k] : 0;
      return (SLOTS[key] = { slot: slot, depth: depth, cnt: cnt });
    }
    var REF = slotsFor("largest", 1).depth[0];
    /* eval positions and predictions */
    var EV = {}, dv = new DataView(ebuf), sc = S.pca.scale / 32767, BX = [1e9, -1e9, 1e9, -1e9];
    RULES.forEach(function (rule, ri) {
      EV[rule] = [];
      for (var d = 0; d < 10; d++) {
        var off = (ri * 10 + d) * EVN * 5, pos = new Float32Array(EVN * 2);
        for (var n = 0; n < EVN * 2; n++) pos[n] = dv.getInt16(off + n * 2, true) * sc * (n & 1 ? -1 : 1);
        for (n = 0; n < EVN; n++) {
          BX[0] = M.min(BX[0], pos[2 * n]); BX[1] = M.max(BX[1], pos[2 * n]);
          BX[2] = M.min(BX[2], pos[2 * n + 1]); BX[3] = M.max(BX[3], pos[2 * n + 1]);
        }
        EV[rule].push({ pos: pos, pred: new Uint8Array(ebuf, off + EVN * 4, EVN) });
      }
    });
    var LBL = Uint8Array.from(S.evalLabels);

    /* ---------- colours (tokens) ---------- */
    var cs = getComputedStyle(root);
    function tok(n) { return cs.getPropertyValue(n).trim(); }
    var C = {
      steel: tok("--steel-l"), frost: tok("--frost"), frost3: tok("--frost-3"), key: tok("--key"), keyL: tok("--key-l"),
      signal: tok("--signal"), ash: tok("--ash"), vline: tok("--vline"), vault: tok("--vault"), void: tok("--void")
    };
    var RC = { largest: C.key, random: C.steel, smallest: C.frost3 }, RH = { largest: C.keyL, random: C.steel, smallest: C.frost3 };
    /* the schematic shows loss: its threads go from steel (the specimen's own accuracy, f*) to ash (chance), by
       U = (acc - 10) / (base - 10) of the toy accuracy on screen. Mixed here, so no colour-mix() is needed */
    function rgbOf(c) {
      var h = String(c).replace("#", "");
      if (h.length === 3) h = h.replace(/./g, "$&$&");
      return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16) || 0; });
    }
    var RGB = { steel: rgbOf(C.steel), ash: rgbOf(C.ash), signal: rgbOf(C.signal) };
    function mixRGB(a, b, t) { return "rgb(" + [0, 1, 2].map(function (i) { return M.round(a[i] + (b[i] - a[i]) * t); }).join(",") + ")"; }
    function utilOf(acc) { return M.max(0, M.min(1, (acc - 10) / (S.base - 10))); }
    function tintOf(acc) { return mixRGB(RGB.steel, RGB.ash, 1 - utilOf(acc)); }
    var shownTint = C.steel;   /* the thread colour of the cache on screen */

    /* ---------- state ---------- */
    var st = { rule: "largest", draw: "avg", d: 0, item: 0 };          // the target the reader asked for
    var blade = { rule: "largest", draw: 1 };                            // whose weights sit in the key
    var loc = new Uint8Array(NW);                                        // 0 socket, 1 flying, 2 in the key
    var dest = new Int8Array(NW).fill(-1);                               // key slot of a weight in or flying to the key
    var inSlot = new Float32Array(NS), toothH = new Float64Array(NS);   /* float64: the converged height must equal its target exactly, or the ticker never sleeps */
    var F = { t0: new Float64Array(NW), dur: new Float32Array(NW), x0: new Float32Array(NW), y0: new Float32Array(NW),
      x1: new Float32Array(NW), y1: new Float32Array(NW), cx: new Float32Array(NW), cy: new Float32Array(NW),
      dir: new Int8Array(NW), left: new Uint8Array(NW), from: new Uint8Array(NW), ign: new Float64Array(NW), act: new Uint8Array(NW) };
    var stamp = new Uint32Array(NW), fno = 0;   /* active may hold stale or repeated ids; each frame visits a live one once */
    var active = [], U = [], inU = new Uint8Array(NW), phase = "idle", scan = null, wash = null, pulse = null;
    var exReady = true, pendingCut = null, settleWaiters = [], cacheMask = new Uint8Array(NW), cacheRule = "largest", userAct = false, restored = false;

    /* ---------- geometry ---------- */
    var G = { w: 0, h: 0, port: false, NX: new Float32Array(10 * H), NY: new Float32Array(10 * H), OX: new Float32Array(10),
      OY: new Float32Array(10), th: { x: 0, y: 0, s: 0 }, ox: 0, oy: 0, tw: 0, thh: 0, dpr: 1, slotX: new Float32Array(NS), slotY: 0,
      bladeW: 0, x0: 0, dock: false, ctr: [0, 0] };
    function layout() {
      var tr = top.getBoundingClientRect(), sr = stage.getBoundingClientRect();
      G.w = sr.width; G.h = sr.height; G.ox = sr.left - tr.left; G.oy = sr.top - tr.top; G.tw = tr.width; G.thh = tr.height;
      G.port = G.h > G.w * 1.05;
      var w = G.w, h = G.h, j, c;
      if (!G.port) {
        var T = M.min(h * .3, w * .13), lab = M.min(104, w * .17);
        G.th = { x: M.max(12, w * .025), y: h / 2 - T / 2, s: T };
        var cx0 = G.th.x + T + w * .085, cx1 = w - lab - w * .07;
        for (c = 0; c < 10; c++) for (j = 0; j < H; j++) {
          G.NX[c * H + j] = cx0 + (cx1 - cx0) * c / 9;
          G.NY[c * H + j] = h * .07 + h * .86 * j / 63;
        }
        for (c = 0; c < 10; c++) { G.OX[c] = w - lab - 4; G.OY[c] = h * .17 + h * .66 * c / 9; }
      } else {
        /* portrait: the thumbnail sits top right, clear of the HUD at top left; the class names get room to stand */
        var T2 = M.min(w * .2, h * .13), labH = M.min(92, h * .28);
        G.th = { x: w - T2 - 12, y: 12, s: T2 };
        var ry0 = G.th.y + T2 + h * .07, ry1 = h - labH - h * .07;
        for (c = 0; c < 10; c++) for (j = 0; j < H; j++) {
          G.NY[c * H + j] = ry0 + (ry1 - ry0) * c / 9;
          G.NX[c * H + j] = w * .05 + w * .9 * j / 63;
        }
        for (c = 0; c < 10; c++) { G.OY[c] = h - labH; G.OX[c] = w * .1 + w * .8 * c / 9; }
      }
      /* DOM overlays in the stage: the input thumbnail, the class labels, the never-extracted tags */
      thumb.style.cssText = "left:" + G.th.x + "px;top:" + G.th.y + "px;width:" + G.th.s + "px;height:" + G.th.s + "px";
      var tagIn = CL.$(".bench__tag--in", stage), tagOut = CL.$(".bench__tag--out", stage);
      if (!G.port) {
        tagIn.style.cssText = "left:" + (G.th.x) + "px;top:" + M.max(6, G.th.y - 26) + "px";
        tagOut.style.cssText = "left:" + (G.NX[9 * H] + 6) + "px;top:" + (h * .17 - 34) + "px";
      } else {
        tagIn.style.cssText = "right:" + (w - G.th.x + 8) + "px;top:" + (G.th.y + G.th.s - 11) + "px";
        tagOut.style.cssText = "left:" + (w * .05) + "px;top:" + (G.NY[9 * H] + 8) + "px";
      }
      classesEl.textContent = "";
      for (c = 0; c < 10; c++) {
        classesEl.appendChild(CL.el("span", { "class": "bench__cls", "data-c": c, text: CLS[c],
          style: G.port ? { left: G.OX[c] + "px", top: (G.OY[c] + 10) + "px" } : { left: (G.OX[c] + 9) + "px", top: G.OY[c] + "px" } }));
      }
      classesEl.classList.toggle("is-port", G.port);
      inst.classList.toggle("is-port", G.port);
      if (rackBtns && rackBtns.length) markPred(!pulse);
      /* the key blank and the flight targets */
      G.dock = CL.mq.phone.matches;
      drawBlank();
      var br = keySvg.getBoundingClientRect();
      for (var k = 0; k < NS; k++) G.slotX[k] = br.left - tr.left + slotMid(k) * KB.s;
      G.slotY = br.top - tr.top + 34 * KB.s;
      G.ctr = [G.ox + G.w / 2, G.oy + G.h + 40];
      var f = CL.fitCanvas(fly, { cap: CL.quality === "low" ? 1.5 : 2 });
      G.dpr = f.dpr;
    }

    /* ---------- the key blank (SVG): bow, shank, 18 tooth slots, uncut stock, cutter ----------
       The bow, collar, groove and bevelled point follow CL.keyGeom (review DESK-2 and X-1): an open ring (inner radius
       .55 of the outer), a collar standing 3 units proud of the blade, a groove along the blade and a symmetric point. */
    /* KB.s: px per drawing unit. The blank is 58 units tall; on phones the svg is 44 px tall, so the viewBox is widened
       to keep one uniform scale and every x in drawing units lines up with the range's thumb (11 px half-thumb) */
    var KB = { x0: 0, x1: 0, w: 0, s: 1, teeth: null, stock: null, cut: null };
    function detX(i) { return KB.x0 + 11 / KB.s + (KB.x1 - KB.x0 - 22 / KB.s) * i / 9; }
    function slotMid(k) { return (detX(k / 2) + detX((k + 1) / 2)) / 2; }
    function drawBlank() {
      var rr = range.getBoundingClientRect(), br = keySvg.getBoundingClientRect(), bw = br.width || 300, sc = (br.height || 58) / 58;
      KB.s = sc; KB.w = bw / sc; KB.x0 = (rr.left - br.left) / sc; KB.x1 = KB.x0 + rr.width / sc;
      keySvg.setAttribute("viewBox", "0 0 " + KB.w.toFixed(1) + " 58");
      keySvg.textContent = "";
      var bowR = 15, bowI = 8.25, bx = KB.x0 - bowR - 2, cx = bx + bowR;
      function ring(r) { return "M" + (bx - r) + " 22a" + r + " " + r + " 0 1 0 " + 2 * r + " 0a" + r + " " + r + " 0 1 0 " + -2 * r + " 0Z"; }
      CL.svg("path", { "class": "bench__k-bow", d: ring(bowR) + ring(bowI) + "M" + (cx + 1.5) + " 13H" + (cx + 4.5) + "Q" + (cx + 6) + " 13 " + (cx + 6) + " 14.5V29.5Q" + (cx + 6) + " 31 " + (cx + 4.5) + " 31H" + (cx + 1.5) + "Q" + cx + " 31 " + cx + " 29.5V14.5Q" + cx + " 13 " + (cx + 1.5) + " 13Z", "fill-rule": "evenodd" }, keySvg);
      CL.svg("path", { "class": "bench__k-shank", d: "M" + (cx + 5) + " 16H" + (KB.x1 - 6) + "l6 6l-6 6H" + (cx + 5) + "Z" + "M" + (cx + 10) + " 21.1H" + (KB.x1 - 12) + "V22.9H" + (cx + 10) + "Z", "fill-rule": "evenodd" }, keySvg);
      KB.stock = CL.svg("path", { "class": "bench__k-stock" }, keySvg);
      KB.teeth = CL.svg("path", { "class": "bench__k-teeth" }, keySvg);
      KB.cut = CL.svg("path", { "class": "bench__k-cutter", d: "M0 6V54" }, keySvg);
      var marks = "";
      for (var i = 0; i < 10; i++) marks += "M" + detX(i).toFixed(1) + " 50v4";
      CL.svg("path", { "class": "bench__k-marks", d: marks }, keySvg);
      CL.$$("span", CL.$(".bench__detents", root)).forEach(function (sp, i) { sp.style.left = (detX(i) - KB.x0) * KB.s + "px"; });
      paintBlade(true);
    }
    var cutAt = 0;
    function paintBlade(force) {
      if (inst.dataset.blade !== blade.rule) inst.dataset.blade = blade.rule;
      var x = detX(+range.value), changed = force || x !== cutAt;
      cutAt = x;
      var sl = slotsFor(blade.rule, blade.draw), d = "", k;
      for (k = 0; k < NS; k++) {
        var want = sl.cnt[k] ? sl.depth[k] / REF * inSlot[k] / sl.cnt[k] : 0;
        var nh = CL.reduced ? want : toothH[k] + (want - toothH[k]) * .35;
        if (M.abs(nh - want) < .002) nh = want;
        if (nh !== toothH[k]) { toothH[k] = nh; changed = true; }
      }
      if (!changed) return false;
      for (k = 0; k < NS; k++) {
        if (toothH[k] <= .001) continue;
        var a = detX(k / 2) + 1.2, b = detX((k + 1) / 2) - 1.2, hgt = 3.5 + 22 * M.pow(M.min(1, toothH[k]), 1.6), ins = M.min(2.5, (b - a) * .25);
        d += "M" + a.toFixed(1) + " 27.5H" + b.toFixed(1) + "L" + (b - ins).toFixed(1) + " " + (28 + hgt).toFixed(1) + "H" + (a + ins).toFixed(1) + "Z";
      }
      KB.teeth.setAttribute("d", d);
      KB.stock.setAttribute("d", "M" + x.toFixed(1) + " 27.5H" + (KB.x1 - 6).toFixed(1) + "V48H" + x.toFixed(1) + "Z");
      KB.cut.setAttribute("transform", "translate(" + x.toFixed(1) + " 0)");
      return true;
    }

    /* ---------- the edge cache (two stacked canvases, built in idle chunks, swapped with a crossfade) ---------- */
    var front = cvs[0], back = cvs[1], buildTok = 0;
    var idle = window.requestIdleCallback ? function (f) { return window.requestIdleCallback(f, { timeout: 120 }); } : function (f) { return setTimeout(f, 16); };
    function nodeXY(col, j) { return [G.NX[col * H + j], G.NY[col * H + j]]; }
    function build(mask, rule, done, col) {
      col = col || shownTint;
      var tok = ++buildTok, cv = back, f = CL.fitCanvas(cv, { cap: 2 }), ctx = cv.getContext("2d");
      ctx.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
      ctx.clearRect(0, 0, G.w, G.h);
      ctx.lineCap = "round";
      var tasks = [function () {
        /* an opaque ground (the stage's own gradient), so a new cache can fade in over the old one */
        var bg = ctx.createRadialGradient(G.w / 2, G.h * .45, 0, G.w / 2, G.h * .45, M.max(G.w, G.h) * .72);
        bg.addColorStop(0, C.vault); bg.addColorStop(1, C.void);
        ctx.globalAlpha = 1; ctx.fillStyle = bg; ctx.fillRect(0, 0, G.w, G.h);
        /* the input and output weights: never extracted, drawn dim (a sample of the strongest) */
        ctx.strokeStyle = C.steel; ctx.lineWidth = .5; ctx.globalAlpha = .1;
        ctx.beginPath();
        var px = G.th.s / 28;
        S.io.inTop.forEach(function (pix, j) {
          var b = nodeXY(0, j);
          pix.forEach(function (pp) { ctx.moveTo(G.th.x + (pp % 28 + .5) * px, G.th.y + (M.floor(pp / 28) + .5) * px); ctx.lineTo(b[0], b[1]); });
        });
        ctx.stroke();
        S.io.outTop.forEach(function (e) {
          var a = nodeXY(9, e[0]);
          ctx.globalAlpha = .06 + .3 * e[2];
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(G.OX[e[1]], G.OY[e[1]]); ctx.stroke();
        });
      }];
      for (var mm = 0; mm < NM; mm++) tasks.push((function (mm) {
        return function () {
          var paths = [], i, j, gg, ghost = new Path2D();
          for (i = 0; i < 8; i++) paths.push(new Path2D());
          for (i = 0; i < H; i++) for (j = 0; j < H; j++) {
            gg = mm * D + i * H + j;
            var ax = G.NX[mm * H + j], ay = G.NY[mm * H + j], bx = G.NX[(mm + 1) * H + i], by = G.NY[(mm + 1) * H + i];
            if (mask[gg]) { ghost.moveTo(ax, ay); ghost.lineTo(bx, by); continue; }
            var bk = bucket(gg);
            paths[bk].moveTo(ax, ay); paths[bk].lineTo(bx, by);
          }
          ctx.strokeStyle = col; ctx.lineWidth = .55; ctx.setLineDash([]);
          for (i = 0; i < 8; i++) { ctx.globalAlpha = BA[i]; ctx.stroke(paths[i]); }
          /* ghost sockets: where the key's weights were (the rule's colour: magenta for CoreLocker's largest |w|) */
          ctx.strokeStyle = RC[rule]; ctx.globalAlpha = GA; ctx.setLineDash([3, 2]); ctx.lineWidth = .5;
          ctx.stroke(ghost);
          ctx.setLineDash([]);
        };
      })(mm));
      tasks.push(function () {
        ctx.globalAlpha = 1; ctx.fillStyle = C.frost3;
        ctx.beginPath();
        for (var n = 0; n < 10 * H; n++) { ctx.moveTo(G.NX[n] + 1.1, G.NY[n]); ctx.arc(G.NX[n], G.NY[n], 1.1, 0, 6.2832); }
        ctx.fill();
        ctx.fillStyle = C.frost;
        ctx.beginPath();
        for (var c = 0; c < 10; c++) { ctx.moveTo(G.OX[c] + 2.6, G.OY[c]); ctx.arc(G.OX[c], G.OY[c], 2.6, 0, 6.2832); }
        ctx.fill();
      });
      function step() {
        if (tok !== buildTok) return;
        var t0 = now();
        while (tasks.length && now() - t0 < 10) tasks.shift()();
        if (tasks.length) { idle(step); return; }
        /* swap: the freshly built canvas fades in over the old one */
        back = front; front = cv;
        front.classList.add("is-front"); back.classList.remove("is-front");
        cacheMask = mask; cacheRule = rule; shownTint = col;
        if (done) done();
      }
      idle(step);
    }

    /* ---------- the overlay: igniting and landed threads, flights, scan, wash, pulse ---------- */
    var fctx = fly.getContext("2d"), FT = [];
    var ticker = CL.ticker.add(CL.debug ? function () { var a = now(); frame(); FT.push(now() - a); if (FT.length > 600) FT.shift(); } : frame,
      { el: inst, autostart: false, name: "bench", margin: "200px 0px" });
    function wake() { ticker.start(); }
    function bez(t, a, c, b) { var u = 1 - t; return u * u * a + 2 * u * t * c + t * t * b; }
    function frame() {
      var t = now(), i, gg, ox = G.ox, oy = G.oy;
      fctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
      fctx.clearRect(0, 0, G.tw, G.thh);
      /* advance flights */
      var still = [], arrived = false;
      fno++;
      for (i = 0; i < active.length; i++) {
        gg = active[i];
        if (!F.act[gg] || stamp[gg] === fno) continue;
        stamp[gg] = fno;
        var u = (t - F.t0[gg]) / F.dur[gg];
        if (u > 0 && !F.left[gg]) {
          F.left[gg] = 1; loc[gg] = 1;
          if (F.from[gg]) { F.from[gg] = 0; inSlot[dest[gg]] = M.max(0, inSlot[dest[gg]] - 1); }
        }
        if (u >= 1) {
          if (F.dir[gg] > 0) { loc[gg] = 2; inSlot[dest[gg]] += 1; }
          else { loc[gg] = 0; dest[gg] = -1; }
          F.dir[gg] = 0; F.left[gg] = 0; F.act[gg] = 0; arrived = true;
        } else still.push(gg);
      }
      active = still;
      /* threads still in their sockets that the cache does not draw (the union set during a transition) */
      var hi = [], fl = [], nb = [], any = false;
      for (i = 0; i < 8; i++) { nb.push(new Path2D()); hi.push(new Path2D()); fl.push(new Path2D()); }
      for (i = 0; i < U.length; i++) {
        gg = U[i];
        if (loc[gg] !== 0) continue;
        var lit = F.ign[gg] && t >= F.ign[gg] && F.dir[gg] > 0;
        if (!lit && !exReady) continue;     /* until the cache without these threads is in, the cache still draws them */
        var mm = gg >> 12, r = gg & 4095, ii = r >> 6, jj = r & 63;
        var ax = G.NX[mm * H + jj] + ox, ay = G.NY[mm * H + jj] + oy, bx = G.NX[(mm + 1) * H + ii] + ox, by = G.NY[(mm + 1) * H + ii] + oy;
        var bk2 = bucket(gg), pth = lit ? (t - F.ign[gg] < 180 ? fl[bk2] : hi[bk2]) : nb[bk2];
        pth.moveTo(ax, ay); pth.lineTo(bx, by); any = true;
      }
      if (any) {
        fctx.lineWidth = .55; fctx.strokeStyle = shownTint;
        for (i = 0; i < 8; i++) { fctx.globalAlpha = BA[i]; fctx.stroke(nb[i]); }
        /* the selected threads: 0.6 x their own alpha, 1 px, in the rule's colour (a 180 ms flash at full alpha first) */
        fctx.lineWidth = 1;
        fctx.strokeStyle = RC[blade.rule];
        for (i = 0; i < 8; i++) { fctx.globalAlpha = .6 * BA[i]; fctx.stroke(hi[i]); }
        fctx.strokeStyle = RH[blade.rule];
        for (i = 0; i < 8; i++) { fctx.globalAlpha = BA[i]; fctx.stroke(fl[i]); }
        fctx.globalAlpha = 1;
      }
      /* the scan line across the nine weight matrices */
      if (scan) {
        var k = (t - scan.t0) / scan.dur;
        if (k >= 0 && k <= 1) {
          fctx.globalAlpha = .9 * M.sin(M.PI * k);
          fctx.fillStyle = C.frost;
          if (!G.port) { var sx = ox + G.NX[0] + (G.NX[9 * H] - G.NX[0]) * k; fctx.fillRect(sx - .75, oy + G.h * .04, 1.5, G.h * .92); }
          else { var sy = oy + G.NY[0] + (G.NY[9 * H] - G.NY[0]) * k; fctx.fillRect(ox + G.w * .03, sy - .75, G.w * .94, 1.5); }
        } else if (k > 1) scan = null;
      }
      /* the green wash of an authorized restoration */
      if (wash) {
        var kw = (t - wash.t0) / wash.dur;
        if (kw <= 1) {
          var wx = ox - G.w * .3 + G.w * 1.6 * kw, grd;
          if (!G.port) grd = fctx.createLinearGradient(wx - G.w * .3, 0, wx, 0);
          else grd = fctx.createLinearGradient(0, oy - G.h * .3 + G.h * 1.6 * kw - G.h * .3, 0, oy - G.h * .3 + G.h * 1.6 * kw);
          grd.addColorStop(0, "rgba(61,220,151,0)"); grd.addColorStop(.85, "rgba(61,220,151,.16)"); grd.addColorStop(1, "rgba(61,220,151,0)");
          fctx.globalAlpha = 1; fctx.fillStyle = grd; fctx.fillRect(ox, oy, G.w, G.h);
        } else wash = null;
      }
      /* the rack pulse (illustrative brightness; the prediction itself comes from the data) */
      if (pulse) {
        var kp = (t - pulse.t0) / 900;
        if (kp <= 1) {
          var col = kp * 10.5 - .5, cc = M.max(0, M.min(9, M.round(col)));
          fctx.fillStyle = C.frost; fctx.globalAlpha = .55 * (1 - M.abs(col - cc) * 1.6);
          fctx.beginPath();
          for (var jn = 0; jn < H; jn++) { var nx = G.NX[cc * H + jn] + ox, ny = G.NY[cc * H + jn] + oy; fctx.moveTo(nx + 2.2, ny); fctx.arc(nx, ny, 2.2, 0, 6.2832); }
          fctx.fill();
        } else { pulse = null; markPred(true); }
      }
      /* flights: a lift, an arc, a seat; drawn as small sparks */
      if (active.length) {
        var sp = new Path2D(), sp2 = new Path2D(), nsp = 0;
        for (i = 0; i < active.length; i++) {
          gg = active[i];
          var uu = (t - F.t0[gg]) / F.dur[gg];
          if (uu <= 0) continue;
          var e = CL.ease.inOut(uu), x = bez(e, F.x0[gg], F.cx[gg], F.x1[gg]), y = bez(e, F.y0[gg], F.cy[gg], F.y1[gg]);
          var sz = F.dir[gg] > 0 ? 2.4 - uu * .8 : 1.6 + uu * .6;
          (uu < .12 && F.dir[gg] > 0 ? sp2 : sp).rect(x - sz / 2, y - sz / 2, sz, sz); nsp++;
        }
        if (nsp) {
          fctx.globalAlpha = 1; fctx.fillStyle = RC[blade.rule]; fctx.fill(sp);
          fctx.fillStyle = RH[blade.rule]; fctx.fill(sp2);
        }
      }
      fctx.globalAlpha = 1;
      var bladeMoving = paintBlade(false);
      if (!active.length && !scan && !wash && !pulse && phase !== "idle" && phase !== "settling") settle();
      if (!active.length && !scan && !wash && !pulse && !bladeMoving && (phase === "idle")) {
        fctx.clearRect(0, 0, G.tw, G.thh);
        ticker.stop();
      }
      if (arrived) { /* nothing else: the readouts already show the target */ }
    }

    /* ---------- transitions ---------- */
    function setU(list) {
      for (var i = 0; i < U.length; i++) inU[U[i]] = 0;
      U = [];
      list.forEach(function (gg) { if (!inU[gg]) { inU[gg] = 1; U.push(gg); } });
    }
    function launch(gg, dir, t0, dur) {
      var mm = gg >> 12, r = gg & 4095, ii = r >> 6, jj = r & 63;
      var sx = (G.NX[mm * H + jj] + G.NX[(mm + 1) * H + ii]) / 2 + G.ox, sy = (G.NY[mm * H + jj] + G.NY[(mm + 1) * H + ii]) / 2 + G.oy;
      var tx = G.dock ? G.ctr[0] : G.slotX[dest[gg]] + (((gg * 2654435761) >>> 0) % 7 - 3) * .5, ty = G.dock ? G.ctr[1] : G.slotY;
      var x0, y0;
      if (F.left[gg]) {
        /* already in the air: retarget from where it is now */
        var uu = M.min(1, (now() - F.t0[gg]) / F.dur[gg]), e = CL.ease.inOut(uu);
        x0 = bez(e, F.x0[gg], F.cx[gg], F.x1[gg]); y0 = bez(e, F.y0[gg], F.cy[gg], F.y1[gg]);
        t0 = now(); dur = M.min(dur, 520);
      } else if (dir > 0) { x0 = sx; y0 = sy; } else { x0 = tx; y0 = ty; F.from[gg] = loc[gg] === 2 ? 1 : 0; }
      var x1 = dir > 0 ? tx : sx, y1 = dir > 0 ? ty : sy;
      F.x0[gg] = x0; F.y0[gg] = y0; F.x1[gg] = x1; F.y1[gg] = y1;
      F.cx[gg] = (x0 + x1) / 2 + (dir > 0 ? -1 : 1) * M.abs(y1 - y0) * .15;
      F.cy[gg] = M.min(y0, y1) - 30 - M.abs(x1 - x0) * .12;
      F.t0[gg] = t0; F.dur[gg] = dur; F.dir[gg] = dir;
      if (!F.act[gg]) { F.act[gg] = 1; active.push(gg); }
    }
    function cancelScheduled(gg) {
      if (F.dir[gg] && !F.left[gg]) { F.dir[gg] = 0; F.ign[gg] = 0; F.from[gg] = 0; F.act[gg] = 0; }
    }
    /* at the start of a transition the cache stops drawing every weight that may move; the overlay draws them */
    function exclude() {
      var ex = new Uint8Array(cacheMask);
      for (var i = 0; i < U.length; i++) ex[U[i]] = 1;
      phaseBuild(ex);
    }
    function phaseBuild(ex) { exReady = false; build(ex, blade.rule, function () { exReady = true; }); }
    function plan() {
      var t = now(), T = maskOf(blade.rule, blade.draw, st.d), sl = slotsFor(blade.rule, blade.draw), gg, cut = [], ret = [];
      for (gg = 0; gg < NW; gg++) {
        var goingIn = (loc[gg] === 2 && F.dir[gg] >= 0) || F.dir[gg] > 0;
        if (T[gg] && !goingIn) cut.push(gg);
        else if (!T[gg] && goingIn) ret.push(gg);
      }
      setU(U.concat(cut, ret));
      if (cut.length) {
        cut.sort(function (a, b) { return A[b] - A[a]; });
        var R = cut.length, sdur = 450;
        scan = { t0: t, dur: sdur };
        cut.forEach(function (gg2, r) {
          if (loc[gg2] === 2 && !F.left[gg2]) { cancelScheduled(gg2); return; }   /* was about to leave the key: it stays */
          cancelScheduled(gg2);
          dest[gg2] = sl.slot[gg2];
          var ign = t + sdur * ((gg2 >> 12) + .5) / NM;
          if (!F.left[gg2]) F.ign[gg2] = ign;
          launch(gg2, 1, ign + 180 + 420 * M.pow(r / R, .6), 880);
        });
      }
      if (ret.length) {
        ret.sort(function (a, b) { return A[a] - A[b]; });
        var R2 = ret.length;
        ret.forEach(function (gg2, o) {
          if (!F.left[gg2] && F.dir[gg2] > 0) { cancelScheduled(gg2); loc[gg2] = 0; dest[gg2] = -1; return; }
          F.ign[gg2] = 0;
          launch(gg2, -1, t + 450 * M.pow(o / R2, .6), 700);
        });
      }
      phase = cut.length ? "cutting" : ret.length ? "returning" : phase;
      if (cut.length || ret.length) exclude();
      wake();
    }
    function returnAll(span, dur, kind) {
      var t = now(), list = [];
      for (var gg = 0; gg < NW; gg++) if (loc[gg] === 2 || F.dir[gg] > 0) list.push(gg);
      setU(U.concat(list));
      list.sort(function (a, b) { return A[a] - A[b]; });
      var R = list.length;
      list.forEach(function (gg2, o) {
        if (!F.left[gg2] && F.dir[gg2] > 0) { cancelScheduled(gg2); loc[gg2] = 0; dest[gg2] = -1; return; }
        F.ign[gg2] = 0;
        launch(gg2, -1, t + span * M.pow(o / M.max(1, R), .6), dur);
      });
      scan = null;
      phase = kind;
      exclude();
      wake();
      return R;
    }
    function settle() {
      if (pendingCut) {
        var pc = pendingCut; pendingCut = null;
        blade.rule = pc.rule; blade.draw = pc.draw;
        inSlot.fill(0); toothH.fill(0);
        plan();
        setHud();
        return;
      }
      phase = "settling";
      var T = maskOf(blade.rule, blade.draw, st.d), rule = blade.rule;
      build(T, rule, function () {
        setU([]);
        F.ign.fill(0);
        phase = "idle";
        setHud();
        settled();
        wake();
      }, tintOf(accOf(st.rule, st.draw, st.d)));
    }
    function settled() {
      var w = settleWaiters; settleWaiters = [];
      w.forEach(function (f) { f(); });
      var msg = say();
      status.textContent = msg;
      if (userAct) CL.announce(msg);
      userAct = false;
    }
    function whenSettled() { return new Promise(function (res) { if (phase === "idle") res(); else settleWaiters.push(res); }); }

    /* the instant path (reduced motion, resize): put every weight where the target says */
    function snap() {
      var T = maskOf(blade.rule, blade.draw, st.d), sl = slotsFor(blade.rule, blade.draw);
      active = []; scan = null; wash = null; pulse = null; pendingCut = null;
      inSlot.fill(0); F.act.fill(0);
      for (var gg = 0; gg < NW; gg++) {
        F.dir[gg] = 0; F.left[gg] = 0; F.ign[gg] = 0;
        if (T[gg]) { loc[gg] = 2; dest[gg] = sl.slot[gg]; inSlot[dest[gg]]++; } else { loc[gg] = 0; dest[gg] = -1; }
      }
      toothH.fill(0);
      for (var k = 0; k < NS; k++) toothH[k] = sl.cnt[k] ? sl.depth[k] / REF * inSlot[k] / sl.cnt[k] : 0;
      paintBlade(true);
      setU([]);
      phase = "settling";
      build(T, blade.rule, function () { phase = "idle"; setHud(); settled(); }, tintOf(accOf(st.rule, st.draw, st.d)));
    }

    /* ---------- what the reader asks for ---------- */
    function drawOf() { return st.rule === "random" ? (st.draw === "avg" ? 1 : +st.draw) : 1; }
    function go(opts) {
      opts = opts || {};
      var nd = drawOf(), switching = blade.rule !== st.rule || blade.draw !== nd;
      if (st.d > 0 && restored) { restored = false; restoreEl.hidden = true; insertTxt.textContent = "Insert key"; }
      readouts();
      if (CL.reduced || opts.instant) { blade.rule = st.rule; blade.draw = nd; snap(); return; }
      var inKey = 0;
      for (var gg = 0; gg < NW; gg++) if (loc[gg] === 2 || F.dir[gg] > 0) { inKey = 1; break; }
      if (switching && inKey) {
        pendingCut = { rule: st.rule, draw: nd };
        returnAll(120, 300, "returning");
      } else {
        if (switching) { blade.rule = st.rule; blade.draw = nd; inSlot.fill(0); toothH.fill(0); }
        plan();
      }
      setHud();
    }
    function insertKey() {
      if (st.d === 0) return;
      var keyD = st.d;
      userAct = true;
      st.d = 0;
      range.value = 0;
      rangeApi.set(0, true);
      restored = true;
      readouts();
      /* the restoration check, computed live: zero the key's entries, write the key's values back, count differences */
      var T = maskOf(blade.rule, blade.draw, keyD), copy = new Float32Array(W), keyVals = [], gg;
      for (gg = 0; gg < NW; gg++) if (T[gg]) { keyVals.push(copy[gg]); copy[gg] = 0; }
      var kv = 0;
      for (gg = 0; gg < NW; gg++) if (T[gg]) copy[gg] = keyVals[kv++];
      var diff = 0;
      for (gg = 0; gg < NW; gg++) if (copy[gg] !== W[gg]) diff++;
      api.lastDiff = diff;
      restoreEl.textContent = fmtAcc(S.base) + "% · " + diff + " of 36,864 weights differ from the original";
      restoreEl.hidden = false;
      insertTxt.textContent = "Key inserted";
      insertBtn.disabled = true;
      if (CL.reduced) { snap(); return; }
      returnAll(600, 760, "unlocking");
      wash = { t0: now(), dur: 1400 };
      setHud("UNLOCKING");
      wake();
    }

    /* ---------- readouts ---------- */
    function fmtAcc(v) { return (+v).toFixed(2); }
    function accOf(rule, draw, d) {
      if (rule === "random") return draw === "avg" ? S.acc.randomMean[d] : S.acc.random[+draw - 1][d];
      return S.acc[rule][d];
    }
    var lastAcc = null;
    function setAcc(v) {
      var txt = fmtAcc(v);
      if (txt === lastAcc) return;
      lastAcc = txt;
      if (!accEl.isConnected) { accEl.textContent = txt; return; }
      /* a sequential swap between two true values (the old one leaves, then the new one arrives), never a tick
         through invented ones and never both at once; reduced motion: a plain fade of 200 ms in all (bench.css) */
      CL.$$(".bench__accghost", accEl.parentNode).forEach(function (o) { o.parentNode.removeChild(o); });
      var ghost = accEl.cloneNode(true);
      ghost.classList.remove("is-in");
      ghost.classList.add("bench__accghost"); ghost.removeAttribute("data-slot"); ghost.setAttribute("aria-hidden", "true");
      accEl.parentNode.insertBefore(ghost, accEl);
      accEl.textContent = txt;
      accEl.classList.remove("is-in"); void accEl.offsetWidth; accEl.classList.add("is-in");
      setTimeout(function () { if (ghost.parentNode) ghost.parentNode.removeChild(ghost); }, 200);
    }
    function preds() { return EV[st.rule][st.d].pred; }
    function collapsed() {
      var p = preds(), c0 = p[0];
      for (var n = 1; n < EVN; n++) if (p[n] !== c0) return -1;
      return c0;
    }
    function say() {
      var n = NM * K[st.d], acc = fmtAcc(accOf(st.rule, st.draw, st.d)), c = collapsed();
      var t = LAB[st.d] + " extracted, " + CL.fmt.num(n) + " weights. Accuracy " + acc + " percent.";
      if (st.d > 0 && c >= 0) t += " Every input now gets the same answer: " + CLS[c] + ".";
      return t;
    }
    function setHud(force) {
      var s = force || (phase === "cutting" ? "CUTTING · " + LAB[st.d] : phase === "returning" ? "RETURNING" : phase === "unlocking" ? "UNLOCKING" :
        st.d === 0 ? "IDLE · f*" : "LOCKED · " + LAB[st.d]);
      hud.textContent = s;
      inst.dataset.state = s.split(" ")[0].toLowerCase();
    }
    function readouts() {
      var d = st.d, rule = st.rule, acc = accOf(rule, st.draw, d), n = NM * K[d];
      inst.dataset.rule = rule;
      setAcc(acc);
      accNote.textContent = rule === "random" ? (st.draw === "avg" ? "· mean of five draws" : "· draw " + st.draw) : "";
      ratioEl.textContent = LAB[d];
      CL.$$("span", CL.$(".bench__detents", root)).forEach(function (e, i) { e.classList.toggle("is-on", i === d); });
      keyLine.textContent = CL.fmt.num(n) + " of the 36,864 weights between hidden layers removed";
      /* Definition 1 needs 1 <= D^alpha <= D: at ratio 0 nothing is taken, so there is no D^alpha to show */
      if (defLine) defLine.innerHTML = d === 0 ? "<i>D</i> = 4,096 per matrix · nothing taken" :
        "<i>D</i> = 4,096 per matrix · <i>D</i><sup>α</sup> = " + CL.fmt.num(4096 - K[d] + 1) + " · " + CL.fmt.num(K[d]) + " taken from each of 9 matrices";
      var c = collapsed();
      collapseEl.hidden = !(d > 0 && c >= 0);
      if (d > 0 && c >= 0) collapseEl.textContent = "Every input now gets the same answer: " + CLS[c] + ".";
      /* the phone dock's head row: ratio, accuracy and (at collapse) the one class left, all toy values */
      drAcc.textContent = fmtAcc(acc) + "%";
      drCls.hidden = !(d > 0 && c >= 0);
      if (d > 0 && c >= 0) drCls.textContent = "all " + CLS[c];
      ruleNow.textContent = RULE_SHORT[rule];
      drawName.textContent = st.draw === "avg" ? "Average of five" : "Draw " + st.draw;
      /* gauge: the marker is f* green at the specimen's own accuracy and ash at chance */
      gauge.style.setProperty("--bench-acc", (acc / 100).toFixed(4));
      gauge.style.setProperty("--bench-mark", mixRGB(RGB.ash, RGB.signal, utilOf(acc)));
      if (rule === "random" && st.draw === "avg") {
        var all = S.acc.random.map(function (r) { return r[d]; });
        gauge.style.setProperty("--bench-lo", (M.min.apply(null, all) / 100).toFixed(4));
        gauge.style.setProperty("--bench-hi", (M.max.apply(null, all) / 100).toFixed(4));
        gauge.classList.add("has-range");
      } else gauge.classList.remove("has-range");
      insertBtn.disabled = d === 0;
      if (d > 0) insertTxt.textContent = "Insert key";
      CL.$$(".bench__d1", root).forEach(function (e) { e.hidden = !(rule === "random" && st.draw !== "1"); });
      drawOut(); drawBars(); drawChart(); drawRack();
      range.setAttribute("aria-valuetext", LAB[d] + " extracted, " + CL.fmt.num(n) + " weights");
    }

    /* ---------- Outputs panel: 600 points in the fixed PCA plane of the original outputs ---------- */
    var pad = .06, vb = [BX[0] - (BX[1] - BX[0]) * pad, BX[2] - (BX[3] - BX[2]) * pad, (BX[1] - BX[0]) * (1 + 2 * pad), (BX[3] - BX[2]) * (1 + 2 * pad)];
    outSvg.setAttribute("viewBox", vb.map(function (v) { return v.toFixed(2); }).join(" "));
    var oLines = CL.$(".bench__o-lines", outSvg), oEll = CL.$(".bench__o-ell", outSvg), oOk = CL.$(".bench__o-ok", outSvg), oBad = CL.$(".bench__o-bad", outSvg);
    var curPos = new Float32Array(EV.largest[0].pos), outTw = null;
    function paintOut(pos, pred) {
      var base = EV.largest[0].pos, l = "", ok = "", bd = "", n, x, y, sx = 0, sy = 0;
      for (n = 0; n < EVN; n++) {
        x = pos[2 * n]; y = pos[2 * n + 1]; sx += x; sy += y;
        l += "M" + base[2 * n].toFixed(2) + " " + base[2 * n + 1].toFixed(2) + "L" + x.toFixed(2) + " " + y.toFixed(2);
        if (pred[n] === LBL[n]) ok += "M" + x.toFixed(2) + " " + y.toFixed(2) + "h0"; else bd += "M" + x.toFixed(2) + " " + y.toFixed(2) + "h0";
      }
      oLines.setAttribute("d", l); oOk.setAttribute("d", ok); oBad.setAttribute("d", bd);
      /* 2-sigma ellipse of the current positions */
      var mx = sx / EVN, my = sy / EVN, a = 0, b = 0, c = 0;
      for (n = 0; n < EVN; n++) { x = pos[2 * n] - mx; y = pos[2 * n + 1] - my; a += x * x; b += x * y; c += y * y; }
      a /= EVN; b /= EVN; c /= EVN;
      var tr = a + c, det = a * c - b * b, disc = M.sqrt(M.max(0, tr * tr / 4 - det)), l1 = tr / 2 + disc, l2 = M.max(0, tr / 2 - disc);
      var ang = M.abs(b) < 1e-9 ? (a >= c ? 0 : 90) : M.atan2(l1 - a, b) * 180 / M.PI;
      oEll.setAttribute("cx", mx.toFixed(2)); oEll.setAttribute("cy", my.toFixed(2));
      oEll.setAttribute("rx", (2 * M.sqrt(l1)).toFixed(3)); oEll.setAttribute("ry", (2 * M.sqrt(l2)).toFixed(3));
      oEll.setAttribute("transform", "rotate(" + ang.toFixed(2) + " " + mx.toFixed(2) + " " + my.toFixed(2) + ")");
      return [mx, my];
    }
    function drawOut() {
      var tgt = EV[st.rule][st.d], from = new Float32Array(curPos), c = collapsed(), right = 0;
      for (var n0 = 0; n0 < EVN; n0++) if (tgt.pred[n0] === LBL[n0]) right++;
      outSvg.setAttribute("aria-label", "600 test images in output space: " + right + " labelled right, " + (EVN - right) + " wrong." +
        (st.d > 0 && c >= 0 ? " The outputs have collapsed to one point: one answer for every input." : ""));
      outLabel.hidden = true;
      if (outTw) outTw.cancel();
      function fin() {
        var ctr = paintOut(curPos, tgt.pred);
        if (st.d > 0 && c >= 0) {
          var r = outSvg.getBoundingClientRect(), pr = outSvg.parentNode.getBoundingClientRect();
          var s = M.min(r.width / vb[2], r.height / vb[3]), offx = (r.width - vb[2] * s) / 2, offy = (r.height - vb[3] * s) / 2;
          /* the label sits just below the collapsed point, kept inside the panel */
          var lx = r.left - pr.left + offx + (ctr[0] - vb[0]) * s, ly = r.top - pr.top + offy + (ctr[1] - vb[1]) * s;
          outLabel.hidden = false;
          var lw = outLabel.offsetWidth;
          outLabel.style.left = M.max(r.left - pr.left + 8, M.min(r.right - pr.left - lw - 8, lx - lw / 2)) + "px";
          outLabel.style.top = (ly + 14) + "px";
        }
      }
      outTw = CL.tween({ dur: 420, ease: CL.ease.out, onUpdate: function (v) {
        for (var n = 0; n < EVN * 2; n++) curPos[n] = from[n] + (tgt.pos[n] - from[n]) * v;
        paintOut(curPos, tgt.pred);
      }, onDone: fin });
    }

    /* ---------- Predictions panel ---------- */
    var barRows = [];
    CLS.forEach(function (name, c) {
      var row = CL.el("div", { "class": "bench__brow" }, [
        CL.el("span", { "class": "bench__bname", text: name }),
        CL.el("span", { "class": "bench__btrack" }, [CL.el("span", { "class": "bench__bfill" }), CL.el("span", { "class": "bench__btruth" })]),
        CL.el("span", { "class": "bench__bnum", text: "60" })
      ]);
      barsEl.appendChild(row);
      barRows.push(row);
    });
    function drawBars() {
      var p = preds(), cnt = new Array(10).fill(0), parts = [];
      for (var n = 0; n < EVN; n++) cnt[p[n]]++;
      barRows.forEach(function (row, c) {
        row.style.setProperty("--bench-v", (cnt[c] / EVN).toFixed(4));
        row.lastChild.textContent = cnt[c];
        row.classList.toggle("is-all", cnt[c] === EVN);
        parts.push(CLS[c] + " " + cnt[c]);
      });
      barsEl.setAttribute("aria-label", "How many of the 600 images go to each class: " + parts.join(", ") + ".");
    }

    /* ---------- this specimen's own Figure 6 ---------- */
    var CX = function (d) { return 30 + d * 21.8; }, CY = function (v) { return 104 - v * .98; };
    chart.setAttribute("viewBox", "0 0 240 130");
    (function () {
      function line(arr) { return arr.map(function (v, d) { return (d ? "L" : "M") + CX(d).toFixed(1) + " " + CY(v).toFixed(1); }).join(""); }
      CL.$(".bench__c-largest", chart).setAttribute("d", line(S.acc.largest));
      CL.$(".bench__c-random", chart).setAttribute("d", line(S.acc.randomMean));
      CL.$(".bench__c-smallest", chart).setAttribute("d", line(S.acc.smallest));
      CL.$(".bench__c-chance", chart).setAttribute("d", "M" + CX(0) + " " + CY(10) + "H" + CX(9));
      var gr = CL.$(".bench__c-grid", chart), tx = CL.$(".bench__c-text", chart);
      [0, 50, 100].forEach(function (v) {
        CL.svg("path", { d: "M" + CX(0) + " " + CY(v) + "H" + CX(9) }, gr);
        CL.svg("text", { x: 24, y: CY(v) + 3, "text-anchor": "end", text: v + "%" }, tx);
      });
      /* the x axis is ordinal: one step per detent, so every detent is ticked with its ratio (two staggered rows) */
      var tk = "";
      LAB.forEach(function (lab, d) {
        tk += "M" + CX(d).toFixed(1) + " 105v3";
        CL.svg("text", { x: CX(d), y: d % 2 ? 124 : 115, "text-anchor": "middle", text: lab }, tx);
      });
      CL.svg("path", { "class": "bench__c-tick", d: tk }, gr);
      CL.svg("text", { "class": "bench__c-ch", x: CX(0) + 2, y: CY(10) - 4, text: "chance 10%" }, tx);
    })();
    var cursor = CL.$(".bench__c-cursor", chart);
    function drawChart() { cursor.style.transform = "translateX(" + CX(st.d).toFixed(1) + "px)"; }

    /* ---------- the Rack ---------- */
    var rackBtns = [];
    S.rack.ids.forEach(function (id, i) {
      var b = CL.el("button", { "class": "bench__item", type: "button", "aria-pressed": i === 0 ? "true" : "false",
        style: { "--bench-i": String(i) } }, [CL.el("span", { "class": "bench__img", "aria-hidden": "true" }), CL.el("span", { "class": "bench__ilab" })]);
      b.addEventListener("click", function () { pick(i, true); });
      rackEl.appendChild(b);
      rackBtns.push(b);
    });
    function rackPred(i) { return S.rack.pred[st.rule][st.d][i]; }
    function drawRack() {
      rackBtns.forEach(function (b, i) {
        var p = rackPred(i), ok = p === S.rack.labels[i];
        b.lastChild.textContent = CLS[p];
        b.classList.toggle("is-wrong", !ok);
        b.setAttribute("aria-label", "Test image " + (i + 1) + ", a " + CLS[S.rack.labels[i]] + ": predicted " + CLS[p] + (ok ? ", correct" : ", wrong"));
      });
      markPred(!pulse);
    }
    function markPred(show) {
      var p = rackPred(st.item), ok = p === S.rack.labels[st.item];
      CL.$$(".bench__cls", classesEl).forEach(function (e) {
        var on = show && +e.dataset.c === p;
        e.classList.toggle("is-pred", on); e.classList.toggle("is-ok", on && ok); e.classList.toggle("is-bad", on && !ok);
      });
    }
    function pick(i, user) {
      st.item = i;
      rackBtns.forEach(function (b, k) { b.setAttribute("aria-pressed", k === i ? "true" : "false"); });
      thumb.style.setProperty("--bench-i", String(i));
      if (user && !CL.reduced) { pulse = { t0: now() }; markPred(false); wake(); } else markPred(true);
    }

    /* ---------- controls ---------- */
    var ruleSeg = CL.seg(CL.$(".bench__rules", root), function (v) { userAct = true; st.rule = v; go(); });
    var seedSeg = CL.seg(CL.$(".bench__seedrow", root), function (v) { userAct = true; st.draw = v; go(); });
    var DRAWS = ["avg", "1", "2", "3", "4", "5"];
    CL.$$(".bench__stepbtn", root).forEach(function (b) {
      b.addEventListener("click", function () {
        var i = DRAWS.indexOf(String(st.draw)), j = (i + +b.dataset.dir + DRAWS.length) % DRAWS.length;
        seedSeg.set(DRAWS[j]);
      });
    });
    var rangeApi = CL.range(range, function (v) { userAct = true; st.d = v; go(); paintBlade(true); }, {
      valuetext: function (v) { return LAB[v] + " extracted, " + CL.fmt.num(NM * K[v]) + " weights"; }
    });
    range.addEventListener("keydown", function (e) {
      if (e.key !== "PageUp" && e.key !== "PageDown") return;
      e.preventDefault();
      var v = M.max(0, M.min(9, +range.value + (e.key === "PageUp" ? 2 : -2)));
      if (v !== +range.value) rangeApi.set(v);
    });
    insertBtn.addEventListener("click", insertKey);
    range.disabled = false;

    /* phones: the controls become a dock at the bottom while the instrument is in view */
    CL.onVisible(inst, function (v) { inst.classList.toggle("is-docked", v); }, { margin: "-30% 0px -10% 0px" });

    /* ---------- go ---------- */
    gauge.style.setProperty("--bench-base", (S.base / 100).toFixed(4));
    CL.$$('[data-slot="base"]', root).forEach(function (e) { e.textContent = fmtAcc(S.base); });
    layout();
    build(new Uint8Array(NW), "largest", function () { setHud(); });
    readouts();
    pick(0, false);
    CL.onResize(function () {
      if (!G.w) return;
      layout();
      snap();
      drawOut();
    });
    CL.on("layout", function () {
      var r = stage.getBoundingClientRect(), resized = r.width && (M.abs(r.width - G.w) > 1 || M.abs(r.height - G.h) > 1);
      layout();
      if (resized) snap();
    });
    CL.onReduced(function (r) { if (r && phase !== "idle") snap(); });
    inst.classList.add("is-live");

    /* the demo: the blade walks 0 -> 0.02 -> 0.05 -> 0.10 with 900ms holds, then stays locked at 0.10 */
    CL.demo(inst, function (token) {
      var steps = [3, 5, 7];
      (function next() {
        if (token.cancelled || !steps.length) return;
        var d = steps.shift();
        st.d = d; rangeApi.set(d, true); go(); paintBlade(true);
        whenSettled().then(function () { setTimeout(next, 900); });
      })();
    });

    api = {
      go: function (rule, draw, d) { st.rule = rule; st.draw = draw == null ? "avg" : String(draw); st.d = d; ruleSeg.set(rule, true); seedSeg.set(st.draw, true); rangeApi.set(d, true); go(); },
      insert: insertKey, settled: whenSettled, state: function () { return { phase: phase, rule: st.rule, d: st.d, flights: active.length }; },
      snap: function () { snap(); }, initMs: M.round(now() - T00), frames: function () { return FT.slice(); },
      checksumsOK: CL.debug ? checksumsOK : undefined
    };
    CL.sections.bench = api;
  }

  CL.sections = CL.sections || {};
  CL.sections["bench"] = api;
})();
