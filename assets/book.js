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
  var box = document.getElementById("cal-embed");
  function block(html) {
    if (note) note.textContent = "";
    box.style.minHeight = "0";
    box.innerHTML = '<div class="card center" style="max-width:560px;margin:0 auto">' + html + '</div>';
  }
  function init(who) {
  (function (C, A, L) { var p = function (a, ar) { a.q.push(ar); }; var d = C.document;
    C.Cal = C.Cal || function () { var cal = C.Cal; var ar = arguments;
      if (!cal.loaded) { cal.ns = {}; cal.q = cal.q || []; d.head.appendChild(d.createElement("script")).src = A; cal.loaded = true; }
      if (ar[0] === L) { var api = function () { p(api, arguments); }; var namespace = ar[1]; api.q = api.q || [];
        if (typeof namespace === "string") { cal.ns[namespace] = cal.ns[namespace] || api; p(cal.ns[namespace], ar); p(cal, ["initNamespace", namespace]); } else p(cal, ar); return; }
      p(cal, ar); };
  })(window, "https://app.cal.com/embed/embed.js", "init");
  Cal("init", { origin: "https://app.cal.com" });
  var cfg = { layout: "month_view" };
  if (who && who.email) { cfg.email = who.email; if (who.name) cfg.name = who.name; }
  Cal("inline", { elementOrSelector: "#cal-embed", calLink: "mathified/" + e, layout: "month_view", config: cfg });
  Cal("ui", { hideEventTypeDetails: false, layout: "month_view" });
  }
  if (!window.supabase) { init(); return; }
  var sb = supabase.createClient(
    "https://fijgmqeqgzhngewtsqhg.supabase.co",
    "sb_publishable_KZd7iG67eWt_nXC5EhZu1Q_M_N3wMdx"
  );
  var gated = e === "member-session";
  if (gated) box.innerHTML = '<p class="center">Checking your sessions...</p>';
  (async function () {
    var who = null;
    try {
      var s = await sb.auth.getSession();
      var sess = s.data && s.data.session;
      if (sess) {
        var m = sess.user.user_metadata || {};
        who = { email: sess.user.email, name: m.full_name || m.name || "" };
      }
      if (gated) {
        // Member sessions use credits, so only signed-in families with credits left can book here.
        if (!sess) {
          block('<h3>Sign in to book a plan or pack session</h3><p>Sign in with Google to see your sessions left and book.</p><p><a class="btn btn-gold" href="my-mathified.html">Sign in</a></p>');
          return;
        }
        var bal = await sb.from("family_balance").select("credits_left").maybeSingle();
        var left = (bal.data && bal.data.credits_left) || 0;
        if (left <= 0) {
          block('<h3>You have no sessions left</h3><p>Get a 5-session pack or a monthly plan to book more sessions, or book a single session below.</p><p><a class="btn btn-gold" href="plans.html">See plans and packs</a> <a class="btn btn-outline" href="book.html?e=session-55">Book a single session</a></p><p class="fine">Already paid? It can take a minute to show up. Refresh My Mathified, or email support@mathified.com.</p>');
          return;
        }
        box.innerHTML = "";
      }
    } catch (err) { if (gated) box.innerHTML = ""; }
    init(who);
  })();
})();
