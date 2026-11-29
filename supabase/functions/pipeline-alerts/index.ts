// Emails david@jonin.cards when a Jonin job fails, gets stuck, or stops running (plan v2, Phase 1A item 6).
// Called by pg_cron through kick_pipeline_alerts() only when there is something to report.
// Auth: x-drain-token = app_secrets.drain_token. Needs the RESEND_API_KEY secret.
// One email per check; everything in it is marked as sent so it isn't repeated.
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
const TO = "david@jonin.cards";

type Row = { id?: number; job: string; at?: string; last?: string; error?: string; max_gap?: string; note?: string };
const when = (t?: string) => t ? new Date(t).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "never";

Deno.serve(async (req) => {
  const { data: tok } = await sb.from("app_secrets").select("value").eq("name", "drain_token").maybeSingle();
  if (!tok?.value || req.headers.get("x-drain-token") !== tok.value) return new Response("no", { status: 401 });
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return json({ sent: false, reason: "RESEND_API_KEY not set" }, 500);

  const { data: a, error } = await sb.rpc("pipeline_alerts_pending");
  if (error) return json({ error: error.message }, 500);
  const failed = (a.failed ?? []) as Row[], stuck = (a.stuck ?? []) as Row[], stale = (a.stale ?? []) as Row[], cron = (a.cron ?? []) as Row[];
  const n = failed.length + stuck.length + stale.length + cron.length;
  if (!n) return json({ sent: false, reason: "nothing to report" });

  const lines: string[] = [];
  if (failed.length) {
    lines.push("FAILED", ...failed.map(r => `- ${r.job} (${when(r.at)}): ${r.error}`), "");
  }
  if (cron.length) {
    lines.push("FAILED (Supabase scheduler)", ...cron.map(r => `- ${r.job} (${when(r.at)}): ${r.error}`), "");
  }
  if (stuck.length) {
    lines.push("STUCK (started 2+ hours ago, never finished)", ...stuck.map(r => `- ${r.job} (started ${when(r.at)})`), "");
  }
  if (stale.length) {
    lines.push("STOPPED RUNNING", ...stale.map(r => `- ${r.job}: last ran ${when(r.last)}, expected at least every ${r.max_gap}${r.note ? ` (${r.note})` : ""}`), "");
  }
  lines.push("Run log: Supabase > Table editor > pipeline_runs.", "Gaps and which jobs are watched: pipeline_jobs.");

  const jobs = [...new Set([...failed, ...cron, ...stuck, ...stale].map(r => r.job))];
  const subject = `Jonin: ${n} job problem${n === 1 ? "" : "s"} (${jobs.slice(0, 3).join(", ")}${jobs.length > 3 ? ", ..." : ""})`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: "Jonin alerts <alerts@jonin.cards>", to: [TO], subject, text: lines.join("\n") }),
  });
  if (!r.ok) return json({ sent: false, reason: "send failed", detail: (await r.text()).slice(0, 300) }, 502);

  const { error: markErr } = await sb.rpc("pipeline_alerts_mark", { p: a });
  return json({ sent: true, problems: n, mark_error: markErr?.message ?? null });
});
