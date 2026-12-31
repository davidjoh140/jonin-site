# SEO changelog

## Price guide record sale — 2026-12-31 (David)
- `/price-guide/`: the record sale ($95,000 N-1096-ALT) is back in the box beside the heading, the meta description and the "most
  expensive" FAQ. It was looked up among cards with a raw sale only, and that card has only sold graded.
- "All N cards" now counts every card with a recorded sale (1,700), not just the 1,584 with a raw sale.

## Price guide answer — 2026-12-31 (David)
- `/price-guide/`: a plain answer to "what are Naruto cards worth" is back under the H1, with counts from the Raw view. The bar stays out.
- Why: searches containing "value" went from 79 impressions at position 11.4 (Dec 16–22) to 13 at 20.5 (Dec 23–29), after the Dec 17
  redesign removed the old summary sentence. The timing fits; the cause isn't proven. Recheck about Jan 14.

## Top 100 title — 2026-12-31 (David)
- `/top-100/` title: "Most Expensive & Valuable Naruto Cards: Top 100 Sales | Jonin" → `Most Expensive Naruto Cards Ever Sold: #1 Went for $95,000`.
  The price is the top recorded sale and updates with the build. H1 keeps "valuable". Nothing else changed, so the effect can be read.
- Before (Dec 23–29): 21 clicks, 1,359 impressions, position 9.0; "most expensive naruto card" 53 impressions, 0 clicks, position 11.3. Recheck about Jan 14.

## List links + sitemap dates — 2026-12-21 (audit, David approved)
- **Overlap:** "most expensive Naruto cards" was split between `/top-100/` and `/most-valuable/`. Links to `/most-valuable/` now say
  "by character", and set pages also link the Top 100. No title changes (hold runs to Dec 28).
- **Rarest:** Google showed `/top-100/` for "rarest" searches. Both list pages now link `/articles/rarest-naruto-cards/`.
- **Dates:** a one-word change to the card-page sell note on Dec 18 re-dated all 4,330 card pages. `content_fingerprint()` now also
  skips the sell note, sign-up note, Collector resources links, vote/value ranks and character card counts (`FP_VER` `e`).
  `pipeline/lastmod_fix.json` puts back the real date on 3,738 card pages, worked out from git history to Dec 10. It is read once, by
  the first build after the switch, and can be deleted after that.

## Card sitemap dates — 2026-12-10
Card pages' sitemap `<lastmod>` moved whenever *another* card's price changed, because the "More from <set>",
"More <character> cards" and near-top rows show other cards' prices (one build on Dec 8 marked 2,140 card pages changed).
`content_fingerprint()` now leaves those rows out. Hashes start with `d` (`FP_VER`); the first build after the switch
keeps every page's existing date, so the switch itself changed 0 dates.
## Ranking drop review — 2026-12-10
Search Console: average position slid from ~10 to ~16–24 from Dec 4–5 (clicks up). Crawl stats clean (Bot Fight Mode not
blocking Googlebot). Most likely Google re-sorting after the Dec 4/6/7 title changes, plus one gap in the owner map.
- **"naruto card value(s)"** now has an owner: `/price-guide/` (new target in `seo_targets.json`). The worth guide's title
  drops "Check Any Card's Value" → `What Are My Naruto Cards Worth? How to Check Yours | Jonin`.
- Plan: no more title changes on these hub pages for 2–3 weeks so rankings can settle.

## Keyword owners — 2026-12-06 (David approved the audit)
One page owns each search; the rest link to it instead of competing. The map is `pipeline/seo_targets.json`, and
`seo_check.py` now fails the build when another indexable page uses an owned phrase in its `<title>` or `<h1>` (warns when
the owner's title lacks it or too few pages link to it). Test: `test_keyword_owner_clash_is_caught`.
- **Prices vs worth:** homepage title drops "& Price Guide" (now "Naruto CCG Card Database: Every Bandai Naruto Card").
  `/price-guide/` owns "price guide"; the worth page's title leads with its question ("…Check Any Card's Value").
- **Most expensive / valuable:** `/top-100/` title and H1 add "valuable"; description shortened to the #1 graded card.
  `/most-valuable/` stays "by Character". Links to the biggest-sales guide now say "The stories behind the record sales",
  and its H1 matches that angle.
- **Rarest:** Alt Art /20 H1 no longer says "the 20 rarest cards" (the rarest guide owns "rarest").
- **Best:** `/most-popular/` title and H1 lead with "Best Naruto cards".
- **Sets:** the set-list guide is now the release-history guide (title, H1, description) and links to `/sets/`.
- **Promos:** `/set/p/` title is "Naruto CCG Promo Card List: All N Promos & Prices"; the promo guide's title is
  "…Explained: Where Each Came From" and links the checklist in its intro.
- **Sell:** `/sell/` title is "Sell Your Naruto Cards for Cash"; the how-to guide owns "where / how to sell".
- **Headings:** template sections on guides (Put this guide to use, Spot something wrong?, Keep reading, Cards in this
  article) are `<p class="sech">` instead of `<h2>`, same look. Bare "FAQ" / "Questions" H2s now name their topic.
  Guides hub H1 is "Naruto CCG Collector Guides" (matches the nav and title).
- **Links in:** PSA grading guide on every card page with a graded sale; how-to-sell next to the card-page sell note;
  beginner's, promo and tins guides on `/sets/`; will-old-cards guide on the price guide and the 2027 game news post.
- Descriptions trimmed: worth page, Top 100, tins, will-old-cards, guides hub.
- Fixed the guides-hub directory test for the one-grid layout (#304).

## Phase 0 — 2026-12-01 (PR #196)
- `/club/` JSON-LD: removed the `Product` node and its two `Offer`s. `seo_check.py` blocks prices in structured data, so Sync had failed on every run since #193. The price still shows on the page and in the FAQ.

## Phase 1 — 2026-12-01
- **Header:** the Jonin Club dropdown title is now `<p class="pdh">` instead of `<h4>`, on every page (shared `HEAD` in `build_pages.py` + the hand-written `index.html`, `club/`, `sell/`). Same CSS rule, so it looks identical (computed style and screenshot checked). Every indexable page now has its `<h1>` as its first heading.
- **Homepage:** the hidden, retired `#sets` view's `<h1>Sets</h1>` → `<h2>`, so the homepage has one H1. The section stays because `home.js` still references it.
- **Breadcrumbs:** `aria-label="Breadcrumb"` on every `<nav class="crumb">` (26 builders + `sell/`).
- **Indexing:** `/battle/` and `/leaderboard/` are now `noindex`, without a canonical, and out of `sitemap-pages.xml` (thin pages that JavaScript fills in). Links on them are still followed, and they stay linked from Missions and the profile menu. Reversible: undo the two functions in `build_pages.py`, the sitemap list and `NOT_IN_SITEMAP`.
- **`seo_check.py`:** new grouped warnings (they never fail the build): pages without exactly one `<h1>`, a heading before the `<h1>`, titles over 70 characters, descriptions over 170. Test: `test_heading_and_length_warnings`.
- `prem.css?v=` bumped on the 3 hand-written pages so browsers fetch the new rule.

Not changed (already correct, see `SEO_AUDIT.md`): canonicals, robots.txt, sitemap index and lastmod, OG tags, titles and descriptions (Phase 2).

## Phase 2 — 2026-12-01 (templates)
- **Card pages (4,336):** the H1 carries the card number (`Naruto Uzumaki N-001`), so the 2,206 pages that shared a name-only H1 are now unique. The number is visually hidden because the meta line right below already shows it (screenshots are pixel-identical). The description drops the closing "eBay sold prices for raw and PSA graded copies.", which promised prices on the 3,609 cards that have no sale.
- **Character pages:** `Naruto Uzumaki Cards – All 144 Naruto CCG Cards | Jonin` (was "Naruto Uzumaki Naruto cards: …"). Most-valuable: `Most Valuable <Name> Cards – Top 5 Naruto CCG Sales | Jonin`. Most-valuable and most-popular entry H2s carry the card number (visually hidden), so repeated names are told apart.
- **Hubs:** `/lists/` → "Naruto CCG Card Rankings & Collector Lists" (H1 "Naruto CCG Card Rankings"), so it no longer competes with `/price-guide/` and `/most-valuable/`. Shorter titles and descriptions for `/most-valuable/`, `/most-popular/`, `/price-guide/`, `/characters/`, `/sets/`, `/year/*`. `/news/` → "Naruto Card Game News & Collector Updates" (H1 "Naruto Card Game News").
- **Set pages:** "Card List & Prices" only when the set has priced cards.
- **Sealed product pages:** "Price" in the title only when there are recorded sales, plus a matching description. "For sale now" and "Price range" go H3 → H2, and the collection box title goes H4 → `<p class="sct">` (same CSS, checked by computed style).
- Not done (needs David): plan item 2.1, "value" in the titles of card pages with no sales.

## David's decisions — 2026-12-01
- **Card titles:** "value" (and the "…worth?" opening of the description) only on the 727 cards with sale data: a recorded sale, a price band or a last sale. The other 3,609 read `2009 Naruto CCG Foretold Prophecy Member List #M530 | Jonin`, and their description says "no recorded sales yet".
- **Homepage H1:** "Naruto CCG Card Database". The old line moved into the subtitle.
- **Menu:** Sets · Characters · Prices · Rankings · Sealed · News · Guides · Jonin Club. "Cards" was dropped (the JONIN logo goes to the database), "Prices" added (→ /price-guide/), Lists → Rankings, Articles → Guides (breadcrumbs too). Links are 10px apart (was 13) on screens 1200px+, so a signed-in header (bell + profile) still fits on one row: 13px to spare, checked in headless Chrome at 1200–1440.
- **Giveaway:** taken down for now. The build deletes `/giveaway/`; `/giveaway/` → `/` is a 302 (temporary, so the address can be reused). `giveaway_page()` and `giveaway.js` are kept for the next one.

## Phase 3 — 2026-12-02 (templates: card, set, character, price guide, rankings)
- **Section headers (3.3):** one shared `sec_head()` + `.sh` style. The H2 holds only the heading; counts and notes ("271 cards", "Top 5", "Set 1 · 2006") sit beside it. Used on character pages, related-card rows, the price guide, `/most-valuable/`, `/most-popular/` and year pages. Each section keeps its own H2 size (screenshots before/after match). `/lists/` "Explore more" labels are `<p class="lhexh">` instead of H3s; the card-page Jonin Club box title is a `<p class="clubh">` instead of an H2 (same CSS).
- **Speed (3.4):** set-symbol `<img>`s carry their real width/height (read from `public/symbols/`), so they no longer shift the layout as they load; the card scan has `fetchpriority="high"`.
- **Cross-links (3.5):** no-sales card pages → "How to work out what your card is worth"; `/most-valuable/` and character most-valuable pages → the biggest-sales article, price guide and worth guide; price guide → biggest-sales article; character pages get a short "card values" links row; the biggest-sales article's "every most valuable list" now goes to `/most-valuable/` (was `/lists/`).
- **Set H1 (2.7):** `Fateful Reunion – Naruto CCG Set 13` (tins/tournament packs "– Naruto CCG set", promos "– Naruto CCG cards"). The tail is visually hidden because the kicker above already shows it.
- **Card descriptions (2.3):** identity and the price sentence always lead; card facts and printings follow only while it stays within 160 characters. Over-170 descriptions: 4,338 → 163 (those 163 are name + price only, kept whole).
- **Pricing wording:** the price guide and `/lists/` said "every sale is checked by hand", but Card Ladder imports go in approved automatically (David, Dec 1). One shared sentence (`SALES_RULE`) now says which sales count: final prices, accepted Best Offers and recorded private sales, never asking prices. Also on the most-valuable pages.
- **Price guide tiles** now show prices, labelled so they can't contradict the group: "Raw: $1,700–$2,800" (the free range for the most common version) and a muted "Top sale $200+ · PSA 10 · Oct 2026" (what put it in that group). Before, a "$200+" card could read "last sold about $12" with no explanation.
- JSON-LD breadcrumbs say "Rankings" (matching the visible breadcrumb) on the price guide, `/lists/`, `/most-valuable/` and `/most-popular/`.

Not in this PR: 3.1 (server-rendered homepage tiles + LCP measurement; homepage only), Phase 4 (needs David).

## Phase 4 — 2026-12-01 (PR #201: 4.1, 4.2, 4.3 footer, 4.5)
- **/about/** (`pipeline/pages/about.html`): what Jonin is, run by David (first name only, David's choice), how it's paid for, independence from Bandai/Shueisha, contact. `AboutPage` JSON-LD with Jonin as the Organization and David as founder; no prices.
- **/help/ → "How Jonin works"**: price sources, which sales count, matching to card/edition/foil/grade, auto-approve vs checked by hand, how to read Typical value / limited data / one sale / no sales, how to report a mistake. Rarity and foils kept. Linked as "How sales are counted" from card pages, the price guide and most-valuable pages. Wording is placeholder; the rules come from the pipeline code and David's decisions.
- **Footer:** Sets · Prices · Rankings · Guides · About · How Jonin works · Privacy · Terms on every page.
- **Author:** guides and news are credited to David (`Person`, url `/about/`); the guide byline links to About. Articles can still set `author: Jonin`.

Next in Phase 4: guide "Bandai Naruto CCG vs Kayou vs Naruto Mythos" (4.4, needs David's photos). Fake-cards guide skipped (David, Dec 1). Still open: 3.1 homepage server-rendered tiles.

## Content pass — 2026-12-01 (methodology, links, supporting page descriptions)
- **How Jonin works (/help/):** new "What the data covers" section, filled from `pipeline/sales_coverage.json`, which `export_cards.py` rewrites on every Sync (same counting rule as `price_stats`: counted, deduplicated sales of a known printing and edition). Today: 1,779 sales (eBay 1,609, Fanatics 162, Alt 8) on 727 of 4,336 cards, 922 graded / 857 raw, earliest sale Dec 3, 2025, 241 waiting for review. It says plainly that Jonin has no sales from 2006–2013. The section disappears if the file is missing. The matching section now links the 1st Edition, foil, rarity and Bandai vs Kayou vs Mythos guides.
- **Links in context:** the "What are my cards worth" guide links each step to the guide that explains it (rarity, foils, 1st Edition stamp, which sales count) and its Kayou answer to the Bandai vs Kayou vs Mythos guide. The biggest-sales guide, the set list and every `{{topsales}}` box with sales link to "which sales count".
- **Descriptions:** `/sealed/` no longer claims "historical market data from 2006–2013" (Jonin's sealed sales are recent). The 131 sealed product pages with no sales get a description built from their own facts (year or release date, how many pack arts or decks share the family, deck list size, confirmed contents) and say "No sales yet" instead of promising sold prices: 131 unique, all ≤160. Year pages name their own sets and their own count of cards with recorded sales. Set pages are ≤160 (were ~245): checklist size, rarity breakdown or Super Rare count, and the number of cards with recorded sales; "values and release history" removed.
- No new guides (the existing seven already cover each topic). No dates or historical facts added.

## Search push — 2026-12-04 (David's picks)
- **One page per search.** `/top-100/` owns "most expensive Naruto cards": title `Most Expensive Naruto Cards Ever Sold – Top 100 | Jonin`, H1 to match, and a one-sentence answer up top ("The most expensive Naruto card ever sold is …"). `/most-valuable/` is now **Most Valuable Naruto Cards by Character** (the all-characters top 25 moved out; a button points to Top 100). The biggest-sales guide is retitled **The Stories Behind the Biggest Naruto Card Sales** and links the Top 100. Site-wide "most expensive / see all" links (homepage directory, worth guide, price guide, lists hub, guide tool boxes) now go to `/top-100/`.
- **"Naruto Cards" wording on money pages** (searchers rarely type "CCG"): price guide title/H1 `Naruto Card Price Guide – Bandai Naruto CCG Values`; Top 100 and the worth guide FAQ. The database, set and card pages keep "Naruto CCG".
- **IndexNow:** `pipeline/indexnow.py` + key file `public/9fab402be6b5869ebfb76b1dee339a8a.txt`. Sync runs it after each push: pages that commit changed and that are in a sitemap go to Bing/Yandex (max 1,000 a run, PLACEHOLDER). Never fails Sync.
- **Monthly market report:** `pipeline/reports.py`, `pipeline/reports/<YYYY-MM>.json`, workflow `Market report`. Drafts build at `/reports/<month>/` with noindex and a DRAFT bar; publishing adds the sitemap entry, `/reports/` list and a price-guide link. November 2026 draft snapshot included (822 sales, $471,862; 327 still pending). Month-over-month change is off (`compare: false`, PLACEHOLDER) because the November jump is mostly Jonin tracking more sales.
