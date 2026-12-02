# jonin.cards route inventory

Built from all 4,664 HTML files in `public/` at commit `ecef726` (2026-12-01). Dynamic routes are grouped by template with a representative example. "Proposed" values are suggestions for David to approve; none are applied. Character counts are in brackets.

Legend: **Idx** = indexable. ✅ keep as is · ✏️ change proposed · 🟡 David decision needed

## Static hubs and pages

| Route | Type | Current title | Proposed title | Current H1 | Proposed H1 | Intent | Idx | Issues | Recommended changes |
|---|---|---|---|---|---|---|---|---|---|
| `/` | Home / database | Naruto CCG Card Database & Price Guide \| Jonin [46] | ✅ keep | "Every card in the original Bandai Naruto CCG" **+ stray H1 "Sets"** | 🟡 "Naruto CCG Card Database" (current line becomes the subtitle) | Naruto CCG card database | yes | 2 H1s; header H4 before H1; card grid client-only (1.76 MB JSON); "Price Guide" in title overlaps `/price-guide/` | Remove the dead `#sets` H1; server-render a first batch of card tiles; optional H1 wording |
| `/sets/` | Directory | Naruto CCG Sets & Complete Card Checklists (2006–2013) \| Jonin [62] | ✅ keep | Every Naruto CCG Set | All Naruto CCG Sets (2006–2013) | Set list / checklists | yes | Desc 213 chars | Trim desc to ~155 |
| `/characters/` | Directory | Naruto CCG cards by character – complete character collections \| Jonin [70] | Naruto CCG Cards by Character \| Jonin [37] | Naruto CCG cards by character | ✅ keep | Character cards | yes | Long title | Shorten title |
| `/lists/` | Rankings hub | Naruto CCG Card Rankings, Price Guide & Most Valuable Cards \| Jonin [67] | Naruto CCG Card Rankings & Collector Lists \| Jonin [50] | Naruto CCG Card Lists | Naruto CCG Card Rankings | Rankings hub | yes | Title overlaps `/price-guide/` and `/most-valuable/`; `.lhex h3` used as a label | Retitle; change the label h3 to `<p>` |
| `/price-guide/` | Price hub | Naruto CCG price guide: Bandai Naruto card values from real sales \| Jonin [73] | Naruto CCG Price Guide – Bandai Naruto Card Values \| Jonin [58] | Naruto CCG price guide | ✅ keep | Card values | yes | 343 KB page, 6.5k words of tables; desc 194 | Shorten title/desc; add "How Jonin tracks prices" link once a methodology page exists; link to the "what are my cards worth" guide near the top |
| `/most-valuable/` | Ranking | Most valuable Naruto cards: the most expensive Bandai Naruto CCG cards ever sold \| Jonin [88] | Most Valuable Naruto CCG Cards – Highest Recorded Sales \| Jonin [63] | Most valuable Naruto CCG cards | ✅ keep | Most expensive cards | yes | Desc 396 chars (lists 28 names); overlaps the biggest-sales article | Shorten; cross-link the article as "the stories behind the records" |
| `/most-popular/` | Ranking (votes) | Most popular Naruto CCG cards: the best cards in the Naruto card game, voted by collectors \| Jonin [98] | Most Popular Naruto CCG Cards, Voted by Collectors \| Jonin [59] | Most popular Naruto CCG cards | ✅ keep | Best/coolest cards | yes | Longest title on the site | Shorten |
| `/articles/` | Guides hub | Naruto CCG Collector Guides & Card Identification \| Jonin [57] | ✅ keep | Naruto CCG Collector's Guide | ✅ keep | Collecting guides | yes | Nav label says "Articles" | 🟡 Rename nav label to "Guides" |
| `/news/` | News hub | Naruto card game news \| Jonin [29] | Naruto Card Game News & Collector Updates \| Jonin [49] | News | Naruto Card Game News | News | yes | Thin (69 words, 1 article) | Better H1; add a short intro; fills out as reports publish |
| `/news/naruto-card-game-2027/` | News article | Bandai's new Naruto Card Game: June 2027 release, starter decks and what we know \| Jonin [88] | Bandai Naruto Card Game (2027): Release Date & Starter Decks \| Jonin [60] | (same as title) | ✅ keep | New game news | yes | Long title, desc 214 | Shorten |
| `/what-are-my-naruto-cards-worth/` | Guide | What are my Naruto cards worth? How to price Naruto CCG cards \| Jonin [69] | ✅ keep | What are my Naruto cards worth? | ✅ keep | "What's my card worth" | yes | Only 13 inbound links | Link it from `/price-guide/`, card pages with no sales, and the homepage hero |
| `/club/` | Membership | Naruto CCG eBay Alerts for the Cards You Want \| Jonin Club [58] | ✅ keep (rewritten in #193) | Get pinged the moment a Naruto CCG card you want is listed. | ✅ keep | Membership / alerts | yes | **JSON-LD Offer fails `seo_check` and blocks Sync (C1)** | Fix C1 |
| `/help/` | Help | How it works \| Jonin [20] | 🟡 How Jonin Works: Rarity, Foils & Prices \| Jonin | How it works | How Jonin Works | Methodology | yes | 80 words, rarity and foils only | Expand into a methodology page (needs David's facts) |
| `/about/` | — (missing) | — | 🟡 About Jonin – Naruto CCG Database & Collector Resource | — | About Jonin | Trust / brand | — | Doesn't exist | Create with David-supplied facts |
| `/sell/` | Conversion | Sell your Naruto cards \| Jonin [30] | Sell Your Naruto CCG Cards for Cash \| Jonin [41] | Cash for your Naruto cards | ✅ keep | Sell cards | yes | No JSON-LD (fine) | Title only |
| `/battle/` | Engagement | Daily Naruto battle: who wins the 1v1? \| Jonin [46] | ✅ | ⚔️ Daily battle | ✅ | Daily vote | yes | 37 words, client-rendered | 🟡 noindex (keep in nav and links) |
| `/leaderboard/` | Engagement | Scrolls leaderboard: top Jonin members \| Jonin [46] | ✅ | 📜 Scrolls leaderboard | ✅ | Members | yes | 26 words, client-rendered | 🟡 noindex |
| `/missions/` | Engagement | Missions: earn scrolls and rank up \| Jonin [42] | ✅ | Missions | ✅ | Members | yes | Fine | Keep indexable |
| `/giveaway/` | Campaign | Giveaway: win a sealed Naruto CCG pack \| Jonin [46] | ✅ | Win a sealed Naruto CCG pack | ✅ | Campaign | yes | Ends soon | 🟡 After it ends: noindex, or 301 to `/club/` or `/` |
| `/privacy/`, `/terms/` | Legal | Privacy policy \| Jonin · Terms of service \| Jonin | ✅ | ✅ | ✅ | Legal | yes | — | — |
| `/admin/`, `/admin/details/`, `/alerts/`, `/u/`, `/join/`, `/welcome/`, `404.html` | App shells | various | ✅ | various/none | ✅ | — | **noindex** | Correct | Keep noindex. `/admin/` is also in robots.txt (fine; the noindex still applies when someone links to it) |

## Dynamic templates

| Route template (count) | Example | Current title | Proposed title | Current H1 | Proposed H1 | Intent | Idx | Issues | Recommended changes |
|---|---|---|---|---|---|---|---|---|---|
| `/card/<id>/` (4,336) — **with sales** (727) | `/card/1-n-001/` | 2006 Naruto CCG The Path to Hokage Naruto Uzumaki #N001 value \| Jonin [69] | ✅ keep (David's slab style) | Naruto Uzumaki | Naruto Uzumaki N-001 | Card ID + value | yes | Desc up to 338 chars; header H4 | Number in H1; trim desc to the price sentence + identity |
| `/card/<id>/` — **no sales** (3,609) | `/card/15-m-530/` | 2009 Naruto CCG Foretold Prophecy Member List #M530 value \| Jonin [65] | 🟡 2009 Naruto CCG Foretold Prophecy Member List #M530 \| Jonin (drop "value") | Member List | Member List M-530 | Card ID | yes | Promises "eBay sold prices" with none on the page (H1) | 🟡 Conditional title/desc: "No recorded sales yet; see live listings" |
| `/set/<id>/` (40) | `/set/13/` | Fateful Reunion card list · Naruto CCG Set 13 \| Jonin [53] | Fateful Reunion Card List & Prices – Naruto CCG Set 13 \| Jonin (only if the set has priced cards) | Fateful Reunion | Fateful Reunion – Naruto CCG Set 13 | Set checklist | yes | Desc ~220; strong content | Add "& Prices" only when priced; H1 with set number |
| `/set/tp*/`, tins, promos | `/set/tp2/` | Tournament Pack 2 card list · Naruto CCG TP2 \| Jonin [52] | ✅ keep | Tournament Pack 2 | ✅ keep | Checklist | yes | — | — |
| `/character/<slug>/` (40) | `/character/naruto/` | Naruto Uzumaki Naruto cards: all 144 Bandai Naruto CCG cards \| Jonin [68] | Naruto Uzumaki Cards – All 144 Naruto CCG Cards \| Jonin [53] | Naruto Uzumaki cards | ✅ keep | Character's cards | yes | "Naruto" repeated in all 40 titles (M1) | New title pattern for all 40 |
| `/character/<slug>/most-valuable/` (28) | `/character/naruto/most-valuable/` | Most valuable Naruto Uzumaki Naruto cards: top 5 by sale price \| Jonin [70] | Most Valuable Naruto Uzumaki Cards – Top 5 Naruto CCG Sales \| Jonin | Most valuable Naruto Uzumaki cards | ✅ keep | Character value | yes | Repeated "Naruto"; H2s are bare card names (repeats) | Title pattern; H2 = "#1 Naruto Uzumaki & Sasuke Uchiha N-US-066" |
| `/character/<slug>/most-popular/` (40) | `/character/madara/most-popular/` | Most popular Madara Uchiha cards in the Naruto CCG (top 4) \| Jonin [66] | ✅ keep | Most popular Madara Uchiha cards | ✅ keep | Character favourites | yes | 4 identical H2s; thin (~160–220 words) | H2 = rank + name + number + set |
| `/year/<yyyy>/` (8) | `/year/2009/` | 2009 Naruto CCG cards: values, sets and most valuable 2009 Naruto cards \| Jonin [79] | 2009 Naruto CCG Cards: Sets, Values & Most Valuable \| Jonin [57] | 2009 Naruto CCG cards | ✅ keep | "2009 Naruto cards" | yes | Desc ~296 | Shorten both |
| `/sealed/<slug>/` (133 products) | `/sealed/foretold-prophecy-booster-box/` | Foretold Prophecy booster box (sealed) price · Naruto CCG 2009 \| Jonin [70] | Foretold Prophecy Booster Box – 2009 Naruto CCG \| Jonin (+ "Price" only with sales) | Foretold Prophecy booster box | ✅ keep | Sealed ID + value | yes | "price" promised; H4/H3 straight after the H1 | Conditional "price"; fix heading levels |
| `/sealed/<type>/` (5) | `/sealed/booster-boxes/` | (CollectionPage) | ✅ | ✅ | ✅ | Sealed category | yes | — | — |
| `/sealed/` | `/sealed/` | Naruto CCG Sealed Products: Booster Boxes, Packs, Decks & Tins \| Jonin [70] | ✅ keep | Naruto CCG Sealed Products | ✅ keep | Sealed catalog | yes | Desc 175 | Trim desc |
| `/articles/<slug>/` (6) | `/articles/naruto-ccg-foil-types/` | Naruto CCG Foil Types: Diamond, Wavy, Prism & More \| Jonin [58] | ✅ keep | long question-style H1 | ✅ keep | Guide | yes | Good: Article JSON-LD, FAQ, real scans | — |
| `/articles/biggest-naruto-ccg-sales/` | | Most Expensive Naruto Cards: 10 Biggest Sales (2026) \| Jonin | 🟡 The 10 Biggest Naruto CCG Sales We've Tracked (2026) \| Jonin | | | Record-sale stories | yes | Overlaps `/most-valuable/` | Different angle in the title; cross-link both ways |

## Redirects in place (`public/_redirects`)

`/premium*` → `/club/` · `/img/scans/*`, `/img/t/*` → R2 · `/card/p-pr067/` → `/card/p-pr068b/` · `/set`, `/set/` → `/sets/` (all 301). `/u/*` and `/join/*` rewrite to their app shells (200, noindex). No loops (checked by `seo_check.py`).
