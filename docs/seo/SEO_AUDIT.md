# jonin.cards SEO, content and design audit

Audit date: 2026-12-01 · Repo commit `ecef726` (main, after PR #195) · Read-only: no application code was changed.

## How this audit was done

- Read the README, `docs/`, `pipeline/build_pages.py` (page builder), `pipeline/seo_check.py`, the workflows, `public/_redirects`, `_headers`, `robots.txt`, sitemaps and CSS.
- Parsed **all 4,664 built HTML pages** in `public/` (title, description, canonical, robots, Open Graph, headings, JSON-LD types, word count in `<main>`, images, alt text, dimensions). Dynamic routes are grouped by template below. Representative pages were read in full: cards `1-n-001`, `15-m-530`, `20-n-1058`, `3-m-092`, `9-n-309`, `p-pr068b`; sets `13`, `tp2`; characters `naruto`, `yamato`, `asuma`; most-valuable/most-popular `naruto`, `madara`; sealed `foretold-prophecy-booster-box` plus two pack arts; year `2009`; articles `naruto-ccg-set-list`, `naruto-ccg-foil-types`.
- Ran `pipeline/seo_check.py --warn` and the full pytest suite (`pipeline/`).

**Not done (no access or no browser in this session):** Google Search Console, Umami/analytics, live Core Web Vitals or Lighthouse runs, real mobile/tablet rendering, screen-reader testing, colour-contrast measurement across every theme. Anything below about those areas is a code reading, not a measurement.

## Architecture (as found)

| Area | Finding |
|---|---|
| Framework | None. Static HTML on **Cloudflare Pages** (output dir `public/`, no build command). |
| Rendering | Pages are pre-rendered by Python (`build_pages.py`, `sets_build.py`, `lists_build.py`, `sealed_pages.py`, `articles_build.py`, `value_pages.py`) from `cards.json` exported from Supabase. The **Sync card list** workflow rebuilds and commits every ~15 min. Card, set, character, list, sealed, year and article pages are fully server-rendered. |
| Client-rendered | The **homepage card grid** (`home.js` fetches `cards.json`, 1.76 MB / 279 KB gzipped), collection/account views, `/battle/`, `/leaderboard/`, `/alerts/`, `/u/`, `/join/`, `/welcome/`. |
| Data | Supabase (project `cfzpayanhvvqtkuqfgof`); images on R2 (`img.jonin.cards`). |
| Existing SEO system | Already substantial: one `<head>` builder per template, canonical on every indexable page, sitemap index split by type (pages, guides, lists, characters, sets, sealed, cards) with `lastmod` from a content fingerprint, `seo_check.py` gate in CI, Organization + WebSite JSON-LD, breadcrumbs in HTML and JSON-LD, 301s in `_redirects`, 404.html. |
| Themes | Several colour themes in `themes.css` (default warm dark/orange `--bg #17130F`, `--acc #FF8A1F`; also blue and red themes). Fonts: Baloo 2 (headings) and Inter (body) from Google Fonts. |

## Route counts

| Template | Pages | Indexable |
|---|---|---|
| `/card/<id>/` | 4,336 | yes |
| `/sealed/<slug>/` (incl. 5 type pages) | 138 | yes |
| `/set/<id>/` | 40 | yes |
| `/character/<slug>/` | 40 | yes |
| `/character/<slug>/most-popular/` | 40 | yes |
| `/character/<slug>/most-valuable/` | 28 | yes |
| `/year/<yyyy>/` | 8 | yes |
| `/articles/<slug>/` | 6 | yes |
| Static hubs and pages | 21 | yes |
| App shells (`/admin/`, `/alerts/`, `/u/`, `/join/`, `/welcome/`, `/admin/details/`, 404) | 7 | noindex (correct) |
| **Total** | **4,664** | **4,657 in sitemaps** |

Full per-route detail: `SEO_ROUTE_INVENTORY.md`.

## What is already in good shape

These already meet most of the brief; the plan avoids redoing them.

- **Every indexable page** has a unique title, unique meta description, self-referencing HTTPS canonical with trailing slash, Open Graph title/description/image and JSON-LD. 0 duplicate titles, 0 duplicate descriptions, 0 canonical mismatches across 4,657 pages.
- **Exactly one H1** on every template except the homepage (see C2).
- **Sitemaps:** index + 7 typed child sitemaps, only indexable canonical URLs, `lastmod` moves only when page content changes. `robots.txt` blocks only `/admin/` and points at the sitemap.
- **Noindex app shells** carry no canonical and are kept out of sitemaps (enforced by `seo_check.py`).
- **Card pages** already do what §13 of the brief asks: verified-field alt text (`"Member List M-530 Naruto CCG card, Foretold Prophecy (Rare, Bandai 2009)"`), explicit 750×1050 dimensions, visible breadcrumb (`All cards › Sets › Foretold Prophecy › M-530`), honest no-data states (`"No sales recorded for this card yet"`, never $0), factual generated paragraph from database fields, prev/next links, related-character and same-set links, collector-guide links, and a "sold prices, not asking prices" label.
- **Structured data is conservative:** card pages use WebPage + `about` Thing, not Product with fake offers; `seo_check.py` blocks prices in JSON-LD (see C1 for the one current failure).
- **Set pages** server-render the full checklist (~2,300 words of real data), highlights, sealed products, rarity breakdown.
- **Internal linking is strong:** `/price-guide/` is linked from 4,402 pages, each set page gets ~200 inbound links, 727 priced cards linked from the price guide.
- **Original CCG vs new 2027 game** is already separated (news article and set-list article both draw the line).

## Issues found, by severity

### Critical

**C1. The card sync is currently broken by a failing SEO check.**
PR #193 (Club SEO rewrite) added `Product` + `Offer` with a price to `/club/` JSON-LD. `seo_check.py` rejects any price in structured data, and `sync-cards.yml` runs that check before committing. Every Sync run since #193 merged (23:34 UTC Dec 1) has failed, so **card data, prices and pages on the live site have stopped updating**. `pytest` shows the same failure (`test_seo_check.py::test_real_site_passes`; 134 others pass). Fix: either drop the Offer from `/club/` JSON-LD, or allow an Offer on `/club/` only in `seo_check.py`. *(David's call; flagged separately.)*

### High

**H1. 3,609 of 4,336 card pages (83%) promise value data they don't have.** Titles end in `… #M530 value | Jonin` and descriptions end in "eBay sold prices for raw and PSA graded copies," but the page says "No sales recorded for this card yet." This is the brief's §5/§13 rule ("don't promise prices on pages that contain no pricing") and risks low click-through or a thin-content signal. The page does offer live eBay listings and an alert, so it isn't empty. *Note: David chose the PSA-slab-style "value" titles on Nov 27 for "what's my card worth" searches, so a change needs his OK.*

**H2. A header `<h4>` comes before the H1 on 4,659 pages.** The Jonin Club dropdown in the shared header (`build_pages.py` line ~214, and the hand-written headers in other templates) uses `<h4>What Jonin Club unlocks</h4>`. Screen readers and crawlers see that as the first heading on every page. This should be a `<p>` or `<strong>` styled the same way. One-line fix with site-wide effect.

**H3. Homepage: the main content is client-rendered, and there are two H1s.**
- H1 #1: "Every card in the original Bandai Naruto CCG". H1 #2: "Sets", from the old built-in `/#sets` view that PR #194 now forwards to `/sets/`, so it is probably dead markup.
- The card grid (the site's main feature) is built in the browser from a 1.76 MB `cards.json`. Crawlers see only 24 card links (the notable-listings strip) plus the "Explore the database" directory. Largest Contentful Paint (LCP) likely waits on that download (not measured).

**H4. 2,206 card pages share their H1 with at least one other card.** The H1 is the card name only ("Naruto Uzumaki" ×95, "Sasuke Uchiha" ×86). The number and set sit in a subtitle. Putting the number in the H1 (`Naruto Uzumaki N-001`) makes each page's main heading unique and matches how collectors search.

**H5. Keyword overlap between hub pages.**
- "Price guide": `/` (title "…Database & Price Guide"), `/lists/` ("…Rankings, Price Guide & Most Valuable Cards") and `/price-guide/`.
- "Most valuable / most expensive": `/lists/`, `/most-valuable/`, `/articles/biggest-naruto-ccg-sales/` ("Most Expensive Naruto Cards: 10 Biggest Sales").
- "Value / worth": `/price-guide/` and `/what-are-my-naruto-cards-worth/` (different intents, value lookup vs how-to guide, but they need to say so and link to each other in both directions; the guide is linked from only 13 pages).
`/lists/` is the clearest fix: retitle it as the rankings hub only.

### Medium

**M1. Duplicate word in character titles.** All 40 character pages use `<Name> Naruto cards: …`, so Naruto reads "Naruto Uzumaki Naruto cards: all 144 Bandai Naruto CCG cards". The 28 most-valuable pages have the same pattern ("Most valuable Gaara of the Desert Naruto cards"). The brief calls this out explicitly.

**M2. Meta descriptions run long.** 4,438 of 4,657 are over 165 characters (cards 230–340, `/most-valuable/` 396, year pages ~296). Google cuts them at about 155–160, so the end gets lost. The important part comes first on card pages, so this is cosmetic there, but `/most-valuable/` and the year pages bury useful text.

**M3. Long titles.** 2,767 titles are over 65 characters and 866 are over 75. The worst are `/most-popular/` (98), `/most-valuable/` (88), the news article (88) and sealed variants (up to ~89). Card titles (59–79) are long because of the slab style David chose, so a trim needs his OK.

**M4. Heading misuse in templates.**
- Sealed product pages: `<h4>Your sealed collection</h4>` and `<h3>For sale now</h3>` come right after the H1 with no H2.
- Character most-popular pages: every H2 is just the card name, so Madara's page has four H2s that all read "Madara Uchiha" (no number or set).
- Character most-valuable pages: the same problem ("Naruto Uzumaki (Sage Mode)" twice).
- `/lists/`: `.lhex h3` is styled as a 12 px uppercase label, a heading used for its look.
- Card pages: an H2 "Jonin Club" for the upsell box sits in the content outline.
- Count text inside headings ("$200+ 271 cards", "Top 5") is fine visually but makes the heading text noisy.

**M5. No About page and no price-methodology page.** `/help/` ("How it works", 80 words) covers only rarity dots and foils. There's no page explaining what Jonin is, who runs it, how sales are verified (approved comps, Best Offer checks, Card Ladder imports), what "only 1 recorded sale" means, or how to report a correction (feedback exists, but isn't explained). These are trust pages for a price site. Content needs David's input (no invented facts).

**M6. Thin or low-value indexable pages.** `/leaderboard/` (26 words), `/battle/` (37 words, content is client-side and changes daily), `/news/` (69 words, one article), `/help/` (80 words). `/giveaway/` is time-limited (7-day giveaway from late Nov) and needs an end plan (noindex, or a redirect once it's over).

**M7. Navigation labels.** The header reads Cards · Sets · Characters · Lists · Sealed · News · Articles · Jonin Club. There's no Price Guide link even though it's a top intent and the page already exists. "Lists" and "Articles" undersell what's behind them (the H1s say "Card Lists" and "Collector's Guide"). The footer has only How it works · Privacy · Terms · Send feedback, with no directory links and no About.

**M8. Sealed product titles promise "price" when most have no sales.** 133 of 138 sealed pages show a no-sales message for at least one edition. Titles read "`… (sealed) price · Naruto CCG 2009`".

### Low

**L1. Breadcrumb `<nav class="crumb">` has no `aria-label="Breadcrumb"`** (on 4,656 pages). Small accessibility fix.
**L2. Set-symbol images on card pages have no width/height** (~12 per card page, 29k images site-wide). Small layout-shift risk; CSS may already size them (not measured).
**L3. No `preload`/`fetchpriority` on the card scan** above the fold on card pages; the homepage has none for its hero either.
**L4. Heading sizes vary between stylesheets.** H2 is 22, 23, 24 or 26 px depending on which of `pages.css`, `lists.css` or `articles.css` loads; h1 is 34 px (28 px on mobile) in `pages.css`. They're all inside the brief's ranges; the issue is consistency, not size.
**L5. `og:image` is WebP for cards, sets and characters.** Fine for Facebook, X and Discord; some smaller link-preview tools want PNG/JPEG. Low priority.
**L6. The homepage hero/H1 wording** ("Every card in the original Bandai Naruto CCG") doesn't contain the search phrase "Naruto CCG card database" that the title targets. Optional.

## Design system notes (audit only)

- The existing theme system (`themes.css`, several selectable palettes) already gives Jonin a distinct warm dark/orange identity. The brief's proposed palette (`#0D0F13`/`#F97316`) is close to the default theme in intent. **Recommendation: keep the current tokens**; don't swap palettes.
- Typography: Baloo 2 for headings, Inter at 15 px / 1.55 for body. H1 34 px desktop / 28 px mobile, articles `clamp(28px, 4vw, 38px)`. Both are within the brief's ranges.
- Main design debt: heading styles are defined separately in 5+ stylesheets (`pages.css`, `lists.css`, `sets.css`, `articles.css`, `prem.css`) with `display:flex` and count spans inside headings. One shared set of page-header and section-header styles would remove most of it.
- `prefers-reduced-motion` and `:focus-visible` rules exist in most stylesheets (good). Contrast for the default theme's muted text (`#BFAE98` on `#17130F`) works out to roughly 9:1 by calculation. Other themes weren't measured.

## Search Console / analytics

No Search Console or Umami access in this session. Every keyword idea here is a guess at intent, not volume data. The plan's last phase lists what to pull from Search Console once there's access.
