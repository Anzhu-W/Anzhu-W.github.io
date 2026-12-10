(function () {
  "use strict";
  var CL = window.CL, root = document.getElementById("question");
  if (!CL || !root) return;
  var hooks = {};
  try {
    /* The title card (DESIGN.md 4.6): a scroll-bound word reveal. With W words and p from the track, word i has
       opacity clamp((p·1.4·W − i) / 1.5, .12, 1). Role colours switch on only once their phrase is fully revealed.
       Scroll is the camera: everything is a pure function of p, so scrolling back reverses it exactly. */
    var track = CL.$(".question__track", root), stage = CL.$(".question__stage", root);
    var q = CL.$(".question__q", root), lines = CL.$$(".question__line", root);

    /* split the question into word spans, keeping the role phrases and the text intact */
    (function split(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (c) {
        if (c.nodeType === 1) { split(c); return; }
        if (c.nodeType !== 3) return;
        var frag = document.createDocumentFragment();
        c.nodeValue.split(/(\s+)/).forEach(function (tok) {
          if (!tok) return;
          frag.appendChild(/^\s+$/.test(tok) ? document.createTextNode(tok) : CL.el("span", { "class": "question__w", text: tok }));
        });
        node.replaceChild(frag, c);
      });
    })(q);
    var words = CL.$$(".question__w", q), W = words.length;
    var roles = CL.$$(".question__role", q).map(function (r) {
      var ws = CL.$$(".question__w", r);
      return { el: r, last: words.indexOf(ws[ws.length - 1]), on: false };
    });
    var lastP = -1;

    function paint(p) {
      lastP = p;
      var red = CL.reduced, x = p * 1.4 * W;
      words.forEach(function (w, i) {
        var o = red ? 1 : CL.clamp((x - i) / 1.5, .12, 1);
        if (w._o === o) return;
        w._o = o;
        w.style.opacity = o === 1 ? "" : o.toFixed(3);
      });
      roles.forEach(function (r) {
        var on = red || CL.clamp((x - r.last) / 1.5, 0, 1) >= 1;
        if (on !== r.on) { r.on = on; r.el.classList.toggle("is-on", on); }
      });
      lines.forEach(function (l, k) {
        var o = red ? 1 : CL.smoothstep(.74 + k * .1, .86 + k * .1, p);
        l.style.opacity = o === 1 ? "" : o.toFixed(3);
        l.style.transform = o === 1 ? "" : "translateY(" + ((1 - o) * 14).toFixed(1) + "px)";
      });
      stage.style.setProperty("--question-lb", red ? "0" : (1 - CL.smoothstep(0, .15, p)).toFixed(4));
    }
    CL.progress(track, paint);
    CL.onReduced(function () { words.forEach(function (w) { w._o = -1; }); paint(lastP < 0 ? 1 : lastP); });

    hooks.state = function (name) { paint(name === "start" ? 0 : name === "mid" ? .4 : 1); };
  } catch (err) {
    root.classList.add("is-static");
    if (CL.report) CL.report("question", err); else if (CL.debug) console.warn("question", err);
  }
  CL.sections = CL.sections || {};
  CL.sections["question"] = hooks;
})();
