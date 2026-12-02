# SEO changelog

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
