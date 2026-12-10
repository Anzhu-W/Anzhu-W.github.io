/* brief.js: #brief (T1). The key glyph on the first card (the same teeth as the chip) and a pointer light. */
(function () {
  "use strict";
  var CL = window.CL, root = document.getElementById("brief");
  if (!CL || !root) return;
  try {
    var slot = root.querySelector(".brief__ico--key"), svg = slot ? CL.svg("svg", null, slot) : null;
    var draw = function () { if (svg) CL.drawKey(svg, CL.lock.teeth, { width: 48, height: 16 }); };
    draw();
    CL.on("lock", function (e) { if (e.state === e.prev) draw(); });
    if (window.matchMedia && matchMedia("(hover: hover)").matches) {
      root.addEventListener("pointermove", function (e) {
        var c = e.target.closest && e.target.closest(".brief__card");
        if (!c || e.pointerType !== "mouse") return;
        var r = c.getBoundingClientRect();
        c.style.setProperty("--brief-x", (e.clientX - r.left).toFixed(0) + "px");
        c.style.setProperty("--brief-y", (e.clientY - r.top).toFixed(0) + "px");
      }, { passive: true });
    }
  } catch (err) {
    root.classList.add("is-static");
    CL.report("brief", err);
  }
  CL.sections = CL.sections || {};
  CL.sections.brief = {};
})();
