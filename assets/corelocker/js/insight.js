/* insight.js: #insight (ticket T3, DESIGN.md 4.7): the weight ruler and the Filter Wall. */
(function () {
  "use strict";
  var CL = window.CL, root = document.getElementById("insight");
  if (!CL || !root) return;

  /* Open question 2: set to false to remove the robin photograph and its feature maps (the wall then stands alone). */
  var SHOW_ROBIN = true;

  var api = {};
  try {
    /* ---------------- the weight ruler ---------------- */
    var ruler = CL.$("#insight-ruler", root), rulerSeg = CL.$(".insight__rulerseg", root), rulerT = 0;
    function setRuler(s, anim) {
      var prev = ruler.dataset.state;
      if (prev === s) return;
      clearTimeout(rulerT);
      ruler.classList.remove("is-scan", "is-cutting");
      if (prev === "pruning") {
        /* restore the smallest bars left to right, behind the same scan */
        ruler.classList.add("is-reset");
        void ruler.offsetWidth;
        ruler.classList.remove("is-reset");
      }
      if (anim && !CL.reduced) {
        void ruler.offsetWidth;
        ruler.classList.add("is-scan");
        if (s === "corelocker") ruler.classList.add("is-cutting");
        rulerT = setTimeout(function () { ruler.classList.remove("is-scan", "is-cutting"); }, 1500);
      }
      ruler.dataset.state = s;
    }
    var rseg = CL.seg(rulerSeg, function (v) { setRuler(v, true); });
    if (!CL.reduced) {
      /* before first sight: every bar at rest; the demo then shows pruning, then CoreLocker */
      ruler.dataset.state = "none";
      ruler.classList.add("is-pre");
      /* the demo opens with pruning, so the control says so until it starts (or the reader picks) */
      rseg.set("pruning", true);
      CL.demo(ruler, function (token) {
        var t1 = 0, t2 = 0;
        /* the 400 bars draw in left to right, then pruning for 1.2 s, then CoreLocker */
        ruler.classList.remove("is-pre");
        t2 = setTimeout(function () {
          if (token.cancelled) return;
          rseg.set("pruning", true);
          setRuler("pruning", true);
          t1 = setTimeout(function () {
            if (token.cancelled) return;
            rseg.set("corelocker", true);
            setRuler("corelocker", true);
          }, 1200 + 600);
        }, 650);
        return function () {
          clearTimeout(t1); clearTimeout(t2);
          ruler.classList.remove("is-pre");
          if (ruler.dataset.state === "none") setRuler(rseg.value, false);
        };
      });
      /* if the reader reaches the controls first (keyboard), show the checked state */
      rulerSeg.addEventListener("focusin", function () { ruler.classList.remove("is-pre"); if (ruler.dataset.state === "none") setRuler(rseg.value, false); });
    }
    CL.onReduced(function (r) { if (r) { ruler.classList.remove("is-pre"); if (ruler.dataset.state === "none") setRuler(rseg.value, false); } });

    /* ---------------- the Filter Wall ---------------- */
    var fig = CL.$("#insight-wall", root), wall = CL.$("#insight-wall-grid", root), band = CL.$(".insight__band--top", wall);
    var cells = CL.$$(".insight__cell", wall), byRank = cells.slice().sort(function (a, b) { return a.dataset.rank - b.dataset.rank; });
    var shuffled = CL.shuffle(byRank.slice(), CL.rng(64)), flipT = 0, sortedNow = true;
    function robin(on) {
      fig.dataset.showRobin = on ? "true" : "false";
      var credit = CL.$(".insight__credit", fig);
      if (credit) credit.textContent = (on ? "Image, feature maps and filters from Figure 3 of the paper." : "Filters from Figure 3 of the paper.") + " Rank read row by row from the paper\u2019s grid.";
    }
    if (!SHOW_ROBIN) {
      robin(false);
      var media = CL.$(".insight__media", fig);
      if (media) media.parentNode.removeChild(media);
    }
    function place(order) {
      var frag = document.createDocumentFragment();
      order.forEach(function (c) { frag.appendChild(c); });
      wall.insertBefore(frag, band);
    }
    function arrange(sorted, anim) {
      var order = sorted ? byRank : shuffled;
      clearTimeout(flipT);
      sortedNow = sorted;
      if (!sorted) fig.dataset.sorted = "false";
      if (!anim || CL.reduced) {
        cells.forEach(function (c) { c.style.transition = ""; c.style.transform = ""; c.classList.remove("is-flying"); });
        place(order);
        fig.dataset.sorted = sorted ? "true" : "false";
        return;
      }
      /* FLIP: first, last, invert, play (900ms, 10ms stagger by target position) */
      var first = cells.map(function (c) { return c.getBoundingClientRect(); });
      place(order);
      cells.forEach(function (c, i) {
        var l = c.getBoundingClientRect(), f = first[i];
        c.style.transition = "none";
        c.style.transform = "translate(" + (f.left - l.left).toFixed(1) + "px," + (f.top - l.top).toFixed(1) + "px)";
      });
      void wall.offsetWidth;
      order.forEach(function (c, k) {
        c.classList.add("is-flying");
        c.style.transition = "transform 900ms var(--ease-inout) " + k * 10 + "ms";
        c.style.transform = "";
      });
      flipT = setTimeout(function () {
        cells.forEach(function (c) { c.style.transition = ""; c.classList.remove("is-flying"); });
        if (sortedNow) fig.dataset.sorted = "true";
      }, 900 + 64 * 10 + 40);
    }
    var wseg = CL.seg(CL.$(".insight__wallseg", fig), function (v) { arrange(v === "sorted", true); });
    if (!CL.reduced) {
      /* shuffle before the instrument is ever painted; sort once on first sight */
      arrange(false, false);
      wseg.set("unsorted", true);
      CL.demo(fig, function (token) {
        var t = setTimeout(function () {
          if (token.cancelled) return;
          wseg.set("sorted", true);
          arrange(true, true);
        }, 600);
        return function () { clearTimeout(t); };
      });
    }

    /* hover and focus: rows of filters light rows of maps; the tooltip names the rank */
    var tipOn = null;
    function link(tile) {
      var r = tile ? +tile.dataset.rank : 0;
      var v = r && r <= 16 ? "top" : r >= 49 ? "bot" : "";
      if (v) fig.dataset.link = v; else delete fig.dataset.link;
    }
    function over(e) {
      var t = e.target.closest && e.target.closest(".tile");
      if (!t || !wall.contains(t) || tipOn === t) return;
      tipOn = t;
      link(t);
      CL.tip.show(t, "Filter ranked " + t.dataset.rank + " of 64 by ℓ1-norm.");
    }
    function out(e) {
      var t = e.target.closest && e.target.closest(".tile");
      if (!t || (e.relatedTarget && t.contains(e.relatedTarget))) return;
      if (tipOn === t) { tipOn = null; link(null); if (CL.tip.target === t) CL.tip.hide(); }
    }
    wall.addEventListener("pointerover", over);
    wall.addEventListener("focusin", over);
    wall.addEventListener("pointerout", out);
    wall.addEventListener("focusout", out);
    wall.addEventListener("click", function (e) { var t = e.target.closest(".tile"); if (t) { tipOn = null; over({ target: t }); } });

    /* keyboard: one Tab stop for the whole wall (roving tabindex). Arrows move by row and column in the order
       on screen, Home and End jump to the first and last filter. The list semantics and the tooltip stay. */
    var tiles = CL.$$(".tile", wall), roving = tiles[0];
    tiles.forEach(function (t) { t.tabIndex = t === roving ? 0 : -1; });
    function rove(t, focus) {
      if (roving !== t) { roving.tabIndex = -1; t.tabIndex = 0; roving = t; }
      if (focus) t.focus();
    }
    wall.addEventListener("focusin", function (e) { var t = e.target.closest && e.target.closest(".tile"); if (t) rove(t, false); });
    wall.addEventListener("keydown", function (e) {
      var t = e.target.closest && e.target.closest(".tile");
      if (!t) return;
      var order = CL.$$(".tile", wall), i = order.indexOf(t), n = order.length;
      var cols = parseInt(getComputedStyle(wall).getPropertyValue("--insight-cols"), 10) || 16;
      var j = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + cols, ArrowUp: i - cols, Home: 0, End: n - 1 }[e.key];
      if (j == null) return;
      e.preventDefault();
      if (j < 0 || j >= n) return;
      rove(order[j], true);
    });

    api = {
      state: function (name) {
        if (name === "pruning" || name === "corelocker") { rseg.set(name, true); setRuler(name, false); }
        if (name === "sorted" || name === "unsorted") { wseg.set(name, true); arrange(name === "sorted", false); }
      },
      showRobin: robin
    };
  } catch (err) {
    root.classList.add("is-static");
    CL.report("insight", err);
  }
  CL.sections = CL.sections || {};
  CL.sections["insight"] = api;
})();
