(function () {
  "use strict";
  var CL = window.CL, root = document.getElementById("shipped");
  if (!CL || !root) return;
  var hooks = {};
  var fig = CL.$(".shipped__fig", root);
  try {
    /* Sticky scrollytelling (DESIGN.md 4.4). An IntersectionObserver band at 48% (70% on phones) picks the
       step; every visual change is a CSS transition keyed off data-step on the figure. */
    var art = CL.$(".shipped__art", root), steps = CL.$$(".shipped__step", root);
    var keySvg = CL.$(".shipped__keysvg", root);
    var LABELS = [
      "A model owner sends copies of a model to a business partner, a consulting service and a phone. Coins flow back.",
      "The coins stop. A dashed selection box and a cursor drag a copy of the model out of the phone.",
      "Four copies of the model with batteries at a quarter, half, three quarters and full charge, priced from one coin to a banknote.",
      "The quarter-charged copy receives a key and becomes fully charged."
    ];
    var cur = -1, io = null, inBand = {};

    function setStep(n) {
      if (n === cur) return;
      cur = n;
      fig.setAttribute("data-step", String(n));
      for (var k = 1; k <= 4; k++) fig.classList.toggle("is-s" + k, n >= k);
      steps.forEach(function (s) { s.classList.toggle("is-on", +s.getAttribute("data-step") === n); });
      art.setAttribute("aria-label", LABELS[Math.max(1, n) - 1]);
    }
    function onBand(entries) {
      entries.forEach(function (e) {
        var n = +e.target.getAttribute("data-step");
        if (e.isIntersecting) inBand[n] = true; else delete inBand[n];
        /* above the first step: back to the opening composition */
        if (n === 1 && !e.isIntersecting && e.rootBounds && e.boundingClientRect.top >= e.rootBounds.bottom) setStep(0);
      });
      var best = 0;
      Object.keys(inBand).forEach(function (k) { best = Math.max(best, +k); });
      if (best) setStep(best);
    }
    function observe() {
      if (io) io.disconnect();
      inBand = {};
      /* phones and tablets stack the figure above the steps (shipped.css), so the band sits below the figure there */
      var stacked = CL.mq.phone.matches || CL.mq.tablet.matches;
      io = new IntersectionObserver(onBand, { rootMargin: stacked ? "-70% 0px -24% 0px" : "-48% 0px -48% 0px" });
      steps.forEach(function (s) { io.observe(s); });
    }
    /* the same key as the chip's (CL.lock.teeth); drawKey sets width and height, so put the drawing's size back */
    var KW = keySvg.getAttribute("width"), KH = keySvg.getAttribute("height");
    function drawKey() {
      CL.drawKey(keySvg, CL.lock.teeth, { width: +KW, height: +KH });
      keySvg.setAttribute("width", KW); keySvg.setAttribute("height", KH);
    }

    drawKey();
    CL.on("lock", function (e) { if (e.source === "teeth" || e.state === e.prev) drawKey(); });
    setStep(0);
    if ("IntersectionObserver" in window) {
      observe();
      [CL.mq.phone, CL.mq.tablet].forEach(function (mqp) {
        if (mqp.addEventListener) mqp.addEventListener("change", observe); else if (mqp.addListener) mqp.addListener(observe);
      });
    } else setStep(3);
    /* enable transitions only after the first state is painted, so nothing animates on load */
    requestAnimationFrame(function () { requestAnimationFrame(function () { fig.classList.add("is-live"); }); });

    hooks.state = function (name) { var n = +String(name).replace(/\D/g, ""); if (n >= 0 && n <= 4) setStep(n); };
    hooks.step = function () { return cur; };
  } catch (err) {
    root.classList.add("is-static");
    if (fig) { fig.setAttribute("data-step", "3"); fig.classList.add("is-s1", "is-s2", "is-s3"); fig.classList.remove("is-s4", "is-live"); }
    if (CL.report) CL.report("shipped", err); else if (CL.debug) console.warn("shipped", err);
  }
  CL.sections = CL.sections || {};
  CL.sections["shipped"] = hooks;
})();
