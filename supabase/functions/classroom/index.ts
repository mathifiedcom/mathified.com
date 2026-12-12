// Mathified.com Classroom + Meet rooms (Build 4 Part 4, 2026-12-08).
// Supabase Edge Function "classroom". Deploy with legacy JWT verification OFF;
// the code checks every caller against Supabase Auth itself (whoIs).
//
// Acts as grace@mathified.com through the Google service account
// mathified-classroom@shopify-sso-478321.iam.gserviceaccount.com (domain-wide delegation).
// Secret needed: GOOGLE_SA_KEY (the whole service account JSON). SUPABASE_DB_URL and
// SUPABASE_URL are provided by Supabase automatically.
//
// Actions (POST JSON):
//   {action:"provision", student_id}        family (paid) or admin: private class + invite + Meet room
//   {action:"add_to_class", student_id, class_id}            admin: invite student to another class
//   {action:"new_shared_class", name, student_ids:[...]}     admin: shared class, invite all
//   {action:"change_email", student_id, email}  family or admin: swap Google address, redo class + room
//   {action:"remove_student", student_id}       family or admin: remove from Google, archive class, delete row
//   {action:"refresh"}                                       admin: mark joined students
//   {action:"status"}            family: own students; admin: all. Updates joined + "Show me the math"
//                                turn-in state; admin call also posts the assignment in any private class missing it.
//   {action:"welcome", student_id, force}                    admin: (re)send the welcome email
//   {action:"update_work_text"}                              admin: push WORK_TEXT to every posted assignment
//   {action:"draft_update", student_id, covered, win, practice, booking_id?}  admin: session update draft {subject, body, polished}
//   {action:"send_message", kind, to, student_id, subject?, body, booking_id?, covered?, win?, practice?}
//        admin: kind session_update | message; to parent (email from grace@ to the account holder) | student
//               (announcement in their private Classroom) | both. Independent (is_self) or parent-email student: one email. Logged in public.messages.
//   {action:"skip_note", booking_id}                         admin: clear "Note needed" without sending
//
// 2026-12-10 (UAT Part 10): provision also posts the upload assignment and sends the welcome email once
// (Gmail API as grace@, scope gmail.send). Room events are created with sendUpdates=none (no invite email).

import postgres from "npm:postgres@3.4.5";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
// Key parsed lazily so a bad secret never crashes the function at startup.
let SA_CACHE: any = null;
function sa(): any {
  if (SA_CACHE) return SA_CACHE;
  let raw = (Deno.env.get("GOOGLE_SA_KEY") ?? "").trim();
  if (raw.startsWith("'") && raw.endsWith("'")) raw = raw.slice(1, -1).trim();
  // Tolerate a paste that lost the outer braces.
  if (!raw.startsWith("{")) raw = "{" + raw;
  if (!raw.endsWith("}")) raw = raw.replace(/,\s*$/, "") + "}";
  SA_CACHE = JSON.parse(raw);
  return SA_CACHE;
}
const TEACHER = "grace@mathified.com";
const TZ = "America/Los_Angeles";
const SCOPES = [
  "https://www.googleapis.com/auth/classroom.courses",
  "https://www.googleapis.com/auth/classroom.rosters",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/classroom.coursework.students",
];
const GMAIL_SCOPES = ["https://www.googleapis.com/auth/gmail.send"];
const ANNOUNCE_SCOPES = ["https://www.googleapis.com/auth/classroom.announcements"];
// Optional, separate token: only works once this scope is added to domain-wide delegation.
const MEET_SCOPES = ["https://www.googleapis.com/auth/meetings.space.settings"];
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
};

// ---------- Google auth (service account JWT, impersonating Grace) ----------
const b64url = (b: Uint8Array | string) =>
  btoa(typeof b === "string" ? b : String.fromCharCode(...b))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const cache: Record<string, { token: string; exp: number }> = {};

async function googleToken(scopes: string[] = SCOPES): Promise<string> {
  const ck = scopes.join(" ");
  const cached = cache[ck];
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({
    iss: sa().client_email, sub: TEACHER, scope: ck,
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  }));
  const pem = String(sa().private_key).replace(/-----[^-]+-----/g, "").replace(/\s/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key,
    new TextEncoder().encode(`${head}.${claim}`)));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${head}.${claim}.${b64url(sig)}`,
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error("Google auth: " + JSON.stringify(j));
  cache[ck] = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return j.access_token;
}

async function g(method: string, url: string, body?: unknown, scopes: string[] = SCOPES) {
  const r = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${await googleToken(scopes)}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  const j = text ? JSON.parse(text) : {};
  return { ok: r.ok, status: r.status, j };
}
const errMsg = (x: { j: any; status: number }) => x.j?.error?.message ?? `HTTP ${x.status}`;

// ---------- Classroom ----------
async function createCourse(name: string, section: string | null) {
  const r = await g("POST", "https://classroom.googleapis.com/v1/courses", {
    name, section: section ?? undefined, ownerId: "me", courseState: "ACTIVE",
    descriptionHeading: "Mathified.com tutoring",
  });
  if (!r.ok) throw new Error("Create class: " + errMsg(r));
  return r.j as { id: string; alternateLink: string };
}

// Returns "invited" or "joined" (already in the class). Throws on real errors.
async function invite(courseId: string, email: string): Promise<string> {
  const r = await g("POST", "https://classroom.googleapis.com/v1/invitations",
    { courseId, userId: email, role: "STUDENT" });
  if (r.ok) return "invited";
  if (r.status === 409) {
    const s = await g("GET", `https://classroom.googleapis.com/v1/courses/${courseId}/students/${encodeURIComponent(email)}`);
    return s.ok ? "joined" : "invited"; // 409 = already invited or already a member
  }
  throw new Error("Invite: " + errMsg(r));
}

// ---------- Meet room: never-ending weekly event, guest = student only ----------
function nextSunday6am(): { start: string; end: string } {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + ((7 - d.getUTCDay()) % 7 || 7));
  const day = d.toISOString().slice(0, 10);
  return { start: `${day}T06:00:00`, end: `${day}T06:15:00` };
}

async function createRoom(studentName: string, email: string) {
  const t = nextSunday6am();
  const r = await g("POST",
    "https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=none", {
      summary: "Mathified Tutoring (room link)",
      description: `${studentName}'s permanent room. Not a scheduled session. ` +
        "Use this same Meet link for every tutoring session with Grace. Only you are invited; the link will not work for anyone else.",
      start: { dateTime: t.start, timeZone: TZ },
      end: { dateTime: t.end, timeZone: TZ },
      recurrence: ["RRULE:FREQ=WEEKLY"],
      attendees: [{ email }],
      transparency: "transparent",          // never blocks Grace's availability
      visibility: "private",
      guestsCanInviteOthers: false,
      guestsCanSeeOtherGuests: false,
      reminders: { useDefault: false, overrides: [] },
      conferenceData: { createRequest: { requestId: crypto.randomUUID(),
        conferenceSolutionKey: { type: "hangoutsMeet" } } },
    });
  if (!r.ok) throw new Error("Meet room: " + errMsg(r));
  const link = r.j.hangoutLink as string;
  const code = r.j.conferenceData?.conferenceId as string | undefined;
  let restricted = false;
  if (code) {
    // Restricted: only invited guests can join; nobody can knock.
    try {
      const p = await g("PATCH",
        `https://meet.googleapis.com/v2/spaces/${code}?updateMask=config.accessType`,
        { config: { accessType: "RESTRICTED" } }, MEET_SCOPES);
      restricted = p.ok;
      if (!p.ok) console.warn("Meet restrict failed:", errMsg(p));
    } catch (e) {
      console.warn("Meet restrict skipped (scope not delegated?):", (e as Error).message);
    }
  }
  return { link, eventId: r.j.id as string, restricted };
}

// ---------- "Show me the math" upload assignment ----------
const WORK_TITLE = "Show me the math you're currently working on";
const WORK_TEXT = "Take a photo of 2 pieces of math you're working on right now: homework, a quiz or a test. " +
  "Tap Add or create, then Camera, and snap each page. A PDF or scan works too. " +
  "Under Private comments, tell me what you're studying and when your next test is. " +
  "Tap Turn in when you're done. I'll look it over before our first session. Grace";

// Posts the assignment once per private class (ungraded, no due date). Returns the class row.
async function ensureWork(c: any) {
  if (c.start_work_id || c.kind !== "private") return c;
  const r = await g("POST", `https://classroom.googleapis.com/v1/courses/${c.course_id}/courseWork`, {
    title: WORK_TITLE, description: WORK_TEXT, workType: "ASSIGNMENT", state: "PUBLISHED",
  });
  if (!r.ok) throw new Error("Upload assignment: " + errMsg(r));
  const [u] = await sql`update public.classes set start_work_id = ${r.j.id}, start_work_link = ${r.j.alternateLink ?? null}
    where id = ${c.id} returning *`;
  return u;
}

// NEW/CREATED = assigned, TURNED_IN = waiting for Grace, RETURNED = Grace has seen it.
async function workState(c: any, email: string): Promise<string | null> {
  if (!c.start_work_id) return null;
  const r = await g("GET", `https://classroom.googleapis.com/v1/courses/${c.course_id}/courseWork/${c.start_work_id}` +
    `/studentSubmissions?userId=${encodeURIComponent(email)}`);
  if (!r.ok) return null; // not joined yet, so no submission
  const st = r.j.studentSubmissions?.[0]?.state;
  return st === "TURNED_IN" ? "turned_in" : st === "RETURNED" ? "returned" : st ? "assigned" : null;
}

async function status(user: { id: string; admin: boolean }) {
  const rows = user.admin
    ? await sql`select s.id, s.google_email, s.work_state, m.status, c.id as class_id, c.course_id, c.kind,
          c.start_work_id, c.start_work_link
        from public.students s join public.class_members m on m.student_id = s.id
        join public.classes c on c.id = m.class_id where c.kind = 'private'`
    : await sql`select s.id, s.google_email, s.work_state, m.status, c.id as class_id, c.course_id, c.kind,
          c.start_work_id, c.start_work_link
        from public.students s join public.class_members m on m.student_id = s.id
        join public.classes c on c.id = m.class_id where c.kind = 'private' and s.family_id = ${user.id}`;
  let joined = 0, turned = 0, posted = 0;
  for (const r of rows) {
    const email = String(r.google_email ?? "").trim().toLowerCase();
    if (!email) continue;
    let c: any = { id: r.class_id, course_id: r.course_id, kind: r.kind,
      start_work_id: r.start_work_id, start_work_link: r.start_work_link };
    if (user.admin && !c.start_work_id) {
      try { c = await ensureWork(c); posted++; } catch (e) { console.warn((e as Error).message); }
    }
    if (r.status === "invited") {
      const x = await g("GET", `https://classroom.googleapis.com/v1/courses/${c.course_id}/students/${encodeURIComponent(email)}`);
      if (x.ok) {
        joined++;
        await sql`update public.class_members set status = 'joined' where class_id = ${c.id} and student_id = ${r.id}`;
        await sql`update public.students set classroom_status = 'joined' where id = ${r.id} and classroom_status = 'invited'`;
      } else continue;
    }
    const w = await workState(c, email);
    if (w && w !== r.work_state) {
      if (w === "turned_in") turned++;
      await sql`update public.students set work_state = ${w},
        work_turned_in_at = case when ${w} = 'turned_in' then now() else work_turned_in_at end where id = ${r.id}`;
    }
  }
  return { result: "ok", checked: rows.length, joined, turned_in: turned, posted };
}

// ---------- Welcome email (Gmail API as grace@) ----------
const enc = new TextEncoder();
const b64 = (t: string) => { const u = enc.encode(t); let s = ""; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
const first = (n: string | null | undefined) => String(n ?? "").trim().split(/\s+/)[0] || "";
const h = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function sendWelcome(studentId: string, force = false) {
  const [s] = await sql`select s.*, f.email as fam_email, f.parent_name from public.students s
    join public.families f on f.id = s.family_id where s.id = ${studentId}`;
  if (!s) return { result: "no_student" };
  if (s.welcome_sent_at && !force) return { result: "already_sent" };
  const stuEmail = String(s.google_email ?? "").trim().toLowerCase();
  const famEmail = String(s.fam_email ?? "").trim().toLowerCase();
  const to = [...new Set([famEmail, stuEmail].filter(Boolean))];
  if (!to.length) return { result: "no_email" };
  // Independent = the account holder ticked "This student is me" (is_self). A parent may also use their
  // own Google email for the student: then it is parent wording, one inbox, one copy.
  const independent = !!s.is_self;
  const sharedInbox = !independent && !!stuEmail && stuEmail === famEmail;
  const sn = first(s.name) || "there", pn = first(s.parent_name);
  const hi = independent || !pn ? `Hi ${sn},` : `Hi ${pn} and ${sn},`;
  const join = independent ? "Check your email for an invite from Google Classroom and tap Join."
    : sharedInbox ? `Check your email for an invite from Google Classroom and tap Join. ${sn} uses your Google account for Classroom and the session room.`
    : `${sn}, check your email for an invite from Google Classroom and tap Join.`;
  const MM = "https://mathified.com/my-mathified.html";
  const text = [hi, "", `Thanks for signing up with Mathified. I'm Grace, and I'll be ${independent ? "your" : sn + "'s"} tutor.`, "",
    "Three quick steps to get ready:", "",
    `1. Join your class. ${join}`,
    `2. Upload your current work. In the class, open the assignment "${WORK_TITLE}" and upload photos of 2 pieces of current work. This lets me plan before we meet.`,
    `3. Book your first session on My Mathified: ${MM}`, "",
    "Each session runs on Google Meet. The Join my session button on My Mathified takes you straight in.", "",
    "Reply to this email any time with questions.", "", "Grace", "Mathified.com"].join("\r\n");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1d2733;max-width:560px">
<p>${h(hi)}</p><p>Thanks for signing up with Mathified. I'm Grace, and I'll be ${h(independent ? "your" : sn + "'s")} tutor.</p>
<p>Three quick steps to get ready:</p><ol>
<li><b>Join your class.</b> ${h(join).replace("tap Join", "tap <b>Join</b>")}</li>
<li><b>Upload your current work.</b> In the class, open the assignment &ldquo;${h(WORK_TITLE)}&rdquo; and upload photos of 2 pieces of current work. This lets me plan before we meet.</li>
<li><b>Book your first session</b> on <a href="${MM}">My Mathified</a>.</li></ol>
<p>Each session runs on Google Meet. The <b>Join my session</b> button on My Mathified takes you straight in.</p>
<p>Reply to this email any time with questions.</p><p>Grace<br>Mathified.com</p></div>`;
  const bnd = "mm" + crypto.randomUUID().replace(/-/g, "");
  const raw = [`From: Grace at Mathified <${TEACHER}>`, `To: ${to.join(", ")}`,
    `Subject: =?UTF-8?B?${b64("Welcome to Mathified, " + sn)}?=`, "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${bnd}"`, "",
    `--${bnd}`, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64(text),
    `--${bnd}`, "Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64(html),
    `--${bnd}--`, ""].join("\r\n");
  const r = await g("POST", "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    { raw: b64(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") }, GMAIL_SCOPES);
  if (!r.ok) return { result: "error", error: "Welcome email: " + errMsg(r) };
  await sql`update public.students set welcome_sent_at = now() where id = ${s.id}`;
  return { result: "ok", to };
}

// ---------- Grace's messages: session updates, quick emails, Classroom posts ----------
async function gmailSend(to: string[], subject: string, text: string, html: string) {
  const bnd = "mm" + crypto.randomUUID().replace(/-/g, "");
  const raw = [`From: Grace at Mathified <${TEACHER}>`, `To: ${to.join(", ")}`,
    `Subject: =?UTF-8?B?${b64(subject)}?=`, "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${bnd}"`, "",
    `--${bnd}`, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64(text),
    `--${bnd}`, "Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64(html),
    `--${bnd}--`, ""].join("\r\n");
  const r = await g("POST", "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    { raw: b64(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") }, GMAIL_SCOPES);
  if (!r.ok) throw new Error("Email: " + errMsg(r));
}
const toHtml = (t: string) => `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1d2733;max-width:560px">` +
  t.trim().split(/\n{2,}/).map((p) => "<p>" + h(p).replace(/\n/g, "<br>") + "</p>").join("") + "</div>";

async function who(studentId: string) {
  const [s] = await sql`select s.*, f.email as fam_email, f.parent_name from public.students s
    join public.families f on f.id = s.family_id where s.id = ${studentId}`;
  if (!s) return null;
  const fam = String(s.fam_email ?? "").trim().toLowerCase(), stu = String(s.google_email ?? "").trim().toLowerCase();
  return { s, fam, independent: !!s.is_self, sharedInbox: !s.is_self && !!stu && stu === fam, sn: first(s.name) || "your student", pn: first(s.parent_name) };
}

async function draftUpdate(b: any) {
  const w = await who(b.student_id);
  if (!w) return { result: "no_student" };
  const covered = String(b.covered ?? "").trim(), win = String(b.win ?? "").trim(), practice = String(b.practice ?? "").trim();
  if (!covered && !win && !practice) return { result: "error", error: "Fill in at least one box." };
  let when = "today";
  if (b.booking_id) {
    const [bk] = await sql`select starts_at from public.bookings where id = ${b.booking_id}`;
    if (bk) when = "on " + new Date(bk.starts_at).toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" });
  }
  const dest = String(b.to ?? "parent");
  const toStudent = w.independent || dest === "student";
  const hi = toStudent || !w.pn ? `Hi ${w.sn},` : dest === "both" ? `Hi ${w.pn} and ${w.sn},` : `Hi ${w.pn},`;
  const whose = toStudent || dest === "both" ? "our session" : `${w.sn}'s session`;
  const subject = w.independent ? `Session update from Grace` : `Session update for ${w.sn}`;
  const parts = [hi, `Here's a quick update on ${whose} ${when}.`];
  if (covered) parts.push(`What we covered: ${covered}`);
  if (win) parts.push(`A win: ${win}`);
  if (practice) parts.push(`Practice before next time: ${practice}`);
  parts.push("Reply to this email any time with questions.", "Grace\nMathified.com");
  let body = parts.join("\n\n"), polished = false;
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (key) {
    try {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: "claude-haiku-5-5", max_tokens: 600, messages: [{ role: "user", content:
          "You polish short tutoring session updates from a math tutor named Grace. Rewrite the draft below into a warm, clear, " +
          "short email (under 140 words). Use ONLY the facts in the draft; add nothing new. Keep the greeting, keep the sign-off " +
          "'Grace' then 'Mathified.com' on its own line, plain text, no headings, no em dashes, no emoji. Reply with the email body only.\n\n" + body }] }),
      });
      const j = await r.json();
      const t = j?.content?.[0]?.text;
      if (r.ok && t && t.length > 40) { body = t.trim(); polished = true; }
    } catch (e) { console.warn("polish", (e as Error).message); }
  }
  return { result: "ok", subject, body, polished, to: [w.fam] };
}

async function sendMessage(b: any, user: { id: string }) {
  // kind: session_update | message (older callers: email_parent = message to parent, classroom_post = message to student)
  // to: parent (email from grace@) | student (post in their private Classroom) | both
  let kind = String(b.kind ?? ""), dest = String(b.to ?? "");
  if (kind === "email_parent") { kind = "message"; dest = dest || "parent"; }
  if (kind === "classroom_post") { kind = "message"; dest = dest || "student"; }
  if (!["session_update", "message"].includes(kind)) return { result: "error", error: "Unknown message type" };
  if (!["parent", "student", "both"].includes(dest)) dest = "parent";
  const w = await who(b.student_id);
  if (!w) return { result: "no_student" };
  const body = String(b.body ?? "").trim();
  if (!body) return { result: "error", error: "The message is empty." };
  const subject = String(b.subject ?? "").trim() || (kind === "session_update" ? `Session update for ${w.sn}` : "A note from Grace at Mathified");
  const sent: string[] = [], errors: string[] = [];
  const log = async (k: string, to: string[], subj: string | null) => {
    await sql`insert into public.messages (family_id, student_id, booking_id, kind, covered, win, practice, subject, body, sent_to, created_by)
      values (${w.s.family_id}, ${w.s.id}, ${b.booking_id ?? null}, ${k}, ${b.covered ?? null}, ${b.win ?? null}, ${b.practice ?? null},
              ${subj}, ${body}, ${to}, ${user.id})`;
  };
  if (dest === "parent" || dest === "both") {
    if (!w.fam) errors.push("This family has no email on file.");
    else {
      try {
        await gmailSend([w.fam], subject, body, toHtml(body));
        await log(kind === "session_update" ? "session_update" : "email_parent", [w.fam], subject);
        sent.push(w.fam);
      } catch (e) { errors.push((e as Error).message); }
    }
  }
  if (dest === "student" || dest === "both") {
    const [c] = await sql`select c.course_id from public.classes c join public.class_members m on m.class_id = c.id
      where m.student_id = ${w.s.id} and c.kind = 'private' limit 1`;
    if (!c) errors.push("This student has no Classroom yet. Use Set up class + room first.");
    else {
      const r = await g("POST", `https://classroom.googleapis.com/v1/courses/${c.course_id}/announcements`,
        { text: body, state: "PUBLISHED" }, ANNOUNCE_SCOPES);
      if (r.ok) {
        const tag = "classroom:" + String(w.s.google_email ?? "");
        await log(kind === "session_update" ? "session_update" : "classroom_post", [tag], null);
        sent.push(`${w.sn}'s Google Classroom`);
      } else errors.push("Classroom: " + errMsg(r));
    }
  }
  if (!sent.length) return { result: "error", error: errors.join(" ") || "Nothing was sent." };
  if (kind === "session_update" && b.booking_id) await sql`update public.bookings set note_done_at = now() where id = ${b.booking_id}`;
  return { result: "ok", to: sent, errors };
}

// ---------- request handling ----------
async function whoIs(req: Request): Promise<{ id: string; admin: boolean } | null> {
  const auth = req.headers.get("authorization");
  if (!auth) return null;
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
    headers: { authorization: auth, apikey: req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "" },
  });
  if (!r.ok) return null;
  const u = await r.json();
  const [a] = await sql`select 1 from public.admins where user_id = ${u.id}`;
  return { id: u.id, admin: !!a };
}

async function provision(studentId: string, user: { id: string; admin: boolean }) {
  const [s] = await sql`select * from public.students where id = ${studentId}`;
  if (!s) return { result: "no_student" };
  if (!user.admin && s.family_id !== user.id) return { result: "forbidden" };
  if (!s.google_email) return { result: "no_google_email" };
  if (!user.admin) {
    const [p] = await sql`select public.family_has_paid(${s.family_id}) as paid`;
    if (!p.paid) return { result: "not_paid" };
  }
  const email = String(s.google_email).trim().toLowerCase();
  try {
    let [own] = await sql`
      select c.* from public.classes c join public.class_members m on m.class_id = c.id
      where m.student_id = ${s.id} and c.kind = 'private' limit 1`;
    if (!own) {
      const course = await createCourse(`Mathified: ${s.name}`, s.grade ? `Grade ${s.grade}` : null);
      [own] = await sql`insert into public.classes (course_id, name, kind, link)
        values (${course.id}, ${"Mathified: " + s.name}, 'private', ${course.alternateLink}) returning *`;
    }
    try { own = await ensureWork(own); } catch (e) { console.warn((e as Error).message); }
    const status = await invite(own.course_id, email);
    await sql`insert into public.class_members (class_id, student_id, status)
      values (${own.id}, ${s.id}, ${status})
      on conflict (class_id, student_id) do update set status = excluded.status, note = null`;
    let meet = s.meet_link, restricted = null;
    if (!meet) {
      const room = await createRoom(s.name, email);
      meet = room.link; restricted = room.restricted;
      await sql`update public.students set meet_link = ${room.link}, meet_event_id = ${room.eventId}
        where id = ${s.id}`;
    }
    await sql`update public.students set classroom_status = ${status}, classroom_error = null,
      work_state = case when work_state = 'none' and ${!!own.start_work_id} then 'assigned' else work_state end where id = ${s.id}`;
    let welcome: any = null;
    if (!s.welcome_sent_at) {
      try { welcome = await sendWelcome(s.id); } catch (e) { welcome = { result: "error", error: (e as Error).message }; }
      if (welcome?.result === "error") console.warn(welcome.error);
    }
    return { result: "ok", status, class_link: own.link, meet_link: meet, meet_restricted: restricted, welcome: welcome?.result ?? "already_sent" };
  } catch (e) {
    const msg = String((e as Error).message ?? e).slice(0, 500);
    await sql`update public.students set classroom_status = 'error', classroom_error = ${msg} where id = ${s.id}`;
    return { result: "error", error: msg };
  }
}

async function addToClass(studentId: string, classId: string) {
  const [s] = await sql`select * from public.students where id = ${studentId}`;
  const [c] = await sql`select * from public.classes where id = ${classId}`;
  if (!s || !c) return { result: "not_found" };
  if (!s.google_email) return { result: "no_google_email" };
  try {
    const status = await invite(c.course_id, String(s.google_email).trim().toLowerCase());
    await sql`insert into public.class_members (class_id, student_id, status) values (${c.id}, ${s.id}, ${status})
      on conflict (class_id, student_id) do update set status = excluded.status, note = null`;
    return { result: "ok", status };
  } catch (e) {
    const msg = String((e as Error).message ?? e).slice(0, 500);
    await sql`insert into public.class_members (class_id, student_id, status, note) values (${c.id}, ${s.id}, 'error', ${msg})
      on conflict (class_id, student_id) do update set status = 'error', note = ${msg}`;
    return { result: "error", error: msg };
  }
}

async function refresh() {
  const rows = await sql`select m.class_id, m.student_id, c.course_id, s.google_email
    from public.class_members m join public.classes c on c.id = m.class_id
    join public.students s on s.id = m.student_id where m.status = 'invited'`;
  let joined = 0;
  for (const r of rows) {
    const x = await g("GET",
      `https://classroom.googleapis.com/v1/courses/${r.course_id}/students/${encodeURIComponent(String(r.google_email).toLowerCase())}`);
    if (x.ok) {
      joined++;
      await sql`update public.class_members set status = 'joined' where class_id = ${r.class_id} and student_id = ${r.student_id}`;
      await sql`update public.students set classroom_status = 'joined'
        where id = ${r.student_id} and classroom_status = 'invited'`;
    }
  }
  return { result: "ok", checked: rows.length, joined };
}

// ---------- change email / remove student ----------
// Takes a student out of Google: removes them (and pending invites) from every class,
// deletes their Meet room event. Keeps the private class itself so it can be reused.
async function unlink(s: any) {
  const old = String(s.google_email ?? "").trim().toLowerCase();
  const rows = await sql`select c.id, c.course_id, c.kind from public.class_members m
    join public.classes c on c.id = m.class_id where m.student_id = ${s.id}`;
  if (old) for (const c of rows) {
    await g("DELETE", `https://classroom.googleapis.com/v1/courses/${c.course_id}/students/${encodeURIComponent(old)}`);
    const inv = await g("GET", `https://classroom.googleapis.com/v1/invitations?courseId=${c.course_id}&userId=${encodeURIComponent(old)}`);
    for (const i of inv.j?.invitations ?? []) await g("DELETE", `https://classroom.googleapis.com/v1/invitations/${i.id}`);
  }
  if (s.meet_event_id) await g("DELETE",
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${s.meet_event_id}?sendUpdates=none`);
  await sql`delete from public.class_members m using public.classes c
    where m.class_id = c.id and m.student_id = ${s.id} and c.kind = 'shared'`;
  await sql`update public.class_members set status = 'invited' where student_id = ${s.id}`;
  await sql`update public.students set meet_link = null, meet_event_id = null,
    classroom_status = 'none', classroom_error = null where id = ${s.id}`;
  return rows;
}

async function ownStudent(studentId: string, user: { id: string; admin: boolean }) {
  const [s] = await sql`select * from public.students where id = ${studentId}`;
  if (!s) return { err: { result: "no_student" } };
  if (!user.admin && s.family_id !== user.id) return { err: { result: "forbidden" } };
  return { s };
}

async function changeEmail(studentId: string, email: string, user: { id: string; admin: boolean }) {
  const { s, err } = await ownStudent(studentId, user);
  if (err) return err;
  const e = String(email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { result: "bad_email" };
  try { await unlink(s); } catch (x) { console.warn("unlink:", (x as Error).message); }
  await sql`update public.students set google_email = ${e}, work_state = 'none' where id = ${s.id}`;
  return await provision(s.id, user);
}

async function removeStudent(studentId: string, user: { id: string; admin: boolean }) {
  const { s, err } = await ownStudent(studentId, user);
  if (err) return err;
  let rows: any[] = [];
  try { rows = await unlink(s); } catch (x) { console.warn("unlink:", (x as Error).message); }
  for (const c of rows.filter((r) => r.kind === "private")) {
    await g("PATCH", `https://classroom.googleapis.com/v1/courses/${c.course_id}?updateMask=courseState`, { courseState: "ARCHIVED" });
    await sql`delete from public.classes where id = ${c.id}`;
  }
  await sql`delete from public.students where id = ${s.id}`;
  return { result: "ok" };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method === "GET") { // health check: says whether the key is readable, never shows it
    const raw = Deno.env.get("GOOGLE_SA_KEY") ?? "";
    let ok = false, err = "";
    try { const k = sa(); ok = !!(k.client_email && k.private_key); } catch (e) { err = (e as Error).name + ": " + (e as Error).message.slice(0, 80); }
    return new Response(JSON.stringify({ key_present: raw.length > 0, key_length: raw.length,
      starts_with_brace: raw.trim().startsWith("{"), key_ok: ok, error: err }), { headers: CORS });
  }
  const reply = (o: unknown, status = 200) =>
    new Response(JSON.stringify(o), { status, headers: { ...CORS, "content-type": "application/json" } });
  const user = await whoIs(req);
  if (!user) return reply({ result: "signed_out" }, 401);
  const b = await req.json().catch(() => ({}));
  try {
    if (b.action === "provision") return reply(await provision(b.student_id, user));
    if (b.action === "change_email") return reply(await changeEmail(b.student_id, b.email, user));
    if (b.action === "remove_student") return reply(await removeStudent(b.student_id, user));
    if (b.action === "status") return reply(await status(user));
    if (!user.admin) return reply({ result: "forbidden" }, 403);
    if (b.action === "add_to_class") return reply(await addToClass(b.student_id, b.class_id));
    if (b.action === "new_shared_class") {
      const course = await createCourse(String(b.name || "Mathified group"), null);
      const [c] = await sql`insert into public.classes (course_id, name, kind, link)
        values (${course.id}, ${String(b.name || "Mathified group")}, 'shared', ${course.alternateLink}) returning *`;
      const results = [];
      for (const sid of b.student_ids ?? []) results.push(await addToClass(sid, c.id));
      return reply({ result: "ok", class_id: c.id, link: c.link, results });
    }
    if (b.action === "refresh") return reply(await refresh());
    if (b.action === "welcome") return reply(await sendWelcome(b.student_id, !!b.force));
    if (b.action === "draft_update") return reply(await draftUpdate(b));
    if (b.action === "send_message") return reply(await sendMessage(b, user));
    if (b.action === "skip_note") {
      await sql`update public.bookings set note_done_at = now() where id = ${b.booking_id}`;
      return reply({ result: "ok" });
    }
    if (b.action === "update_work_text") { // rewrite the instructions on every posted "Show me the math"
      const cs = await sql`select course_id, start_work_id from public.classes where start_work_id is not null`;
      let ok = 0; const errs: string[] = [];
      for (const c of cs) {
        const r = await g("PATCH", `https://classroom.googleapis.com/v1/courses/${c.course_id}/courseWork/${c.start_work_id}?updateMask=description`, { description: WORK_TEXT });
        if (r.ok) ok++; else errs.push(errMsg(r));
      }
      return reply({ result: "ok", updated: ok, errors: errs });
    }
    return reply({ result: "unknown_action" }, 400);
  } catch (e) {
    console.error(e);
    return reply({ result: "error", error: String((e as Error).message ?? e) }, 500);
  }
});
