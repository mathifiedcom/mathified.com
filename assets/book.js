// On-site booking page: embeds Cal.com inline so visitors stay on mathified.com.
// ?e=assessment | session-30 | session-55 | member-session
(function () {
  var ALLOWED = { "assessment": 1, "session-30": 1, "session-55": 1, "member-session": 1, "member-session-30": 1, "group": 1 };
  var e = new URLSearchParams(location.search).get("e") || "assessment";
  if (!ALLOWED[e]) e = "assessment";
  // 55-minute singles are bought on Stripe first (1 session), then booked as a plan/pack session.
  // Only reschedules of older paid 55-minute bookings still use this page.
  if ((e === "session-55" || e === "session-30") && !new URLSearchParams(location.search).get("reschedule")) { location.replace("single-sessions.html"); return; }
  var NOTE = {
    "assessment": "Free 15-minute assessment. We offer assessments every Friday, 4:30 to 6:00 PM Pacific.",
    "session-30": "30-minute tutoring session, $35. Paid securely when you book.",
    "session-55": "55-minute tutoring session, $55. Paid securely when you book.",
    "group": "Group session for 2 to 4 students (minimum 2), 55 minutes. Uses one group seat per student. If only one student books, it becomes a private session at $55, or you can cancel.",
    "member-session-30": "30-minute session: this uses one of your 30-minute sessions. No payment at booking.",
    "member-session": "Plan and pack members: this uses one of your included sessions. No payment at booking."
  };
  var qs = new URLSearchParams(location.search);
  var resUid = (qs.get("reschedule") || "").replace(/[^A-Za-z0-9_-]/g, "");
  var cancelUid = (qs.get("cancel") || "").replace(/[^A-Za-z0-9_-]/g, "");
  var note = document.getElementById("cal-note");
  if (note) note.textContent = NOTE[e];
  var box = document.getElementById("cal-embed");
  function block(html) {
    if (note) note.textContent = "";
    box.style.minHeight = "0";
    box.innerHTML = '<div class="card center" style="max-width:560px;margin:0 auto">' + html + '</div>';
  }
  if (cancelUid) {
    // Cal.com's own cancel page, shown inside this page so the family stays on mathified.com.
    if (note) note.textContent = "Cancel your session. Cancelling 24 or more hours ahead returns your session to your balance.";
    box.style.minHeight = "560px";
    box.innerHTML = '<iframe title="Cancel session" src="https://app.cal.com/booking/' + cancelUid + '?cancel=true&embed=true" style="width:100%;height:640px;border:0;border-radius:12px"></iframe>' +
      '<p id="cal-cx" class="center small" style="margin-top:12px"></p>';
    // Step tracker. Steps advance only on real events: Cal.com messages, then our database showing the change.
    var cx = document.getElementById("cal-cx"), prog = null, leaving = false;
    if (window.MMProg) prog = MMProg.create((note || cx).parentNode, ["Press the cancel button in the box", "Session cancelled", "Opening My Mathified"], { before: note || cx, hint: "Usually a few seconds" });
    window.__calMsgs = [];
    window.addEventListener("message", function (ev) {
      var h = ""; try { h = new URL(ev.origin).hostname; } catch (x) {}
      if (!/cal\.com$/.test(h)) return;
      var s = ""; try { s = typeof ev.data === "string" ? ev.data : JSON.stringify(ev.data); } catch (x) {}
      window.__calMsgs.push(s.slice(0, 300));
      if (/"type":"bookingCancelled"/.test(s) && !leaving) {
        // Cal.com confirmed the cancellation. Our database hears about it a few seconds later, so go back now
        // and let My Mathified show the sync while it catches up.
        leaving = true;
        try { sessionStorage.setItem("mm_pending", String(Date.now())); } catch (x) {}
        if (prog) { prog.set(2); prog.note("Cancelled. Your balance will update in a moment."); }
        setTimeout(function () { location.href = "my-mathified.html"; }, 900);
      }
    });
    var frame = box.querySelector("iframe"), loads = 0;
    if (frame) frame.addEventListener("load", function () { loads++; window.__calMsgs.push("iframe load " + loads);  });
    // Once Cal.com cancels it, our database updates within seconds (webhook). Watch for that, then go back.
    if (window.supabase) {
      var sbx = supabase.createClient("https://fijgmqeqgzhngewtsqhg.supabase.co", "sb_publishable_KZd7iG67eWt_nXC5EhZu1Q_M_N3wMdx");
      var tries = 0, timer = setInterval(async function () {
        if (++tries > 600) { clearInterval(timer); return; }
        try {
          var r = await sbx.from("bookings").select("status").eq("cal_uid", cancelUid).maybeSingle();
          if (r.data && r.data.status !== "booked" && !leaving) {
            clearInterval(timer); leaving = true;
            if (prog) prog.finish("Session cancelled. Taking you back to My Mathified…");
            else if (cx) cx.innerHTML = "<strong>Session cancelled.</strong> Taking you back to My Mathified&hellip;";
            setTimeout(function () { location.href = "my-mathified.html"; }, 900);
          }
        } catch (e) {}
      }, 1000);
    }
    return;
  }
  if (resUid && note) note.textContent = "Pick a new time. Your session stays the same, nothing extra is used.";
  // Booking is for signed-in families only: show Google sign-in right here, then reload with the calendar.
  function gate() {
    block('<h3>Sign in to book</h3><p>Use your Google account. New here? Signing in creates your Mathified account.</p>' +
      '<div id="book-google" style="display:flex;justify-content:center;min-height:44px;margin:14px 0"></div>' +
      '<p class="small" style="margin:0 0 10px"><a href="#" id="book-google-redirect">Google window not opening? Sign in here instead</a></p>' +
      '<p class="small">No Google account? <a href="https://accounts.google.com/signup" target="_blank" rel="noopener">Create one here</a>, then come back and sign in.</p>' +
      '<p class="fine">By signing in you agree to our <a href="terms.html">Terms</a> and <a href="privacy.html">Privacy Policy</a>. Button missing inside Instagram or Facebook? Open this page in Safari or Chrome.</p>');
    var gr = document.getElementById("book-google-redirect");
    if (gr) gr.addEventListener("click", function (ev) {
      ev.preventDefault();
      sb.auth.signInWithOAuth({ provider: "google", options: {
        redirectTo: location.origin + location.pathname + location.search,
        queryParams: { prompt: "select_account" } } });
    });
    var tries = 0;
    (function render() {
      var el = document.getElementById("book-google");
      if (!(window.google && google.accounts && google.accounts.id)) {
        if (++tries > 50) { el.innerHTML = '<a class="btn btn-gold" href="my-mathified.html">Sign in</a>'; return; }
        return setTimeout(render, 200);
      }
      google.accounts.id.initialize({
        client_id: "76301688220-8nujd5tgsar6d7rm1fagli4ng6jk95aq.apps.googleusercontent.com",
        callback: async function (resp) {
          var r = await sb.auth.signInWithIdToken({ provider: "google", token: resp.credential });
          if (r.error) alert("Sign-in failed: " + r.error.message); else location.reload();
        }
      });
      google.accounts.id.renderButton(el, { theme: "filled_blue", size: "large", text: "signin_with", shape: "pill", width: 280 });
    })();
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
  // Seated group events take one person per seat, so no guest invite there.
  // Group seats: Cal.com takes one seat per email, so each seat is booked in the student's own name and
  // Google email (the student gets the invite). The seat still comes from the parent's account.
  if (e === "group" && who && who.guest) { cfg.email = who.guest; if (who.guestName) cfg.name = who.guestName; }
  if (e !== "group" && who && who.guest && who.guest.toLowerCase() !== (who.email || "").toLowerCase()) cfg.guests = [who.guest];
  if (resUid) cfg.rescheduleUid = resUid;
  Cal("inline", { elementOrSelector: "#cal-embed", calLink: "mathified/" + e + (resUid ? "?rescheduleUid=" + resUid : ""), layout: "month_view", config: cfg });
  Cal("ui", { hideEventTypeDetails: false, layout: "month_view" });
  if (who) {
    // Signed-in family: once the booking (or reschedule) is confirmed, go back to My Mathified.
    var done = false, calOk = false, payBar = null;
    // Paid session, time just chosen: pin a tracker inside the sticky header so it stays in view while paying.
    var paying = function () {
      if (done || payBar || !window.MMProg) return;
      var head = document.querySelector("header");
      if (!head) return;
      payBar = MMProg.create(head, ["Time chosen", "Pay in the box below", "Opening My Mathified"], {});
      payBar.el.classList.add("mm-prog-pinned");
      payBar.set(1); payBar.note("We move you to your sessions after payment.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    };
    var go = function () {
      if (done) return; done = true;
      if (payBar) {
        // Paid session: the pinned bar is already showing. Finish it and leave Cal.com's receipt on screen.
        payBar.set(2); payBar.note("Booked. Taking you there now.");
        setTimeout(function () { location.href = "my-mathified.html"; }, 900);
        return;
      }
      if (note) note.innerHTML = "<strong>" + (resUid ? "Rescheduled." : "Booked.") + "</strong> Taking you back to My Mathified&hellip;";
      window.scrollTo({ top: 0, behavior: "smooth" });
      if (window.MMProg && box) { box.style.minHeight = "0"; box.innerHTML = ""; var pg = MMProg.create(box, ["Time chosen", resUid ? "Reschedule confirmed by Cal.com" : "Booking confirmed by Cal.com", "Opening My Mathified"], {}); pg.set(2); }
      setTimeout(function () { location.href = "my-mathified.html"; }, 900);
    };
    // Cal.com confirms before our database has the booking. Wait for the database (usually 2 to 6 seconds)
    // so My Mathified shows the new booking right away; give up waiting after 20 seconds.
    var back = function () {
      if (done || calOk) return; calOk = true;
      try { sessionStorage.setItem("mm_pending", String(Date.now())); } catch (err) {}
      go();
    };
    // Paid sessions: Cal.com sends "booking successful" BEFORE the payment step, so leaving on it would
    // pull the family away before they can pay. For those, only the database check below sends them back,
    // and the database hears about the booking only after payment.
    var needsPay = !resUid && (e === "session-30" || e === "session-55");  // only older Cal.com-paid events; everything new is prepaid on Stripe
    try {
      Cal("on", { action: "bookingSuccessfulV2", callback: needsPay ? paying : back });
      Cal("on", { action: "bookingSuccessful", callback: needsPay ? paying : back });
    } catch (err) {}
    // Backup: our database records the booking within seconds of Cal.com confirming it.
    var t0 = new Date(Date.now() - 5000).toISOString(), n = 0;
    var poll = setInterval(async function () {
      if (done || ++n > 600) { clearInterval(poll); return; }
      try {
        var hit = false;
        if (resUid) {
          var r1 = await sb.from("bookings").select("cal_uid").eq("cal_uid", resUid).eq("status", "booked").maybeSingle();
          hit = !r1.error && !r1.data;
        } else {
          var r2 = await sb.from("bookings").select("cal_uid").eq("family_id", who.id).eq("status", "booked").gt("created_at", t0).limit(1);
          hit = !r2.error && r2.data && r2.data.length > 0;
        }
        if (hit) { clearInterval(poll); go(); }
      } catch (err) {}
    }, 1000);
  }
  }
  if (!window.supabase) { block('<h3>Booking did not load</h3><p>Refresh this page, or email support@mathified.com.</p>'); return; }
  var sb = supabase.createClient(
    "https://fijgmqeqgzhngewtsqhg.supabase.co",
    "sb_publishable_KZd7iG67eWt_nXC5EhZu1Q_M_N3wMdx"
  );
  // Prepaid bookings use the matching kind of session: 55-minute, 30-minute or group seat.
  var POOL = { "member-session": "55", "member-session-30": "30", "group": "group" };
  var gated = !!POOL[e] && !resUid;
  box.innerHTML = '<p class="center">Loading...</p>';
  (async function () {
    var who = null;
    try {
      var s = await sb.auth.getSession();
      var sess = s.data && s.data.session;
      if (!sess) { gate(); return; }
      box.innerHTML = "";
      if (sess) {
        var m = sess.user.user_metadata || {};
        who = { id: sess.user.id, email: sess.user.email, name: m.full_name || m.name || "" };
        var st = await sb.from("students").select("name,google_email").eq("family_id", sess.user.id).order("created_at");
        who.students = (st.data || []).filter(function (x) { return x.google_email; });
      }
      if (gated) {
        // Member sessions use credits, so only families with credits left can book here.
        var bal = await sb.from("family_pools").select("credits_left").eq("family_id", sess.user.id).eq("pool", POOL[e]).maybeSingle();
        var left = (bal.data && bal.data.credits_left) || 0;
        if (left <= 0) {
          var what = POOL[e] === "30" ? ["30-minute sessions", '<a class="btn btn-gold" href="single-sessions.html">Get 30 Minutes</a>']
                   : POOL[e] === "group" ? ["group seats", '<a class="btn btn-gold" href="single-sessions.html">Get Group Seats</a>']
                   : ["sessions", '<a class="btn btn-gold" href="plans.html">See monthly plans</a> <a class="btn btn-outline" href="single-sessions.html">Single sessions and the 5-pack</a>'];
          block('<h3>You have no ' + what[0] + ' left</h3><p>Get more first, then pick your time here.</p><p>' + what[1] + '</p><p class="fine">Already paid? It can take a minute to show up. Refresh My Mathified, or email support@mathified.com.</p>');
          return;
        }
        box.innerHTML = "";
      }
    } catch (err) { gate(); return; }
    var kids = (who && who.students) || [];
    if (kids.length === 1) { who.guest = kids[0].google_email; who.guestName = kids[0].name; init(who); return; }
    if (kids.length > 1) {
      if (note) note.textContent = "";
      box.style.minHeight = "0";
      box.innerHTML = '<div class="card center" style="max-width:560px;margin:0 auto"><h3>Who is this session for?</h3><p><select id="cal-kid" style="font-size:1rem;padding:8px">' +
        kids.map(function (k, i) { return '<option value="' + i + '">' + k.name.replace(/</g, "&lt;") + "</option>"; }).join("") +
        '</select></p><p class="small">We add your student to the session so it appears on their calendar.</p><p><button id="cal-go" class="btn btn-gold" type="button">Continue to pick a time</button></p></div>';
      document.getElementById("cal-go").addEventListener("click", function () {
        who.guest = kids[+document.getElementById("cal-kid").value].google_email; who.guestName = kids[+document.getElementById("cal-kid").value].name;
        box.innerHTML = ""; box.style.minHeight = "680px"; if (note) note.textContent = NOTE[e]; init(who);
      });
      return;
    }
    init(who);
  })();
})();
