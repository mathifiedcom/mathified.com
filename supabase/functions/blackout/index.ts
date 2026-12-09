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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ result: "error", error: "POST only" }, 405);
  if (!(await admin(req))) return json({ result: "error", error: "admin only" }, 403);
  if (!CAL_KEY) return json({ result: "not_configured" });
  try {
    const body = await req.json().catch(() => ({}));
    const action = body.action;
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
