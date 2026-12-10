/* hero-gl.js: the WebGL2 renderer of #hero (T1). Loaded by hero.js with CL.load.
   Draws the state s that hero.js computes: instanced screen-space edge quads (additive), soft node sprites,
   1,500 signal pulses with short trails, the scan plane, and the selected weights' flight into the key tray. */
(function () {
  "use strict";
  var CL = window.CL;
  if (!CL) return;
  var H = CL.sections.hero = CL.sections.hero || {};
  H.renderers = H.renderers || {};
  var M = Math;

  var HEAD = "#version 300 es\nprecision highp float;\n";
  var COMMON = [
    "uniform mat4 uVP; uniform vec2 uVp; uniform float uDpr; uniform vec3 uCam;",
    "uniform float uThr, uSel, uLift, uAsh, uU, uIO, uIgn, uL, uGain, uDim, uPass, uHover;",
    "uniform vec3 uSteel, uAshC, uKey, uKeyL, uSig;",
    "float fogOf(vec3 p) { return mix(1.0, 0.38, smoothstep(13.0, 40.0, length(p - uCam))); }",
    "vec2 toPx(vec4 c) { return (c.xy / c.w * 0.5 + 0.5) * uVp; }",
    "float inOut3(float x) { return x < 0.5 ? 4.0 * x * x * x : 1.0 - pow(-2.0 * x + 2.0, 3.0) * 0.5; }",
    "float backOut(float x) { float y = x - 1.0; return 1.0 + 2.70158 * y * y * y + 1.70158 * y * y; }"
  ].join("\n");

  /* ---------- edges ---------- */
  var EDGE_VS = HEAD + COMMON + [
    "layout(location=0) in vec2 aC;",
    "layout(location=1) in vec3 aA; layout(location=2) in vec3 aB;",
    "layout(location=3) in vec4 aMeta;", /* mag, rankTop, layer, extractable */
    "layout(location=4) in vec4 aKey;",  /* keyRank (-1: not in the key), tooth of the drawn key (left to right), bar length 0..1 (the tooth's depth), landing x 0..1 along the bitting */
    "uniform vec3 uTrayO, uTrayU, uTrayV; uniform float uWidth;",
    "out vec3 vCol; out float vA; out float vX; out float vHw; out float vZ; out float vLen; out float vMag; out float vKey; out float vSel;",
    "void main() {",
    "  float mag = aMeta.x, rk = aMeta.y, layer = aMeta.z, ex = aMeta.w;",
    "  float inKey = step(0.0, aKey.x);",
    "  float sel = ex * step(uThr, rk) * step(0.001, uSel);",
    "  float st = 0.353 * pow(max(aKey.x, 0.0), 0.6);",
    "  float f = inKey * clamp((uLift - st) / 0.647, 0.0, 1.0);",
    "  vec3 A = aA, B = aB; float bright, grow = 1.0; vec3 col; vSel = 0.0;",
    "  float hov = inKey * (1.0 - step(0.5, abs(aKey.y - uHover)));",
    "  if (uPass > 0.5) {",                 /* ghost sockets: dashed outlines where the key's weights were */
    "    if (f <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }",
    "    col = mix(uKeyL, vec3(1.0), hov * 0.85); bright = (0.22 + 0.9 * hov) * smoothstep(0.0, 0.12, f) * mix(1.0, 0.8, uAsh); grow = 1.0 + 0.7 * hov; vSel = 1.0 - hov;",
    "  } else {",
    "    vec3 base = mix(uSteel, uAshC, uAsh);",
    "    bright = (0.018 + 0.62 * pow(mag, 2.1)) * mix(1.0, 0.5, uAsh);",
    "    float io = (layer < 0.5 || layer > uL - 2.5) ? mix(1.0, 0.4, uIO) : 1.0;",
    "    float ig = clamp(uIgn - layer - 0.5, 0.0, 1.0), igf = uIgn < uL + 0.6 ? 4.0 * ig * (1.0 - ig) : 0.0;",
    "    float hid = (layer < 0.5 || layer > uL - 2.5) ? 0.0 : 1.0 - inKey;",
    "    bright *= io * ig * (1.0 + 2.2 * igf) * mix(1.0, 0.8, uSel * hid) * mix(1.0, 0.8125, smoothstep(0.0, 0.3, uLift) * hid);",
    "    col = base;",
    "    if (sel > 0.5) {",
    "      float fl = (1.0 - smoothstep(0.0, 0.0015, rk - uThr)) * (1.0 - smoothstep(0.86, 1.0, uSel));",
    "      col = mix(uKey, uKeyL, fl); bright = (0.2 + 0.3 * mag) * (1.0 + 0.5 * fl); grow = 1.15; vSel = 1.0;",
    "    }",
    "    if (f > 0.0) {",                      /* the flight: lift 180 ms, travel 700 ms, seat 220 ms (of 1,100) */
    "      vec3 M0 = (A + B) * 0.5, h0 = (B - A) * 0.5;",
    "      vec3 T0 = uTrayO + uTrayU * aKey.w, T1 = T0 + uTrayV * aKey.z;",
    "      vec3 M2 = (T0 + T1) * 0.5, h2 = (T1 - T0) * 0.5, up = normalize(uTrayV) * -1.0;",
    "      vec3 toCam = normalize(uCam - M0);",
    "      vec3 L0 = M0 + toCam * 0.55 * pow(clamp(f / 0.164, 0.0, 1.0), 2.4);",
    "      float tt = clamp((f - 0.164) / 0.636, 0.0, 1.0), g = inOut3(tt);",
    "      vec3 S = M2 + up * length(h2) * 0.9;",
    "      vec3 C = (L0 + S) * 0.5 + toCam * 2.5;",
    "      vec3 Mt = mix(mix(L0, C, g), mix(C, S, g), g);",
    "      float ts = clamp((f - 0.8) / 0.2, 0.0, 1.0);",
    "      if (ts > 0.0) Mt = mix(S, M2, backOut(ts));",
    "      vec3 hv = mix(h0, h2, smoothstep(0.04, 0.5, f));",
    "      A = Mt - hv; B = Mt + hv;",
    "      float flash = 1.0 - smoothstep(0.0, 0.3, f);",
    "      col = mix(uKey, uKeyL, 0.55 + 0.45 * flash);",
    "      col = mix(col, vec3(1.0), hov * 0.7); vSel = 1.0 - hov;",
    "      bright = (0.62 + 0.3 * mag) * (1.0 - smoothstep(0.72, 1.0, f)) * (1.0 + 0.6 * sin(3.14159 * g)) * (1.0 - 0.45 * smoothstep(0.55, 0.85, f));",
    "      grow = 1.8 + 1.4 * sin(3.14159 * g);",
    "    } else if (inKey > 0.5 && hov > 0.5) { col = vec3(1.0); vSel = 0.0; }",
    "  }",
    "  vec4 ca = uVP * vec4(A, 1.0), cb = uVP * vec4(B, 1.0);",
    "  if (ca.w < 0.05 || cb.w < 0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }",
    "  vec2 pa = toPx(ca), pb = toPx(cb), dv = pb - pa; float len = length(dv);",
    "  vec2 dir = len > 0.0001 ? dv / len : vec2(1.0, 0.0), nrm = vec2(-dir.y, dir.x);",
    "  float hw = 0.5 * uWidth * uDpr * max(0.35, sqrt(mag)) * grow, am = 1.0;",
    "  if (hw < 0.5) { am = hw / 0.5; hw = 0.5; }",
    "  vec2 P = mix(pa, pb, aC.x) + nrm * aC.y * (hw + 1.0) + dir * (aC.x * 2.0 - 1.0) * 0.5;",
    "  gl_Position = vec4(P / uVp * 2.0 - 1.0, 0.0, 1.0);",
    "  vCol = col; vA = bright * am * fogOf((A + B) * 0.5) * uGain * uDim;",
    "  vX = aC.y * (hw + 1.0); vHw = hw; vZ = mix(A.z, B.z, aC.x); vLen = aC.x * len; vMag = mag * (1.0 - inKey * step(0.001, f)); vKey = inKey * step(0.001, f);",
    "}"
  ].join("\n");
  var TRAY_FS = "uniform vec4 uTray; uniform float uTrayOn;\n" +
    "float trayDim() { if (uTrayOn <= 0.0) return 1.0; vec2 q = gl_FragCoord.xy;\n" +
    "  float m = smoothstep(uTray.x - 40.0, uTray.x + 10.0, q.x) * (1.0 - smoothstep(uTray.z - 10.0, uTray.z + 40.0, q.x)) *\n" +
    "    smoothstep(uTray.y - 40.0, uTray.y + 10.0, q.y) * (1.0 - smoothstep(uTray.w - 10.0, uTray.w + 40.0, q.y));\n" +
    "  return 1.0 - 0.86 * m * uTrayOn; }\n";
  var EDGE_FS = HEAD + TRAY_FS + [
    "in vec3 vCol; in float vA; in float vX; in float vHw; in float vZ; in float vLen; in float vMag; in float vKey; in float vSel;",
    "uniform float uPass, uScanZ, uScanOn, uWaveZ, uWaveOn, uDpr; uniform vec3 uSig, uKeyL;",
    "out vec4 o;",
    "void main() {",
    "  float a = clamp(vHw + 0.5 - abs(vX), 0.0, 1.0) * vA * (vKey > 0.5 ? 1.0 : trayDim());",
    "  if (uPass > 0.5 && mod(vLen, 10.0 * uDpr) > 6.0 * uDpr) discard;",
    "  vec3 c = vCol * a;",
    "  if (vSel > 0.5) c = min(c, uKeyL * 1.1);",  /* review DESK-8: a key edge never saturates to white on its own */
    "  if (uScanOn > 0.0) {",
    "    float h = (1.0 - smoothstep(0.0, 0.6, abs(vZ - uScanZ))) * uScanOn * vMag;",
    "    c += vec3(1.0) * h * pow(vMag, 0.55) * clamp(vHw + 0.5 - abs(vX), 0.0, 1.0) * 2.6;",
    "  }",
    "  if (uWaveOn > 0.0) {",
    "    float w = (1.0 - smoothstep(0.0, 1.3, abs(vZ - uWaveZ))) * uWaveOn;",
    "    c += uSig * w * clamp(vHw + 0.5 - abs(vX), 0.0, 1.0) * (0.25 + 0.9 * vMag);",
    "  }",
    "  o = vec4(c, 1.0);",
    "}"
  ].join("\n");

  /* ---------- nodes ---------- */
  var NODE_VS = HEAD + COMMON + [
    "layout(location=0) in vec2 aC; layout(location=1) in vec4 aN; layout(location=2) in float aLayer;",
    "uniform float uScanZ, uScanOn, uWaveZ, uWaveOn;",
    "out vec2 vUv; out vec3 vCol; out float vA;",
    "void main() {",
    "  vec4 c = uVP * vec4(aN.xyz, 1.0);",
    "  if (c.w < 0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }",
    "  float dist = length(aN.xyz - uCam);",
    "  float px = mix(2.5, 6.0, aN.w) * uDpr * clamp(16.0 / dist, 0.75, 1.5) * 1.35;",
    "  vec2 P = toPx(c) + aC * px;",
    "  gl_Position = vec4(P / uVp * 2.0 - 1.0, 0.0, 1.0);",
    "  float io = (aLayer < 0.5 || aLayer > uL - 1.5) ? mix(1.0, 0.4, uIO) : 1.0;",
    "  float ig = clamp(uIgn - aLayer, 0.0, 1.0), pop = 1.0 + 1.6 * ig * (1.0 - ig) * 4.0 * step(uIgn, uL + 0.5);",
    "  vec3 col = mix(mix(uSteel, vec3(0.92, 0.95, 1.0), 0.35), uAshC, uAsh);",
    "  float heat = (1.0 - smoothstep(0.0, 0.7, abs(aN.z - uScanZ))) * uScanOn;",
    "  float wave = (1.0 - smoothstep(0.0, 1.3, abs(aN.z - uWaveZ))) * uWaveOn;",
    "  col = col + vec3(1.0) * heat * 0.8 + uSig * wave * 1.2;",
    "  vCol = col; vUv = aC;",
    "  vA = (0.16 + 0.5 * aN.w) * io * ig * pop * mix(1.0, 0.6, uAsh) * fogOf(aN.xyz) * uGain * uDim;",
    "}"
  ].join("\n");
  var NODE_FS = HEAD + TRAY_FS + [
    "in vec2 vUv; in vec3 vCol; in float vA; out vec4 o;",
    "void main() { float r = length(vUv); if (r > 1.0) discard;",
    "  float a = (pow(1.0 - r, 2.2) * 0.75 + smoothstep(0.42, 0.3, r) * 0.55) * vA;",
    "  o = vec4(vCol * a * trayDim(), 1.0); }"
  ].join("\n");

  /* ---------- pulses ---------- */
  var PULSE_VS = HEAD + COMMON + [
    "layout(location=0) in vec2 aC;",
    "layout(location=1) in vec3 aP0; layout(location=2) in vec3 aP1; layout(location=3) in vec3 aP2;",
    "layout(location=4) in vec3 aP3; layout(location=5) in vec3 aP4; layout(location=6) in vec3 aP5;",
    "layout(location=7) in vec3 aP6; layout(location=8) in vec3 aR0; layout(location=9) in vec3 aR1;",
    "layout(location=10) in vec2 aSeed;",
    "uniform float uTime, uPulse;",
    "out float vT; out float vX; out float vHw; out float vA;",
    "void main() {",
    "  float ph = fract(aSeed.x + uTime * 0.1 * aSeed.y) * 6.0;",
    "  float seg = floor(ph), f = ph - seg; vec3 a, b; float rk;",
    "  if (seg < 0.5) { a = aP0; b = aP1; rk = aR0.x; } else if (seg < 1.5) { a = aP1; b = aP2; rk = aR0.y; }",
    "  else if (seg < 2.5) { a = aP2; b = aP3; rk = aR0.z; } else if (seg < 3.5) { a = aP3; b = aP4; rk = aR1.x; }",
    "  else if (seg < 4.5) { a = aP4; b = aP5; rk = aR1.y; } else { a = aP5; b = aP6; rk = aR1.z; }",
    "  float hidden = step(0.001, rk) * step(uThr, rk) * step(0.001, uSel);",
    "  float lay = (seg + f) / (uL - 1.0);",
    "  float bri = mix(1.0, uU, lay) * (1.0 - hidden) * smoothstep(0.0, 0.3, ph) * (1.0 - smoothstep(5.7, 6.0, ph));",
    "  bri *= clamp(uIgn - seg - 1.0, 0.0, 1.0) * uPulse * uGain * uDim * mix(1.0, 0.5, uAsh);",
    "  vec3 H = mix(a, b, f), T = mix(a, b, max(f - 0.2, 0.0));",
    "  vec4 ch = uVP * vec4(H, 1.0), ct = uVP * vec4(T, 1.0);",
    "  if (bri <= 0.002 || ch.w < 0.05 || ct.w < 0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }",
    "  vec2 ph2 = toPx(ch), pt = toPx(ct), dv = ph2 - pt; float len = length(dv);",
    "  vec2 dir = len > 0.0001 ? dv / len : vec2(1.0, 0.0), nrm = vec2(-dir.y, dir.x);",
    "  float hw = 1.25 * uDpr * clamp(16.0 / length(H - uCam), 0.7, 1.5);",
    "  vec2 P = mix(pt, ph2 + dir * hw * 1.6, aC.x) + nrm * aC.y * (hw + 1.0);",
    "  gl_Position = vec4(P / uVp * 2.0 - 1.0, 0.0, 1.0);",
    "  vT = aC.x; vX = aC.y * (hw + 1.0); vHw = hw; vA = bri * fogOf(H);",
    "}"
  ].join("\n");
  var PULSE_FS = HEAD + TRAY_FS + [
    "in float vT; in float vX; in float vHw; in float vA; uniform vec3 uSig, uAshC; uniform float uAsh; out vec4 o;",
    "void main() {",
    "  float across = clamp(vHw + 0.5 - abs(vX), 0.0, 1.0);",
    "  float tail = pow(vT, 2.0) * across;",
    "  float head = smoothstep(0.72, 0.96, vT) * (1.0 - smoothstep(0.96, 1.0, vT)) * across;",
    "  float ga = clamp(sqrt(uAsh) * 1.8, 0.0, 1.0);",  /* review FACT-A2: draining pulses turn ash early in COLLAPSE (by p .85), before they vanish */
    "  vec3 c = mix(uSig, uAshC, ga) * (tail * 0.32 + head * 0.78) + vec3(1.0) * head * 0.16 * (1.0 - ga);",
    "  o = vec4(c * vA * trayDim(), 1.0);",
    "}"
  ].join("\n");

  /* ---------- the scan plane ---------- */
  var SCAN_VS = HEAD + COMMON + [
    "layout(location=0) in vec2 aC; uniform float uScanZ; out vec2 vUv;",
    "void main() { vUv = aC; gl_Position = uVP * vec4(aC * 3.85, uScanZ, 1.0); }"
  ].join("\n");
  var SCAN_FS = HEAD + [
    "in vec2 vUv; uniform float uScanOn, uGain; out vec4 o;",
    "void main() {",
    "  vec2 q = abs(vUv); float m = max(q.x, q.y);",
    "  float edge = smoothstep(0.975, 0.995, m) * (1.0 - smoothstep(0.995, 1.0, m));",
    "  vec2 g = abs(fract(vUv * 4.0) - 0.5); float grid = (1.0 - smoothstep(0.0, 0.02, min(g.x, g.y))) * 0.05;",
    "  float a = (0.022 + edge * 0.28 + grid * 0.7) * uScanOn * uGain;",
    "  o = vec4(vec3(0.85, 0.92, 1.0) * a, 1.0);",
    "}"
  ].join("\n");

  /* ---------- state ---------- */
  var gl = null, cv = null, lat = null, K = null, O = null, P = {}, VAO = {}, BUF = [], counts = {};
  var size = { w: 1, h: 1, pw: 1, ph: 1, dpr: 1 }, scale = 1, samples = [], lastT = 0, C = {};
  var lostH = null;

  function hexOf(name, fb) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fb;
    var n = parseInt(v.replace("#", ""), 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  }
  function prog(vs, fs) {
    var p = CL.gl.program(gl, vs, fs), u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) { var info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
    return { p: p, u: u };
  }
  function buffer(data) {
    var b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    BUF.push(b);
    return b;
  }
  /* attribute layout: list of [location, size] over an interleaved instance buffer */
  function vao(corner, inst, layout) {
    var v = gl.createVertexArray();
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, corner);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    if (inst) {
      var stride = layout.reduce(function (s, l) { return s + l[1]; }, 0) * 4, off = 0;
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      layout.forEach(function (l) {
        gl.enableVertexAttribArray(l[0]);
        gl.vertexAttribPointer(l[0], l[1], gl.FLOAT, false, stride, off);
        gl.vertexAttribDivisor(l[0], 1);
        off += l[1] * 4;
      });
    }
    gl.bindVertexArray(null);
    return v;
  }

  function buildData() {
    var pos = lat.pos3(), e = lat.edge, E = lat.edgeCount, i;
    /* key membership: the extracted edges sorted by |w| descending, cut into 24 consecutive teeth */
    var keyIdx = [], mask = K.mask;
    for (i = 0; i < E; i++) if (mask[i]) keyIdx.push(i);
    keyIdx.sort(function (a, b) { return e.mag[b] - e.mag[a]; });
    var kr = new Float32Array(E).fill(-1), tooth = new Float32Array(E), m = keyIdx.length, jr = CL.rng(99);
    var land = new Float32Array(E), blen = new Float32Array(E), LK = H.landing;
    for (var q = 0; q < 24; q++) {
      var a0 = M.min(M.floor(q * m / 24), m - 1), b0 = M.max(a0 + 1, M.floor((q + 1) * m / 24));
      /* each of the 24 runs of the key lands on the drawn tooth cut from it (hero.js H.landing) */
      for (var z = a0; z < b0 && z < m; z++) {
        var ed = keyIdx[z], L0 = LK(q, (z - a0 + .5) / (b0 - a0), jr() * 2 - 1);
        kr[ed] = m > 1 ? z / (m - 1) : 0; tooth[ed] = L0.cut; land[ed] = L0.x; blen[ed] = L0.len;
      }
    }
    var data = new Float32Array(E * 14);
    for (i = 0; i < E; i++) {
      var a = e.a[i] * 3, b = e.b[i] * 3, o = i * 14;
      data[o] = pos[a]; data[o + 1] = pos[a + 1]; data[o + 2] = pos[a + 2];
      data[o + 3] = pos[b]; data[o + 4] = pos[b + 1]; data[o + 5] = pos[b + 2];
      data[o + 6] = e.mag[i]; data[o + 7] = e.rankTop[i]; data[o + 8] = e.layer[i]; data[o + 9] = e.extractable[i];
      data[o + 10] = kr[i]; data[o + 11] = tooth[i]; data[o + 12] = kr[i] >= 0 ? blen[i] : 0;
      data[o + 13] = kr[i] >= 0 ? land[i] : 0;
    }
    counts.edges = E;
    var nd = new Float32Array(lat.nodeCount * 5);
    for (i = 0; i < lat.nodeCount; i++) {
      nd[i * 5] = pos[i * 3]; nd[i * 5 + 1] = pos[i * 3 + 1]; nd[i * 5 + 2] = pos[i * 3 + 2];
      nd[i * 5 + 3] = lat.node.imp[i]; nd[i * 5 + 4] = lat.node.layer[i];
    }
    counts.nodes = lat.nodeCount;
    /* pulses: random walks from the input to the output, preferring strong weights (light is utility) */
    var outE = [], n0 = lat.layers[0], NP = O.pulses, rnd = CL.rng(2024), pd = new Float32Array(NP * 29);
    for (i = 0; i < lat.nodeCount; i++) outE.push([]);
    for (i = 0; i < E; i++) outE[e.a[i]].push(i);
    for (var k = 0; k < NP; k++) {
      var node = M.floor(rnd() * n0), o2 = k * 29;
      pd[o2] = pos[node * 3]; pd[o2 + 1] = pos[node * 3 + 1]; pd[o2 + 2] = pos[node * 3 + 2];
      for (var s = 0; s < lat.L - 1; s++) {
        var list = outE[node], tot = 0, j;
        for (j = 0; j < list.length; j++) tot += e.mag[list[j]] * e.mag[list[j]];
        var r = rnd() * tot, pick = list[list.length - 1];
        for (j = 0; j < list.length; j++) { r -= e.mag[list[j]] * e.mag[list[j]]; if (r <= 0) { pick = list[j]; break; } }
        node = e.b[pick];
        pd[o2 + 3 + s * 3] = pos[node * 3]; pd[o2 + 4 + s * 3] = pos[node * 3 + 1]; pd[o2 + 5 + s * 3] = pos[node * 3 + 2];
        pd[o2 + 21 + s] = e.extractable[pick] ? e.rankTop[pick] : 0;
      }
      pd[o2 + 27] = rnd(); pd[o2 + 28] = .85 + rnd() * .3;
    }
    counts.pulses = NP;
    var strip = buffer(new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]));
    var quad = buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
    VAO.edges = vao(strip, buffer(data), [[1, 3], [2, 3], [3, 4], [4, 4]]);
    VAO.nodes = vao(quad, buffer(nd), [[1, 4], [2, 1]]);
    VAO.pulses = vao(strip, buffer(pd), [[1, 3], [2, 3], [3, 3], [4, 3], [5, 3], [6, 3], [7, 3], [8, 3], [9, 3], [10, 2]]);
    VAO.scan = vao(quad, null, null);
  }

  function init(canvas, lattice, opts) {
    cv = canvas; lat = lattice; O = opts || {}; K = O.K;
    O.pulses = CL.mq.phone.matches || lattice.layers[1] === 64 ? 400 : 1500;
    gl = CL.gl.create(cv, { antialias: true, alpha: false, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    P.edge = prog(EDGE_VS, EDGE_FS);
    P.node = prog(NODE_VS, NODE_FS);
    P.pulse = prog(PULSE_VS, PULSE_FS);
    P.scan = prog(SCAN_VS, SCAN_FS);
    buildData();
    C = { void: hexOf("--void", "#05070A"), steel: hexOf("--steel-l", "#93B2D6"), ash: hexOf("--ash", "#8D98A4"),
      key: hexOf("--key", "#E2459B"), keyl: hexOf("--key-l", "#FF7AB8"), sig: hexOf("--signal", "#3DDC97") };
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    lostH = function (ev) { ev.preventDefault(); if (O.onLost) setTimeout(O.onLost, 0); };
    cv.addEventListener("webglcontextlost", lostH);
    resize();
    return true;
  }

  function resize() {
    if (!gl) return;
    var cap = CL.mq.phone.matches ? 1.5 : 1.75, r = CL.fitCanvas(cv, { cap: cap, scale: scale });
    size = { w: r.w, h: r.h, pw: r.pw, ph: r.ph, dpr: r.dpr * scale };
    gl.viewport(0, 0, r.pw, r.ph);
  }

  function setU(pr, name, v) {
    var l = pr.u[name];
    if (l == null) return;
    if (typeof v === "number") gl.uniform1f(l, v);
    else if (v.length === 3) gl.uniform3fv(l, v);
    else if (v.length === 2) gl.uniform2fv(l, v);
    else if (v.length === 16) gl.uniformMatrix4fv(l, false, v);
  }
  function common(pr, s, gain) {
    gl.useProgram(pr.p);
    var cam = s.camera;
    setU(pr, "uVP", cam.viewProj); setU(pr, "uVp", [size.pw, size.ph]); setU(pr, "uDpr", size.dpr);
    setU(pr, "uCam", cam.pos);
    setU(pr, "uThr", s.thr); setU(pr, "uSel", s.select); setU(pr, "uLift", s.lift); setU(pr, "uAsh", s.ash);
    setU(pr, "uU", s.U); setU(pr, "uIO", s.io); setU(pr, "uIgn", s.ignite); setU(pr, "uL", lat.L);
    setU(pr, "uGain", gain); setU(pr, "uDim", s.dim == null ? 1 : s.dim); setU(pr, "uHover", s.hover == null ? -1 : s.hover);
    setU(pr, "uSteel", C.steel); setU(pr, "uAshC", C.ash); setU(pr, "uKey", C.key); setU(pr, "uKeyL", C.keyl); setU(pr, "uSig", C.sig);
    setU(pr, "uScanZ", s.scanZ); setU(pr, "uScanOn", s.scanOn || 0);
    if (pr.u.uTray) {
      var kr = s.keyRect, sc = size.pw / size.w;
      gl.uniform4f(pr.u.uTray, kr.x * sc, size.ph - (kr.y + kr.h) * sc, (kr.x + kr.w) * sc, size.ph - kr.y * sc);
      setU(pr, "uTrayOn", s.tray || 0);
    }
    var wv = s.wave == null || s.wave < 0 ? -1 : s.wave;
    setU(pr, "uWaveZ", -11 + 22 * M.max(0, wv));
    setU(pr, "uWaveOn", wv < 0 ? 0 : CL.smoothstep(0, .08, wv) * (1 - CL.smoothstep(.72, 1, wv)));
  }
  /* the key tray (stage CSS px) as world-space vectors at a fixed view depth */
  function trayVectors(s) {
    var cam = s.camera, kr = s.keyRect, D = 7, t = M.tan(cam.fov * M.PI / 360);
    function un(x, y) {
      var nx = 2 * x / size.w - 1 - cam.shiftX, ny = 1 - 2 * y / size.h - cam.shiftY;
      var vx = nx * t * cam.aspect, vy = ny * t;
      return [cam.pos[0] + D * (cam.fwd[0] + cam.right[0] * vx + cam.up[0] * vy),
        cam.pos[1] + D * (cam.fwd[1] + cam.right[1] * vx + cam.up[1] * vy),
        cam.pos[2] + D * (cam.fwd[2] + cam.right[2] * vx + cam.up[2] * vy)];
    }
    /* the bitting band of the drawn key: x from b0 to b1, y from 43 (under the blade) to 69 */
    var g = H.keyBand(), o = un(kr.x + g.b0 * kr.w / 240, kr.y + 43 * kr.h / 80), r = un(kr.x + g.b1 * kr.w / 240, kr.y + 43 * kr.h / 80);
    var b = un(kr.x + g.b0 * kr.w / 240, kr.y + 69 * kr.h / 80);
    return { o: o, u: [r[0] - o[0], r[1] - o[1], r[2] - o[2]], v: [b[0] - o[0], b[1] - o[1], b[2] - o[2]] };
  }

  function drawScene(s, gain) {
    if (gain <= 0) return;
    if (s.scanOn > 0) {
      common(P.scan, s, gain);
      gl.bindVertexArray(VAO.scan);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    common(P.edge, s, gain);
    var tv = trayVectors(s);
    setU(P.edge, "uTrayO", tv.o); setU(P.edge, "uTrayU", tv.u); setU(P.edge, "uTrayV", tv.v);
    setU(P.edge, "uWidth", CL.mq.phone.matches ? 1.0 : 1.1);
    setU(P.edge, "uPass", 0);
    gl.bindVertexArray(VAO.edges);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, counts.edges);
    if (s.lift > 0) {
      setU(P.edge, "uPass", 1);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, counts.edges);
    }
    common(P.node, s, gain);
    gl.bindVertexArray(VAO.nodes);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, counts.nodes);
    if (s.pulses > 0) {
      common(P.pulse, s, gain);
      setU(P.pulse, "uTime", s.t); setU(P.pulse, "uPulse", M.min(1, s.pulses));
      gl.bindVertexArray(VAO.pulses);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, counts.pulses);
    }
    gl.bindVertexArray(null);
  }

  function setState(s) {
    if (!gl || gl.isContextLost()) return;
    adapt();
    gl.clearColor(C.void[0], C.void[1], C.void[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (s.fade && s.fade.from) {
      drawScene(s.fade.from, 1 - s.fade.k);
      drawScene(s, s.fade.k);
    } else drawScene(s, s.gain == null ? 1 : s.gain);
  }
  /* if the median of 30 consecutive frames exceeds 20 ms, render at 0.85x (floor 0.6) */
  function adapt() {
    var t = performance.now(), dt = t - lastT;
    lastT = t;
    if (dt > 0 && dt < 100) samples.push(dt);
    if (samples.length >= 30) {
      var sorted = samples.slice().sort(function (a, b) { return a - b; }), med = sorted[15];
      samples.length = 0;
      if (med > 20 && scale > .6) { scale = M.max(.6, scale * .85); resize(); }
    }
  }

  /* review MOB-3 / DESK-32: the NEVER TOUCHED tags hang from each plane's outer corner (input: the 8 x 8 grid's
     top-left corner on screen; output: the right end of the row of 10), and hero.js hides a tag that would sit over
     the hidden layers (hiddenBox) */
  function anchors(s) {
    if (!H.project) return null;
    var P = function (q) { return H.project(s.camera, q[0], q[1], q[2]); }, best = null, i;
    [[-2.4, 2.4, -9.6], [2.4, 2.4, -9.6], [-2.4, -2.4, -9.6], [2.4, -2.4, -9.6]].forEach(function (q) {
      var v = P(q); if (v && (!best || v[0] + v[1] < best[0] + best[1])) best = v;
    });
    var a = P([-3, 0, 9.6]), b = P([3, 0, 9.6]), out = a && b ? (a[0] > b[0] ? a : b) : a || b;
    return [best, out];
  }
  function hiddenBox(s) {
    if (!H.project) return null;
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (var z = -6.4; z <= 6.41; z += 3.2) [[-3, -3], [3, -3], [-3, 3], [3, 3]].forEach(function (q) {
      var v = H.project(s.camera, q[0], q[1], z + .25 * (q[0] * q[0] - q[1] * q[1]) / 9);
      if (!v) return;
      x0 = M.min(x0, v[0]); y0 = M.min(y0, v[1]); x1 = M.max(x1, v[0]); y1 = M.max(y1, v[1]);
    });
    return x1 > x0 ? [x0, y0, x1, y1] : null;
  }

  function destroy() {
    if (!gl) return;
    if (cv && lostH) cv.removeEventListener("webglcontextlost", lostH);
    try {
      BUF.forEach(function (b) { gl.deleteBuffer(b); });
      Object.keys(VAO).forEach(function (k) { gl.deleteVertexArray(VAO[k]); });
      Object.keys(P).forEach(function (k) { gl.deleteProgram(P[k].p); });
      var x = gl.getExtension("WEBGL_lose_context");
      if (x) x.loseContext();
    } catch (e) { /* context already gone */ }
    gl = null; BUF = []; VAO = {}; P = {};
  }

  H.renderers.gl = { init: init, setState: setState, resize: resize, destroy: destroy, anchors: anchors, hiddenBox: hiddenBox,
    info: function () { return { size: size, scale: scale, counts: counts }; } };
})();
