import security_check as sc

LINTS = [
    {"name": "auth_leaked_password_protection", "level": "WARN", "title": "Leaked Password Protection Disabled",
     "remediation": "https://x", "findings": [{"detail": "off", "metadata": {"entity": "Auth"}}]},
    {"name": "rls_enabled_no_policy", "level": "INFO", "title": "RLS Enabled No Policy",
     "findings": [{"detail": "t1", "metadata": {"name": "t1"}}, {"detail": "t2", "metadata": {"name": "t2"}}]},
    {"name": "security_definer_view", "level": "ERROR", "title": "Security Definer View"},  # no findings list
]


def test_flatten_one_row_per_finding():
    rows = sc.flatten(LINTS)
    assert len(rows) == 4
    assert len({r["key"] for r in rows}) == 4


def test_keys_are_stable():
    assert [r["key"] for r in sc.flatten(LINTS)] == [r["key"] for r in sc.flatten(LINTS)]


def test_only_new_warnings_and_errors_alert():
    rows = sc.flatten(LINTS)
    known = {rows[0]["key"]}                       # the leaked-password warning is already known
    fresh = sc.new_alerts(rows, known)
    assert [f["level"] for f in fresh] == ["ERROR"]  # INFO notes never alert


def test_nothing_new_nothing_alerts():
    rows = sc.flatten(LINTS)
    assert sc.new_alerts(rows, {r["key"] for r in rows}) == []
