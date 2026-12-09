// Mathified.com blocked dates (2026-12-09).
// Supabase Edge Function "blackout". Deploy with legacy JWT verification OFF;
// the code checks the caller against Supabase Auth and the admins table itself.
//
// Grace (admin only) blocks or unblocks whole days on the Cal.com calendar, so nobody can book them.
// Works by Cal.com "date overrides" (a day with hours 00:00 to 00:00 is unavailable all day),
// applied to EVERY availability schedule on the Cal.com account. Other overrides are left alone.
// Secret needed: CAL_API_KEY (Cal.com > Settings > Developer > API keys, starts with cal_).
//
// POST {action:"list"}                         -> {result:"ok", dates:["2026-12-24", ...]}
// POST {action:"add", from:"YYYY-MM-DD", to:"YYYY-MM-DD"}   (to optional) -> {result:"ok", added:n, dates:[...]}
// POST {action:"remove", dates:["YYYY-MM-DD", ...]}         -> {result:"ok", dates:[...]}

import postgres from "npm:postgres@3.4.5";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
const CAL_KEY = Deno.env.get("CAL_API_KEY") ?? "";
const API = "https://api.cal.com/v2";
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, "content-type": "application/json" } });

type Override = { date: string; startTime: string; endTime: string };
type Schedule = { id: number; isDefault?: boolean; overrides?: Override[] };

const isBlock = (o: Override) => o.startTime === "00:00" && o.endTime === "00:00";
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
  if (!r.ok || !Array.isArray(j.data)) throw new Error(j?.error?.message ?? j?.message ?? "Cal.com refused the key");
  return j.data as Schedule[];
}

async function setOverrides(id: number, overrides: Override[]) {
  const r = await fetch(`${API}/schedules/${id}`, { method: "PATCH", headers: calHeaders, body: JSON.stringify({ overrides }) });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j?.error?.message ?? j?.message ?? `Cal.com error ${r.status}`);
  }
}

function blockedDates(all: Schedule[]): string[] {
  const today = new Date().toISOString().slice(0, 10);
  const set = new Set<string>();
  for (const s of all) for (const o of s.overrides ?? []) if (isBlock(o) && day(o.date) >= today) set.add(day(o.date));
  return [...set].sort();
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

    if (action === "list") return json({ result: "ok", dates: blockedDates(all) });

    if (action === "add") {
      const from = day(body.from ?? ""), to = day(body.to || body.from || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) {
        return json({ result: "error", error: "Pick a start date, and an end date that is the same or later." });
      }
      const days = range(from, to);
      if (days.length > 120) return json({ result: "error", error: "That is more than 120 days. Block a shorter stretch." });
      for (const s of all) {
        const keep = (s.overrides ?? []).filter((o) => !days.includes(day(o.date)));
        const add = days.map((d) => ({ date: d, startTime: "00:00", endTime: "00:00" }));
        await setOverrides(s.id, [...keep, ...add]);
      }
      all = await schedules();
      return json({ result: "ok", added: days.length, dates: blockedDates(all) });
    }

    if (action === "remove") {
      const drop: string[] = (Array.isArray(body.dates) ? body.dates : []).map(day);
      if (!drop.length) return json({ result: "error", error: "No dates given" });
      for (const s of all) {
        const next = (s.overrides ?? []).filter((o) => !(isBlock(o) && drop.includes(day(o.date))));
        if (next.length !== (s.overrides ?? []).length) await setOverrides(s.id, next);
      }
      all = await schedules();
      return json({ result: "ok", dates: blockedDates(all) });
    }

    return json({ result: "error", error: "unknown action" }, 400);
  } catch (e) {
    console.error("blackout", e);
    return json({ result: "error", error: (e as Error).message || "server error" });
  }
});
