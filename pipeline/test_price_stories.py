from datetime import datetime, timezone
import price_stories as ps

NOW = datetime(2026, 11, 29, tzinfo=timezone.utc)


def sale(i, price, day, grader=None, grade=None, ed=None, pr="Normal"):
    return {"id": i, "price": price, "sold_at": day + "T12:00:00Z", "grader": grader, "grade": grade,
            "edition": ed, "printing": pr}


def test_too_few_sales():
    assert ps.story([sale(1, 10, "2026-11-01"), sale(2, 12, "2026-11-02")], NOW) is None


def test_basic_and_no_dollars():
    t = ps.story([sale(i, 2500, "2026-10-0%d" % i, "PSA", "10") for i in range(1, 5)], NOW)
    assert t.startswith("Sold 4 times since October 2026, all graded.")
    assert "four figures" in t and "$" not in t and len(t.split()) < 50


def test_edition_and_direction():
    ss = [sale(i, 10, "2026-10-1%d" % i, ed="Unlimited") for i in range(3)]
    ss += [sale(10 + i, 30, "2026-11-1%d" % i, ed="1st Edition") for i in range(3)]
    t = ps.story(ss, NOW)
    assert "1st Edition usually sells higher than Unlimited." in t
    assert t.count(".") <= 3
