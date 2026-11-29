// Small Stripe helper for the Jonin Club functions. Talks to Stripe's REST API directly (no SDK).
// Secrets: STRIPE_SECRET_KEY (sk_test_... while testing, sk_live_... at launch), STRIPE_WEBHOOK_SECRET (whsec_...),
// STRIPE_PRICE_MONTH and STRIPE_PRICE_YEAR (price_... ids for $9.99/month and $89/year).

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

// Stripe wants form encoding with bracketed keys: {a: {b: 1}} -> a[b]=1, {a: [x]} -> a[0]=x
function form(obj: Record<string, unknown>, prefix = "", out = new URLSearchParams()): URLSearchParams {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => typeof x === "object" ? form(x as Record<string, unknown>, `${key}[${i}]`, out) : out.append(`${key}[${i}]`, String(x)));
    else if (typeof v === "object") form(v as Record<string, unknown>, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export async function stripe(path: string, params?: Record<string, unknown>, method = params ? "POST" : "GET") {
  const key = Deno.env.get("STRIPE_SECRET_KEY");
  if (!key) throw new Error("not configured");
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: params ? form(params) : undefined,
  });
  const body = await r.json();
  if (!r.ok) throw new Error(body?.error?.message ?? `stripe ${r.status}`);
  return body;
}

// Stripe-Signature check: t=timestamp,v1=hex(HMAC-SHA256(secret, `${t}.${payload}`)), within 5 minutes.
export async function verifySignature(payload: string, header: string | null, secret: string, toleranceSec = 300) {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2) as [string, string]));
  const sigs = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${t}.${payload}`)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  return sigs.some((s) => s.length === hex.length && [...s].every((c, i) => c === hex[i]));
}

export const SITE = "https://jonin.cards";
