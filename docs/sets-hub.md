# Sets section (Dec 2026 redesign)

`/sets/` and every `/set/<id>/` page. Code: `pipeline/sets_build.py` (directory, set facts, set art, checklist JSON),
`build_pages.set_page` (set pages), `public/sets.css`, `public/sets.js` (directory), `public/set-coll.js` (collection
counting, set pages and directory), `public/set-page.js` (checklist filters/views), `pipeline/set_art.py` (small set
pictures). Tests: `pipeline/test_sets_build.py` (Python + the browser calculator run under Node).

## Numbers and how they're counted

| Term | Definition | Set 1 |
|---|---|---|
| Unique cards (base set) | Rows in `cards.json` for the set. Owned = you have any printing or edition of it (qty > 0). | 127 |
| Printings (master set) | Every printing x edition of every card: `sets_build.combos()`. No printings listed = one `Normal`; no edition = one edition-less printing; `Black & Gold foil` is 1st Edition only (`ONLY_1ST`, still a PLACEHOLDER). Same totals as the old `set_prints`, now one function. | 686 |
| 1st Edition / Unlimited | The master-set printings in that edition. Shown only where a set has them. | 343 / 343 |
| Foils | Master-set printings whose printing is in `FOIL_PRINTINGS` (Diamond, Wavy, Prism, Spiral, Flat, Super Rare foil, Black & Gold). | 446 |
| Sealed | Products in `pipeline/sealed.json` for the set; owned from `collection_sealed` (signed-in only). | 7 |

- Copies never count twice; a printing counts once however many you have. Wants and qty 0 never count.
- A row saved with no edition, or a printing the card doesn't list, counts for the base set but not the master set,
  and the set page says how many cards that affects. `Full foil` (older name) is read as `Flat foil`.
- Percentages are floored to 0.1%, so nothing shows 100% while one item is missing; owned can't exceed total because
  only listed printings are matched.
- Graded mode was not added: a slab is a copy of a printing already counted, so "graded completion" has no
  denominator of its own. `collection_slabs` could later power a "graded copies in this set" count.

`public/set-checklist.json` carries the same printings to the browser (codes = printing index x 3 + edition index). The
pages print the totals from Python; `set-coll.js` counts against the JSON; `test_sets_build.py` checks they agree.

## Privacy and caching

No personal data is in any HTML. Signed-in progress comes from `collection_items` / `collection_sealed` with the
publishable key; row-level security returns only the member's own rows (checked Dec 1: SELECT/INSERT/UPDATE/DELETE all
`user_id = auth.uid()`). Guests read their own `localStorage`. No database changes were needed.

## Data quality found during the audit (for David / admin review)

1. **Set 20 `count` = 120, but 140 cards** are filed in it (the 20 Alt Art /20 cards). Set pages and `/sets/` use the
   card rows (140); the sealed product page "Cards in the set" fact still uses `count` (120).
2. **Promos `count` = 113, 114 cards** (PR068 / PR068B share a number).
3. **Tins T5 Unstoppable Force, T6 Guardian of the Village, T7 Unbound Power have no cards and no sealed product.**
   Their notes say the card list is unconfirmed. Kept as they are; their pages now say the checklist isn't documented
   instead of "All 0 cards", and they're left out of completion counts.
4. Tins T2–T7 have editions `—`; T1, TP2 and TP4 have no release date (shown as "Date not confirmed" / year only).
5. **No set symbol image** for Sets 8, 11, 13, 14, 15, 17, 23, 26 (or any tournament pack / tin).
6. **No booster box photo** for Sets 14, 18, 24, 25 (their tile uses a booster pack photo or the most valuable card).
7. Two printing names for one treatment, probably: `Black & Gold` (10 cards) and `Black & Gold foil` (29).
8. Collections: about 140 saved "have" rows (all members) don't match a listed printing: mostly edition left blank on
   cards that have editions, `Full foil`, or `Normal` on cards that only come as foils. They count for the base set only.
9. Many later release dates are approximate ("~Sep 2011 (approx.)"); `set_intel` has sourced research for some sets.
10. Game eras (e.g. "Shippuden" groupings) are **not** in the data, so none were invented: the timeline is by year, and
    the foil filter (Diamond/Wavy → Prism/Spiral → Flat → Black & Gold) is the data-backed way to browse eras.

## After merge

- The Sync workflow builds the pages and `set-checklist.json`, and runs `set_art.py`, which makes the 19 set pictures
  this sandbox couldn't download (img.jonin.cards / eBay sources). Until then those tiles use the full-size source.
- PR checks: until "PRs carry code only" (Dec 1 decision) is merged, the SEO check's "pages match committed" step
  will fail on this branch because built pages aren't committed.

## Editorial roadmap (most useful first; only with sources, no filler)

1. Release history and era guide: confirm street dates for the "(approx.)" sets and when the Shippuden branding began.
2. Master set guide: what a master set is per era (Diamond/Wavy, Prism/Spiral, Flat, Black & Gold), with set counts.
3. Collector tin guide: what each tin contained (fixes item 3 above).
4. Tournament pack guide: release dates for TP2/TP4, contents, 1st Edition only TP4.
5. Set symbols guide: needs the missing symbol scans (item 5).
6. Promo guide by year (the PSA promo-by-year split already exists in `psa_sets.json`).
