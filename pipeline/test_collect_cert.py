import collect_sales as cs


def test_parse_cert_from_item_specifics():
    assert cs.parse_cert({"certification number": "84512377"}) == "84512377"
    assert cs.parse_cert({"cert number": "PSA 84512377"}) == "84512377"
    assert cs.parse_cert({"grade": "10", "professional grader": "PSA"}) is None
    assert cs.parse_cert({"certification number": "n/a"}) is None
    assert cs.parse_cert(None) is None
