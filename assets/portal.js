// My Mathified portal: Google sign-in (Supabase Auth), credits, students.
// The publishable key is meant to be public; Row Level Security protects the data.
(function () {
  var sb = supabase.createClient(
    "https://fijgmqeqgzhngewtsqhg.supabase.co",
    "sb_publishable_KZd7iG67eWt_nXC5EhZu1Q_M_N3wMdx"
  );
  var $ = function (id) { return document.getElementById(id); };
  function show(which) {
    $("mm-loading").hidden = true;
    $("mm-signed-out").hidden = which !== "out";
    if ($("mm-sub")) $("mm-sub").textContent = which === "out" ? "For parents and students. Sign in or create your account to book and manage sessions." : "Your sessions, students and bookings in one place.";
    $("mm-signed-in").hidden = which !== "in";
    if (window.mmNavAcct) mmNavAcct(which === "in");
  }
  function esc(t) { var d = document.createElement("div"); d.textContent = t || ""; return d.innerHTML; }

  function profileView(complete) {
    var pf = $("mm-profile");
    $("mm-profile-view").hidden = !complete;
    pf.hidden = complete;
    $("mm-profile-hint").hidden = complete || !!pf.phone.value.trim();
    $("mm-profile-card").classList.toggle("needs-info", !complete);
    if (complete) $("mm-profile-line").textContent = pf.name.value.trim() + " \u00b7 " + pf.phone.value.trim() + " \u00b7 Terms accepted";
  }
  var addOpen = false;
  function addView(count) {
    $("mm-add").hidden = count > 0 && !addOpen;
    $("mm-add-toggle").hidden = !(count > 0 && !addOpen);
    $("mm-add-cancel").hidden = count === 0;
  }
  var TYPE = { "member-session": "Tutoring session", "member-session-30": "30-minute session", "session-30": "30-minute session", "session-55": "55-minute session", "assessment": "Free assessment", "group": "Group session" };
  var calw = null;
  async function loadUpcoming(user) {
    var sr = await sb.from("students").select("name,google_email").eq("family_id", user.id);
    var who = {}; (sr.data || []).forEach(function (s) { if (s.google_email) who[s.google_email.toLowerCase()] = s.name.split(" ")[0]; });
    var r = await sb.from("bookings").select("cal_uid,event_type,starts_at,attendee_email").eq("family_id", user.id).eq("status", "booked")
      .gte("starts_at", new Date().toISOString()).order("starts_at");
    var list = r.data || [];
    $("mm-upcoming").hidden = !list.length;
    if (window.MMCal) {
      if (!calw) calw = MMCal.create($("mm-cal"), { onDay: function (k) {
        Array.prototype.forEach.call(document.querySelectorAll("#mm-up-list li"), function (li) { li.classList.toggle("hl", !!k && li.getAttribute("data-day") === k); });
      } });
      calw.setEvents(list.map(function (x) { return { start: x.starts_at }; }));
      if (!calw.openLoaded) { calw.openLoaded = true;
        sb.functions.invoke("blackout", { body: { action: "open" } }).then(function (r) {
          if (r && r.data && r.data.result === "ok") calw.setOpen(r.data);
        }).catch(function () {}); }
    }
    $("mm-up-list").innerHTML = list.map(function (x) {
      var when = new Date(x.starts_at);
      var txt = when.toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
      var far = when.getTime() - Date.now() >= 24 * 3600 * 1000;
      var ev = encodeURIComponent(x.event_type), uid = encodeURIComponent(x.cal_uid);
      return '<li data-day="' + (window.MMCal ? MMCal.dayKey(x.starts_at) : "") + '"><span><strong>' + esc(txt) + "</strong> <span class=\"small\">" + esc(TYPE[x.event_type] || "Session") +
        (x.event_type === "group" ? " &middot; " + esc(who[(x.attendee_email || "").toLowerCase()] || "you") : "") + "</span></span>" +
        (x.event_type === "group" ? '<span class="small">To change a group seat, <a href="contact.html">contact us</a>.</span></li>' :
        '<span class="btn-row">' +
        (far ? '<a class="btn btn-outline btn-sm" href="book.html?e=' + ev + "&reschedule=" + uid + '">Reschedule</a>' : "") +
        '<a class="btn btn-outline btn-sm" href="book.html?cancel=' + uid + '">Cancel</a>' +
        (far ? "" : '<span class="small">Under 24 hours: cancelling uses the session.</span>') +
        "</span></li>");
    }).join("");
    return list;
  }
  var syncStarted = false;
  // After a booking or reschedule we return here before Cal.com has told our database (a few seconds).
  // Watch for the change and refresh the sessions and balance by themselves.
  function watchPending(user, list0) {
    var t0 = 0;
    try { t0 = +sessionStorage.getItem("mm_pending") || 0; sessionStorage.removeItem("mm_pending"); } catch (e) {}
    if (!t0 || Date.now() - t0 > 60000) return;
    var sig = function (l) { return (l || []).map(function (x) { return x.cal_uid; }).join(","); };
    var s0 = sig(list0);
    var card = $("mm-credits").closest(".card") || $("mm-credits").parentNode;
    var prog = window.MMProg ? MMProg.create(card.parentNode, ["Change confirmed by Cal.com", "Updating your sessions and balance", "Up to date"], { before: card, hint: "Usually a few seconds" }) : null;
    if (prog) prog.set(1);
    var n = 0, iv = setInterval(async function () {
      n++;
      try {
        var l = await loadUpcoming(user);
        await refreshBal(user);
        if (sig(l) !== s0) { clearInterval(iv); if (prog) { prog.finish("Your sessions are up to date."); setTimeout(function () { prog.remove(); }, 3500); } return; }
      } catch (e) {}
      if (n >= 20) { clearInterval(iv); if (prog) prog.note("Still syncing. Refresh this page in a few seconds to see the change."); }
    }, 1500);
  }
  // Sessions left by type: 55-minute (the big number), plus 30-minute and group seats when the family has any.
  async function refreshBal(user) {
    var r = await sb.from("family_pools").select("pool,credits_left").eq("family_id", user.id);
    var by = {}; (r.data || []).forEach(function (x) { by[x.pool] = x.credits_left; });
    $("mm-credits").textContent = by["55"] || 0;
    var L = window.MATHIFIED_LINKS || {}, parts = [];
    if ((by["30"] || 0) > 0) parts.push("<strong>" + by["30"] + "</strong> 30-minute session" + (by["30"] === 1 ? "" : "s") + ' &middot; <a href="' + (L.book30 || "book.html?e=member-session-30") + '">Book one</a>');
    if ((by["group"] || 0) > 0) parts.push("<strong>" + by["group"] + "</strong> group seat" + (by["group"] === 1 ? "" : "s") + ' &middot; <a href="' + (L.bookGroup || "book.html?e=group") + '">Book a group time</a>');
    var o = $("mm-other"); if (o) { o.innerHTML = parts.join("<br>"); o.hidden = !parts.length; }
  }
  async function load(user) {
    show("in");
    try { localStorage.setItem("mm_email", user.email); } catch (e) {}
    var qs = new URLSearchParams(location.search), nx = qs.get("next"), L = window.MATHIFIED_LINKS || {};
    if (nx && L[nx] && L[nx].indexOf("https://buy.stripe.com/") === 0) {
      // Came from a plan or pack Buy button: show the step at the top, then go on to Stripe checkout.
      var nb = $("mm-next");
      if (nb) { nb.hidden = false; nb.innerHTML = ""; if (window.MMProg) { var pg = MMProg.create(nb, ["Signed in", "Opening secure checkout", "Pay on Stripe"], {}); pg.set(1); pg.note("Taking you to checkout now."); } }
      $("mm-signed-in").hidden = true;
      window.scrollTo({ top: 0 });
      try { history.replaceState(null, "", "my-mathified.html"); } catch (e) {}
      setTimeout(function () { location.replace(L[nx] + "?prefilled_email=" + encodeURIComponent(user.email)); }, 700);
      return;
    }
    if ($("mm-next")) $("mm-next").hidden = true;
    var m = user.user_metadata || {};
    $("mm-name").textContent = m.full_name || m.name || user.email;
    $("mm-email").textContent = user.email;
    await refreshBal(user);
    var list0 = await loadUpcoming(user);
    if (!syncStarted) { syncStarted = true; watchPending(user, list0); }
    var adm = await sb.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
    $("mm-admin").hidden = !adm.data;
    var fam = await sb.from("families").select("parent_name,phone,terms_accepted_at").eq("id", user.id).maybeSingle();
    var pf = $("mm-profile");
    if (pf && fam.data) {
      pf.name.value = fam.data.parent_name || m.full_name || m.name || "";
      pf.phone.value = fam.data.phone || "";
      pf.terms.checked = !!fam.data.terms_accepted_at; pf.dataset.termsAt = fam.data.terms_accepted_at || "";
      profileView(!!(fam.data.parent_name && fam.data.phone && fam.data.terms_accepted_at));
    }
    var st = await sb.from("students").select("id,name,grade,phone,google_email,classroom_status,meet_link,meeting_mode,schedule_note,work_state").eq("family_id", user.id).order("created_at");
    var cm = await sb.from("class_members").select("student_id,status,classes(name,link,kind,start_work_link)");
    var students = st.data || [];
    renderSteps(user, students, cm.data || []);
    $("mm-students").innerHTML = students.map(function (s) {
      var cls = (cm.data || []).filter(function (m) { return m.student_id === s.id && m.classes; });
      var extra = "";
      if (s.schedule_note) extra += ' <span class="small">Sessions: ' + esc(s.schedule_note) + "</span>";
      if (s.meet_link) extra += ' <a class="btn btn-navy btn-sm" target="_blank" rel="noopener" href="' + esc(s.meet_link) + '">Join my session</a>';
      cls.forEach(function (m) {
        extra += ' <a class="btn btn-outline btn-sm" target="_blank" rel="noopener" href="' + esc(m.classes.link) + '">' +
          esc(m.classes.kind === "shared" ? m.classes.name : "Google Classroom") + "</a>" +
          (m.status === "invited" ? ' <span class="small">(check ' + esc(s.google_email) + " for the invite)</span>" : "");
      });
      return "<li><strong>" + esc(s.name) + "</strong>" + (s.grade ? ", grade " + esc(s.grade) : "") + (s.phone ? " · " + esc(s.phone) : "") +
        (s.google_email ? " (" + esc(s.google_email) + ")" : " (no Google email yet)") +
        (extra ? '<div class="btn-row" style="margin-top:6px">' + extra + "</div>" : "") +
        '<div class="small" style="margin-top:4px"><a href="#" data-chmail="' + s.id + '">Change Google email</a> · <a href="#" data-rmstu="' + s.id + '">Remove student</a></div></li>';
    }).join("") || "<li>No students yet. Add one below.</li>";
    addView(students.length);
    // Set up class + private Meet room for any student not done yet (server checks payment).
    var todo = students.filter(function (s) { return s.google_email && (s.classroom_status === "none" || !s.meet_link) && !tried[s.id]; });
    if (todo.length) {
      for (var i = 0; i < todo.length; i++) { tried[todo[i].id] = 1; await setup(todo[i].id); }
      return load(user);
    }
  }
  var tried = {};
  // Getting-ready checklist: Join your class, Upload your work, Book your first session.
  // Shown per student with a private class, until all three are done.
  var statusAsked = false;
  async function renderSteps(user, students, members) {
    var box = $("mm-steps"); if (!box) return;
    var bk = await sb.from("bookings").select("id", { count: "exact", head: true }).eq("family_id", user.id).in("status", ["booked", "completed"]);
    var booked = (bk.count || 0) > 0, L = window.MATHIFIED_LINKS || {};
    var rows = students.map(function (s) {
      var m = members.find(function (x) { return x.student_id === s.id && x.classes && x.classes.kind === "private"; });
      if (!m) return null;
      var joined = m.status === "joined", up = s.work_state === "turned_in" || s.work_state === "returned";
      if (joined && up && booked) return null;
      var li = function (done, label, act) {
        return '<li class="' + (done ? "done" : "") + '"><span class="mm-tick" aria-hidden="true">' + (done ? "\u2713" : "") + "</span><span><strong>" + label + "</strong>" + (done ? "" : act) + "</span></li>";
      };
      var first = String(s.name || "").split(" ")[0];
      return '<div class="mm-steps-one">' + (students.length > 1 ? '<p class="mm-steps-who">' + esc(first) + "</p>" : "") + "<ol>" +
        li(joined, "Join your class", ' <span class="small">Open the Google Classroom invite sent to ' + esc(s.google_email) + ' and tap Join. <a target="_blank" rel="noopener" href="' + esc(m.classes.link) + '">Open Classroom</a></span>') +
        li(up, "Upload your current work", ' <span class="small">Photos of 2 pieces of current math, so Grace can plan before you meet. ' +
          (m.classes.start_work_link ? '<a target="_blank" rel="noopener" href="' + esc(m.classes.start_work_link) + '">Open the assignment</a>' : "") + "</span>") +
        li(booked, "Book your first session", ' <a class="btn btn-gold btn-sm" href="' + esc(L.bookSubscriber || "book.html?e=member-session") + '">Book now</a>') +
        "</ol></div>";
    }).filter(Boolean);
    box.querySelector(".mm-steps-body").innerHTML = rows.join("");
    box.hidden = !rows.length;
    // Ask Google once per visit whether the student joined or turned the work in, then redraw if anything changed.
    if (rows.length && !statusAsked) {
      statusAsked = true;
      sb.functions.invoke("classroom", { body: { action: "status" } }).then(function (r) {
        var d = r && r.data; if (d && (d.joined || d.turned_in)) load(user);
      }).catch(function () {});
    }
  }
  // Big, colored feedback banner at the top of the students card. kind: wait | ok | err
  function say(text, kind) {
    var m = $("mm-msg");
    m.textContent = text || "";
    m.className = text ? "msg-box msg-" + (kind || "ok") : "";
    if (text) m.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  document.addEventListener("click", async function (e) {
    var a = e.target.getAttribute && e.target.getAttribute("data-chmail");
    var b = e.target.getAttribute && e.target.getAttribute("data-rmstu");
    if (!a && !b) return;
    e.preventDefault();
    var u = (await sb.auth.getUser()).data.user;
    var body;
    if (a) {
      var em = prompt("New Google email for this student. Use a personal Google account, not a school-issued one (schools block outside invitations).");
      if (!em || !em.trim()) return;
      body = { action: "change_email", student_id: a, email: em.trim() };
    } else {
      if (!confirm("Remove this student? Their Google Classroom class and session room will be deleted.")) return;
      body = { action: "remove_student", student_id: b };
    }
    say("Updating… one moment.", "wait");
    var r = await sb.functions.invoke("classroom", { body: body });
    var d = r.data || {};
    if (d.result === "ok") say(a ? "\u2705 Email changed. A new Google Classroom invite is on its way." : "\u2705 Student removed.", "ok");
    else if (d.result === "not_paid") say("\u2705 Email changed. The class and session room are created once you have a plan or pack.", "ok");
    else if (d.result === "bad_email") say("\u26a0\ufe0f That email doesn't look right. Please check it and try again.", "err");
    else say("\u26a0\ufe0f Could not finish: " + (d.error || d.result || "please try again") + (/domain/i.test(String(d.error || "")) ? " This looks like a school-managed account. Please use a personal Google account instead." : ""), "err");
    load(u);
  });
  async function setup(id) {
    var r = await sb.functions.invoke("classroom", { body: { action: "provision", student_id: id } });
    var d = r.data || {};
    if (d.result === "error") say("\u26a0\ufe0f We couldn't set up Google Classroom for this student yet. " + (/domain/i.test(String(d.error || "")) ? "This looks like a school-managed account, which blocks outside invitations. Please use a personal Google account: choose Change Google email below." : "Grace will finish it for you."), "err");
    return d;
  }

  // Google's own Sign in with Google button: the Google window runs from this site's
  // address (mathified.com), not supabase.co. Google returns an ID token; Supabase verifies it.
  var GOOGLE_CLIENT_ID = "76301688220-8nujd5tgsar6d7rm1fagli4ng6jk95aq.apps.googleusercontent.com";
  function renderGoogle() {
    if (!(window.google && google.accounts && google.accounts.id)) return setTimeout(renderGoogle, 200);
    google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: async function (resp) {
        var r = await sb.auth.signInWithIdToken({ provider: "google", token: resp.credential });
        if (r.error) alert("Sign-in failed: " + r.error.message);
      }
    });
    google.accounts.id.renderButton($("mm-google"), { theme: "filled_blue", size: "large", text: "signin_with", shape: "pill", width: 360 });
  }
  // No-popup Google sign-in: the whole page goes to Google and comes back here.
  // For browsers that block or break the Google window (in-app browsers, strict popup blockers).
  function googleRedirect(e) {
    if (e) e.preventDefault();
    sb.auth.signInWithOAuth({ provider: "google", options: {
      redirectTo: location.origin + location.pathname + location.search,
      queryParams: { prompt: "select_account" } } });
  }
  if ($("mm-google-redirect")) $("mm-google-redirect").addEventListener("click", googleRedirect);
  renderGoogle();
  $("mm-signout").addEventListener("click", async function () { await sb.auth.signOut(); try { localStorage.removeItem("mm_email"); } catch (e) {} show("out"); });
  var selfBox = $("mm-self");
  // Parent-email note: shows when a parent types their own Google email for a student (allowed).
  var meEmail = "";
  function addHints() {
    var f = $("mm-add"); if (!f) return;
    var self = !!(selfBox && selfBox.checked);
    var em = (f.google_email.value || "").trim().toLowerCase();
    if ($("mm-gacct")) $("mm-gacct").hidden = self;
    if ($("mm-parent-note")) $("mm-parent-note").hidden = self || !em || !meEmail || em !== meEmail;
  }
  if ($("mm-add")) $("mm-add").google_email.addEventListener("input", addHints);
  sb.auth.getUser().then(function (r) { var u = r.data && r.data.user; meEmail = u && u.email ? u.email.toLowerCase() : ""; addHints(); });
  if (selfBox) selfBox.addEventListener("change", async function () {
    var f = $("mm-add"), u = (await sb.auth.getUser()).data.user, pf = $("mm-profile");
    meEmail = (u.email || "").toLowerCase();
    if (selfBox.checked) {
      f.name.value = (pf && pf.name.value.trim()) || (u.user_metadata && (u.user_metadata.full_name || u.user_metadata.name)) || "";
      f.google_email.value = u.email;
      f.phone.value = (pf && pf.phone.value.trim()) || "";
    } else { f.name.value = ""; f.google_email.value = ""; f.phone.value = ""; }
    addHints();
  });
  $("mm-add").addEventListener("submit", async function (e) {
    e.preventDefault();
    var f = e.target, u = (await sb.auth.getUser()).data.user;
    var r = await sb.from("students").insert({
      family_id: u.id, name: f.name.value.trim(), grade: f.grade.value.trim() || null,
      phone: f.phone.value.trim() || null,
      google_email: f.google_email.value.trim() || null,
      is_self: !!(selfBox && selfBox.checked)
    });
    if (r.error) say("\u26a0\ufe0f Could not save: " + r.error.message, "err");
    else say("\u2705 Student added." + (f.google_email.value.trim() ? " If you have a plan or pack, their Google Classroom invite, private session room and welcome email are being set up now." : ""), "ok");
    if (!r.error) { addOpen = false; f.reset(); addHints(); load(u); }
  });

  var manage = $("mm-manage");
  if (manage) manage.addEventListener("click", async function (e) {
    var fallback = manage.href, msg = $("mm-manage-msg");
    e.preventDefault();
    msg.textContent = "Opening your billing page...";
    try {
      var r = await sb.functions.invoke("portal", { body: {} });
      var d = r.data || {};
      if (d.result === "ok" && d.url) { location.href = d.url; return; }
      if (d.result === "no_customer") { msg.textContent = "You don't have a plan or paid order yet, so there is nothing to manage."; return; }
    } catch (err) {}
    msg.textContent = "";
    location.href = fallback;
  });
  $("mm-profile-edit").addEventListener("click", function (e) { e.preventDefault(); $("mm-profile-view").hidden = true; $("mm-profile").hidden = false; });
  $("mm-add-toggle").addEventListener("click", function () { addOpen = true; addView(1); $("mm-add").scrollIntoView({ block: "nearest", behavior: "smooth" }); });
  $("mm-add-cancel").addEventListener("click", function () { addOpen = false; $("mm-add").reset(); addHints(); addView(1); });
  var prof = $("mm-profile");
  if (prof) prof.addEventListener("submit", async function (e) {
    e.preventDefault();
    var u = (await sb.auth.getUser()).data.user;
    var r = await sb.from("families").update({ parent_name: prof.name.value.trim(), phone: prof.phone.value.trim() || null, terms_accepted_at: prof.dataset.termsAt || new Date().toISOString() }).eq("id", u.id);
    var ok = $("mm-profile-msg");
    if (r.error) { ok.textContent = "Could not save: " + r.error.message; return; }
    prof.dataset.termsAt = prof.dataset.termsAt || new Date().toISOString();
    $("mm-name").textContent = prof.name.value.trim() || $("mm-name").textContent;
    ok.textContent = "";
    profileView(!!(prof.name.value.trim() && prof.phone.value.trim() && prof.terms.checked));
    if (!prof.phone.value.trim()) ok.textContent = "Saved. Please add your phone number too.";
  });

  sb.auth.onAuthStateChange(function (_ev, session) {
    if (session && session.user) load(session.user);
    else { try { localStorage.removeItem("mm_email"); } catch (e) {} show("out"); }
  });
  (function () {
    var qs = new URLSearchParams(location.search);
    if (qs.get("offline") === "1" && $("mm-offline")) $("mm-offline").hidden = false;
    if (qs.get("next") && $("mm-next")) $("mm-next").hidden = false;
  })();
})();
