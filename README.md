# jonin.cards

Public card database for the original Bandai Naruto CCG (2006–2013).

- `public/` — the static site served at jonin.cards (Cloudflare Pages, build output directory `public`, no build command).
- `public/cards.json` — card data the site reads (sets, cards, printings). Exported from the Supabase back end.
- `db/schema.sql` — Supabase tables (sets, cards, scans, sales, listings) with public read access only for sets, cards and approved scans.
- `db/seed.sql` — initial import of all sets and cards. Refuses to run on a database that already has data.
- **Source of truth for the database layout:** the live Supabase project. Many changes were applied there directly, so the `db/*.sql` files are history and don't fully match it. The nightly backup (`.github/workflows/backup-db.yml`) saves the current layout, with no member data, to the private R2 bucket `jonin-backups` at `schema/jonin-schema-latest.sql`.

## Homepage code

The homepage's app code is in `public/home.js` (moved out of `index.html` on 2026-11-27 so browsers keep it between
visits). Edit it there. `build_pages.py` updates the `?v=` on its `<script>` tag in `index.html` whenever the file
changes. Small inline scripts that must run early (embed detection, the character list `QUICK`, which build_pages.py
reads) stay in `index.html`.

## One card list, everywhere

Supabase is the only master card list. Nothing else is edited by hand.

- `pipeline/export_cards.py` rebuilds `public/cards.json` from Supabase. The **Sync card list** workflow runs it every 15 minutes (when GitHub's schedule fires) and on every push, and commits when something changed, so jonin.cards always matches Supabase. `--check` reports whether they differ.
- Scrapers read the card list from Supabase at the start of every run, and scan rows point at `cards.id` with foreign keys, so an image can only be attached to a card that exists.
- Checklist fixes (e.g. from RetroTCG) go into `checklist_changes` for review, never straight into a separate list.
- `checklist_version` goes up on every change to sets or cards, so any copy can tell it's stale.

## Scan pipeline

- `db/002_scan_pipeline.sql`, then `db/003_backfill.sql` (one time): adds `scan_candidates`, `checklist_changes`, `pipeline_runs`, the `scans` storage bucket, and the columns cards.json needs.
- `pipeline/find_scans.py` was retired on 2026-11-30 (the scan hunt stopped Nov 27). Its eBay/PSA helpers live in `pipeline/ebay_psa.py`. `scan_candidates` stays for scans queued by other paths.
- Approving a candidate (`status = 'approved'`) creates the public scan automatically; un-approving removes it.
- Settings marked PLACEHOLDER in `pipeline/settings.py` are starting guesses to revisit.
- Don't re-run `db/seed.sql` once scans exist: it deletes every scan. It now refuses to run on any database that already has cards or scans.

Repo secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET`, `PSA_TOKEN`.

## Shared with sleepers-scanner (edit here only)

These files are the one source; sleepers-scanner copies them into its `jonin/` folder automatically
(its **Sync from jonin-site** workflow, hourly + on demand), runs its tests, and opens a PR there to merge:
`pipeline/prices.py`, `pipeline/match.py`, `pipeline/settings.py`, `pipeline/supa.py`, `pipeline/price_cases.json`,
`pipeline/test_price_cases.py`, `supabase/functions/_shared/email_brand.json` (email colors, links, sender signatures,
also used by `jonin-email.ts`). Never edit the scanner's copies.

## Card Index sync (one copy of the card list)

- Supabase is the master. Card list edits (new cards, rarities, printings, decks) are made in Supabase only, never by hand in the Card Index or `public/cards.json`.
- `public/cards.json` is the export of Supabase. The Card Index artifact is republished with that exact same file, so the site and the Card Index are byte-for-byte identical.
- The export carries `version` (Supabase `checklist_version`). The Card Index compares it with Supabase on load and shows a banner when it has fallen behind.
- Scans flow on their own: when David (admin) has the Card Index open, it sends every scan that Supabase doesn't have yet (or whose image changed) into the `scan_uploads` staging table, resized to 500px webp, through the Supabase connector. It re-checks every 10 minutes while open.
- The `drain-scan-uploads` Edge Function, called every minute by pg_cron (`kick_scan_drain()`), moves staged images into the public `scans` Storage bucket (`ci/<set>/<number>_<printing>-<edition>-<asset>.webp`) and upserts the `scans` row by `ci_doc` (the Card Index doc id). `pipeline/drain_uploads.py` does the same from GitHub Actions as a backup. Rows that fail keep an `error` and stay staged.
- jonin.cards reads images live from the `site_card_images` view (one best public image per card) with the publishable key, so a new scan shows within a minute or two. `cards.json` still carries `img` as the fallback.
- Older scans (the first 255) live in `public/scans/<set>/<number>.webp`.

## Scans from sold listings

- `db/026_sale_scan_queue.sql`: every approved sale for a printing with no public scan goes into `sale_scan_queue`. pg_cron (`sale-photos`, every 2 min) runs `kick_sale_photos()`, which queues new ones and calls the `fetch-sale-photos` Edge Function (`supabase/functions/`) to download each photo as base64.
- David cuts each photo in the Buying Desk (Scans → From sold listings): auto-found corners, drag to fix, **Use as scan** stages it in `scan_uploads` (`doc_id` `sale:<sale id>`, source `eBay listing`) for `drain-scan-uploads`. A later Card Index scan replaces it.
- Printings with sales but no usable photo (none, skipped, or failed to download) show in the `scans_wanted` view ("Needs a scan" list).
- Card pages load the newest image live from `site_card_images` (`public/card-art.js`), so a new scan shows within a minute or two instead of waiting for the next page rebuild.

## Rarity from the dots

Main-set rarities follow the dots after the copyright line: none = Common, one = Uncommon, two = Rare, three = Super Rare. The 749 cards changed on 2026-11-25 are kept in `rarity_dot_fix` (with `old_rarity`) so the change can be reviewed or undone.

Red dots mean a starter/theme deck printing. Those cards are marked `starter_exclusive`; cards with no other rarity get `Starter` (code F), cards that also have a booster rarity keep it (shown as "Starter <rarity>").

## Homepage search (2026-12-01)

The homepage stays the card database: title, search, set/sort, filters, then results. Code in `public/home.js`.

- **One card search.** Cards are searched in the page from `cards.json`. While searching, the default sort is **Best match**
  (exact card number, exact name, name starts with, character name or alias, all words in the name, subtitle, set, then
  anything else; ties go to the more valuable card). Market value is still a sort option.
- **Collector words act as filters:** rarity (`super rare`, `uncommon`…), edition (`1st edition`, `unlimited`), foil
  (`prism`, `diamond foil`, `foil`…) and `set 12`. If that finds nothing the search runs again as plain text.
  Card numbers work with or without dashes/spaces/zeros (`N-001`, `n1`, `n 1`, `pr-058`, `n-us 101`).
  Character aliases come from the `QUICK` list (e.g. `minato` also finds The Fourth Hokage).
- **Suggestions** (combobox under the search box) group Cards, Characters, Sets, Rankings and guides, and Sealed. Everything
  that isn't a card comes from `public/search-index.json`, built by `search_index()` in `build_pages.py` and loaded the first
  time someone focuses the search box (~17 KB). Add new kinds of destinations there, not in a second search.
- **Related links** under the filters point at the character, set or sealed page behind a search or filter.
- **Your collection** line shows for anyone with marked cards (signed in or on this device). Painted in the browser from
  the collection already loaded; never in the page HTML.
- The plain homepage shows one batch of cards and **Show more cards**; endless scroll starts once you search, filter or ask
  for more, so the notable listings strip and the **Explore the Naruto CCG database** directory (`set_links()`,
  between `<!--setlinks-->` markers) below the grid can be reached. The strip and sign-up band hide while searching.
- Header line (`<!--homestats-->`) is counted from `cards.json` at build time.
- Umami events: `search-pick`, `search-submit`, `search-result`, `search-none`, `search-context`, `home-filter`,
  `home-sort`, `home-explore`, `home-continue`. Search terms still go to `site_events` as before. No collection data is sent.
- Tests: `pipeline/test_homepage.py`.

## Top bar search (2026-12-26)

Every page except the homepage has a search box in the top bar (`HEADER_SEARCH` in `build_pages.py`, `public/search.js`,
styles at the end of `prem.css`). Cards come from `public/search-cards.json` (written by `search_cards()`, about 105 KB
gzipped), everything else from `search-index.json`; both load the first time someone taps the box. It ranks cards in the
same order as the homepage. Enter opens the full search at `/#q=...`. Searches go to `site_events` with `page` set
(homepage searches have no page), so the two can be compared. Tests: `pipeline/test_topbar_search.py`.

## Characters hub

`/characters/` (featured characters, personal character progress, Browse by Affiliation, searchable directory) is built
by `chars_index()` in `build_pages.py` with `public/characters.js`. Featured list: `FEATURED_CHARACTERS` in
`pipeline/settings.py`. Affiliations: `pipeline/character_affiliations.json`. Directory art uses the 240px copies in
`public/char-art/sm/` (`python pipeline/char_art.py --small` remakes them). Details and future ideas:
`docs/characters-hub.md`.

## Most valuable pages

- `/character/<slug>/most-valuable/` for the characters in `MOST_VALUABLE_CHARACTERS` (`pipeline/settings.py`; Naruto, Sasuke, Itachi to start). Top `MOST_VALUABLE_TOP` (5) cards.
- Ranked by each card's single highest approved sale (eBay or private, any version, all time). One spot per card, so a card and its foil can't both appear.
- `export_cards.py` adds `"top": [rank, band, version, date]` to each card with sales. Cards that make a most-valuable list also get `[price, ebay_url]` appended: those pages show the exact top sale (and link it). Every other card's exact prices stay Premium.
- Rebuilt by the Sync workflow every ~15 minutes, so the lists update on their own.
- Private sales (not on eBay) are added from `/admin/` → Private sales (`db/009_private_sales.sql`).

## Accounts and the signup prompts

- Signed-out visitors can mark haves, wants and slabs right away. It's kept in their browser (`localStorage` key `jonin_guest_v1`) and moves into their account the first time they sign in or sign up (counts merge by taking the higher number).
- Prompts: a dismissible band above the homepage grid, a "Saved on this device only" note in each card's collection box and on My collection, a one-time toast after their first mark, and "Sign up to save" in the header.
- Slabs: `collection_slabs` (`db/009_collection_slabs.sql`) — grader, grade, optional cert, per printing/edition. Private to the owner; not part of shared lists yet.
- Votes: tapping Vote while signed out opens signup and casts that vote once they're in (stored in `jonin_pending_vote` for 24h, so it also survives the email-confirm link).

## Cards tracked ticker

- Small pill under the homepage title: "N cards tracked by N collectors". Every have, want and slab saved to an account adds 1.
- Reads `cards_tracked()` (`db/017_cards_tracked.sql`) with the publishable key; rolls the digits up on first load and re-checks every 30s while the tab is open.
## Card lists (My lists)

- Members make their own named card lists (`card_lists`, `card_list_items`; `db/017_card_lists.sql`). Private to the owner (RLS).
- Card panel: a Lists row under Your collection with one chip per list (tap to add/remove) and + New list (creating from a card adds that card).
- My collection: a Lists tab (also `/#lists` and "My lists" in the profile menu) with every list, and each list's cards, Rename, Copy list, Delete.
- PLACEHOLDERS to revisit: lists hold whole cards (no printing/edition), members only, 50 lists / 1,000 cards per list.
- Sharing later: `visibility` and `share_slug` already exist on `card_lists`.

## Invites (scrolls for inviting friends)

- Every profile has an `invite_code`; the link is `https://jonin.cards/?invite=<code>` (`db/019_invites.sql`).
- `acct.js` (on every page) remembers the code for 30 days and calls `claim_invite` once the visitor is signed in. Only accounts made in the last 3 days can claim, never your own code, one inviter per account.
- Missions page has an Invite friends card (link, copy/share, count); profile menu links to it.
- PLACEHOLDERS for David: 50 scrolls per friend (`xp_rules()`), a friend counts once they add a card/slab or vote, 3-day claim window.

## Card condition in collections

- Every have copy has a condition (NM / LP / MP / HP / DMG). New copies start as NM; the card's collection box shows one picker per copy (`collection_items.conds`, `db/020_collection_condition.sql`; guests keep it in `jonin_guest_v1`).
- Premium: each condition shows its own RAW estimate (`price_estimates_cond`, built from approved price-check sales with that condition) and links to the matching sold comps (`member_card_comps`). Collection value and the export price each copy by its condition.
- A condition with no sales of that version shows no price yet, and those copies count as unpriced in collection value (David, 2026-11-26).

## Public profiles

- `/#u=<share_slug>` is a member's public profile: avatar, name, badge, favorite character, scroll rank, member since, Instagram, haves and wants.
- Slabs show there only if the member turns on **Show my slabs** on My collection (`profiles.show_slabs`, off by default). Grader and grade only, never cert numbers (`shared_slabs`, `db/022_public_profiles.sql`).
- Members get "See my profile as others do" next to their share link.
- PLACEHOLDER for David: `profiles.sharing` (haves/wants by link) is still ON by default for new accounts.
- Admin: `/admin/` → Accounts → **View profile** shows any account's slabs (with certs and a PSA link), haves, wants and lists, whether or not they share.

## PSA cert lookup

- Typing a PSA cert in "+ Add a slab" calls the `psa-lookup` Edge Function (`supabase/functions/psa-lookup/index.ts`): it fills in the grade, says whether the cert matches the card, and shows PSA's slab photo. Saved slabs get ✓ PSA verified / ⚠ different card / pending, and the slab photo replaces the card scan on the Slabs tab, public profile and `/admin/`.
- Verification is done in Supabase (trigger `slab_apply_psa` from the `psa_certs` cache), so members can't fake it. Each cert costs PSA calls once.
- PSA free limit: 100 calls/day, 2 per cert, shared with the scanner. Members first (David, 2026-11-26): members take calls with no reserve; the scanner leaves `PSA_MEMBER_RESERVE` (20) for them. Over the limit, the cert is queued and the hourly `psa-queue` job looks it up later.
- Needs the Edge Function secret `PSA_TOKEN` (Supabase → Edge Functions → Secrets). Until it's set, certs just queue.
- PLACEHOLDERS: 10 new cert lookups per member per day; scanner reserve 20 calls; day resets at UTC midnight.

## Last seen

- `acct.js` (every page) calls `touch_seen()` for signed-in members, at most every 5 minutes, setting `profiles.last_seen_at` (`db/024_last_seen.sql`). `/admin/` → Accounts shows "Last seen" (falls back to the last sign-in) plus "Active last 24 hours / 7 days".

## Messages (David ↔ members)

- `db/025_messages.sql`: one private conversation per member in `messages`, only reachable through functions (no direct table access).
- `/admin/` → **Messages**: every conversation with unread replies. Start one from a feedback note (💬 Message sender, which fills in Claude's drafted question for that note) or from Accounts / View profile (💬 Message). Senders with no account get an "Email them instead" link.
- A member's reply about a note has **Use in fix**: it sends their answer to Claude as an Alter on that note, and Accept (in the conversation or in Feedback) then applies the fix to the cards.
- Members: red dot on the profile button, **Messages** in the profile menu (in `acct.js`), reply box once David has written. `jonin.cards/#messages` opens it.
- Rules (David approved 2026-11-26): members can't start a conversation themselves, one member message per 10 seconds, 2000 characters max, unread checked every minute.

## Scroll nudges (getting members to vote and earn scrolls)

- Profile menu: a **Next mission** line under the rank card. Order: vote on their favorite character, then the next character they haven't voted on (most cards first), then Log 100 cards, then Invite a friend. Links straight to the character's vote box.
- One-time **"Earn scrolls, rank up"** popup (in `acct.js`) for members who've voted on fewer than 3 characters: their rank, every way to earn with the amounts from `xp_rules`, and a "Vote on <favorite>'s cards" button.
- Character pages (`vote.js`): "📜 Your first vote on <character> earns +5 scrolls" in the vote box, and a floating "▲ Vote for <character>'s coolest cards" button while the vote box is off screen, until they've voted there. Signed-out visitors see it too.
- PLACEHOLDERS for David: popup shows 4 seconds after a page opens, only under 3 characters voted, at most 3 times per member, "Later" waits 7 days.
- Umami events: scrolls-intro, scrolls-intro-click, vote-pill.

## Scrolls leaderboard

- `/leaderboard/` ranks members by scrolls (`scroll_leaderboard()`, `db/029_scroll_leaderboard.sql`; page script `public/leaderboard.js`). Linked from Missions and the profile menu.
- Only members who turned on profile sharing appear (David, 2026-11-26). Shows name, picture, status badge, rank and scrolls, and links to their public profile. Nothing from collections. Admin accounts (David's) are included.
- Signed-in members outside the top get their own row pinned at the bottom; members not sharing get a note on how to join the board.
- Setup (`/welcome/`, step 2) asks "Make your profile public?" — Public or Keep it private (default private). It sets `profiles.sharing`.
- Rules (David approved 2026-11-26): top 25, members need 1+ scroll, ties share a place (earlier member listed first).

## Sealed products (/sealed/)

- `db/030_sealed.sql`: `products` is the one sealed catalog (it already held the decks cards come in). Added booster pack + booster box per main set, the 4 tins and 4 tournament packs, all `confirmed = false` until David checks contents, MSRP and release. `match_words` are extra title words for matching (deck names).
- `sealed_listings` / `sealed_sales` / `sealed_price_ranges`: no public access. `collect_sales.py` hands every eBay listing to `pipeline/sealed.py` first; one clear sealed item becomes a sealed listing (not a card). Ended listings settle like cards and wait as pending in `sealed_sales` until David OKs them in **Jonin Hub → Sealed**. `refresh_sealed_prices()` rebuilds the ranges.
- Ranges: per product + edition, last 180 days (or 3 newest), middle half once there are 4+ sales. A title with no edition stays "Edition not stated" (not assumed Unlimited like cards).
- `export_cards.py` writes `pipeline/sealed.json` (`sealed_export.py`); `build_pages.py` builds `/sealed/` and `/sealed/<slug>/` from it (`sealed_pages.py`). Free for everyone: range per edition, last 5 sold, what's listed now (affiliate links).
- PLACEHOLDERS for David (`settings.py` SEALED_*, `sealed.py` SKIP): the 6 sealed eBay searches (1 page each, hourly), skip words (opened, resealed, lots, breaks, Japanese…), multiples skipped rather than split per item, a bare "box" = booster box and bare "pack" = booster pack, 0.65 minimum match.
- Photos: **Find sealed photos** workflow (`find_sealed_images.py`, run by hand or Mondays) queues up to 4 eBay listing photos per item with no photo in `sealed_image_candidates` (`db/031_sealed_images.sql`). David picks one in Jonin Hub → Review → Sealed → Photos; the Sync workflow (`--mirror`) copies it to R2 (`img.jonin.cards/site/sealed/`) and sets `products.image_url`. Shown as "Seller photo from an eBay listing".
## Search (Google) basics
- Brand markup: `public/index.html` has an Organization + WebSite JSON-LD block so Google treats "Jonin" as the site name and ties the social accounts to it. Add new profiles (Reddit, Discord, TikTok…) to its `sameAs` list.
- Sitemap dates: `<lastmod>` only moves when a page's own content changes — title, meta description, and the visible text/image alt text inside `<main>` (`content_fingerprint` in `pipeline/build_pages.py`). Header/footer, scripts, CSS classes and image URLs don't count, so site-wide tweaks don't re-date every page.

## Sealed: pack arts, blisters, sealed collections (2026-11-27)
- `db/042_sealed_arts.sql`: `products.parent_id` + `products.art`. Each set's booster pack has two arts (David); each art is its own entry under the set-level pack (`1-booster-pack-silver-naruto` under `1-booster-pack`). Same for blister packs, and for starter decks that come in several versions (Path to Hokage Naruto / Sasuke, Quest for Power A-1…B-2).
- Kinds: `booster_pack` = loose pack, `blister_pack` = one pack in a retail blister, `blister_box` = a box of blisters (12 or 15).
- Matching (`sealed.py`): a title that names exactly one art/deck (its `match_words`) goes to that entry; one naming none (or both) goes to the set-level entry, which is the "any art" price (David). "Art set" pairs are skipped (singles only). A box's own pack count ("24 Packs", "15 Packs") no longer counts as a multi-item lot.
- PLACEHOLDERS: every entry from 042 is unconfirmed research. David checks them in **Jonin Hub → Sealed → Sealed catalog**, where name, art and title words are editable. Art names for sets 3, 5 (one), 15, 17, 18, 22, 24, 25, 27, 28 still to come. Diamond/wavy foils have nothing to do with pack art (David).
- Photos: `sealed_photo.py` cuts every picked sealed photo out of its background and cleans it (rembg + hole fill + outline fill so white art and silver crimps survive). The Sync workflow installs rembg only when a picked photo is waiting. `split(img, n)` splits side-by-side items by hand (the first Path to Hokage photo: silver + gold). Hand-cleaned photos live in `public/img/sealed/`.
- Collecting: `collection_sealed` (private per member, like `collection_items`); `public/sealed-coll.js` puts a Have (count) / Want box on every sealed page. PLACEHOLDER: no edition picker yet, and sealed isn't in My collection or collection value yet.
- Per-set template (David 2026-11-27, `db/044_sealed_set_slots.sql`): every main set gets a booster box, two booster pack art slots, a set-level blister + two blister art slots, theme decks as the set has them, and set extras (3-pack blisters: kind `blister_3pack`) as David names them. Unnamed slots and unconfirmed blisters are hidden (`public = false`) until David names them and ticks On site in Jonin Hub → Cards → Sealed catalog. Hidden entries still collect sales, so a sale shows an item exists.
- 3-pack blisters (`db/045`): a hidden `blister_3pack` slot per set. The Find sealed photos run's broad searches look for 3-pack blister photos and queue them; picking one in the Hub turns that slot on (`public = true`).

## Sealed catalog redesign (2026-12-01)
- `/sealed/` is now a catalog: compact header with live counts, **Browse by Product Type** (hand-picked photos only), **Your Sealed Collection** (signed-in only, filled client-side), **Sealed Product Catalog** (search, type / set / year / photo / listed-now filters, sort, group by set / type / none, grid or list, shareable `?q=&type=&set=…` URLs; canonical stays `/sealed/`), **Explore the Sealed Product Archive** (jump links by release year), **Sealed Market**, **Help Preserve Naruto CCG History**. Every product is still in the server-rendered HTML, grouped by set in release order, with the old `#set-<id>` anchors set pages link to.
- Product-type pages `/sealed/<type>/` (`CATEGORY` in `sealed_pages.py`) only for types with `CATEGORY_MIN` (8) or more products: booster boxes, booster packs, blister packs, theme decks, starter decks today. Tins and tournament packs (4 each) are a filter (`/sealed/?type=tin`).
- Variant families (presentation only, no DB change): arts / deck versions with the same `parent_id` sit together in one box. Their set-level parents are hidden (`public = false`), but 9 of 11 approved sealed sales and ~97 live listings sit on hidden entries (titles that don't name the art); 7 of those sales belong to a family with variants on the site. `22-blister-pack` and `5-blister-pack` have sales but no public variant, so they still don't show (David's call). `sealed_export.families()` now exports each hidden parent that has public variants, with only its own sales / listings, so they show as "Version not stated" on the family and on each variant page, never added to a variant's own numbers.
- Export adds `photo` (`picked` = products.image_url, `listing` = borrowed from one of its own listings, shown with a "Listing photo" label and never used as a category photo), `year`, `family`, and "Community photo" credit for photos that came from member submissions.
- Market rules: asking prices never count as values; sale sorts / filters and the "price guide" title switch on only past `SOLD_SORT_MIN` / `SOLD_FILTER_MIN` / `SALE_TITLE_MIN` products with verified sales. No Offer / price in JSON-LD (seo_check enforces it).
- Collection: `public/sealed-catalog.js` reads `collection_sealed` with the member's own session (RLS: own rows) and adds Have / Want buttons, owned / missing / wishlist filters, completion by type and by set. Same rows as `sealed-coll.js` on product pages (edition ''). Nothing personal is in the built HTML.
- Contributions: `public/sealed-contrib.js` + `db/073_sealed_submissions.sql` (applied 2026-12-01). Reviewed in `/admin/` → Sealed submissions; "Send to photo review" queues a photo in `sealed_image_candidates`, so the usual Hub pick → clean → R2 path decides what goes live. Tests: `pipeline/test_sealed_catalog.py`.

## Price trust rules (Week 1 trust stops, 2026-12-01)

- **Estimates come from sales only.** `refresh_price_estimates()` no longer lowers an estimate to a live asking price
  (`db/074_trust_stops.sql`, David Dec 1). `listing_cap` is kept as context: "Listed lower right now".
- **One sale is a last sale.** A free value resting on one sale reads "Last sold about $X on [date] · only 1 recorded sale"
  (card pages) or "Last sold ~$X" (tiles); 2–3 sales add "limited data". Jonin Club sees the exact last sale.
  Helpers: `one_sale()`, `range_text()`, `tile_price()` in `build_pages.py`; `band()` / `tpx()` in `home.js`.
- **One count of cards with a recorded sale:** counted sales (A02, A04) of a known printing and edition.
  SQL `public.price_stats()` (homepage LIVE box via `cards_tracked()`), Python `export_cards.price_stats()` (cards.json
  `"stats"`). The same cards get a price band, so the price guide shows the same number.
- **The export merges duplicate eBay rows** (`export_cards.dedupe_sales`, same rule as `sales_for_prices`).
- **Sorts show what they rank.** "Market value" sorts by the number on the tile; "Highest verified sale" and the set
  highlights show "#N · Top sale <band> · <grade> · <month>".
- **Card page buy order** (`card-art.js`): Buy It Now / Auction / All switch, the headline kind (raw or graded) first,
  credible copies (match ≥ 0.8, condition stated or graded, not foreign) first, then lowest total cost. Rows show total
  cost (price + shipping when eBay gave it), seller feedback, sale type, and "Above recent sold range". The generic eBay
  search is a secondary link. `collect_sales.py` stores `listings.shipping/ship_type/seller_pct/seller_score` once db/074
  is applied (it checks for the columns first, so the code can ship before the migration).
- Tests: `pipeline/test_trust_stops.py`.

## Featured vendor slabs (Dec 5 2026)

`db/094_featured_slabs.sql` + `public/featured-slabs.js`. David adds a few big slabs from trusted vendors in
`/admin/` → Featured slabs (photo upload to the public `featured-slabs` bucket, admin-only writes). Live slabs
(active, not sold, not expired; 30-day default) show in the homepage carousel (`#fslabs`), on `/slabs/`, on the
matching card page, and as `featured` items in My alerts + the header bell for members with that card on their Wants
(`featured_slab_notices`, filled by triggers). Buyers message the vendor on Instagram (ig.me); each click logs a
`site_events` row (`kind = 'featured-slab-click'`, `term` = slab id), counted in the admin table.

Part 2 (Dec 6 2026, `db/095_featured_vendors.sql`): vendors David invites live in `featured_vendors` (name, one contact:
Instagram / Whatnot / website, sign-in email, slab limit 5). Vendors manage their slabs at `/vendor/` (`public/vendor.js`):
PSA cert lookup (psa-lookup) fills card, grade and PSA's photo and marks the slab verified; other graders upload a photo
to `featured-slabs/v<vendor id>/`. Vendor slabs start `pending` (David gets an email) until he approves them in
`/admin/` → Featured slabs. Marking sold (vendor or David) asks the price and adds a pending `Private` sale
(edition/printing `?`) to David's price review.

## Alerts pitch (Dec 5 2026)

Card pages: alert button + one-line explainer + proof line from `card_alert_proof()` (`db/093`). After adding a Want,
`home.js` `wantAsk()` offers to turn Wants into alerts (Set them up / Not now 30 days / Don't remind me).

## Report-a-sale photo scan (2026-12-06)

`/report-sale/` takes an optional slab photo. `public/report-scan.js` reads the label in the browser (Tesseract.js from
jsDelivr: free, no Claude/API, no PSA cert lookups) and fills in card, grader, grade, cert, edition and printing. When the
label gives no card it compares the photo with `public/art-sigs.json` (tiny fingerprints of every card scan, rebuilt weekly
by `pipeline/art_sigs.py` / the **Card art fingerprints** workflow) and offers the closest cards. The photo goes to the public
`sale-report-photos` bucket (member's own folder) and becomes the sale's `image_url` once approved (`db/103`). Tested on 57
real PSA slab photos from eBay: card number read on 53, grade on 52.

## Collection pages: jonin.cards/@handle (Dec 17 2026)
- `functions/_middleware.js` (Cloudflare Pages Function, only for `/@*` via `public/_routes.json`) serves the homepage app
  opened on a member's profile, with that member's title/description/share image in the page head. `/@handle/card.png` and
  `/@handle/story.png` serve their share images from R2. Renamed members' old @ forwards for 30 days (`handle_history`).
  Old `/u/<slug>/` and `/#u=<slug>` links still work.
- Showcase (db/127): up to 8 cards/slabs at the top of a public profile. Member picks (`profile_showcase`, Share panel on
  My collection) or, with no picks, automatic (`showcase_rank()`). PLACEHOLDER order and size for David.
- Share images: `pipeline/profile_cards.py`, every 15 min in `.github/workflows/profile-cards.yml`; redraws only members
  whose picture changed (`profile_card_jobs().state`). Local test: `python pipeline/profile_cards.py --local`.

## Card page (redesign, Dec 22 2026)
- Layout: `build_pages.py` `sales_section()` ("What it sells for") and `shop_section()` ("For sale now"), class `.cp5`, styles at the end of `pages.css` (new classes start with `cp-`).
- `public/card-shop.js` fills both: `card_page_sales()` (`db/155`: signed out = newest 5 + total, members = every sale + estimates) and `card_listings()`. One pick (version, edition, grade) drives sales, chart and shop.
- The shop opens on **All** (David, Dec 22 2026): first 8 places = up to 4 slabs (`SLABS`, PLACEHOLDER), then raw. Buy It Now before auctions within each. Tabs: All, Graded, Raw, Auctions; no tabs when there is only one kind. `db/159` makes `card_listings()` return up to 50 slabs + 50 raw instead of the 50 cheapest.
- `card-art.js` keeps the image switch, view counter, Want and Alert. The member slab row in the shop comes from `featured-slabs.js` `cardPage()`.
- Tests: `pipeline/test_card_page.py`.
