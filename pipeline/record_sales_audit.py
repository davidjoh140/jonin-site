"""Read-only shortlist for the Jonin highest-recorded-sales research.

Run locally from pipeline:
  python record_sales_audit.py --output /private/top-sales-candidates.csv

Requires the same Supabase service credentials as existing pipeline jobs.
CSV contains private research data: never commit it or upload it as a public
GitHub Actions artifact. This tool never changes database records or claims
that a marketplace 'sold' label proves completed payment.
"""
import argparse
import csv
from collections import defaultdict
from decimal import Decimal, InvalidOperation
from pathlib import Path

PRICE_BASES = {"final", "offer_accepted", "sold"}
FIELDS = ("candidate_rank", "card_id", "card_name", "number", "sale_id",
          "price_usd", "sold_at", "source", "sale_type", "price_basis",
          "grader", "grade", "printing", "edition", "cert", "external_id",
          "url", "review_status", "review_note", "offer_price_evidence",
          "payment_evidence", "research_flags", "next_lower_sale_usd")


def positive_price(value):
    try:
        v = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        return None
    return v if v.is_finite() and v > 0 else None


def canonical_sale_key(external_id):
    """Equivalent to the eBay normalization used in prices.sale_key."""
    if not external_id:
        return None
    if not external_id.startswith("ebay:"):
        return external_id
    parts = external_id[5:].split("|")
    if parts[0] == "v1":
        parts = parts[1:]
    item = parts[0] if parts else ""
    var = parts[1] if len(parts) > 1 and parts[1] not in ("", "0") else ""
    return "ebay:" + item + ("|" + var if var else "")


def candidate(sale):
    return (sale.get("status") in {"approved", "pending"}
            and bool(sale.get("card_id"))
            and sale.get("currency") == "USD"
            and positive_price(sale.get("price")) is not None
            and sale.get("price_basis") in PRICE_BASES)


def audit(sales, cards, checks, limit=100):
    """Return highest recorded candidate for each card, NOT paid-sale proof."""
    card_by_id = {c["id"]: c for c in cards}
    check_by_sale = {c["sale_id"]: c for c in checks}
    grouped = defaultdict(list)
    for sale in sales:
        if candidate(sale):
            grouped[sale["card_id"]].append(sale)

    rows = []
    for card_id, candidates in grouped.items():
        # One marketplace listing is one transaction, even if imported twice.
        unique = {}
        for sale in candidates:
            key = canonical_sale_key(sale.get("external_id")) or "sale:" + str(sale["id"])
            old = unique.get(key)
            rank = lambda s: (s.get("status") == "approved",
                              bool(s.get("reviewed_at")), -s["id"])
            if old is None or rank(sale) > rank(old):
                unique[key] = sale
        ordered = sorted(unique.values(),
                         key=lambda s: (positive_price(s["price"]), str(s.get("sold_at") or "")),
                         reverse=True)
        if not ordered:
            continue
        sale = ordered[0]
        check = check_by_sale.get(sale["id"], {})
        offer_confirmed = (sale.get("price_basis") == "offer_accepted"
                           and check.get("result") == "found"
                           and positive_price(check.get("found")) == positive_price(sale["price"]))
        flags = []
        if sale.get("status") != "approved":
            flags.append("not_previously_approved")
        if sale.get("price_basis") == "offer_accepted" and not offer_confirmed:
            flags.append("accepted_offer_evidence_not_attached")
        if not sale.get("url"):
            flags.append("missing_original_source_url")
        if (sale.get("printing") or "") == "?" or (sale.get("edition") or "") == "?":
            flags.append("unresolved_variant")
        flags.append("payment_not_independently_confirmed")
        card = card_by_id.get(card_id, {})
        rows.append({
            "card_id": card_id, "card_name": card.get("name", ""),
            "number": card.get("number", ""), "sale_id": sale["id"],
            "price_usd": str(positive_price(sale["price"])),
            "sold_at": sale.get("sold_at") or "",
            "source": sale.get("source") or "",
            "sale_type": sale.get("sale_type") or "",
            "price_basis": sale.get("price_basis") or "",
            "grader": sale.get("grader") or "", "grade": sale.get("grade") or "",
            "printing": sale.get("printing") or "",
            "edition": sale.get("edition") or "", "cert": sale.get("cert") or "",
            "external_id": sale.get("external_id") or "",
            "url": sale.get("url") or "",
            "review_status": sale.get("status") or "",
            "review_note": sale.get("review_note") or "",
            "offer_price_evidence": "checked" if offer_confirmed else "not_attached",
            "payment_evidence": "not_independently_confirmed",
            "research_flags": ";".join(flags),
            "next_lower_sale_usd": (str(positive_price(ordered[1]["price"]))
                                    if len(ordered) > 1 else ""),
        })
    rows.sort(key=lambda r: (-Decimal(r["price_usd"]), r["card_id"]))
    selected = rows[:limit]
    for idx, row in enumerate(selected, 1):
        row["candidate_rank"] = idx
    stats = {"source_sales": len(sales), "priced_card_identities": len(rows),
             "shortlisted": len(selected),
             "missing_offer_evidence": sum(
                 "accepted_offer_evidence_not_attached" in r["research_flags"] for r in selected)}
    return selected, stats


def write_csv(path, rows):
    import os
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(rows)
    if os.name == "posix":
        target.chmod(0o600)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True, help="Local private CSV (never commit)")
    parser.add_argument("--limit", type=int, default=100)
    args = parser.parse_args()
    if args.limit < 1:
        parser.error("--limit must be positive")
    import supa
    sales = supa.select("sales", {"select": "id,card_id,price,currency,sold_at,source,sale_type,price_basis,grader,grade,printing,edition,cert,external_id,url,status,reviewed_at,review_note"})
    cards = supa.select("cards", {"select": "id,name,number"})
    checks = supa.select("sale_price_checks", {"select": "sale_id,result,found"})
    rows, stats = audit(sales, cards, checks, limit=args.limit)
    write_csv(args.output, rows)
    print("Wrote local candidate audit; payment remains unverified.")
    for key, value in stats.items():
        print(f"{key}: {value}")


if __name__ == "__main__":
    main()
