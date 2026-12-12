// Mathified.com blocked dates (2026-12-09).
// Supabase Edge Function "blackout". Deploy with legacy JWT verification OFF;
// the code checks the caller against Supabase Auth and the admins table itself.
//
// Grace (admin only) changes her availability for specific dates on the Cal.com calendar, like the Cal.com app:
//   off   = unavailable all day (override 00:00 to 00:00)
//   only  = available only from start to end that day (custom hours, can open a day that is normally off)
//   block = unavailable from start to end that day, normal hours stay for the rest
// Works by Cal.com "date overrides", applied to EVERY availability schedule on the Cal.com account.
// Secret needed: CAL_API_KEY (Cal.com > Settings > Developer > API keys, starts with cal_).
//
// POST {action:"list"}  -> {result:"ok", items:[{date, ranges:[["HH:MM","HH:MM"],...]}]}   (ranges [["00:00","00:00"]] = all day off)
// POST {action:"add", from, to?, mode:"off"|"only"|"block", start?, end?}   -> {result:"ok", added:n, items}
// POST {action:"remove", dates:["YYYY-MM-DD", ...]}   -> {result:"ok", items}
// POST {action:"cancel", uid}   -> admin cancels a booking or one group seat (uid#email); session always returned
// POST {action:"payments"}      -> recent Stripe purchases/refunds + MATHCASH uses (read-only restricted key)
// POST {action:"holds"}   -> {result:"ok", holds:[{uid, title, start, created, name, email}]}   unpaid or unconfirmed future bookings that hold a slot
// POST {action:"release", uid}   -> {result:"ok", how:"declined"|"cancelled", holds}   frees the slot (decline, else cancel)
// POST {action:"times", type, date}   -> {result:"ok", times:["16:30",...]}   open Pacific start times that day (admin)
// POST {action:"book_for", family_id, student_id?, type, date, time, weeks, dry?, override?}
//      admin books a family's sessions for them: the first date + Pacific time, then the same day and time each week.
//      Booked in the family's name and email (so the session comes out of their balance); the student is a guest.
//      dry:true only checks which weeks are open. Weeks that are taken are skipped and the next week is tried.
//      override:true (Grace types an exact time instead of picking from the list) books it even if it is outside
//      normal hours, a day off, or very soon: it opens just that one slot on Cal.com and lifts the event's
//      minimum-notice rule just long enough to book it, then restores everything exactly as it was. No skip-ahead:
//      every requested week is forced open (so "weeks" > 1 with override books every one of them, nothing skipped).

import postgres from "npm:postgres@3.4.5";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
const CAL_KEY = (Deno.env.get("CAL_API_KEY") ?? "").replace(/^\s*Bearer\s+/i, "").trim();
const API = "https://api.cal.com/v2";
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, "content-type": "application/json" } });

type Override = { date: string; startTime: string; endTime: string };
type Avail = { days: string[]; startTime: string; endTime: string };
type Schedule = { id: number; isDefault?: boolean; availability?: Avail[]; overrides?: Override[] };

const day = (d: string) => String(d).slice(0, 10);

async function admin(req: Request): Promise<boolean> {
  const auth = req.headers.get("authorization");
  if (!auth) return false;
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
    headers: { authorization: auth, apikey: req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "" },
  });
  if (!r.ok) return false;
  const u = await r.json();
  const [a] = await sql`select 1 from public.admins where user_id = ${u.id}`;
  return !!a;
}

const calHeaders = {
  authorization: `Bearer ${CAL_KEY}`,
  "cal-api-version": "2024-06-11",
  "content-type": "application/json",
};

async function schedules(): Promise<Schedule[]> {
  const r = await fetch(`${API}/schedules`, { headers: calHeaders });
  const j = await r.json();
  if (!r.ok || !Array.isArray(j.data)) throw new Error((j?.error?.message ?? j?.message ?? "Cal.com refused the key") + ` (saved key: starts "${CAL_KEY.slice(0, 4)}", ${CAL_KEY.length} characters)`);
  return j.data as Schedule[];
}

async function setOverrides(id: number, overrides: Override[]) {
  const r = await fetch(`${API}/schedules/${id}`, { method: "PATCH", headers: calHeaders, body: JSON.stringify({ overrides }) });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j?.error?.message ?? j?.message ?? `Cal.com error ${r.status}`);
  }
}

function items(all: Schedule[]) {
  const today = new Date().toISOString().slice(0, 10);
  const by = new Map<string, string[][]>();
  for (const s of all) {
    const mine = new Map<string, string[][]>();
    for (const o of s.overrides ?? []) {
      const d = day(o.date);
      if (d < today) continue;
      mine.set(d, [...(mine.get(d) ?? []), [o.startTime, o.endTime]]);
    }
    for (const [d, r] of mine) if (!by.has(d)) by.set(d, r);
  }
  return [...by.keys()].sort().map((d) => ({ date: d, ranges: by.get(d)!.sort() }));
}

const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const hhmm = (n: number) => String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");
const WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// Normal hours for a date from the weekly schedule, minus the blocked window.
function remaining(s: Schedule, d: string, bs: number, be: number): [number, number][] {
  const wd = WEEK[new Date(d + "T12:00:00Z").getUTCDay()];
  const out: [number, number][] = [];
  for (const a of s.availability ?? []) {
    if (!a.days.includes(wd)) continue;
    const from = mins(a.startTime), to = mins(a.endTime);
    if (be <= from || bs >= to) { out.push([from, to]); continue; }
    if (bs > from) out.push([from, bs]);
    if (be < to) out.push([be, to]);
  }
  return out;
}

function range(from: string, to: string): string[] {
  const out: string[] = [];
  const a = new Date(from + "T12:00:00Z"), b = new Date(to + "T12:00:00Z");
  for (let d = a; d <= b; d = new Date(d.getTime() + 864e5)) out.push(d.toISOString().slice(0, 10));
  return out;
}

// Public (no sign-in): which dates in the next ~93 days have at least one open time, Pacific time.
// Used only to grey out days on the family calendar. Returns dates only, nothing private.
let openCache: { at: number; dates: string[]; from: string; to: string } | null = null;
async function openDays() {
  if (openCache && Date.now() - openCache.at < 5 * 60_000) return json({ result: "ok", from: openCache.from, to: openCache.to, open: openCache.dates });
  const er = await fetch(`${API}/event-types`, { headers: { ...calHeaders, "cal-api-version": "2024-06-14" } });
  const ej = await er.json();
  if (!er.ok || !Array.isArray(ej.data)) return json({ result: "error", error: "Cal.com event types unavailable" });
  // Every bookable Mathified event (all are hidden in Cal.com now; families book them on mathified.com).
  const BOOKABLE = new Set(["member-session", "member-session-30", "group", "assessment"]);
  const ids: number[] = ej.data.filter((e: { slug?: string }) => BOOKABLE.has(e.slug ?? "")).map((e: { id: number }) => e.id);
  const fmt = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const start = new Date();
  const from = fmt(start), to = fmt(new Date(start.getTime() + 92 * 864e5));
  const open = new Set<string>();
  for (const id of ids) {
    for (let i = 0; i < 3; i++) {
      const a = fmt(new Date(start.getTime() + i * 31 * 864e5));
      const b = fmt(new Date(start.getTime() + Math.min(i * 31 + 30, 92) * 864e5));
      const r = await fetch(`${API}/slots?eventTypeId=${id}&start=${a}&end=${b}&timeZone=America/Los_Angeles`, { headers: { ...calHeaders, "cal-api-version": "2024-09-04" } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.data) continue;
      for (const [d, v] of Object.entries(j.data)) if (Array.isArray(v) && v.length) open.add(d.slice(0, 10));
    }
  }
  openCache = { at: Date.now(), dates: [...open].sort(), from, to };
  return json({ result: "ok", from, to, open: openCache.dates });
}

// ---- Unpaid holds: Cal.com bookings still waiting for payment or confirmation (they block the slot) ----
const BK_VERSIONS = ["2024-08-13", "2026-05-01"];
async function calBk(path: string, init: RequestInit = {}) {
  let last: { ok: boolean; status: number; j: any } = { ok: false, status: 0, j: {} };
  for (const v of BK_VERSIONS) {
    const r = await fetch(`${API}${path}`, { ...init, headers: { ...calHeaders, "cal-api-version": v } });
    const j = await r.json().catch(() => ({}));
    last = { ok: r.ok, status: r.status, j };
    if (r.ok || (r.status !== 400 && r.status !== 404)) return last;
  }
  return last;
}
type Bk = { uid: string; title?: string; start: string; createdAt?: string; status?: string; attendees?: { name?: string; email?: string }[] };
async function holds() {
  const now = new Date().toISOString();
  const seen = new Map<string, Bk>();
  for (const st of ["unconfirmed", "upcoming"]) {
    const r = await calBk(`/bookings?status=${st}&afterStart=${encodeURIComponent(now)}&limit=100&take=100`);
    if (!r.ok) { if (st === "unconfirmed") throw new Error(r.j?.error?.message ?? r.j?.message ?? `Cal.com bookings error ${r.status}`); continue; }
    const list: Bk[] = Array.isArray(r.j.data) ? r.j.data : (r.j.data?.bookings ?? []);
    for (const b of list) {
      const s = String(b.status ?? "").toLowerCase();
      if (st === "unconfirmed" ? s !== "cancelled" && s !== "rejected" : s === "pending" || s === "unconfirmed") seen.set(b.uid, b);
    }
  }
  return [...seen.values()].sort((a, b) => a.start.localeCompare(b.start)).map((b) => ({
    uid: b.uid, title: b.title ?? "", start: b.start, created: b.createdAt ?? null,
    name: b.attendees?.[0]?.name ?? "", email: b.attendees?.[0]?.email ?? "",
  }));
}
async function release(uid: string) {
  const reason = "Released by Mathified: unpaid hold. Please book again from mathified.com.";
  const d = await calBk(`/bookings/${encodeURIComponent(uid)}/decline`, { method: "POST", body: JSON.stringify({ reason }) });
  if (d.ok) return "declined";
  const c = await calBk(`/bookings/${encodeURIComponent(uid)}/cancel`, { method: "POST", body: JSON.stringify({ cancellationReason: reason }) });
  if (c.ok) return "cancelled";
  throw new Error(c.j?.error?.message ?? c.j?.message ?? d.j?.error?.message ?? `Cal.com error ${c.status}`);
}

// ---- Admin cancel: Grace cancels a booking (or one group seat) from Mathified admin ----
// The family always gets the session back when Grace cancels, even inside 24 hours.
async function cancelBooking(calUid: string) {
  const [uid, seatEmail] = calUid.split("#");
  const reason = "Cancelled by Mathified. Your session has been returned to your account.";
  if (seatEmail) {
    const g = await calBk(`/bookings/${encodeURIComponent(uid)}`);
    const d = g.j?.data ?? {};
    const people: any[] = [...(d.attendees ?? []), ...(d.seats ?? [])];
    const a = people.find((x) => String(x.email ?? x.attendee?.email ?? "").toLowerCase() === seatEmail.toLowerCase());
    const seatUid = a?.seatUid ?? a?.referenceUid ?? a?.bookingSeat?.referenceUid ?? a?.uid;
    if (!seatUid) throw new Error("Could not find that seat in Cal.com. Cancel it there with Remove seats.");
    const c = await calBk(`/bookings/${encodeURIComponent(uid)}/cancel`, { method: "POST", body: JSON.stringify({ seatUid, cancellationReason: reason }) });
    if (!c.ok) throw new Error(c.j?.error?.message ?? c.j?.message ?? `Cal.com error ${c.status}`);
  } else {
    const c = await calBk(`/bookings/${encodeURIComponent(uid)}/cancel`, { method: "POST", body: JSON.stringify({ cancellationReason: reason }) });
    if (!c.ok) throw new Error(c.j?.error?.message ?? c.j?.message ?? `Cal.com error ${c.status}`);
  }
  // Update Mathified now (the Cal.com webhook may also arrive; both are safe to repeat).
  const [b] = await sql`select id, family_id, event_type, starts_at, attendee_email, status from bookings where cal_uid = ${calUid}`;
  if (!b) return "cancelled";
  const [r] = await sql`select public.cal_booking('BOOKING_CANCELLED', ${uid}, null, ${b.event_type}, ${b.starts_at}, ${b.attendee_email}) as result`;
  if (r?.result === "late_cancel" && b.family_id) {
    const pool = b.event_type === "member-session-30" ? "30" : b.event_type === "group" ? "group" : b.event_type === "member-session" ? "55" : null;
    await sql`update bookings set status = 'cancelled' where id = ${b.id}`;
    if (pool) await sql`insert into credit_ledger (family_id, delta, kind, pool, cal_ref, note)
      values (${b.family_id}, 1, 'cancel_return', ${pool}, ${calUid}, 'Cancelled by Mathified, session returned')
      on conflict (cal_ref, kind) where cal_ref is not null do nothing`;
  }
  return "cancelled";
}

// ---- Stripe, read only: recent payments and the pay-at-the-lesson code (restricted key needs read access) ----
const STRIPE_KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
async function stripeGet(path: string) {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, { headers: { authorization: `Bearer ${STRIPE_KEY}` } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error?.message ?? `Stripe error ${r.status}`);
  return j;
}
// Charges with no Checkout Session: plan renewals (invoice) or Cal.com Stripe app session payments.
const SESSION_BY_CENTS: Record<number, string> = { 3500: "30-Minute Session", 5500: "55-Minute Session", 3000: "Group Session (per student)" };
function chargeLabel(c: any): string {
  const m = c.metadata ?? {};
  const t = m.eventTitle ?? m.event_title ?? m.eventTypeTitle;
  if (t) return String(t);
  if (c.description) return c.description;
  if (c.invoice) return "Monthly plan payment";
  const s = SESSION_BY_CENTS[c.amount];
  if (s) return s + " (booked on Cal.com)";
  return "Payment";
}
async function payments() {
  const out: any[] = [];
  const sess = await stripeGet("checkout/sessions?limit=30&status=complete&expand[]=data.line_items");
  const seenPi = new Set<string>();
  for (const x of sess.data ?? []) {
    if (x.payment_intent) seenPi.add(x.payment_intent);
    const item = x.line_items?.data?.[0];
    out.push({ at: x.created, who: x.customer_details?.name ?? "", email: x.customer_details?.email ?? "",
      what: (item?.description ?? "Purchase") + (item?.quantity > 1 ? ` x ${item.quantity}` : ""),
      amount: (x.amount_total ?? 0) / 100, list: (x.amount_subtotal ?? 0) / 100, pi: x.payment_intent ?? null, status: (x.amount_total ?? 0) === 0 ? "promo" : "paid" });
  }
  const ch = await stripeGet("charges?limit=40");
  const byPi = new Map<string, any>();
  for (const c of ch.data ?? []) {
    if (c.payment_intent) byPi.set(c.payment_intent, c);
    if (c.status === "succeeded" && c.payment_intent && !seenPi.has(c.payment_intent)) {
      out.push({ at: c.created, who: c.billing_details?.name ?? "", email: c.billing_details?.email ?? c.receipt_email ?? "",
        what: chargeLabel(c), amount: c.amount / 100, list: c.amount / 100, pi: c.payment_intent, status: "paid" });
    }
  }
  for (const o of out) {
    const c = o.pi ? byPi.get(o.pi) : null;
    if (c?.refunded) o.status = "refunded"; else if (c?.amount_refunded > 0) o.status = "part refunded";
    delete o.pi;
  }
  out.sort((a, b) => b.at - a.at);
  let promo = null;
  try {
    const pc = await stripeGet("promotion_codes?code=MATHCASH&active=true&limit=1");
    const p0 = pc.data?.[0];
    if (p0) promo = { code: p0.code, used: p0.times_redeemed, max: p0.max_redemptions };
  } catch (_) { /* promo read not allowed: fine */ }
  return { items: out.slice(0, 30), promo };
}

// ---- Grace books sessions for a family (hands-off parents) ----
const POOL_OF: Record<string, string> = { "member-session": "55", "member-session-30": "30" };
const pacificDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
async function eventTypeId(slug: string): Promise<number> {
  const er = await fetch(`${API}/event-types`, { headers: { ...calHeaders, "cal-api-version": "2024-06-14" } });
  const ej = await er.json();
  const e = (ej.data ?? []).find((x: { slug?: string }) => x.slug === slug);
  if (!e) throw new Error(`Cal.com event ${slug} not found`);
  return e.id;
}
// Open slots between two Pacific dates: { "YYYY-MM-DD": [{hm:"16:30", iso:"...Z"}] }
async function openSlots(id: number, from: string, to: string) {
  const r = await fetch(`${API}/slots?eventTypeId=${id}&start=${from}&end=${to}&timeZone=America/Los_Angeles`, { headers: { ...calHeaders, "cal-api-version": "2024-09-04" } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.data) throw new Error(j?.error?.message ?? "Cal.com times unavailable");
  const out: Record<string, { hm: string; iso: string }[]> = {};
  for (const [d, v] of Object.entries(j.data)) {
    out[d.slice(0, 10)] = (v as { start: string }[]).map((x) => ({ hm: String(x.start).slice(11, 16), iso: new Date(x.start).toISOString() }));
  }
  return out;
}
const addDays = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

// ---- Override booking: force one date/slot open on Cal.com just long enough to book it, then put it back ----
const EVENT_DURATION: Record<string, number> = { "member-session": 55, "member-session-30": 30 };

// Opens `date` to [startTime,endTime] on every schedule, runs fn(), then restores every schedule's
// overrides for that date exactly as they were before (even if fn throws).
async function withTemporaryOpen<T>(date: string, startTime: string, endTime: string, fn: () => Promise<T>): Promise<T> {
  const all = await schedules();
  const saved = all.map((s) => ({ id: s.id, rest: (s.overrides ?? []).filter((o) => day(o.date) !== date) }));
  for (const s of saved) await setOverrides(s.id, [...s.rest, { date, startTime, endTime }]);
  try {
    return await fn();
  } finally {
    for (const s of saved) await setOverrides(s.id, s.rest);
  }
}

// Reads the event type's minimum-notice rule and lifts it to 0 for the duration of fn(), then restores the
// original value. Done unconditionally (not just when it looks like it would block) because the /slots
// endpoint itself hides any slot the rule would block, before we ever see a start time to compare against.
const evHeaders = { ...calHeaders, "cal-api-version": "2024-06-14" };
async function withNoticeLifted<T>(id: number, fn: () => Promise<T>): Promise<T> {
  const g = await fetch(`${API}/event-types/${id}`, { headers: evHeaders });
  const gj = await g.json().catch(() => ({}));
  if (!g.ok) throw new Error(gj?.error?.message ?? gj?.message ?? `Cal.com event type error ${g.status}`);
  const notice = Number((gj?.data ?? gj)?.minimumBookingNotice ?? 0);
  if (!notice) return await fn();
  const patch = await fetch(`${API}/event-types/${id}`, { method: "PATCH", headers: evHeaders, body: JSON.stringify({ minimumBookingNotice: 0 }) });
  if (!patch.ok) { const pj = await patch.json().catch(() => ({})); throw new Error(pj?.error?.message ?? pj?.message ?? "Could not lift the minimum-notice rule on Cal.com."); }
  try {
    return await fn();
  } finally {
    await fetch(`${API}/event-types/${id}`, { method: "PATCH", headers: evHeaders, body: JSON.stringify({ minimumBookingNotice: notice }) });
  }
}

async function bookForOverride(body: any) {
  const type = String(body.type ?? "member-session");
  const pool = POOL_OF[type];
  const dur = EVENT_DURATION[type];
  if (!pool || !dur) return { result: "error", error: "Unknown session type" };
  const first = day(body.date ?? ""), time = String(body.time ?? "");
  const weeks = Math.max(1, Math.min(26, Number(body.weeks) || 1));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(first) || !/^\d{2}:\d{2}$/.test(time)) return { result: "error", error: "Pick a date and a time" };
  const [f] = await sql`select id, email, parent_name from public.families where id = ${body.family_id}`;
  if (!f) return { result: "error", error: "Family not found" };
  let stu: any = null;
  if (body.student_id) [stu] = await sql`select name, google_email from public.students where id = ${body.student_id} and family_id = ${f.id}`;
  const [bal] = await sql`select coalesce(sum(delta) filter (where expires_at is null or expires_at > now()), 0)::int as left
    from public.credit_ledger where family_id = ${f.id} and pool = ${pool}`;
  const left = bal?.left ?? 0;
  const dates = Array.from({ length: weeks }, (_, w) => addDays(first, w * 7));
  const info = { family: f.parent_name || f.email, student: stu?.name ?? null, credits_left: left, dates, override: true };
  if (body.dry) return { result: "ok", ...info };
  if (dates.length > left) return { result: "error", error: `Only ${left} session${left === 1 ? "" : "s"} left for this family. Add sessions with Adjust first, or book fewer weeks.`, ...info };
  const id = await eventTypeId(type);
  const famEmail = String(f.email).toLowerCase();
  const guest = stu?.google_email && String(stu.google_email).toLowerCase() !== famEmail ? [String(stu.google_email).toLowerCase()] : [];
  // The override window is anchored to start exactly at `time`, so Cal.com's slot grid (which steps off the
  // window's start) begins with a slot at that exact minute, whatever the event's slotInterval is. The window
  // runs a little past the event's own length as a cushion for buffer time either side.
  const winStart = time;
  const winEnd = hhmm(Math.min(23 * 60 + 59, mins(time) + dur + 30));
  const booked: string[] = [], failed: { date: string; error: string }[] = [];
  for (const d of dates) {
    try {
      await withTemporaryOpen(d, winStart, winEnd, () => withNoticeLifted(id, async () => {
        const slots = await openSlots(id, d, addDays(d, 1));
        const hit = (slots[d] ?? []).find((x) => x.hm === time);
        if (!hit) throw new Error(`Cal.com didn't offer ${time} even after forcing the day open. It may need a buffer gap before/after another booking that day.`);
        const r = await calBk("/bookings", { method: "POST", body: JSON.stringify({
          start: hit.iso, eventTypeId: id,
          attendee: { name: f.parent_name || stu?.name || famEmail, email: famEmail, timeZone: "America/Los_Angeles", language: "en" },
          guests: guest,
          metadata: { booked_by: "grace_admin_override", student: stu?.name ?? "" },
        }) });
        if (r.ok) booked.push(d); else failed.push({ date: d, error: r.j?.error?.message ?? r.j?.message ?? `Cal.com error ${r.status}` });
      }));
    } catch (e) {
      failed.push({ date: d, error: String((e as Error).message ?? e) });
    }
  }
  return { result: "ok", ...info, booked, failed };
}

async function times(body: any) {
  const type = String(body.type ?? "member-session");
  if (!POOL_OF[type]) return { result: "error", error: "Unknown session type" };
  const d = day(body.date ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return { result: "error", error: "Pick a date" };
  const slots = await openSlots(await eventTypeId(type), d, addDays(d, 1));
  return { result: "ok", times: (slots[d] ?? []).map((x) => x.hm) };
}

async function bookFor(body: any) {
  const type = String(body.type ?? "member-session");
  const pool = POOL_OF[type];
  if (!pool) return { result: "error", error: "Unknown session type" };
  const first = day(body.date ?? ""), time = String(body.time ?? "");
  const weeks = Math.max(1, Math.min(26, Number(body.weeks) || 1));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(first) || !/^\d{2}:\d{2}$/.test(time)) return { result: "error", error: "Pick a first date and a time" };
  if (first < pacificDay(new Date())) return { result: "error", error: "The first date is in the past" };
  const [f] = await sql`select id, email, parent_name from public.families where id = ${body.family_id}`;
  if (!f) return { result: "error", error: "Family not found" };
  let stu: any = null;
  if (body.student_id) [stu] = await sql`select name, google_email from public.students where id = ${body.student_id} and family_id = ${f.id}`;
  const [bal] = await sql`select coalesce(sum(delta) filter (where expires_at is null or expires_at > now()), 0)::int as left
    from public.credit_ledger where family_id = ${f.id} and pool = ${pool}`;
  const left = bal?.left ?? 0;
  const id = await eventTypeId(type);
  // Look ahead far enough to skip a few taken weeks.
  const slots = await openSlots(id, first, addDays(first, (weeks + 6) * 7));
  const plan: { date: string; iso: string | null; ok: boolean }[] = [];
  const skipped: string[] = [];
  for (let w = 0; plan.filter((p) => p.ok).length < weeks && w < weeks + 6; w++) {
    const d = addDays(first, w * 7);
    const hit = (slots[d] ?? []).find((x) => x.hm === time);
    if (hit) plan.push({ date: d, iso: hit.iso, ok: true }); else skipped.push(d);
  }
  const ok = plan.filter((p) => p.ok);
  const info = { family: f.parent_name || f.email, student: stu?.name ?? null, credits_left: left, dates: ok.map((p) => p.date), skipped };
  if (body.dry) return { result: "ok", ...info };
  if (ok.length > left) return { result: "error", error: `Only ${left} session${left === 1 ? "" : "s"} left for this family. Add sessions with Adjust first, or book fewer weeks.`, ...info };
  const famEmail = String(f.email).toLowerCase();
  const guest = stu?.google_email && String(stu.google_email).toLowerCase() !== famEmail ? [String(stu.google_email).toLowerCase()] : [];
  const booked: string[] = [], failed: { date: string; error: string }[] = [];
  for (const p of ok) {
    const r = await calBk("/bookings", { method: "POST", body: JSON.stringify({
      start: p.iso, eventTypeId: id,
      attendee: { name: f.parent_name || stu?.name || famEmail, email: famEmail, timeZone: "America/Los_Angeles", language: "en" },
      guests: guest,
      metadata: { booked_by: "grace_admin", student: stu?.name ?? "" },
    }) });
    if (r.ok) booked.push(p.date); else failed.push({ date: p.date, error: r.j?.error?.message ?? r.j?.message ?? `Cal.com error ${r.status}` });
  }
  return { result: "ok", ...info, booked, failed };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ result: "error", error: "POST only" }, 405);
  const peek = await req.clone().json().catch(() => ({}));
  if (peek.action === "open") {
    if (!CAL_KEY) return json({ result: "not_configured" });
    try { return await openDays(); } catch (e) { return json({ result: "error", error: String((e as Error).message ?? e) }); }
  }
  if (!(await admin(req))) return json({ result: "error", error: "admin only" }, 403);
  if (!CAL_KEY) return json({ result: "not_configured" });
  try {
    const body = await req.json().catch(() => ({}));
    const action = body.action;
    if (action === "cancel") return json({ result: "ok", how: await cancelBooking(String(body.uid ?? "")) });
    if (action === "payments") {
      if (!STRIPE_KEY) return json({ result: "error", error: "Stripe key not set" });
      try { return json({ result: "ok", ...(await payments()) }); }
      catch (e) { return json({ result: "error", error: String((e as Error).message ?? e) }); }
    }
    if (action === "holds") return json({ result: "ok", holds: await holds() });
    if (action === "release") {
      const uid = String(body.uid ?? "");
      const cur = await holds();
      if (!cur.some((h) => h.uid === uid)) return json({ result: "error", error: "That hold is gone already. Refresh the page." });
      const how = await release(uid);
      return json({ result: "ok", how, holds: await holds() });
    }
    if (action === "times") return json(await times(body));
    if (action === "book_for") return json(body.override ? await bookForOverride(body) : await bookFor(body));
    let all = await schedules();

    if (action === "list") return json({ result: "ok", items: items(all) });

    if (action === "add") {
      const from = day(body.from ?? ""), to = day(body.to || body.from || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) {
        return json({ result: "error", error: "Pick a start date, and an end date that is the same or later." });
      }
      const days = range(from, to);
      if (days.length > 120) return json({ result: "error", error: "That is more than 120 days. Pick a shorter stretch." });
      const mode = body.mode ?? "off";
      const okT = (t: unknown) => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
      if (mode !== "off" && (!okT(body.start) || !okT(body.end) || mins(body.start) >= mins(body.end))) {
        return json({ result: "error", error: "Pick a start time and a later end time." });
      }
      for (const s of all) {
        const keep = (s.overrides ?? []).filter((o) => !days.includes(day(o.date)));
        const add: Override[] = [];
        for (const d of days) {
          if (mode === "off") add.push({ date: d, startTime: "00:00", endTime: "00:00" });
          else if (mode === "only") add.push({ date: d, startTime: body.start, endTime: body.end });
          else {
            const left = remaining(s, d, mins(body.start), mins(body.end));
            if (!left.length) add.push({ date: d, startTime: "00:00", endTime: "00:00" });
            else for (const [x, y] of left) add.push({ date: d, startTime: hhmm(x), endTime: hhmm(y) });
          }
        }
        await setOverrides(s.id, [...keep, ...add]);
      }
      all = await schedules();
      return json({ result: "ok", added: days.length, items: items(all) });
    }

    if (action === "remove") {
      const drop: string[] = (Array.isArray(body.dates) ? body.dates : []).map(day);
      if (!drop.length) return json({ result: "error", error: "No dates given" });
      for (const s of all) {
        const next = (s.overrides ?? []).filter((o) => !drop.includes(day(o.date)));
        if (next.length !== (s.overrides ?? []).length) await setOverrides(s.id, next);
      }
      all = await schedules();
      return json({ result: "ok", items: items(all) });
    }

    return json({ result: "error", error: "unknown action" }, 400);
  } catch (e) {
    console.error("blackout", e);
    return json({ result: "error", error: (e as Error).message || "server error" });
  }
});
