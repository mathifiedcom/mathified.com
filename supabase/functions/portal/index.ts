// Mathified.com billing portal link (2026-12-09).
// Supabase Edge Function "portal". Deploy with legacy JWT verification OFF;
// the code checks the caller against Supabase Auth itself.
//
// Signed-in parent -> a one-time Stripe customer portal URL (no Stripe login needed).
// Secret needed: STRIPE_SECRET_KEY (a RESTRICTED key: permission "Customer portal sessions" = Write only).
// SUPABASE_DB_URL and SUPABASE_URL are provided by Supabase automatically.
//
// POST {} -> {result:"ok", url} | {result:"no_customer"} | {result:"error", error}

import postgres from "npm:postgres@3.4.5";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
const STRIPE_KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const RETURN_URL = "https://mathified.com/my-mathified.html";
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, "content-type": "application/json" } });

async function whoIs(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization");
  if (!auth) return null;
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
    headers: { authorization: auth, apikey: req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "" },
  });
  if (!r.ok) return null;
  return (await r.json()).id as string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ result: "error", error: "POST only" }, 405);
  const uid = await whoIs(req);
  if (!uid) return json({ result: "error", error: "not signed in" }, 401);
  if (!STRIPE_KEY) return json({ result: "error", error: "portal not configured" }, 500);
  try {
    const [f] = await sql`select stripe_customer_id from public.families where id = ${uid}`;
    if (!f || !f.stripe_customer_id) return json({ result: "no_customer" });
    const r = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
      method: "POST",
      headers: { authorization: `Bearer ${STRIPE_KEY}`, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ customer: f.stripe_customer_id, return_url: RETURN_URL }),
    });
    const j = await r.json();
    if (!r.ok || !j.url) return json({ result: "error", error: j.error?.message ?? "stripe error" });
    return json({ result: "ok", url: j.url });
  } catch (e) {
    console.error("portal", e);
    return json({ result: "error", error: "server error" }, 500);
  }
});
