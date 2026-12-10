(function () {
  "use strict";
  var CL = window.CL, root = document.getElementById("scope");
  if (!CL || !root) return;
  try {
    // cheap wiring now; heavy work in CL.once(root, init, { margin: "150% 0px" })
  } catch (err) {
    root.classList.add("is-static");          // fall back to the static, no-JS presentation
    if (CL.debug) console.warn("scope", err);
  }
  CL.sections = CL.sections || {};
  CL.sections["scope"] = { /* optional debug and still hooks, e.g. state(name) */ };
})();
