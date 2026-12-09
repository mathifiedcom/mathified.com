// Small month-grid calendar used on My Mathified and Admin.
// MMCal.create(el, {tz, onDay}) -> {setEvents([{start: ISO}])}
(function () {
  var MN = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  function key(d, tz) { return d.toLocaleDateString("en-CA", tz ? { timeZone: tz } : undefined); } // YYYY-MM-DD
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  window.MMCal = {
    dayKey: function (ts, tz) { return key(new Date(ts), tz); },
    create: function (el, opts) {
      opts = opts || {};
      var tz = opts.tz, events = {}, sel = null;
      var todayKey = key(new Date(), tz);
      var y = +todayKey.slice(0, 4), m = +todayKey.slice(5, 7) - 1;
      el.classList.add("mmcal");
      function draw() {
        var first = new Date(Date.UTC(y, m, 1)).getUTCDay();
        var days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
        var h = '<div class="mmcal-head"><button type="button" class="mmcal-nav" data-d="-1" aria-label="Previous month">‹</button>' +
          '<strong>' + MN[m] + " " + y + '</strong><button type="button" class="mmcal-nav" data-d="1" aria-label="Next month">›</button></div>' +
          '<div class="mmcal-grid">' + ["S","M","T","W","T","F","S"].map(function (d) { return '<span class="mmcal-dow">' + d + "</span>"; }).join("");
        for (var i = 0; i < first; i++) h += "<span></span>";
        for (var d = 1; d <= days; d++) {
          var k = y + "-" + pad(m + 1) + "-" + pad(d), n = events[k] || 0;
          h += '<button type="button" class="mmcal-day' + (n ? " has" : "") + (k === todayKey ? " today" : "") + (k === sel ? " sel" : "") +
            '" data-k="' + k + '"' + (n ? ' aria-label="' + n + ' session' + (n > 1 ? "s" : "") + '"' : "") + ">" + d +
            (n ? '<i class="mmcal-n">' + (n > 1 ? n : "") + "</i>" : "") + "</button>";
        }
        el.innerHTML = h + "</div>";
      }
      el.addEventListener("click", function (e) {
        var nav = e.target.closest && e.target.closest(".mmcal-nav");
        if (nav) { m += +nav.getAttribute("data-d"); if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } draw(); return; }
        var b = e.target.closest && e.target.closest(".mmcal-day");
        if (!b) return;
        var k = b.getAttribute("data-k");
        sel = sel === k ? null : k;
        draw();
        if (opts.onDay) opts.onDay(sel);
      });
      draw();
      return {
        setEvents: function (list) {
          events = {};
          list.forEach(function (x) { var k = key(new Date(x.start), tz); events[k] = (events[k] || 0) + 1; });
          draw();
        }
      };
    }
  };
})();
