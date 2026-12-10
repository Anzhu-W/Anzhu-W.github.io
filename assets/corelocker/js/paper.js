(function () {
  "use strict";
  var CL = window.CL, root = document.getElementById("paper");
  if (!CL || !root) return;
  var pre = null;
  try {
    pre = document.getElementById("paper-bibtex");
    var btns = CL.$$("button[data-copy]", root), timers = [];
    /* the clipboard text is exactly what the card shows (DESIGN.md 4.17) */
    function text() { return pre ? pre.textContent : (window.CL_DATA && CL_DATA.meta.bibtex) || ""; }
    function label(b, s) { var t = CL.$(".paper__copy-txt", b); if (t) t.textContent = s; }
    function selectAll() {
      try {
        var sel = window.getSelection(), r = document.createRange();
        r.selectNodeContents(pre); sel.removeAllRanges(); sel.addRange(r);
        pre.focus({ preventScroll: true });
        return true;
      } catch (e) { return false; }
    }
    btns.forEach(function (b, i) {
      b.addEventListener("click", function () {
        CL.copy(text()).then(function (ok) {
          clearTimeout(timers[i]);
          if (ok) {
            label(b, "Copied");
            b.classList.add("is-done");
            if (pre) { pre.classList.remove("is-flash"); void pre.offsetWidth; pre.classList.add("is-flash"); }
            CL.announce("BibTeX copied to the clipboard.", { delay: 0 });
          } else {
            /* selection fallback: the reader copies with the keyboard */
            if (pre && selectAll()) { label(b, "Selected"); CL.announce("BibTeX selected. Copy it with your keyboard.", { delay: 0 }); }
          }
          timers[i] = setTimeout(function () { label(b, "Copy BibTeX"); b.classList.remove("is-done"); }, 2000);
        });
      });
    });
  } catch (err) {
    root.classList.add("is-static");
    CL.report && CL.report("paper", err);
    if (CL.debug) console.warn("paper", err);
  }
  CL.sections = CL.sections || {};
  CL.sections["paper"] = {
    bibtex: function () { return pre ? pre.textContent : ""; },
    matchesData: function () { return !!(pre && window.CL_DATA && pre.textContent === CL_DATA.meta.bibtex); }
  };
})();
