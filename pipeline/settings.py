"""Scan-finder settings. Everything marked PLACEHOLDER is a starting guess for David to change."""

# Which set to work on. Start with one set end to end; set to None for all sets.
SET_FILTER = "1"                      # PLACEHOLDER: set 1, The Path to Hokage, as the first test

# eBay searches. With SET_FILTER the set name is added to each search.
EBAY_QUERIES = ["naruto ccg", "naruto card game bandai"]   # PLACEHOLDER
EBAY_PAGES_PER_QUERY = 3              # PLACEHOLDER: 200 listings per page
EBAY_MAX_CALLS_PER_RUN = 200          # PLACEHOLDER: stays far under eBay's daily limit

# Listings whose title has any of these are skipped (photos show many cards).
LOT_WORDS = ["lot", "bundle", "collection", "you pick", "you choose", "choose your", "pick your",
             "set of", "playset", "binder", "bulk", "complete set", "x2", "x3", "x4", "deck"]  # PLACEHOLDER

# PSA: paid plan is 50 calls a day (David, 2026-11-30; db/062 psa_daily_limit); each cert image lookup uses 2 (details + images).
PSA_MAX_CALLS_PER_RUN = 90            # PLACEHOLDER
# Members come first (David, 2026-11-26): jonin.cards cert lookups share the same daily PSA count (Supabase psa_usage).
# The scanner leaves this many calls for members each day (20 = 10 member certs).
PSA_MEMBER_RESERVE = 20               # PLACEHOLDER

# Matching
MIN_CONFIDENCE = 0.70                 # PLACEHOLDER: below this, a listing is ignored
AUTO_APPROVE_CONFIDENCE = None        # PLACEHOLDER: None = David reviews every image
MAX_PENDING_PER_CARD = 3              # PLACEHOLDER: stop queueing a card once it has 3 waiting

THUMB_WIDTH = 480                     # review-screen thumbnail width in px

# ---------------------------------------------------------------- sold prices (collect_sales.py)
# Everything here is a PLACEHOLDER for David to change.
SALES_QUERIES = ["naruto ccg", "naruto card game bandai", "naruto bandai card"]  # PLACEHOLDER
SALES_FULL_SWEEP_MINUTES = 60      # PLACEHOLDER: re-read every Naruto listing about once an hour
SALES_PAGES_PER_QUERY = 10         # PLACEHOLDER: 200 listings per page; must cover every result or vanished listings are not checked
SALES_ENDING_WINDOW_MINUTES = 30   # PLACEHOLDER: each run re-checks auctions ending within this window
SALES_MAX_CALLS_PER_RUN = 120      # PLACEHOLDER: eBay Browse calls per run (runs every 15 min)
SPECS_PER_RUN = 15                 # PLACEHOLDER (A05, 2026-12-01): live listings per run whose eBay item details are read for a missing edition/foil (1 Browse call each, ~1,400/day at 15-min runs)
PSA_EDITION_PER_RUN = 2            # PLACEHOLDER (A05, 2026-12-01): PSA slab certs looked up per run for a missing edition; shares the 50/day PSA plan with members (PSA_MEMBER_RESERVE kept free)
SALES_MAX_SETTLE_PER_RUN = 210     # PLACEHOLDER: ended listings looked up per run
# More listings (plan v2 card page shopping, David 2026-11-30): the 3 broad searches stop at 2,000 results each,
# which hid ~210 slabs (172 of them $1,000+). These run on the hourly full sweep, after the broad searches.
SLAB_QUERIES = ["naruto psa", "naruto bgs", "naruto cgc"]   # PLACEHOLDER
SLAB_PAGES_PER_QUERY = 5           # PLACEHOLDER: 200 listings per page (~15 Browse calls per full sweep)
# Buy It Now listings the capped searches stopped seeing are never settled (the sweep is never "complete").
# Each run looks up the oldest unseen ones on eBay, so sold or ended listings leave card pages and sold ones become sales.
SALES_STALE_RECHECK_HOURS = 6      # PLACEHOLDER: not seen by search for this long
# Dec 21 (David): was 30. Runs went from every 15 min to hourly on Dec 18, which cut lookups to 720/day against
# ~30,000 waiting listings (Itachi N-203 PSA 9 sold Dec 20 and never reached sales). 120 hourly = ~2,900/day again.
# Dec 31 (David): was 120; ~33,600 listings waiting meant sales up to ~12 days late. 180 hourly = ~4,300/day.
SALES_STALE_RECHECK_PER_RUN = 180  # PLACEHOLDER: GetItem lookups per run (eBay allows 5,000/day)
# Dec 31 (David): graded comps matter most to the community, so slabs go first in every run, about twice a day each.
SALES_STALE_SLAB_HOURS = 12        # PLACEHOLDER: slab unseen this long goes to the very front (~420 slabs, ~850 lookups/day)
# Expensive raw cards come next, about once a day each.
SALES_STALE_PRIORITY_PRICE = 500   # PLACEHOLDER: a raw card at this price or more counts as high value
SALES_STALE_PRIORITY_HOURS = 24    # PLACEHOLDER: high-value listing unseen this long goes ahead of the ordinary ones
# Graded listings whose title has no card number (slab_numbers.py, Dec 21): the number comes from the seller's
# item details, else the PSA label. PSA calls share the 50/day plan; PSA_MEMBER_RESERVE stays free for members.
SLAB_NUMBER_SPECS_PER_RUN = 15     # PLACEHOLDER: eBay item details read per run (1 Browse call each)
SLAB_NUMBER_PSA_PER_RUN = 1        # PLACEHOLDER: new PSA certs looked up per run (~24/day at most)
SLAB_NUMBER_GAME_WORDS = ["CCG", "BANDAI"]   # PLACEHOLDER: the title must say one of these
# Card-by-card listing search (listing_backfill.py, Dec 13). PLACEHOLDERS for David.
# eBay allows 5,000 Browse calls a day; ~3,650 were already used (Dec 13). 8 cards per 15-min run = ~770 calls/day,
# one pass over all ~4,300 cards about every 5-6 days. Raise it if the daily count leaves room.
BACKFILL_CARDS_PER_RUN = 8
BACKFILL_PAGES_PER_CARD = 1        # 200 listings; one card rarely has more
BACKFILL_FILTER = "buyingOptions:{FIXED_PRICE|AUCTION}"

# Extra title words that mean "not a real single card" for prices.
SALES_SKIP_WORDS = ["kayou", "mythos", " 2x ", " 3x ", " 4x ", "proxy", "custom", "fan made", "fanmade", "orica", "reprint", "replica", "art card",
                    "sleeve", "playmat", "binder", "empty", "psa ready"]  # PLACEHOLDER

# What a title that doesn't say counts as.
# A05 (2026-11-29): a title that doesn't say stays unknown ("?") and waits for David's review, instead of
# being guessed. Of 513 approved sales, "assumed Normal" was right 72 of 122 times and "assumed Unlimited"
# 152 of 156 times. PLACEHOLDER: David may turn either back on.
ASSUME_NORMAL_IF_NO_FOIL = False   # PLACEHOLDER (was True): no foil word in the title -> Normal printing
ASSUME_UNLIMITED_IF_NO_1ST = False # PLACEHOLDER (was True): no "1st Edition" in the title -> Unlimited
# David, 2026-11-30: a Common or Uncommon whose title doesn't say foil is a normal copy (a seller with a foil says so).
# Covers ~540 listings that were counting toward neither price. Other rarities still wait for review.
ASSUME_NORMAL_RARITIES = ["Common", "Uncommon"]

# A02 (decided by David 2026-11-29): which sale prices count in estimates, ranges and every price list: final sales and accepted offers with a known amount count; asking prices
# ("listed", a Best Offer sale whose accepted amount we don't know) and unconfirmed prices don't.
# "sold" is a sale David entered by hand. "last_seen_bid" (an auction's last bid we saw, when eBay couldn't
# confirm the final price) never counts on its own. Same list as SQL public.sale_price_counts().
SALE_PRICE_BASES = ("final", "offer_accepted", "sold")

# Which recorded sales go straight into the public range; the rest wait for David's yes / no.
SALES_AUTO_APPROVE_CONFIDENCE = None   # David OKs every sale himself (None = nothing auto-approved)
# Without eBay's confirmed final price, an auction is saved at its last bid we saw ("last_seen_bid") and always
# waits for David's review; it is never auto-approved (David, 2026-11-29).

# Free price bands shown on jonin.cards. Exact prices by edition, foil and grade are Jonin Club only.
# A card's band comes from its highest recorded sale across every version and grade.
PRICE_BAND_CUTOFFS = [10, 50, 200]   # PLACEHOLDER: Under $10 / $10–50 / $50–200 / $200+

# Most-valuable pages (/character/<slug>/most-valuable/). Ranked by each card's single highest approved
# sale (eBay or private, any version, all time), one spot per card.
MOST_VALUABLE_CHARACTERS = "all"   # every character gets a most-valuable list (David, 2026-11-26); or a list of slugs to limit it
MOST_VALUABLE_MIN_CARDS = 5   # a character's list goes live once this many of their cards have an approved sale (David, 2026-11-25)
MOST_VALUABLE_TOP = 5
MOST_VALUABLE_OVERALL_TOP = 25   # PLACEHOLDER (Dec 2): the all-characters "most expensive ever sold" ranking at the top of /most-valuable/
SET_PAGE_TOP = 5   # set pages: the Most valuable row, with each card's exact top sale shown free (David, Dec 7 2026)
SET_PAGE_FAV_MIN_VOTES = 5   # PLACEHOLDER (Dec 7): votes a card needs for a set page's Collector favorites row
SET_PAGE_FAV_MIN_CARDS = 3   # PLACEHOLDER (Dec 7): fewer qualifying cards than this and the Collector favorites row is left out
# /top-100/ (David, Dec 2 2026): the 100 most expensive Naruto CCG cards, two lists (graded and raw). One spot per card,
# counted by its highest approved sale of that kind (eBay, other marketplaces, and private sales once entered).
# Each row shows the cheapest copy of that card for sale now (graded copies on the graded list, raw on the raw list).
TOP100_N = 100
MOST_VALUABLE_RECENT_SALES = 3   # PLACEHOLDER (2026-11-26): other recent sales shown under each card on most-valuable pages; David to confirm
VOTE_MIN_VOTERS = 5   # people who must vote for a character before its Most popular page goes live (David confirmed 5; matches vote.js MIN_VOTERS)
POPULAR_TOP = 10      # cards on a character's Most popular page (David OK'd 10 for now)
# /lists/ hub previews (lists_build.py). Recent big sales come from pipeline/lists_recent_sales.json (export_cards.py).
LISTS_RECENT_DAYS = 30   # PLACEHOLDER (Dec 1): window for "Biggest sales, last 30 days" on /lists/
LISTS_PREVIEW_N = 5      # rows in each /lists/ preview (record sales, last 30 days, community favorites)
# Card names that count toward a character on top of their homepage filter names (exact card name, parentheses included).
CHARACTER_EXTRA_NAMES = {"sasuke": ["Susano'o (Sasuke)"],
    # Dec 20 2026: group cards whose names list several characters with commas
    "dosu": ["Dosu Kinuta, Zaku Abumi"], "zaku": ["Dosu Kinuta, Zaku Abumi"],
    "black-ant": ["Black Ant, Crow,"], "crow": ["Black Ant, Crow,"]}   # David, 2026-11-25: Susano'o (Sasuke) counts as Sasuke
# /characters/ "Featured characters" row, in this order (editorial pick, Dec 1 2026: the most-collected main characters).
FEATURED_CHARACTERS = ["naruto", "sasuke", "itachi", "kakashi", "sakura", "gaara", "minato", "hinata"]

# ---------------------------------------------------------------- listing strips (build_pages.py + public/strips.js)
# Live eBay listings on the front page, list pages, character pages and set pages (plan v2, David 2026-11-30, confirmed 2026-12-01).
STRIP_FOIL_CHARACTERS = ["naruto", "sasuke", "itachi", "kakashi"]   # David confirmed 2026-12-01: their prism/spiral/diamond/wavy copies are notable
STRIP_HOME_N = 8        # front page: two rows of 4 on desktop, swipe on phone (David 2026-11-30)
STRIP_PAGE_N = 6        # lists, character and set pages (David 2026-11-30)
STRIP_HOME_MIN = 25     # front page price floor, $ (David 2026-11-30)

# ---------------------------------------------------------------- sealed products (sealed.py, collect_sales.py)
# Added 2026-11-27. Everything here is a PLACEHOLDER for David to change.
SEALED_QUERIES = ["naruto ccg booster", "naruto ccg sealed", "naruto bandai booster box",
                  "naruto ccg theme deck", "naruto ccg starter deck", "naruto ccg tin"]   # PLACEHOLDER
SEALED_PAGES_PER_QUERY = 1         # PLACEHOLDER: 200 listings per page, read on the hourly full sweep (~6 calls/hour)
SEALED_MIN_CONFIDENCE = 0.65       # PLACEHOLDER: below this, a sealed-looking listing is ignored
