# How a listing becomes a sale (C01)

Written 2026-11-29 for plan v2 Phase 2, "Trust the prices". Covers jonin-site and the Sleepers scanner
(davidjoh140/sleepers-scanner). Both write to the same Supabase project (jonin).

## The short version

```
eBay search ──► listings (one row per eBay item, state = active)
   ▲  site: collect_sales.py, every run + full sweep about hourly       ┐ same rules:
   ▲  scanner: jonin_feed.py, every 1-minute scan (insert only)         ┘ prices.to_listing
                     │
                     ▼ listing ends or disappears
             prices.settle()  ── eBay GetItem says sold? ──► sales (status = pending)
                     │                                          │
                     ├─ not sold / can't tell ──► no sale       ▼ David OKs in the Buying Desk
                     ▼                                    sales (status = approved)
      listings.state = sold / unsold / gone                     │
                                                                ▼ sales_for_prices (counted prices, each eBay item once)
                         refresh_price_ranges() ─► price_ranges, price_estimates, price_estimates_cond
                         recent_card_sales / member_card_sales / member_card_comps (card pages, Club)
                         export_cards.py, price_stories.py (cards.json, top sales, price stories)
```

## Step by step

1. **Finding listings.**
   - *Site* — `pipeline/collect_sales.py` (GitHub Actions "collect-sales"; the plan's Nov 29 note says it runs
     about every 5 hours, not every 15 minutes as the workflow intends). Each run re-reads auctions ending in the
     next 30 minutes; about hourly it re-reads every Naruto listing (`SALES_QUERIES`). Sealed products go to
     `sealed_listings` instead (`sealed.py`).
   - *Scanner* — `jonin_feed.process()` gets the new Naruto listings from every 1-minute scan (`app.py`). It saves
     them to `listings` and queues Club want-list alerts (`jonin_queue_alerts`).
2. **One exact card version.** Both use `match.Matcher` (card) and `prices.to_listing` (printing, edition,
   grader + grade, condition, price, format). Titles that don't say the printing or edition get `?`.
   Lots, proxies and other skip words are dropped. The scanner's `jonin/prices.py` and `jonin/match.py` are
   copies of the site's; `test_price_cases.py` in both repos checks they are identical.
3. **Saving the listing.**
   - Site: upsert by `external_id` (merges: the newest search result wins).
   - Scanner: insert only (`ignore-duplicates`). It never changes a row that already exists, so it can't
     overwrite the site's details or a listing already settled.
4. **Ending.** A listing counts as ended when its auction end time has passed, its Buy It Now end time has
   passed, or (Buy It Now) it is missing from a complete hourly sweep.
5. **Settling** (`prices.settle`), up to `SALES_MAX_SETTLE_PER_RUN` a run:
   - eBay's GetItem (Trading API, with the token in `app_secrets`) says sold → a sale at eBay's final price
     (`price_basis = final`). If a Best Offer was accepted, eBay hides the amount: the sale is saved at the
     asking price as `price_basis = listed`. The accepted amount is then filled in (→ `offer_accepted`) by
     Card Ladder when it has the same item (every 15 min, `fill_offer_prices_from_cardladder`), otherwise by
     the 130point Tampermonkey script in David's Chrome (`tools/jonin-130point.user.js`, db/085), or by hand
     (`admin_set_offer_price`). `auto_approve_sales` then approves it like any other sale.
   - eBay says not sold → no sale (`unsold`).
   - No eBay record: an auction with bids is saved at its last seen bid (`last_seen_bid`, pending); a Buy It
     Now gets **no sale** (`gone`). (Before 2026-11-29 a vanished Buy It Now was queued at its listed price.)
   - Before inserting, the run skips any eBay item already in `sales` under any id form (`prices.sale_key`).
   - Every sale starts `pending` (`SALES_AUTO_APPROVE_CONFIDENCE = None`).
6. **Other ways into `sales`.** `backfill_sales.py` (item numbers in `backfill_ids.txt`, same settle rules),
   `admin_add_sale` (eBay link or other source, `price_basis = sold`; refuses an eBay item already recorded),
   `admin_add_private_sale` (`Private`, `price_basis = sold`).
7. **Review.** David OKs (`approved`), vetoes (`rejected`) or fixes the version in the Buying Desk. Nothing
   reaches a public price until it is approved.
8. **Prices.** `refresh_price_ranges()` runs at the end of every collect run and after hand entries. From
   `049_trust_prices.sql` on, it and the card-page sale lists read `sales_for_prices`: approved, price above 0,
   a counted price basis (A02 placeholder: `final`, `offer_accepted`, `sold`), each eBay item once. Versions with
   `?` printing or edition never get a price. Raw and graded stay separate (grader and grade are part of every
   version key; condition estimates are Raw only).

## Where it could go wrong, and what was done (Phase 2, 2026-11-29)

| Risk | Task | Fix |
|---|---|---|
| Scanner parser older than the site's (different foil names, no condition) | A03 | scanner uses copies of the site's `prices.py` / `match.py`, hash-checked by tests |
| One eBay item recorded twice under different id forms | A04 | `sale_key()` in Python and SQL; sweep and backfill skip known items; price math counts each once |
| Guessed Normal / Unlimited when the title doesn't say | A05 | `ASSUME_*` off (placeholder): unknown stays `?` and waits for review |
| Graded titles read as Raw ("SGC GM 10", "GEM MT 10 PSA…") | A05 | grade patterns widened; cases in `price_cases.json` |
| Asking prices counted as sold prices | A02 | placeholder allow-list in `settings.SALE_PRICE_BASES` and `sale_price_counts()` |
| Scanner overwriting the site's listing details | C02 | scanner insert is ignore-duplicates only (tested); URL clashes skip one row, not the batch |
| A vanished Buy It Now counted as sold | C04 | no sale without eBay confirming it |

Still open: the TP3 cards where titles say "Foil" but David approved Normal (5 cases, `open_question` in
`price_cases.json`); `last_seen_bid` auctions are kept pending and left out of prices until David decides.
