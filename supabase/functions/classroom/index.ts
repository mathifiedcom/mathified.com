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
];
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
    "https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all", {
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
    await sql`update public.students set classroom_status = ${status}, classroom_error = null where id = ${s.id}`;
    return { result: "ok", status, class_link: own.link, meet_link: meet, meet_restricted: restricted };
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
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${s.meet_event_id}?sendUpdates=all`);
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
  await sql`update public.students set google_email = ${e} where id = ${s.id}`;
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
    return reply({ result: "unknown_action" }, 400);
  } catch (e) {
    console.error(e);
    return reply({ result: "error", error: String((e as Error).message ?? e) }, 500);
  }
});
