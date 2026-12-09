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
      var tz = opts.tz, events = {}, sel = null, avail = null, blocks = {};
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
          h += '<button type="button" class="mmcal-day' + (n ? " has" : "") + (k === todayKey ? " today" : "") + (avail && k >= avail.from && k <= avail.to && !avail.open[k] ? " off" : "") + (k === sel ? " sel" : "") + (blocks[k] ? " blk-" + blocks[k] : "") +
            '" data-k="' + k + '"' + (n ? ' aria-label="' + n + ' session' + (n > 1 ? "s" : "") + '"' : (avail && k >= avail.from && k <= avail.to && !avail.open[k] ? ' aria-label="Unavailable"' : "")) + ">" + d +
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
        setOpen: function (a) {
          // a = {from, to, open:["YYYY-MM-DD", ...]}: days between from and to that are not in open are greyed out
          if (!a || !a.open) return;
          var o = {}; a.open.forEach(function (d) { o[d] = 1; });
          avail = { from: a.from, to: a.to, open: o };
          draw();
        },
        setBlocks: function (items) {
          // items = [{date, ranges:[[start,end],...]}] from the blackout function; ranges 00:00-00:00 means off all day
          blocks = {};
          (items || []).forEach(function (it) {
            var all = it.ranges && it.ranges.length === 1 && it.ranges[0][0] === "00:00" && it.ranges[0][1] === "00:00";
            blocks[it.date] = all ? "off" : "part";
          });
          draw();
        },
        setEvents: function (list) {
          events = {};
          list.forEach(function (x) { var k = key(new Date(x.start), tz); events[k] = (events[k] || 0) + 1; });
          draw();
        }
      };
    }
  };
})();
