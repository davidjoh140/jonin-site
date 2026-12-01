// CSP report catcher for jonin.cards (safety pass #3, 2026-12-01). Deployed as Edge Function 'csp-report' (verify_jwt off:
// browsers send these reports without any login). public/_headers points the watch-only Content-Security-Policy here.
// Each report is boiled down to directive + blocked host + page type and counted in csp_reports (db/065).
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const done = () => new Response(null, { status: 204, headers: CORS });

// /card/N-123/ -> /card/*  ;  / -> /
const pageType = (u: string) => {
  try {
    const url = new URL(u);
    if (!/(^|\.)jonin\.cards$/.test(url.hostname)) return "other-site";
    const first = url.pathname.split("/").filter(Boolean)[0];
    return first ? `/${first}/*` : "/";
  } catch { return ""; }
};
// full URLs -> just the site (https://evil.example), keep words like 'inline' / 'eval' as they are
const source = (b: string) => {
  try { const u = new URL(b); return u.protocol.startsWith("http") ? u.origin : u.protocol; } catch { return b || ""; }
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return done();
  const text = await req.text();
  if (text.length > 20000) return done();
  let data: any;
  try { data = JSON.parse(text); } catch { return done(); }
  // Two formats: old report-uri {"csp-report":{...}} and newer Reporting API [{type, body:{...}}]
  const list = Array.isArray(data) ? data.filter((r) => r?.type === "csp-violation").map((r) => r.body || {}) : [data?.["csp-report"] || {}];
  for (const r of list.slice(0, 10)) {
    const directive = r["effective-directive"] || r.effectiveDirective || r["violated-directive"] || "";
    const blocked = source(r["blocked-uri"] || r.blockedURL || "");
    const page = pageType(r["document-uri"] || r.documentURL || "");
    const sample = r["script-sample"] || r.sample || r["source-file"] || r.sourceFile || "";
    if (!directive) continue;
    await sb.rpc("csp_report_add", { p_directive: String(directive), p_blocked: String(blocked), p_page: page, p_sample: String(sample) });
  }
  return done();
});
