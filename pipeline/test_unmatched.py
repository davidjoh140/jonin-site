import unmatched


def r(title):
    x = unmatched.row({"itemId": "v1|1|0", "title": title, "price": {"value": "5"}}, "2027-01-01T00:00:00Z")
    return x and x["num"]


def test_keeps_cards_we_may_be_missing():
    assert r("Naruto CCG Some New Card N-2050 Foil") == "N-2050"
    assert r("Bandai Naruto CCG Sasuke Uchiha 1439 PSA 9") == "1439"


def test_drops_everything_else():
    for t in ("Kayou Naruto TCG NR-SSR-012", "Naruto CCG Booster Box Set 9", "Naruto CCG lot of 50 N-001",
              "Naruto Card Game Naruto N-019 Japanese Bandai", "Naruto CCG Sasuke PSA 10", "Naruto figure Bandai 2020",
              "Naruto CCG NRSA-PR-020 promo"):
        assert r(t) is None, t
