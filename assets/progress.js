// Honest step tracker: steps only advance on real events, never on a timer.
// MMProg.create(parentEl, ["Step one", "Step two", "Done"], {before: el, hint: "text"}) -> {set(i), finish(msg), note(msg), remove()}
(function () {
  window.MMProg = {
    create: function (parent, steps, opts) {
      opts = opts || {};
      var el = document.createElement("div");
      el.className = "mm-prog"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite");
      if (opts.before && opts.before.parentNode === parent) parent.insertBefore(el, opts.before); else parent.appendChild(el);
      var cur = 0, fin = false, msg = "", t0 = Date.now(), tick = null;
      function draw() {
        el.innerHTML = '<ol class="mm-prog-steps">' + steps.map(function (s, i) {
          var st = fin || i < cur ? "done" : i === cur ? "now" : "next";
          return '<li class="mm-ps mm-ps-' + st + '"><span class="mm-pd" aria-hidden="true">' + (st === "done" ? "&#10003;" : i + 1) + "</span><span>" + s + "</span></li>";
        }).join("") + "</ol>" +
          (!fin && cur > 0 ? '<div class="mm-bar" aria-hidden="true"><i></i></div>' : "") +
          '<p class="mm-prog-msg">' + (msg || (!fin && cur > 0 && opts.hint ? opts.hint + " (" + Math.round((Date.now() - t0) / 1000) + "s)" : "")) + "</p>";
      }
      draw();
      tick = setInterval(function () { if (!fin && cur > 0 && !msg) draw(); }, 1000);
      return {
        el: el,
        set: function (i) { if (i > cur) { cur = i; t0 = Date.now(); msg = ""; draw(); } },
        note: function (m) { msg = m; draw(); },
        finish: function (m) { fin = true; msg = m || ""; clearInterval(tick); draw(); },
        remove: function () { clearInterval(tick); if (el.parentNode) el.parentNode.removeChild(el); }
      };
    }
  };
})();
