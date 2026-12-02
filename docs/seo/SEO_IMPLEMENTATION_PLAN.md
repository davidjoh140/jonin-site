# jonin.cards SEO implementation plan

Ordered by impact and risk, not by calendar. Each item is one small PR that `seo_check.py` and pytest must pass. Items marked 🟡 need David's decision first; nothing here has been started.

Most generated pages come from Python templates, so a fix to one function reaches thousands of pages. That also means every change ships through the Sync rebuild: check one example page per template before merging.

## Phase 0 — Unblock (now)

| # | Change | Files | Risk |
|---|---|---|---|
| 0.1 | 🟡 **Fix the failing SEO check that stops Sync (C1).** Option A: remove `Offer`/price from `/club/` JSON-LD. Option B: let `seo_check.py` allow an Offer on `/club/` only, plus a test. | `public/club/index.html` (or its builder) **or** `pipeline/seo_check.py` + `test_seo_check.py` | Low. Until this ships, the live site doesn't update. |

## Phase 1 — Technical foundations (quick, site-wide)

| # | Change | Files | Reach | Risk |
|---|---|---|---|---|
| 1.1 | Header dropdown `<h4>What Jonin Club unlocks</h4>` → `<p class="…">` with the same styling (H2) | `build_pages.py` header (~l.214) + other hand-written headers (`grep -rl "What Jonin Club unlocks"`), `prem.css` | 4,659 pages | Very low |
| 1.2 | Homepage: remove the stray `<h1>Sets</h1>` from the retired `#sets` view (confirm it's dead after #194) | `public/index.html`, `home.js` | 1 | Low |
| 1.3 | `aria-label="Breadcrumb"` on `<nav class="crumb">` | `crumbs()` in `build_pages.py` + other builders | 4,656 | Very low |
| 1.4 | Add an `seo_check.py` **warning** (not an error) for: more than one H1, any heading before the H1, title over 70, description over 170. Turns this audit into a regression check. | `seo_check.py`, test | — | Low |
| 1.5 | 🟡 noindex `/battle/` and `/leaderboard/` (thin, client-rendered); decide the `/giveaway/` end state | page heads, `NOT_IN_SITEMAP` | 3 | Low |

## Phase 2 — High-value templates

| # | Change | Files | Reach | Risk |
|---|---|---|---|---|
| 2.1 | 🟡 **Card pages without sales:** title drops "value"; description says "no recorded sales yet" and points to live listings, instead of promising sold prices. Pages with sales keep the slab-style "value" title. | `title_name()` / `card_page()` in `build_pages.py`, tests | 3,609 | Medium (titles change on most of the site; Google re-processes them over weeks). David chose "value" titles Nov 27. |
| 2.2 | Card H1 gets the number: `Member List M-530`. Subtitle stays set · year · rarity. | `card_page()`, `pages.css` if wrapping needs it | 4,336 | Low |
| 2.3 | Card descriptions: cap around 160 chars, keep the price sentence (when there is one) and identity first; drop the closing boilerplate | `card_page()` | 4,336 | Low |
| 2.4 | Character titles: `<Name> Cards – All N Naruto CCG Cards \| Jonin`; most-valuable: `Most Valuable <Name> Cards – Top 5 Naruto CCG Sales \| Jonin` (no repeated "Naruto") | `char_page()`, `lists_build.py` | 68 | Low |
| 2.5 | Most-valuable / most-popular H2s: `#1 · <Card name> <number> · <Set>` so each heading is unique | `lists_build.py` | 68 | Low |
| 2.6 | Hub title/desc fixes from the route inventory: `/lists/`, `/most-valuable/`, `/most-popular/`, `/characters/`, `/price-guide/`, `/year/*`, `/news/`, `/sell/`, news article | respective builders | ~20 | Low |
| 2.7 | Set pages: H1 `Fateful Reunion – Naruto CCG Set 13`; title adds "& Prices" only when the set has priced cards | `sets_build.py` / `set_page()` | 40 | Low |
| 2.8 | Sealed product pages: "price" in the title only with sales; fix the H4/H3 order (make "For sale now" and "Price range" H2s, the collection box a `<p>` label) | `sealed_pages.py` | 133 | Low |

## Phase 3 — Homepage and content hierarchy

| # | Change | Files | Risk |
|---|---|---|---|
| 3.1 | Server-render the first batch of card tiles (the same ones `home.js` shows first) so crawlers and first paint get real cards; `home.js` takes over from there. Measure LCP before and after. | `build_pages.py` (homepage block), `home.js` | Medium. Must not double-render or break search/filters. |
| 3.2 | 🟡 Homepage H1 "Naruto CCG Card Database" with the current line as the subtitle | `index.html` | Low |
| 3.3 | One shared set of page-header and section-header styles (H1 / subtitle / H2 / H3 sizes, spacing) in place of the per-stylesheet copies; keep the existing theme colours | `pages.css`, `lists.css`, `sets.css`, `articles.css`, `prem.css` | Medium (visual; needs screenshots on mobile and desktop per template) |
| 3.4 | Width/height on set-symbol `<img>`s; `fetchpriority="high"` on the card-page scan | `build_pages.py` | Low |
| 3.5 | Cross-links: price guide ↔ "What are my cards worth", `/most-valuable/` ↔ biggest-sales article, no-sales card pages → worth guide | builders | Low |

## Phase 4 — Authority (content needs David)

| # | Change | Needs from David |
|---|---|---|
| 4.1 | `/about/` page: what Jonin is, who runs it, independence from Bandai/Shueisha | How public he wants to be; name/photo/Instagram |
| 4.2 | Expand `/help/` into **How Jonin works**: catalogue sources, how editions/foils are identified, which sales count (final sales, accepted Best Offers, hand-entered, Card Ladder), what "1 recorded sale" means, how to report a fix. Link it from card pages and the price guide. | Confirm the rules as written (they're from his own decisions; nothing new invented) |
| 4.3 | 🟡 Nav: add **Price Guide**; "Lists" → "Rankings", "Articles" → "Guides"; footer gets directory links + About | OK on labels |
| 4.4 | Next guides, only where nothing covers them yet: "How to spot fake Naruto CCG cards", "Is it worth grading Naruto CCG cards", "Original Bandai CCG vs Kayou". Existing guides already cover rarity, 1st Edition, foils, set list, alt arts and record sales. | Pick, plus real examples and photos |
| 4.5 | Structured data review: Article/NewsArticle `author` only if David wants a named author | Author decision |

## Phase 5 — Validation and Search Console

- After each PR: `seo_check.py`, pytest, open one example page per template that the change touched.
- Before and after Phase 3.1: Lighthouse/PageSpeed on `/`, one card page and one set page (lab data, labelled as lab data).
- With Search Console access: export queries/pages for 28 days, check high-impression low-CTR pages (likely no-sales card pages and character pages), pages at positions 8–20, and any query where two Jonin pages trade places (overlap check for H5). Re-rank this plan from that data.

## Not recommended

- Swapping to the brief's suggested palette: the current themes already do the job.
- New landing pages (Super Rares, promos, first edition, foils…) before Search Console data shows demand. The homepage collector-word filters, rarity/foil guides and year pages already cover most of it.
- Product/Offer schema on card pages: historical sales aren't offers.

## Decisions waiting on David

1. C1 fix: remove the `/club/` Offer, or allow it in `seo_check`.
2. Card pages with no sales: drop "value" from the title and the sold-prices promise from the description? (Reverses part of the Nov 27 title choice for 83% of cards.)
3. noindex `/battle/` and `/leaderboard/`; giveaway end state.
4. Homepage H1 wording.
5. Nav labels (Price Guide, Rankings, Guides).
6. About page: how public, and which details.
