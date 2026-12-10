// Mathified.com Stripe webhook -> credits (Build 4 Part 2, 2026-12-08).
// Supabase Edge Function "stripe-webhook". Deploy with JWT verification OFF
// (Stripe signs its requests instead; this code checks that signature).
//
// Stripe events to send here: invoice.paid, checkout.session.completed
// Secret needed (Edge Functions > Secrets): STRIPE_WEBHOOK_SECRET (whsec_...)
// SUPABASE_DB_URL is provided by Supabase automatically.

import postgres from "npm:postgres@3.4.5";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
const WEBHOOK_SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";

// Monthly plans: Stripe product id -> 55-minute sessions per month.
const PLAN_CREDITS: Record<string, { credits: number; name: string }> = {
  prod_Vm7XNMoFjLlerm: { credits: 2, name: "Mathified Lite" },
  prod_Vm7Xei7nzXDK3M: { credits: 3, name: "Mathified Standard" },
  prod_Vm7X4VhbOHNeRy: { credits: 4, name: "Mathified Core" },
  prod_Vm7X3Y0bF6kzmS: { credits: 6, name: "Mathified Intensive" },
};

// 5-Session Pack: payment link id. Credits last 6 months (Tyne, 2026-12-08).
const PACK5_LINK = "plink_1UkZKCPIpUFhfgE72tGacmFW";
const PACK5_CREDITS = 5;
const PACK5_MONTHS = 6;

// One-time payment links -> session credits (Tyne, 2026-12-10: 55-minute singles moved from Cal.com to Stripe).
const ONE_TIME: Record<string, { credits: number; kind: string; months: number; name: string; perUnitCents?: number }> = {
  [PACK5_LINK]: { credits: PACK5_CREDITS, kind: "pack5", months: PACK5_MONTHS, name: "5-Session Pack" },
  plink_1UlBLTPIpUFhfgE7V6dZlaVs: { credits: 1, kind: "single", months: 6, name: "55-Minute Session" },
  plink_1UlBblPIpUFhfgE7g8osmv6E: { credits: 1, kind: "single30", months: 6, name: "30-Minute Session" },
  // Group seats: the family picks 1 to 4 seats, $30 each, so credits = subtotal / $30.
  plink_1UlBcPPIpUFhfgE75iCdoR0i: { credits: 1, kind: "group", months: 6, name: "Group Session seat", perUnitCents: 3000 },
};

// Only new subscriptions and monthly renewals add credits. Mid-month upgrade
// proration invoices are skipped; Grace adds those by hand if needed.
const PLAN_REASONS = new Set(["subscription_create", "subscription_cycle"]);

function hex(buf: ArrayBuffer) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function validSignature(body: string, header: string | null): Promise<boolean> {
  if (!header || !WEBHOOK_SECRET) return false;
  const parts = header.split(",").map((p) => p.split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || sigs.length === 0) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false; // 5-minute window
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(WEBHOOK_SECRET),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const expected = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`)));
  return sigs.some((s) => s.length === expected.length &&
    [...s].reduce((acc, c, i) => acc | (c.charCodeAt(0) ^ expected.charCodeAt(i)), 0) === 0);
}

async function grant(email: string | null, customer: string | null, delta: number,
  kind: string, expires: Date, ref: string, note: string) {
  const [row] = await sql`
    select public.stripe_grant(${email}, ${customer}, ${delta}, ${kind},
                               ${expires.toISOString()}::timestamptz, ${ref}, ${note}) as result`;
  console.log(`${kind} ${delta} for ${email} (${ref}): ${row.result}`);
  return row.result as string;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  const body = await req.text();
  if (!(await validSignature(body, req.headers.get("stripe-signature")))) {
    return new Response("bad signature", { status: 400 });
  }

  const event = JSON.parse(body);
  const o = event.data?.object ?? {};
  const results: string[] = [];

  try {
    if (event.type === "invoice.paid" && PLAN_REASONS.has(o.billing_reason)) {
      for (const line of o.lines?.data ?? []) {
        const product = line.price?.product ?? line.pricing?.price_details?.product;
        const plan = PLAN_CREDITS[product];
        if (!plan) continue;
        const end = new Date((line.period?.end ?? o.period_end) * 1000);
        results.push(await grant(o.customer_email, o.customer, plan.credits, "plan_monthly",
          end, o.id, `${plan.name}: ${plan.credits} sessions for this billing month`));
        break; // one plan per invoice
      }
    }

    const one = ONE_TIME[o.payment_link as string];
    if (event.type === "checkout.session.completed" && o.mode === "payment" && one &&
        (o.payment_status === "paid" || o.payment_status === "no_payment_required")) {
      const end = new Date();
      end.setMonth(end.getMonth() + one.months);
      // $0 checkout = promo code "pay at the lesson": tell Grace (admin Needs attention) to collect at the lesson.
      const owed = (o.amount_total ?? 0) === 0 ? (o.amount_subtotal ?? 0) / 100 : 0;
      const note = `${one.name}, use within ${one.months} months` + (owed > 0 ? `. Promo code: collect $${owed} at the lesson` : "");
      const credits = one.perUnitCents
        ? Math.max(1, Math.round((o.amount_subtotal ?? one.perUnitCents) / one.perUnitCents))
        : one.credits;
      results.push(await grant(o.customer_details?.email ?? o.customer_email, o.customer,
        credits, one.kind, end, o.id, credits > 1 ? `${credits} x ${note}` : note));
    }
  } catch (e) {
    console.error(event.type, event.id, e);
    return new Response("error", { status: 500 }); // Stripe retries
  }

  return new Response(JSON.stringify({ received: event.type, results }), {
    headers: { "content-type": "application/json" },
  });
});
