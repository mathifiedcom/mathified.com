// On-site booking page: embeds Cal.com inline so visitors stay on mathified.com.
// ?e=assessment | session-30 | session-55 | member-session
(function () {
  var ALLOWED = { "assessment": 1, "session-30": 1, "session-55": 1, "member-session": 1 };
  var e = new URLSearchParams(location.search).get("e") || "assessment";
  if (!ALLOWED[e]) e = "assessment";
  var NOTE = {
    "assessment": "Free 15-minute assessment. We offer assessments every Friday, 4:30 to 6:00 PM Pacific.",
    "session-30": "30-minute tutoring session, $35. Paid securely when you book.",
    "session-55": "55-minute tutoring session, $55. Paid securely when you book.",
    "member-session": "Plan and pack members: this uses one of your included sessions. No payment at booking."
  };
  var note = document.getElementById("cal-note");
  if (note) note.textContent = NOTE[e];
  (function (C, A, L) { var p = function (a, ar) { a.q.push(ar); }; var d = C.document;
    C.Cal = C.Cal || function () { var cal = C.Cal; var ar = arguments;
      if (!cal.loaded) { cal.ns = {}; cal.q = cal.q || []; d.head.appendChild(d.createElement("script")).src = A; cal.loaded = true; }
      if (ar[0] === L) { var api = function () { p(api, arguments); }; var namespace = ar[1]; api.q = api.q || [];
        if (typeof namespace === "string") { cal.ns[namespace] = cal.ns[namespace] || api; p(cal.ns[namespace], ar); p(cal, ["initNamespace", namespace]); } else p(cal, ar); return; }
      p(cal, ar); };
  })(window, "https://app.cal.com/embed/embed.js", "init");
  Cal("init", { origin: "https://app.cal.com" });
  Cal("inline", { elementOrSelector: "#cal-embed", calLink: "mathified/" + e, layout: "month_view" });
  Cal("ui", { hideEventTypeDetails: false, layout: "month_view" });
})();
