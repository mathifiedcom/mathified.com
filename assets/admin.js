// Mathified Admin: one screen for Grace (and Tyne). Same Google sign-in as My Mathified.
// Data access is enforced by Supabase Row Level Security: only users in public.admins see all families.
(function () {
  var sb = supabase.createClient(
    "https://fijgmqeqgzhngewtsqhg.supabase.co",
    "sb_publishable_KZd7iG67eWt_nXC5EhZu1Q_M_N3wMdx"
  );
  var $ = function (id) { return document.getElementById(id); };
  var TZ = "America/Los_Angeles";
  var TYPES = { "member-session": "Plan/Pack session", "member-session-30": "30-min (prepaid)", "session-55": "55-min (paid)", "session-30": "30-min (paid)",
                "group": "Group", "assessment": "Free assessment", "in-person": "In person" };
  var KINDS = { plan_monthly: "Plan sessions", pack5: "5-pack", booking: "Booked", cancel_return: "Cancelled, returned",
                manual: "Manual", single: "Single", group: "Group" };
  var me = null, data = {};

  function esc(t) { var d = document.createElement("div"); d.textContent = t == null ? "" : String(t); return d.innerHTML; }
  function when(ts) {
    return new Date(ts).toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  }
  function day(ts) { return ts ? new Date(ts).toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric" }) : ""; }
  function show(which) {
    ["ad-loading", "ad-signed-out", "ad-denied", "ad-main"].forEach(function (id) { $(id).hidden = id !== which; });
  }

  async function load() {
    var now = new Date(), past = new Date(now - 14 * 864e5), soon = new Date(+now + 75 * 864e5);
    var r = await Promise.all([
      sb.from("families").select("id,parent_name,email,phone,created_at").order("created_at", { ascending: false }),
      sb.from("students").select("id,family_id,name,grade,phone,google_email,is_self,classroom_status,classroom_error,meet_link,meeting_mode,schedule_note,work_state,work_turned_in_at").order("created_at"),
      sb.from("family_pools").select("family_id,pool,credits_left"),
      sb.from("bookings").select("id,family_id,cal_uid,event_type,starts_at,status,attendee_email,note,note_done_at")
        .gte("starts_at", past.toISOString()).lte("starts_at", soon.toISOString()).order("starts_at"),
      sb.from("credit_ledger").select("family_id,delta,kind,expires_at,note,created_at").order("created_at", { ascending: false }).limit(30),
      sb.from("pending_credits").select("email,delta,kind,expires_at,created_at").order("created_at", { ascending: false }),
      sb.from("classes").select("id,name,kind,link,start_work_link").order("created_at"),
      sb.from("class_members").select("class_id,student_id,status,note"),
      sb.from("credit_ledger").select("family_id,note,created_at").ilike("note", "%collect $%").gte("created_at", new Date(Date.now() - 21 * 864e5).toISOString()).order("created_at", { ascending: false })
    ]);
    var err = r.find(function (x) { return x.error; });
    if (err) { $("ad-msg").textContent = "Could not load: " + err.error.message; return; }
    data.families = r[0].data; data.students = r[1].data; data.bookings = r[3].data;
    data.ledger = r[4].data; data.pending = r[5].data;
    data.classes = r[6].data; data.members = r[7].data; data.collect = r[8].data || [];
    data.bal = {}; data.pools = {};
    r[2].data.forEach(function (b) {
      (data.pools[b.family_id] = data.pools[b.family_id] || {})[b.pool] = b.credits_left;
      if (b.pool === "55") data.bal[b.family_id] = b.credits_left;
    });
    data.fam = {}; data.families.forEach(function (f) { data.fam[f.id] = f; });
    render();
    // Once per visit: ask Google who joined and who turned in "Show me the math" (also posts it in any class missing it).
    if (!statusAsked) {
      statusAsked = true;
      sb.functions.invoke("classroom", { body: { action: "status" } }).then(function (x) {
        var d = x && x.data; if (d && (d.joined || d.turned_in || d.posted)) load();
      }).catch(function () {});
    }
  }
  var statusAsked = false;
  function independent(s) { return !!s.is_self; }
  function sameInbox(s) { var f = data.fam[s.family_id]; return !!(f && s.google_email && f.email && s.google_email.toLowerCase() === f.email.toLowerCase()); }
  function parentEmail(s) { return !s.is_self && sameInbox(s); }
  function workLink(s) {
    var m = data.members.find(function (x) { var c = data.classes.find(function (y) { return y.id === x.class_id; }); return x.student_id === s.id && c && c.kind === "private"; });
    var c = m && data.classes.find(function (y) { return y.id === m.class_id; });
    return c ? (c.start_work_link || c.link) : "";
  }

  function extraPools(id) {
    var p = data.pools[id] || {}, s = [];
    if (p["30"]) s.push(p["30"] + " x 30-min");
    if (p["group"]) s.push(p["group"] + " group");
    return s.length ? '<br><span class="small">' + s.join(", ") + "</span>" : "";
  }
  function famName(id, fallback) {
    var f = data.fam[id];
    return f ? (f.parent_name || f.email) : (fallback || "Unknown");
  }

  var calw = null, blockItems = null;
  function render() {
    var now = Date.now();
    var upcoming = data.bookings.filter(function (b) { return new Date(b.starts_at) >= now && b.status === "booked"; });
    var recent = data.bookings.filter(function (b) { return new Date(b.starts_at) < now; }).reverse();
    // A NO CREDITS note is written when the booking is made. Only keep flagging it while the family is still below zero
  // (once they buy a pack or plan the booking is covered). Cancelled bookings never need attention.
    var flagged = data.bookings.filter(function (b) {
      if (b.status === "late_cancel") return true;
      if (!b.note || b.status === "cancelled") return false;
      if (b.note.indexOf("NO CREDITS") === 0) { var pl = b.event_type === "member-session-30" ? "30" : b.event_type === "group" ? "group" : "55"; return b.family_id ? ((data.pools[b.family_id] || {})[pl] || 0) < 0 : true; }
      return true;
    });
    var week = upcoming.filter(function (b) { return new Date(b.starts_at) < now + 7 * 864e5; });
    // Families who registered but have never had a session added (families paying in person): add sessions once paid.
    var fresh = data.families.filter(function (f) { return !data.pools[f.id] && now - new Date(f.created_at) < 90 * 864e5; });
    // Student turned in "Show me the math". Clears when Grace taps Return in Classroom.
    var uploaded = data.students.filter(function (s) { return s.work_state === "turned_in"; });
    // Session ended (start + 1 hour), still booked or completed, no session update sent or skipped yet.
    var notes = data.bookings.filter(function (b) {
      return !b.note_done_at && (b.status === "booked" || b.status === "completed") && b.family_id &&
        new Date(b.starts_at).getTime() + 3600e3 < now && data.students.some(function (s) { return s.family_id === b.family_id; });
    });

    $("ad-tiles").innerHTML = [
      ["Families", data.families.length], ["Students", data.students.length],
      ["Sessions next 7 days", week.length], ["Need attention", flagged.length + fresh.length + data.collect.length + uploaded.length + notes.length],
      ["Paid, not signed in", data.pending.length]
    ].map(function (t) {
      return '<div class="tile"><div class="tile-n">' + t[1] + '</div><div class="tile-l">' + t[0] + "</div></div>";
    }).join("");

    var collectRows = data.collect.map(function (c) {
      var m = /collect \$(\d+(?:\.\d+)?)/i.exec(c.note || "");
      return "<tr><td>Bought " + esc(day(c.created_at)) + "</td><td>At the lesson</td><td>" + esc(famName(c.family_id)) +
        "</td><td>Used the promo code. Collect $" + esc(m ? m[1] : "") + " at the lesson. Sessions are already in their account.</td></tr>";
    }).join("");
    var upRows = uploaded.map(function (s) {
      var lk = workLink(s);
      return "<tr><td>" + esc(day(s.work_turned_in_at)) + "</td><td>Work uploaded</td><td>" + esc(s.name) +
        (independent(s) ? ' <span class="flag flag-ok">Independent</span>' : " (" + esc(famName(s.family_id)) + ")" + (parentEmail(s) ? ' <span class="flag flag-grey">Parent email</span>' : "")) +
        "</td><td>" + (lk ? '<a href="' + esc(lk) + '" target="_blank" rel="noopener">Open it in Classroom</a>. ' : "") +
        "Tap Return there once you have looked it over to clear this.</td></tr>";
    }).join("");
    var noteRows = notes.map(function (b) {
      var kid = data.students.find(function (s) { return s.family_id === b.family_id; });
      return "<tr><td>" + when(b.starts_at) + "</td><td>Note needed</td><td>" + esc(kid ? kid.name : famName(b.family_id)) +
        '</td><td>Send the session update. <button class="btn-sm" data-note="' + b.id + '" data-stu="' + (kid ? kid.id : "") + '">Write update</button> ' +
        '<button class="btn-sm" data-skipnote="' + b.id + '">Skip</button></td></tr>';
    }).join("");
    $("ad-flags").innerHTML = (flagged.length || fresh.length || collectRows || upRows || noteRows) ? noteRows + upRows + collectRows + fresh.map(function (f) {
      return "<tr><td>Signed up " + esc(day(f.created_at)) + "</td><td>New family</td><td>" + esc(f.parent_name || f.email) +
        "</td><td>No sessions yet. Once they pay in person, add their sessions with Adjust on the Students tab.</td></tr>";
    }).join("") + flagged.map(function (b) {
      return "<tr><td>" + when(b.starts_at) + "</td><td>" + esc(TYPES[b.event_type] || b.event_type) + "</td><td>" +
        esc(famName(b.family_id, b.attendee_email)) + "</td><td>" + esc(b.note || "Late cancel (session used)") + "</td></tr>";
    }).join("") : '<tr><td colspan="4">Nothing needs attention.</td></tr>';

    if (window.MMCal) {
      if (!calw) calw = MMCal.create($("ad-cal"), { tz: TZ, onDay: function (k) {
        Array.prototype.forEach.call(document.querySelectorAll("#ad-upcoming tr"), function (tr) { tr.classList.toggle("hl", !!k && tr.getAttribute("data-day") === k); });
      } });
      calw.setEvents(upcoming.map(function (b) { return { start: b.starts_at }; }));
      if (blockItems) calw.setBlocks(blockItems);
      if (!calw.openLoaded) { calw.openLoaded = true;
        sb.functions.invoke("blackout", { body: { action: "open" } }).then(function (r) {
          if (r && r.data && r.data.result === "ok") calw.setOpen(r.data);
        }).catch(function () {}); }
    }
    var upSoon = upcoming.filter(function (b) { return new Date(b.starts_at) < now + 42 * 864e5; });
    $("ad-upcoming").innerHTML = upSoon.length ? upSoon.map(function (b) {
      return '<tr data-day="' + (window.MMCal ? MMCal.dayKey(b.starts_at, TZ) : "") + '"><td>' + when(b.starts_at) + "</td><td>" + esc(TYPES[b.event_type] || b.event_type) + "</td><td>" +
        esc(famName(b.family_id, b.attendee_email)) + '</td><td class="small">' + esc(b.attendee_email) +
        '</td><td><button class="btn-sm" type="button" data-cancel="' + esc(b.cal_uid) + '" data-type="' + esc(b.event_type || "") + '" data-what="' + esc((TYPES[b.event_type] || "session") + ", " + when(b.starts_at) + ", " + famName(b.family_id, b.attendee_email)) + '">Cancel</button></td></tr>';
    }).join("") : '<tr><td colspan="5">No sessions booked in the next 6 weeks.</td></tr>';

    $("ad-recent").innerHTML = recent.length ? recent.map(function (b) {
      var sel = '<select data-booking="' + b.id + '">' + ["booked", "completed", "no_show", "cancelled", "late_cancel"].map(function (s) {
        return "<option" + (s === b.status ? " selected" : "") + ' value="' + s + '">' + s.replace("_", " ") + "</option>";
      }).join("") + "</select>";
      return "<tr><td>" + when(b.starts_at) + "</td><td>" + esc(TYPES[b.event_type] || b.event_type) + "</td><td>" +
        esc(famName(b.family_id, b.attendee_email)) + "</td><td>" + sel + "</td></tr>";
    }).join("") : '<tr><td colspan="4">No sessions in the last 2 weeks.</td></tr>';

    $("ad-families").innerHTML = data.families.length ? data.families.map(function (f) {
      var kids = data.students.filter(function (s) { return s.family_id === f.id; }).map(function (s) {
        var mine = data.members.filter(function (m) { return m.student_id === s.id; });
        var cls = mine.map(function (m) {
          var c = data.classes.find(function (x) { return x.id === m.class_id; }) || {};
          return '<a href="' + esc(c.link) + '" target="_blank" rel="noopener">' + esc(c.kind === "shared" ? c.name : "Class") + "</a> " +
            (m.status === "joined" ? "joined" : m.status === "error" ? '<span class="flag" title="' + esc(m.note) + '">error</span>' : "invited");
        }).join(", ");
        var addSel = data.classes.filter(function (c) { return c.kind === "shared" && !mine.some(function (m) { return m.class_id === c.id; }); });
        return '<label class="small"><input type="checkbox" data-pick="' + s.id + '"' + (s.google_email ? "" : " disabled") + "> </label>" +
          esc(s.name) + (s.grade ? " (gr " + esc(s.grade) + ")" : "") + (independent(s) ? ' <span class="flag flag-ok" title="Signed up for themselves (This student is me)">Independent</span>' : "") + (parentEmail(s) ? ' <span class="flag flag-grey" title="Student uses the parent\'s Google account: everything goes to one inbox">Parent email</span>' : "") +
          (s.work_state === "turned_in" ? ' <span class="flag">work uploaded</span>' : s.work_state === "returned" ? ' <span class="small">work reviewed</span>' : "") + (s.phone ? ' <span class="small">' + esc(s.phone) + "</span>" : "") +
          (s.google_email ? "" : ' <span class="flag">no Google email</span>') +
          (s.classroom_status === "error" ? ' <span class="flag" title="' + esc(s.classroom_error) + '">class error</span>' : "") +
          '<div class="small">' + (cls || "No class yet") +
          (s.meet_link ? ' · <a href="' + esc(s.meet_link) + '" target="_blank" rel="noopener">Meet room</a>' : "") + "</div>" +
          '<div class="btn-row" style="margin:4px 0">' +
            '<select data-mode="' + s.id + '"><option value="online"' + (s.meeting_mode === "online" ? " selected" : "") + '>Online only</option><option value="in_person"' + (s.meeting_mode === "in_person" ? " selected" : "") + '>In person (note)</option><option value="both"' + (s.meeting_mode === "both" ? " selected" : "") + '>Online + in person (note)</option></select>' +
            '<button class="btn-sm" data-sched="' + s.id + '">Schedule' + (s.schedule_note ? ": " + esc(s.schedule_note) : "") + '</button>' +
            (s.meeting_mode !== "online" ? '<button class="btn-sm" data-log="' + s.id + '" title="Only for a session that was not booked in Cal.com">Log session outside Cal.com</button>' : "") + '</div>' +
          (s.google_email ? '<div class="btn-row" style="margin:4px 0 8px">' +
            ((!mine.length || !s.meet_link || s.classroom_status === "error") ? '<button class="btn-sm" data-setup="' + s.id + '">Set up class + room</button>' : "") +
            (addSel.length ? '<select data-addto="' + s.id + '"><option value="">Add to shared class…</option>' +
              addSel.map(function (c) { return '<option value="' + c.id + '">' + esc(c.name) + "</option>"; }).join("") + "</select>" : "") +
            "</div>" : "") +
          '<div class="btn-row" style="margin:0 0 8px"><button class="btn-sm" data-msg="' + s.id + '"><strong>Communicate</strong></button><button class="btn-sm" data-chmail="' + s.id + '">Change Google email</button>' +
          '<button class="btn-sm" data-rmstu="' + s.id + '">Remove student</button></div>';
      }).join("<br>") || '<span class="small">No students yet</span>';
      return "<tr><td><strong>" + esc(f.parent_name || "") + "</strong><br><span class=\"small\">" + esc(f.email) +
        (f.phone ? "<br>" + esc(f.phone) : "") + "</span></td><td>" + kids + '</td><td class="num-cell">' + (data.bal[f.id] || 0) + extraPools(f.id) +
        '</td><td><button class="btn-sm" data-adjust="' + f.id + '">Adjust</button>' +
        '<button class="btn-sm" data-bookfor="' + f.id + '" style="margin-top:6px">Book sessions</button></td></tr>';
    }).join("") : '<tr><td colspan="4">No families yet.</td></tr>';

    $("ad-ledger").innerHTML = data.ledger.map(function (l) {
      return "<tr><td>" + day(l.created_at) + "</td><td>" + esc(famName(l.family_id)) + '</td><td class="num-cell">' +
        (l.delta > 0 ? "+" : "") + l.delta + "</td><td>" + esc(KINDS[l.kind] || l.kind) + '</td><td class="small">' + esc(l.note) +
        (l.expires_at ? " (expires " + day(l.expires_at) + ")" : "") + "</td></tr>";
    }).join("") || '<tr><td colspan="5">No activity yet.</td></tr>';

    $("ad-pending").innerHTML = data.pending.length ? data.pending.map(function (p) {
      return "<tr><td>" + esc(p.email) + '</td><td class="num-cell">+' + p.delta + "</td><td>" + esc(KINDS[p.kind] || p.kind) +
        "</td><td>" + day(p.created_at) + "</td></tr>";
    }).join("") : '<tr><td colspan="4">None. Everyone who paid has signed in.</td></tr>';
  }

  async function cr(body, okMsg) {
    $("ad-msg").textContent = "Working with Google Classroom…";
    var r = await sb.functions.invoke("classroom", { body: body });
    var d = r.data || {};
    $("ad-msg").textContent = r.error || d.result !== "ok" ? "Classroom: " + (d.error || d.result || (r.error && r.error.message)) : okMsg(d);
    load();
  }
  document.addEventListener("change", async function (e) {
    var mid = e.target.getAttribute && e.target.getAttribute("data-mode");
    if (mid) {
      var rr = await sb.from("students").update({ meeting_mode: e.target.value }).eq("id", mid);
      $("ad-msg").textContent = rr.error ? "Could not save: " + rr.error.message : "Saved.";
      return load();
    }
  });
  document.addEventListener("click", async function (e) {
    var t = e.target, g = t.getAttribute && t.getAttribute.bind(t);
    if (!g) return;
    if (g("data-sched")) {
      var st = data.students.find(function (x) { return x.id === g("data-sched"); });
      var v = prompt("Regular schedule and place (families see this). Example: Tuesdays 5 to 6 PM, Green Valley Ranch Library", st.schedule_note || "");
      if (v === null) return;
      var r1 = await sb.from("students").update({ schedule_note: v.trim() || null }).eq("id", st.id);
      $("ad-msg").textContent = r1.error ? "Could not save: " + r1.error.message : "Schedule saved.";
      return load();
    }
    if (g("data-log")) {
      var when0 = new Date(); when0.setMinutes(0, 0, 0);
      var d = prompt("Date and start time of the session held (YYYY-MM-DD HH:MM, Pacific)", when0.toISOString().slice(0, 10) + " 17:00");
      if (!d) return;
      var loc = prompt("Where? (optional)", "") || "";
      var iso = new Date(d.replace(" ", "T") + ":00" + (isDST(d) ? "-07:00" : "-08:00"));
      if (isNaN(iso)) { $("ad-msg").textContent = "Could not read that date."; return; }
      var r2 = await sb.rpc("log_inperson", { p_student: g("data-log"), p_starts: iso.toISOString(), p_location: loc, p_note: "" });
      $("ad-msg").textContent = r2.error ? "Could not save: " + r2.error.message :
        r2.data === "ok" ? "In-person session logged, 1 session used." :
        r2.data === "ok_no_credits" ? "Logged, but this family had no sessions left (balance now negative). Adjust if needed." : "Could not log: " + r2.data;
      return load();
    }
  });
  function isDST(d) { var m = parseInt(d.slice(5, 7), 10); return m > 3 && m < 11; }
  document.addEventListener("change", function (e) {
    var sid = e.target.getAttribute && e.target.getAttribute("data-addto");
    if (sid && e.target.value) cr({ action: "add_to_class", student_id: sid, class_id: e.target.value }, function () { return "Invite sent."; });
  });
  document.addEventListener("click", function (e) {
    var sid = e.target.getAttribute && e.target.getAttribute("data-setup");
    if (sid) cr({ action: "provision", student_id: sid }, function (d) {
      return "Class and Meet room ready" + (d.meet_restricted === false ? " (Meet room not locked to invite-only yet)" : "") + ".";
    });
  });
  document.addEventListener("click", function (e) {
    var a = e.target.getAttribute && e.target.getAttribute("data-chmail");
    var b = e.target.getAttribute && e.target.getAttribute("data-rmstu");
    if (a) {
      var st = data.students.find(function (x) { return x.id === a; });
      var em = prompt("New Google email for " + st.name + ". The old invite and Meet room are removed and new ones are created.", st.google_email || "");
      if (em && em.trim()) cr({ action: "change_email", student_id: a, email: em.trim() }, function () { return "Email changed. New class invite and Meet room created."; });
    }
    if (b) {
      var s2 = data.students.find(function (x) { return x.id === b; });
      if (confirm("Remove " + s2.name + "? This archives their private class, deletes their Meet room and removes the student. It cannot be undone.")) {
        cr({ action: "remove_student", student_id: b }, function () { return "Student removed."; });
      }
    }
  });
  $("ad-newclass").addEventListener("click", function () {
    var ids = [].slice.call(document.querySelectorAll("[data-pick]:checked")).map(function (x) { return x.getAttribute("data-pick"); });
    if (!ids.length) { $("ad-msg").textContent = "Tick the students to put together first (checkbox next to each name)."; return; }
    var name = prompt("Name for the shared class (for example: Mathified: Lopez siblings)", "Mathified: ");
    if (name) cr({ action: "new_shared_class", name: name, student_ids: ids }, function () { return "Shared class created and invites sent."; });
  });
  $("ad-joined").addEventListener("click", function () {
    cr({ action: "refresh" }, function (d) { return "Checked " + d.checked + " invites; " + d.joined + " newly joined."; });
  });

  document.addEventListener("change", async function (e) {
    var id = e.target.getAttribute && e.target.getAttribute("data-booking");
    if (!id) return;
    var r = await sb.from("bookings").update({ status: e.target.value }).eq("id", id);
    $("ad-msg").textContent = r.error ? "Could not save: " + r.error.message : "Session status saved.";
  });

  document.addEventListener("click", function (e) {
    var id = e.target.getAttribute && e.target.getAttribute("data-adjust");
    if (!id) return;
    var f = data.fam[id];
    $("adj-who").textContent = (f.parent_name || f.email) + " (sessions left: " + (data.bal[id] || 0) + ")";
    $("adj-form").setAttribute("data-family", id);
    $("adj-form").reset();
    $("adj-dialog").showModal();
  });
  $("adj-cancel").addEventListener("click", function () { $("adj-dialog").close(); });

  // ---- Communicate: session update / email parent / post to student (classroom function) ----
  var mF = $("msg-form"), mStu = null, mBooking = null;
  function mMode() {
    var k = mF.kind.value, to = mF.to.value;
    $("msg-boxes").hidden = k !== "session_update";
    $("msg-subj-l").hidden = to === "student";
    $("msg-send").textContent = to === "student" ? "Post to Classroom" : to === "both" ? "Send to both" : "Send email";
    var s = data.students.find(function (x) { return x.id === mStu; }) || {}, f = data.fam[s.family_id] || {};
    var em = "emails " + (f.email || "the account holder") + " from grace@mathified.com", cl = "posts in " + (s.name || "the student") + "'s private Google Classroom (only the student sees it)";
    var t = to === "student" ? cl : to === "both" ? em + ", and " + cl : em;
    $("msg-who").textContent = t.charAt(0).toUpperCase() + t.slice(1) + "." + (sameInbox(s) && to !== "student" ? " Same inbox for parent and student: one email." : "");
  }
  function openMsg(stuId, bookingId) {
    mStu = stuId; mBooking = bookingId || null;
    var s = data.students.find(function (x) { return x.id === stuId; }) || {};
    mF.reset(); $("msg-status").textContent = ""; $("msg-send").disabled = false;
    $("msg-title").textContent = "Communicate: " + (s.name || "student");
    mF.kind.value = "session_update"; mF.to.value = "parent"; mMode();
    $("msg-dialog").showModal();
  }
  document.addEventListener("click", async function (e) {
    var t = e.target.closest ? e.target.closest("[data-msg],[data-note],[data-skipnote]") : null;
    if (!t) return;
    if (t.hasAttribute("data-msg")) return openMsg(t.getAttribute("data-msg"), null);
    if (t.hasAttribute("data-note")) {
      if (!t.getAttribute("data-stu")) { $("ad-msg").textContent = "This family has no student yet."; return; }
      return openMsg(t.getAttribute("data-stu"), t.getAttribute("data-note"));
    }
    if (!confirm("Skip the session update for this session? It will leave Needs attention.")) return;
    var r = await sb.functions.invoke("classroom", { body: { action: "skip_note", booking_id: t.getAttribute("data-skipnote") } });
    $("ad-msg").textContent = r.data && r.data.result === "ok" ? "Skipped." : "Could not skip.";
    load();
  });
  mF.kind.addEventListener("change", mMode);
  mF.to.addEventListener("change", mMode);
  $("msg-cancel").addEventListener("click", function () { $("msg-dialog").close(); });
  $("msg-draft").addEventListener("click", async function () {
    $("msg-status").textContent = "Writing the draft…";
    var r = await sb.functions.invoke("classroom", { body: { action: "draft_update", student_id: mStu, booking_id: mBooking, to: mF.to.value,
      covered: mF.covered.value, win: mF.win.value, practice: mF.practice.value } });
    var d = r.data || {};
    if (d.result !== "ok") { $("msg-status").textContent = d.error || "Could not make the draft."; return; }
    mF.subject.value = d.subject; mF.body.value = d.body;
    $("msg-status").textContent = "Draft ready. Change anything you like, then send.";
  });
  mF.addEventListener("submit", async function (e) {
    e.preventDefault();
    var k = mF.kind.value;
    if (k === "session_update" && !mF.body.value.trim()) { $("msg-status").textContent = "Tap Make draft first, or type the message."; return; }
    $("msg-send").disabled = true; $("msg-status").textContent = "Sending…";
    var r = await sb.functions.invoke("classroom", { body: { action: "send_message", kind: k, to: mF.to.value, student_id: mStu, booking_id: k === "session_update" ? mBooking : null,
      subject: mF.subject.value, body: mF.body.value, covered: mF.covered.value, win: mF.win.value, practice: mF.practice.value } });
    var d = r.data || {};
    if (d.result !== "ok") { $("msg-status").textContent = d.error || "Could not send."; $("msg-send").disabled = false; return; }
    $("msg-status").textContent = "Sent to " + d.to.join(" and ") + "." + (d.errors && d.errors.length ? " Not sent: " + d.errors.join(" ") : "");
    $("msg-send").textContent = "Sent";
    $("ad-msg").textContent = $("msg-status").textContent;
    load();
  });

  // ---- Book sessions for a family (Grace picks the date, time and how many weeks) ----
  var bkF = $("bk-form"), bkFam = null, bkTimer = null;
  function bkLeft() { var p = data.pools[bkFam] || {}; return bkF.type.value === "member-session-30" ? (p["30"] || 0) : (p["55"] || 0); }
  function bkOvr() { return !!(bkF.override && bkF.override.checked); }
  function bkBody(dry) {
    return { action: "book_for", dry: dry, family_id: bkFam, student_id: bkF.student.value || null, type: bkF.type.value,
             date: bkF.date.value, time: bkF.time.value, weeks: parseInt(bkF.weeks.value, 10), override: bkOvr() };
  }
  var fmtD = function (d) { return new Date(d + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }); };
  // Normal mode: a <select> of times Cal.com already has open. Override mode: a plain time box, any time at all.
  function bkTimeField(mode) {
    var cur = bkF.time ? bkF.time.value : "";
    var html = mode === "override"
      ? '<input name="time" type="time" required value="' + esc(cur) + '">'
      : '<select name="time" required><option value="">Pick a date first</option></select>';
    $("bk-time-l").innerHTML = "Time (Pacific) " + html;
  }
  async function bkTimes() {
    bkF.time.innerHTML = '<option value="">Loading times…</option>'; $("bk-go").disabled = true; $("bk-plan").textContent = "";
    if (!bkF.date.value) { bkF.time.innerHTML = '<option value="">Pick a date first</option>'; return; }
    var r = await sb.functions.invoke("blackout", { body: { action: "times", type: bkF.type.value, date: bkF.date.value } });
    var t = (r.data && r.data.times) || [];
    bkF.time.innerHTML = t.length ? '<option value="">Pick a time</option>' + t.map(function (x) {
      var h = +x.slice(0, 2), m = x.slice(3); return '<option value="' + x + '">' + ((h % 12) || 12) + ":" + m + (h < 12 ? " AM" : " PM") + "</option>"; }).join("")
      : '<option value="">No open times that day</option>';
  }
  async function bkPreview() {
    $("bk-go").disabled = true;
    if (!bkF.date.value || !bkF.time.value) { $("bk-plan").textContent = ""; return; }
    $("bk-plan").textContent = "Checking the calendar…";
    var r = await sb.functions.invoke("blackout", { body: bkBody(true) });
    var d = r.data || {};
    if (d.result !== "ok") { $("bk-plan").textContent = d.error || "Could not check the calendar."; return; }
    var n = d.dates.length, left = d.credits_left;
    $("bk-plan").innerHTML = "<strong>" + n + " session" + (n === 1 ? "" : "s") + ":</strong> " + d.dates.map(fmtD).join(", ") +
      (d.skipped && d.skipped.length ? "<br>Taken or closed, skipped: " + d.skipped.map(fmtD).join(", ") : "") +
      (d.override ? "<br><span class=\"flag\">Outside normal hours: Cal.com will be forced open just for this booking, then closed right back up.</span>" : "") +
      "<br>Sessions left for this family: " + left + (n > left ? ' <span class="flag">not enough, use Adjust first or book fewer weeks</span>' : "");
    $("bk-go").disabled = !n || n > left;
    $("bk-go").textContent = (d.override ? "Force open and book " : "Book ") + n + " session" + (n === 1 ? "" : "s");
  }
  document.addEventListener("click", function (e) {
    var id = e.target.getAttribute && e.target.getAttribute("data-bookfor");
    if (!id) return;
    bkFam = id; var f = data.fam[id];
    bkF.reset(); $("bk-plan").textContent = ""; $("bk-go").disabled = true; $("bk-go").textContent = "Book";
    $("bk-ovr-note").hidden = true;
    var kids = data.students.filter(function (s) { return s.family_id === id; });
    bkF.student.innerHTML = kids.length ? kids.map(function (s) { return '<option value="' + s.id + '">' + esc(s.name) + "</option>"; }).join("") : '<option value="">No student added yet</option>';
    var p = data.pools[id] || {};
    $("bk-who").textContent = (f.parent_name || f.email) + " · 55-minute sessions left: " + (p["55"] || 0) + " · 30-minute: " + (p["30"] || 0) +
      ". Booked in their name, so confirmations go to them and each session comes out of their balance.";
    bkF.date.min = new Date().toLocaleDateString("en-CA");
    bkTimeField("normal");
    $("bk-dialog").showModal();
  });
  function bkDateOrTypeChanged() { if (bkOvr()) bkPreview(); else bkTimes(); }
  bkF.date.addEventListener("change", bkDateOrTypeChanged);
  bkF.type.addEventListener("change", bkDateOrTypeChanged);
  document.addEventListener("change", function (e) {
    if (e.target !== bkF.time) return;
    bkPreview();
  });
  bkF.weeks.addEventListener("change", bkPreview);
  bkF.student.addEventListener("change", bkPreview);
  if (bkF.override) bkF.override.addEventListener("change", function () {
    $("bk-ovr-note").hidden = !bkOvr();
    bkTimeField(bkOvr() ? "override" : "normal");
    if (!bkOvr()) bkTimes(); else bkPreview();
  });
  $("bk-cancel").addEventListener("click", function () { $("bk-dialog").close(); });
  bkF.addEventListener("submit", async function (e) {
    e.preventDefault();
    $("bk-go").disabled = true; $("bk-plan").textContent = bkOvr() ? "Forcing the day open and booking… this takes a few seconds per session." : "Booking… this takes a few seconds per session.";
    var r = await sb.functions.invoke("blackout", { body: bkBody(false) });
    var d = r.data || {};
    if (d.result !== "ok") { $("bk-plan").textContent = d.error || "Could not book."; $("bk-go").disabled = false; return; }
    var msg = "Booked " + d.booked.length + ": " + d.booked.map(fmtD).join(", ") + ".";
    if (d.failed.length) msg += " Not booked: " + d.failed.map(function (x) { return fmtD(x.date) + " (" + x.error + ")"; }).join("; ") + ".";
    $("bk-plan").textContent = msg + " Confirmation emails go to the family. Balances update in a minute.";
    $("bk-go").disabled = true; $("bk-go").textContent = "Booked";
    $("ad-msg").textContent = msg;
    setTimeout(load, 4000); setTimeout(load, 15000);
  });
  $("adj-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var f = e.target, n = parseInt(f.delta.value, 10);
    if (!n) return;
    var row = { family_id: f.getAttribute("data-family"), delta: n, kind: "manual",
                note: f.note.value.trim() || "Adjusted by admin", created_by: me.id };
    if (f.expires.value) row.expires_at = new Date(f.expires.value + "T23:59:00").toISOString();
    var r = await sb.from("credit_ledger").insert(row);
    $("adj-dialog").close();
    $("ad-msg").textContent = r.error ? "Could not save: " + r.error.message : "Sessions adjusted.";
    if (!r.error) load();
  });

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
    google.accounts.id.renderButton($("ad-google"), { theme: "filled_blue", size: "large", text: "signin_with", shape: "pill" });
  }
  // No-popup Google sign-in: the whole page goes to Google and comes back here.
  // For browsers that block or break the Google window (in-app browsers, strict popup blockers).
  function googleRedirect(e) {
    if (e) e.preventDefault();
    sb.auth.signInWithOAuth({ provider: "google", options: {
      redirectTo: location.origin + location.pathname + location.search,
      queryParams: { prompt: "select_account" } } });
  }
  if ($("ad-google-redirect")) $("ad-google-redirect").addEventListener("click", googleRedirect);
  renderGoogle();
  $("ad-refresh").addEventListener("click", load);
  $("ad-signout").addEventListener("click", async function () { await sb.auth.signOut(); show("ad-signed-out"); });


  // ---- Days off and special hours (Cal.com date overrides through the "blackout" Edge Function) ----
  function prettyDay(d) {
    return new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  }
  function t12(t) {
    var p = t.split(":"), h = +p[0], m = p[1], ap = h >= 12 ? "PM" : "AM";
    return ((h % 12) || 12) + ":" + m + " " + ap;
  }
  function labelFor(rs) {
    if (rs.length === 1 && rs[0][0] === "00:00" && rs[0][1] === "00:00") return "off all day";
    return rs.map(function (r) { return t12(r[0]) + " to " + t12(r[1]); }).join(", ");
  }
  function drawBlocked(items) {
    blockItems = items; if (calw) calw.setBlocks(items);
    $("ad-bl-list").innerHTML = items.length ? items.map(function (it) {
      return '<span style="background:var(--gold-soft);border-radius:999px;padding:4px 6px 4px 12px;font-size:.9rem"><strong>' + prettyDay(it.date) + "</strong>: " + labelFor(it.ranges) +
        ' <button type="button" data-unblock="' + it.date + '" title="Remove" aria-label="Remove ' + it.date + '" style="border:0;background:transparent;cursor:pointer;font-size:1rem">&times;</button></span>';
    }).join("") : '<span class="small">Nothing set. Your normal weekly hours apply.</span>';
  }
  async function blackout(body) {
    var r = await sb.functions.invoke("blackout", { body: body });
    var d = r.data || {};
    if (d.result === "not_configured") { $("ad-bl-msg").textContent = "Not connected to Cal.com yet. The Cal.com API key still needs to be added."; return null; }
    if (r.error || d.result !== "ok") { $("ad-bl-msg").textContent = "Could not do that: " + (d.error || (r.error && r.error.message) || "unknown error"); return null; }
    return d;
  }
  async function loadBlocked() {
    var d = await blackout({ action: "list" });
    if (d) { $("ad-bl-msg").textContent = ""; drawBlocked(d.items); }
  }
  function blMode() { var r = document.querySelector('input[name="ad-bl-mode"]:checked'); return r ? r.value : "off"; }
  function syncMode() {
    var m = blMode();
    $("ad-bl-times").style.display = m === "off" ? "none" : "flex";
    $("ad-bl-tlabel").textContent = m === "only" ? "Working only from" : "Off from";
    var f = $("ad-bl-from").value, t = $("ad-bl-to").value;
    var s = $("ad-bl-start"), e = $("ad-bl-end");
    var tt = function (sel) { return sel.options[sel.selectedIndex].text; };
    if (!f) { $("ad-bl-sum").textContent = ""; return; }
    var days = prettyDay(f) + (t && t !== f ? " through " + prettyDay(t) : "");
    $("ad-bl-sum").textContent = m === "off" ? "You will be off all day " + days + "." :
      m === "block" ? "You will be off " + days + " from " + tt(s) + " to " + tt(e) + ". Your normal hours stay the rest of the day." :
      "You will work only " + tt(s) + " to " + tt(e) + " on " + days + ".";
  }
  document.querySelectorAll('input[name="ad-bl-mode"]').forEach(function (r) { r.addEventListener("change", syncMode); });
  ["ad-bl-from", "ad-bl-to", "ad-bl-start", "ad-bl-end"].forEach(function (id) { $(id).addEventListener("change", syncMode); $(id).addEventListener("input", syncMode); });
  $("ad-bl-start").value = "16:30"; $("ad-bl-end").value = "20:30";
  syncMode();
  $("ad-bl-add").addEventListener("click", async function () {
    var from = $("ad-bl-from").value, to = $("ad-bl-to").value || from, mode = blMode();
    if (!from) { $("ad-bl-msg").textContent = "Pick the first day."; return; }
    var body = { action: "add", from: from, to: to, mode: mode };
    if (mode !== "off") { body.start = $("ad-bl-start").value; body.end = $("ad-bl-end").value; }
    $("ad-bl-msg").textContent = "Saving…";
    var d = await blackout(body);
    if (!d) return;
    drawBlocked(d.items);
    $("ad-bl-from").value = ""; $("ad-bl-to").value = ""; syncMode();
    // Sessions already booked in that stretch stay booked: tell Grace.
    var lo = new Date(from + "T00:00:00-08:00").toISOString(), hi = new Date(new Date(to + "T23:59:59-08:00").getTime() + 36e5).toISOString();
    var bk = await sb.from("bookings").select("starts_at").eq("status", "booked").gte("starts_at", lo).lte("starts_at", hi);
    var n = (bk.data || []).length;
    $("ad-bl-msg").textContent = "Saved " + d.added + (d.added === 1 ? " day." : " days.") +
      (n && mode !== "only" ? " Note: " + n + " session" + (n === 1 ? " is" : "s are") + " already booked in that stretch. Those stay booked until you or the family cancel them." : "");
  });
  document.addEventListener("click", async function (e) {
    var u = e.target.getAttribute && e.target.getAttribute("data-unblock");
    if (!u) return;
    $("ad-bl-msg").textContent = "Removing…";
    var d = await blackout({ action: "remove", dates: [u] });
    if (d) { drawBlocked(d.items); $("ad-bl-msg").textContent = "Back to normal hours for " + prettyDay(u) + "."; }
  });

  // ---- Unpaid holds: Cal.com bookings waiting for payment block the slot; Release frees it ----
  function drawHolds(list) {
    $("ad-holds-card").hidden = !list.length;
    $("ad-holds").innerHTML = list.map(function (h) {
      return "<tr><td>" + esc(when(h.start)) + "</td><td>" + esc(h.title) + "</td><td>" + esc(h.name) + (h.email ? '<br><span class="small">' + esc(h.email) + "</span>" : "") +
        "</td><td>" + (h.created ? esc(when(h.created)) : "") + '</td><td><button class="btn-sm" type="button" data-release="' + esc(h.uid) + '">Release</button></td></tr>';
    }).join("");
  }
  async function loadHolds() {
    var r = await sb.functions.invoke("blackout", { body: { action: "holds" } });
    var d = r.data || {};
    if (d.result === "ok") { drawHolds(d.holds || []); $("ad-holds-msg").textContent = ""; }
    else if (d.result !== "not_configured") { $("ad-holds-card").hidden = false; $("ad-holds").innerHTML = ""; $("ad-holds-msg").textContent = "Could not check unpaid holds: " + (d.error || (r.error && r.error.message) || "unknown error"); }
  }
  document.addEventListener("click", async function (e) {
    var u = e.target.getAttribute && e.target.getAttribute("data-release");
    if (!u) return;
    if (!confirm("Release this unpaid hold? The time opens up again and nothing is charged.")) return;
    e.target.disabled = true; $("ad-holds-msg").textContent = "Releasing…";
    var r = await sb.functions.invoke("blackout", { body: { action: "release", uid: u } });
    var d = r.data || {};
    if (d.result === "ok") { drawHolds(d.holds || []); $("ad-holds-card").hidden = false; $("ad-holds-msg").textContent = "Released. The time is open again; tell the family to book again."; if (!(d.holds || []).length) setTimeout(function () { $("ad-holds-card").hidden = true; }, 6000); }
    else { e.target.disabled = false; $("ad-holds-msg").textContent = "Could not release: " + (d.error || (r.error && r.error.message) || "unknown error"); }
  });

  // ---- Cancel a booking from admin (Cal.com + Mathified). The family always gets the session back. ----
  document.addEventListener("click", async function (e) {
    var u = e.target.getAttribute && e.target.getAttribute("data-cancel");
    if (!u) return;
    var ty = e.target.getAttribute("data-type") || "";
    var credit = /^(member-session|member-session-30|group)$/.test(ty);
    var paidCal = /^session-(30|55)$/.test(ty);
    var after = credit ? "The session goes back to their account." : paidCal ? "They paid on Cal.com, so refund them in Stripe." : "The time opens up again.";
    if (!confirm("Cancel this booking?\n\n" + e.target.getAttribute("data-what") + "\n\nThe family gets an email from Cal.com. " + after)) return;
    e.target.disabled = true; e.target.textContent = "Cancelling…";
    var r = await sb.functions.invoke("blackout", { body: { action: "cancel", uid: u } });
    var d = r.data || {};
    if (d.result === "ok") { $("ad-msg").textContent = "Cancelled. " + after; load(); }
    else { e.target.disabled = false; e.target.textContent = "Cancel"; alert("Could not cancel: " + (d.error || (r.error && r.error.message) || "unknown error") + "\n\nYou can cancel it in the Cal.com tab instead."); }
  });

  // ---- Stripe tab: recent payments and the promo code, read live from Stripe ----
  var payLoaded = false;
  async function loadPayments() {
    payLoaded = true;
    $("ad-pay").innerHTML = '<tr><td colspan="5">Loading from Stripe…</td></tr>';
    var r = await sb.functions.invoke("blackout", { body: { action: "payments" } });
    var d = r.data || {};
    if (d.result !== "ok") {
      $("ad-pay").innerHTML = '<tr><td colspan="5">Could not read Stripe: ' + esc(d.error || (r.error && r.error.message) || "unknown") + "</td></tr>";
      return;
    }
    var LABEL = { paid: "Paid", refunded: "Refunded", "part refunded": "Part refunded", promo: "Promo code: collect at lesson" };
    $("ad-pay").innerHTML = (d.items || []).length ? d.items.map(function (x) {
      var amt = x.status === "promo" ? "$0 (list $" + x.list.toFixed(2) + ")" : "$" + x.amount.toFixed(2);
      return "<tr><td>" + esc(day(new Date(x.at * 1000).toISOString())) + "</td><td>" + esc(x.who || "") + '<br><span class="small">' + esc(x.email || "") +
        "</span></td><td>" + esc(x.what) + '</td><td class="num-cell">' + amt + "</td><td>" + esc(LABEL[x.status] || x.status) + "</td></tr>";
    }).join("") : '<tr><td colspan="5">No payments yet.</td></tr>';
    if (d.promo) $("ad-promo-uses").textContent = d.promo.used + " of " + (d.promo.max || "unlimited") + " uses so far.";
  }
  document.addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest('[data-tab="money"], [data-tab="promo"]') && !payLoaded) loadPayments();
    if (e.target.id === "ad-pay-refresh") loadPayments();
  });

  // ---- Tabs: one section at a time; the address remembers it (#families) so a refresh stays put ----
  function openTab(k) {
    var panels = document.querySelectorAll("[data-panel]");
    if (!document.querySelector('[data-panel="' + k + '"]')) k = "home";
    Array.prototype.forEach.call(panels, function (p) { p.hidden = p.getAttribute("data-panel") !== k; });
    Array.prototype.forEach.call(document.querySelectorAll("[data-tab]"), function (t) { t.setAttribute("aria-selected", t.getAttribute("data-tab") === k ? "true" : "false"); });
  }
  Array.prototype.forEach.call(document.querySelectorAll("[data-tab]"), function (t) {
    t.addEventListener("click", function () {
      var k = t.getAttribute("data-tab");
      history.replaceState(null, "", k === "home" ? location.pathname : "#" + k);
      openTab(k);
    });
  });
  openTab(location.hash.slice(1));

  sb.auth.onAuthStateChange(async function (_ev, session) {
    if (!(session && session.user)) return show("ad-signed-out");
    me = session.user;
    var a = await sb.from("admins").select("user_id").eq("user_id", me.id).maybeSingle();
    if (!a.data) { $("ad-who").textContent = me.email; return show("ad-denied"); }
    $("ad-me").textContent = me.email;
    show("ad-main");
    load();
    loadBlocked();
    loadHolds();
  });
})();
