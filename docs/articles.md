# Articles: the Naruto CCG collector's guide

`/articles/` is Jonin's evergreen knowledge base: how to identify, research, value and collect original Bandai
Naruto CCG cards. Each guide links into the card database. Time-sensitive items (new releases, notable sales,
site announcements) belong in **News** (`pipeline/news/`). A News post can link to the guide that gives background,
but don't publish the same story in both places.

Code: `pipeline/articles_build.py` (called by `build_pages.py`), styles in `public/articles.css`, behaviour in
`public/articles.js`, homepage search hint in `public/guide-search.js`. Tests: `pipeline/test_articles.py` (run in the
SEO check workflow).

## Publishing an article

1. Add `pipeline/articles/<slug>.md`. The slug is the URL (`/articles/<slug>/`). Don't change a published slug. If one
   has to change, add a 301 to `public/_redirects`.
2. Start with `draft: true`. Drafts are built at their URL with `noindex` and no canonical. They are left out of the
   directory, the sitemap, the search index, related articles and every link from other pages. A draft URL is
   **unlisted, not private**: anyone with the link can read it, so don't put anything confidential in one.
3. Preview locally with `python pipeline/build_pages.py`, then `python pipeline/seo_check.py`. The check fails on broken
   internal links, missing alt text and other SEO problems.
4. Set `draft: false` and open a PR with the `.md` only. The Sync workflow rebuilds `public/` after merge (PRs carry
   code only). On publish the article automatically appears in the directory, the sitemap (`sitemap-guides.xml`,
   lastmod from the content hash), related-article modules, `/articles/search.json` (homepage search hint), the "Featured
   in" line on every card it mentions, and the guide line on every set page listed in `sets:`.

Only change `updated:` for a meaningful content change, and never just to make a page look fresh. Statistics that will
drift (sale counts, record prices) should say when they were measured ("As of December 1, 2026, …").

## Front matter

| Field | Use |
|---|---|
| `title` | On-page H1 (required) |
| `seo_title` | Shorter tab and Google title (~60 chars), optional |
| `description` | Meta description and the summary on the directory |
| `short` | Short name used by the essentials list, breadcrumb and set-page links |
| `date` / `updated` | Publish date / last meaningful change (ISO dates) |
| `category` | One key from the taxonomy below |
| `tags` | Comma list. Used for related articles, directory search and homepage search hints. Tags are **not** pages |
| `essential` | Position in "Essential collector guides" (leave it out for most articles) |
| `related` | Hand-picked related slugs, shown first |
| `sets` | Set ids the guide is about (`main` = every main set, `tp` = every tournament pack). Those set pages link to it |
| `sealed` | Sealed product ids, or `kind:booster_box`. Those product pages link to it |
| `tools` | "Put this guide to use" links: keys of `TOOLS` in `articles_build.py`, or `Label \| /path` separated by `;;` |
| `sources` | `Label \| https://…` separated by `;;`. Real, checkable sources only. Rendered as "Sources" and as `citation` |
| `corrections` | Article-specific sentence for the "Spot something wrong?" box |
| `author` | Defaults to `Jonin`. Only ever a real person who wrote it (marked up as `Person`) or Jonin itself |
| `cover` | Card used as the directory thumbnail and social image (defaults to the first card mentioned) |
| `draft` | `true` while unpublished |

## Body components

All of these render as plain HTML (no JavaScript needed), so crawlers see the full article.

- `{{card SET:NUM}}`, `{{cards A, B}}`, `[[SET:NUM]]`: card block / card tiles / inline card link, by stable card key.
- `{{sale ID}}`: one exact checked sale (photo of the copy that sold when we have it).
- `{{figs SRC | ALT | CAPTION ;; …}}`: photos. Two or more in one block form a side-by-side printing comparison.
  Each photo links to its full-size file (zoom), has fixed dimensions (no layout shift) and is lazy-loaded after the first.
  Put the credit in the caption.
- Markdown tables become labelled, keyboard-scrollable tables (they scroll inside their box on phones).
- **Live data**, labelled "Live from the Jonin card database" on the page:
  - `{{editions}}`: 1st Edition / Unlimited / stamp position for every main set.
  - `{{sets main}}`, `{{sets tp}}`: release table (date, card count, foils or editions) from the sets table.
  - `{{topsales A, B, …}}`: the recorded top sale of each listed card. If none has one, it says so.
  - `{{sealed ID, ID}}`: sealed product tiles.
- `{{tip …}}`: a collector tip. `{{note …}}`: something unconfirmed or still being researched.
- `## … FAQ` followed by `### Question?` and answer paragraphs is also described in `FAQPage` structured data.
  Google shows FAQ rich results for very few sites, so expect none. The markup just describes what's on the page.

Live blocks replace hand-typed copies of database facts, so set pages and articles can't contradict each other.
Historical claims (record sales, sample sizes) stay in the text with their date. Don't make them live.

## Taxonomy

Topics are sections of `/articles/`, not separate pages. A topic only shows once it has a published article.

| Key | Name | Articles now |
|---|---|---|
| `getting-started` | Getting started | none yet |
| `identification` | Card identification | rarity symbols, 1st Edition vs Unlimited, foil types |
| `sets-history` | Sets & history | set list |
| `rare-cards` | Rare cards & variants | Alt Art /20 |
| `sealed` | Sealed collecting | none yet |
| `market` | Prices & market | 10 biggest sales |

The directory's search box is built but only appears from 8 published articles (`ARTICLE_SEARCH_MIN`). Below that,
the topic list is quicker. Don't create category or tag URLs until a topic has enough articles to stand alone as a page.

## Related articles

`related()` scores every other published article: hand-picked `related:` first, then shared topic (+3), shared tags
(+2 each), shared cards (up to +3) and shared sets. A score below 2 is never shown. Recency doesn't count. Three at most,
plus a link to the full directory.

## Links from the rest of the site

- Card pages: `card_guides()` in `build_pages.py` (rarity, edition, Alt Art /20), `foil_note()` (foil guide), and
  "Featured in" for every published article that mentions the card.
- Set pages: `set_guides()` (hand-written anchors) plus any article that lists the set in `sets:`.
- Sealed product pages: `sealed_guides()` for articles that list the product or its kind in `sealed:`, or show it with
  `{{sealed}}`. Nothing is shown yet because no article covers sealed products.
- Price guide and lists: existing "guide_more" links.
- Homepage: search hint only (`guide-search.js`). It matches guide tags and short names, never card names, so card
  searches are unchanged. The homepage stays card-focused, with no article feed.

## Corrections and contributions

Every article ends with "Spot something wrong?", which opens the site-wide feedback form (`public/feedback.js`). Notes
go into the Supabase `feedback` table (insert-only for visitors) and are reviewed in `/admin/`. Nothing is published
automatically. Photo uploads, a separate "submit a source" form and rate limiting beyond what the feedback table
already does were not added (see Open items).

## Analytics (Umami, via `jtrack` in `theme.js`)

- `article-link` {article, to: card | set | sealed | article | ranking | character | prices | cards | news, zone: body |
  related | tools | cards}: where readers go from an article. `articles-hub-link`: the same from the directory.
- `article-end` {article}: the reader reached the corrections box (finished the article).
- `article-search` {term, results}: directory search (only once the box is enabled).
- `guide-search-click` {to}: homepage search hint clicks.
- Existing events still apply: `read-30s` / `read-2m`, `premium-click`, `ebay-click`, `signup` and `collection-add`
  carry `landing` / `first_landing`, so sign-ups and collection adds that started on an article can be filtered by
  landing page in Umami. No personal data is sent (`test_analytics_privacy.py`).

Search Console wasn't available when this was built, so there's no organic baseline yet. To get one, export
impressions, clicks, CTR and position for `/articles/*` (Search Console → Performance → Pages, filter by URL) and save
it with the date.

## Audit notes (2026-12-01)

**Directory vs live site.** The repo's `public/articles/` lists all 6 published articles (rarity, foil, 1st Edition, Alt
Art /20, set list, biggest sales), and all 6 are in `sitemap-guides.xml`. None is a draft. If an outside crawl showed only
3, that was most likely a stale cache or an extraction limit. It was not caused by draft status or filtering in the
code. (jonin.cards couldn't be fetched from the build environment to confirm.)

**Data consistency issues found (not changed: these need a decision or a check against real cards):**

1. *Red-dot starter cards and editions* (fixed 2026-12-01, David: starter cards come in one edition). The 44
   starter-only cards that listed both 1st Edition and Unlimited now list none, like the 9 that already did and like
   promos. All 53 `starter_exclusive` cards are now the same. Undo: set `editions = '{1st Edition,Unlimited}'` for those
   44 ids (session note in `harness.entries`). Users' saved copies, sales and scans keep the edition they recorded. The
   Card Index labelled 9 starter scans from sets 23 and 25 as "1st Edition"
   (23:J-881, 23:M-838, 23:N-1304, 25:N-1427, 25:N-1428, 25:N-1429, 25:N-1453, 25:N-1481, 25:N-1484). Look at those photos
   once: if any really shows a stamp, those decks are an exception.
2. *Super Rares and "foil"* (fixed 2026-12-01, David: a Super Rare comes in one printing, and whether it counts as foil
   depends on who you ask). The guides and the card-page note no longer say "always foil". They say there's one printing
   and that collectors use both words. The printing *labels* are still mixed (`Super Rare foil` for sets 1–18, `Full art`
   for 19+, `Normal` on 5 starter Super Rares). Renaming them would touch sales, scans and collections, so they were
   left as they are.
3. *Set 20 count.* `sets.count` for Tales of the Gallant Sage is 120, but the checklist has 140 cards (120 + 20
   alt arts). The article uses the checklist count.
4. *Black & Gold editions.* Black & Gold is 1st Edition only in sets 16 and 17, but `ed` is stored per card, not per
   version, so the database can't express that. The article text is the source for it.
5. *Promo numbering* (fixed in the set list article). It said promos have "a PR number instead of an N number". 16
   promos use other numbers (J-103, EX001, PS001, M621, N-548-GENCON…), as the rarity guide already said.
6. *Release dates.* The set list article's hand-typed table used slightly different wording from the sets table for
   a few sets ("Late 2006" vs "Q4 2006", "~Mid 2011" vs "Q2 2011", "~2013" vs "Mar 2013 (approx.)"). The table now
   reads the sets table, so the article and the set pages match. Check the approximate dates against sources when you can.

**Image rights to verify.** Six foil guide photos are captioned "Photo via eBay seller" (diamond J-259, wavy N-263,
spiral M-US-083, prism N-325, Super Rare and Black & Gold N-840). A credit line isn't permission. Confirm the sellers
agreed, or replace these with photos of Jonin's own cards or collector submissions given with permission. Sealed product
photos marked "Seller photo from an eBay listing" have the same question. Record where the rarity and edition close-ups
and the two PSA label photos came from (the rarity guide says its close-ups are "our own cards").

## Editorial roadmap

These are editorial opportunities, not keyword-volume findings. No Search Console or keyword data was available.
Priority is based on how central the topic is to identifying and collecting cards, and on how much material Jonin
already has.

| # | Proposed article | Intent | Topic | Related now | Database entities | Material on hand | Research / images still needed |
|---|---|---|---|---|---|---|---|
| 1 | How to identify original Bandai Naruto cards | "is my Naruto card real / original" | getting-started | rarity, 1st Ed, foil | all sets, card scans | `/what-are-my-naruto-cards-worth/` anatomy photo (N-085), set symbols | Back-of-card and copyright-line photos, known reprints and fakes (need real examples) |
| 2 | Beginner's guide to collecting the original Naruto CCG | "how to start collecting Naruto cards" | getting-started | all 4 essentials | sets, collection tools, characters | Existing guides, set progress feature | Editorial: what to collect first. No new photos needed |
| 3 | Set symbols guide | "naruto card set symbol" | identification | set list | `sets.symbol` for every set | Every symbol already in `/symbols/` (live table possible) | Check the symbols on tins and promos |
| 4 | Card numbering explained (N-, J-, M-, PR, US, ALT) | "naruto card numbers meaning" | identification | rarity (promos) | card numbers, prefixes | Database has every number | Origin of the US- and M-US- prefixes |
| 5 | Base sets vs master sets | "naruto ccg master set" | sets-history | foil, 1st Ed, alt art | versions per card, set completion | Version data per card | Agree on Jonin's master set definition first |
| 6 | Complete promo card guide | "naruto promo cards list" | rare-cards | rarity (promos) | set P (114 cards) | Promo checklist and sales | Where each promo came from (event, magazine, tin) |
| 7 | Black & Gold Super Rares explained | "naruto black and gold cards" | rare-cards | foil | sets 16, 17, T1 | Photos of N-840 (rights pending) | Own photos, a T1 stamp example |
| 8 | Tournament pack guide | "naruto tournament pack" | sets-history | set list | TP1–TP4 | Checklists, partial dates | Release dates for TP2 and TP4, how the packs were distributed |
| 9 | Original booster box collecting guide | "naruto booster box original" | sealed | set list | sealed.json booster boxes | Sealed catalog and sales | Box and case configurations (need packaging photos) |
| 10 | Theme and starter deck guide | "naruto theme deck" | sealed | rarity (red dots) | sealed decks, Starter cards | Deck lists in the database | Check which starter decks (if any) carried a stamp |
| 11 | Condition and grading guide (PSA) | "psa naruto cards" | market | 1st Ed (PSA labels), biggest sales | graded sales, PSA pop path | 780 PSA slab sales | Own centering, edge and surface photos |
| 12 | How Jonin checks sales (pricing methodology) | "naruto card prices" | market | biggest sales | sales table | docs/sales-flow.md | Editorial only. This also gives the price guide a methodology page to link |
| 13 | History of the original Bandai Naruto CCG | "naruto ccg history" | sets-history | set list, news 2027 | sets | Release dates, ICv2 | Original Bandai press releases and archived pages |

Not recommended now: one thin page per foil type or per rarity (the current guides already cover these), and
mass-produced pages.

## Open items

- Check the 9 starter scans labelled 1st Edition (data issue 1). Decide on the set 20 count (issue 3).
- Verify image rights (see above).
- Character pages don't link articles yet. That could be a "Guides featuring this character" line based on FEATURED,
  once there's character-specific research to link.
- Photo uploads through the correction form (would need storage, a consent checkbox and moderation in `/admin/`).
- Get an organic baseline from Search Console (above).
- The site-wide header overflows by 28px at 390px wide. This is pre-existing and not in the articles code.
