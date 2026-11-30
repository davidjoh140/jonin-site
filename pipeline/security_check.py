"""Weekly Supabase security check (plan v2, B11).

Asks Supabase's security advisor for its findings and compares them with the ones already seen
(public.security_known). Only NEW warnings or errors raise an alert: the run is logged in pipeline_runs with
an error, so the existing pipeline-alerts email reaches david@jonin.cards. INFO notes are recorded, never alerted.
The first run only records what's there today (baseline), so it doesn't alert on known items.

Env: SUPABASE_URL, SUPABASE_SERVICE_KEY, SUPABASE_ACCESS_TOKEN (a Supabase personal access token), PROJECT_REF.
"""
import json
import os
import sys

import requests

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import supa

ALERT_LEVELS = {"WARN", "ERROR"}


def finding_key(lint, finding):
    """Stable id for one finding: the check's name plus what it points at."""
    return lint["name"] + ":" + json.dumps(finding.get("metadata") or finding.get("detail"), sort_keys=True)


def flatten(lints):
    out = []
    for lint in lints:
        for f in lint.get("findings") or [lint]:
            out.append({"key": finding_key(lint, f), "level": lint.get("level", ""),
                        "title": lint.get("title", lint["name"]), "detail": (f.get("detail") or "")[:500],
                        "fix_url": lint.get("remediation")})
    return out


def new_alerts(current, known_keys):
    """Findings not seen before that are worth an alert."""
    return [f for f in current if f["key"] not in known_keys and f["level"] in ALERT_LEVELS]


def fetch_lints():
    ref = os.environ.get("PROJECT_REF", "cfzpayanhvvqtkuqfgof")
    r = requests.get(f"https://api.supabase.com/v1/projects/{ref}/advisors/security",
                     headers={"Authorization": f"Bearer {os.environ['SUPABASE_ACCESS_TOKEN']}"}, timeout=60)
    r.raise_for_status()
    body = r.json()
    return body.get("lints", body if isinstance(body, list) else [])


def main():
    with supa.Run("security_check") as run:
        current = flatten(fetch_lints())
        known = {r["key"] for r in supa.select("security_known", {"select": "key"})}
        first_run = not known
        fresh = [] if first_run else new_alerts(current, known)
        supa.upsert("security_known", [{"key": f["key"], "level": f["level"], "title": f["title"],
                                         "detail": f["detail"]} for f in current if f["key"] not in known], "key")
        run.stats.update({"findings": len(current), "new_alerts": len(fresh), "baseline": first_run})
        print(f"{len(current)} findings, {len(fresh)} new warnings{' (baseline run)' if first_run else ''}")
        if fresh:
            lines = [f"{f['level']} {f['title']}: {f['detail']} {f['fix_url'] or ''}" for f in fresh[:10]]
            raise RuntimeError(f"{len(fresh)} new Supabase security warning(s):\n" + "\n".join(lines))


if __name__ == "__main__":
    main()
