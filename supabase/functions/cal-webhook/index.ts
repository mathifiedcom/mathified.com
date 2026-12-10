// Mathified.com Cal.com webhook -> bookings and credits (Build 4 Part 3, 2026-12-08).
// Supabase Edge Function "cal-webhook". Deploy with JWT verification OFF
// (Cal.com signs its requests instead; this code checks that signature).
//
// Cal.com triggers to send here: Booking Created, Booking Rescheduled, Booking Cancelled
// Secret needed (Edge Functions > Secrets): CAL_WEBHOOK_SECRET (same value as in Cal.com)
// SUPABASE_DB_URL is provided by Supabase automatically.

import postgres from "npm:postgres@3.4.5";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
const SECRET = Deno.env.get("CAL_WEBHOOK_SECRET") ?? "";
const TRIGGERS = new Set(["BOOKING_CREATED", "BOOKING_RESCHEDULED", "BOOKING_CANCELLED"]);

async function validSignature(body: string, header: string | null): Promise<boolean> {
  if (!header || !SECRET) return false;
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(SECRET),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  const expected = [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
  const got = header.trim().toLowerCase();
  return got.length === expected.length &&
    [...got].reduce((acc, c, i) => acc | (c.charCodeAt(0) ^ expected.charCodeAt(i)), 0) === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  const body = await req.text();
  if (!(await validSignature(body, req.headers.get("x-cal-signature-256")))) {
    return new Response("bad signature", { status: 400 });
  }

  const event = JSON.parse(body);
  const trigger = event.triggerEvent;
  if (!TRIGGERS.has(trigger)) {
    return new Response(JSON.stringify({ received: trigger, result: "ignored" }));
  }

  const p = event.payload ?? {};
  const email = p.attendees?.[0]?.email ?? p.responses?.email?.value ?? null;
  const type = p.type ?? p.eventTypeSlug ?? "unknown";
  const oldUid = p.rescheduleUid ?? p.fromReschedule ?? null;

  try {
    // Group (seats): a cancel can cover several seats, one per attendee email. Cancel each of them.
    if (trigger === "BOOKING_CANCELLED" && type === "group" && Array.isArray(p.attendees) && p.attendees.length > 1) {
      const out: string[] = [];
      for (const a of p.attendees) {
        const [r] = await sql`select public.cal_booking(${trigger}, ${p.uid}, ${oldUid}, ${type},
                                ${p.startTime}::timestamptz, ${a.email ?? null}) as result`;
        out.push(`${a.email}: ${r.result}`);
      }
      console.log(`${trigger} ${type} ${p.uid}: ${out.join(", ")}`);
      return new Response(JSON.stringify({ received: trigger, result: out }), { headers: { "content-type": "application/json" } });
    }
    const [row] = await sql`
      select public.cal_booking(${trigger}, ${p.uid}, ${oldUid}, ${type},
                                ${p.startTime}::timestamptz, ${email}) as result`;
    console.log(`${trigger} ${type} ${email} ${p.uid}: ${row.result}`);
    return new Response(JSON.stringify({ received: trigger, result: row.result }), {
      headers: { "content-type": "application/json" },
    });
  } catch (e) {
    console.error(trigger, p.uid, e);
    return new Response("error", { status: 500 }); // Cal.com retries
  }
});
