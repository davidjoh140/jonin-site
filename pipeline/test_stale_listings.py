"""stale_listings(): which unseen Buy It Now listings get re-checked on eBay (David 2026-11-30)."""
import os
from datetime import datetime, timezone

os.environ.setdefault("SUPABASE_URL", "test")
os.environ.setdefault("SUPABASE_SERVICE_KEY", "test")
import collect_sales as cs
import settings as cfg

T = datetime(2026, 11, 30, 21, 0, tzinfo=timezone.utc)


def li(eid, kind="FIXED_PRICE", seen="2026-11-30T10:00:00+00:00"):
    return {"external_id": eid, "kind": kind, "seen_at": seen}


def test_picks_only_old_unseen_buy_it_now_oldest_first():
    active = [li("a", seen="2026-11-29T10:00:00+00:00"), li("b"), li("c", seen="2026-11-30T20:00:00+00:00"),
              li("d", kind="AUCTION"), li("e"), li("f")]
    got = cs.stale_listings(active, ended=[li("e")], seen_ids={"f"}, t=T)
    assert [x["external_id"] for x in got["pick"]] == ["a", "b"]
    assert got["due"] == 2 and all(x["_stale"] for x in got["pick"])


def test_capped_per_run():
    active = [li(str(i)) for i in range(cfg.SALES_STALE_RECHECK_PER_RUN + 5)]
    got = cs.stale_listings(active, [], set(), T)
    assert got["due"] == cfg.SALES_STALE_RECHECK_PER_RUN + 5
    assert len(got["pick"]) == cfg.SALES_STALE_RECHECK_PER_RUN


def test_missing_from_card_search_goes_first_dec13():
    active = [li("old", seen="2026-11-29T10:00:00+00:00"), li("fresh", seen="2026-11-30T20:30:00+00:00")]
    got = cs.stale_listings(active, [], set(), T, missing={"fresh"})
    assert [x["external_id"] for x in got["pick"]] == ["fresh", "old"]
