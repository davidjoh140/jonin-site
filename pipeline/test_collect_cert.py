import collect_sales as cs


def test_parse_cert_from_item_specifics():
    assert cs.parse_cert({"certification number": "84512377"}) == "84512377"
    assert cs.parse_cert({"cert number": "PSA 84512377"}) == "84512377"
    assert cs.parse_cert({"grade": "10", "professional grader": "PSA"}) is None
    assert cs.parse_cert({"certification number": "n/a"}) is None
    assert cs.parse_cert(None) is None


def test_check_stolen(monkeypatch):
    calls = []

    def rpc(fn, args=None):
        calls.append((fn, args))
        return [{"hit_id": 1, "external_id": "a"}, {"hit_id": 2, "external_id": "b"}, {"hit_id": 3, "external_id": "c"}] if fn == "stolen_to_check" else None

    monkeypatch.setattr(cs.supa, "rpc", rpc)
    monkeypatch.setattr(cs.time, "sleep", lambda s: None)
    monkeypatch.setattr(cs, "item_specs", lambda tok, x, st=None: {"a": {"Certification Number": "96910569"}, "b": {}, "c": None}[x])
    stats = {}
    cs.check_stolen("tok", stats)
    assert [a for f, a in calls if f == "stolen_hit_cert"] == [{"p_hit": 1, "p_cert": "96910569"}, {"p_hit": 2, "p_cert": None}]
    assert stats["stolen_checked"] == 2 and [f for f, _ in calls].count("stolen_sweep") == 2
