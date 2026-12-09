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
        var idx = fin ? steps.length - 1 : cur;
        var dots = steps.map(function (x, i) {
          var st = fin || i < cur ? "done" : i === cur ? "now" : "next";
          return '<i class="mm-dot mm-dot-' + st + '"></i>';
        }).join('<b class="mm-ln"></b>');
        var right = msg || (!fin && cur > 0 && opts.hint ? opts.hint + " (" + Math.round((Date.now() - t0) / 1000) + "s)" : "");
        el.innerHTML = '<div class="mm-prog-row"><span class="mm-dots" aria-hidden="true">' + dots + '</span>' +
          '<span class="mm-cur">' + steps[idx] + '</span>' +
          '<span class="mm-prog-msg">' + right + '</span></div>' +
          '<div class="mm-bar" aria-hidden="true">' + (!fin && cur > 0 ? '<i></i>' : '') + '</div>';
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
