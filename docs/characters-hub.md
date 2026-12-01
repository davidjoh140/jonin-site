# /characters/ hub

Redesigned Dec 1 2026. Built by `chars_index()` in `pipeline/build_pages.py`; browser code in `public/characters.js`.

## What's on the page

| Section | Data | Notes |
|---|---|---|
| Header stats | character count, unique cards across all characters (a dual-character card counts once), era | computed at build time |
| Featured characters | `FEATURED_CHARACTERS` in `pipeline/settings.py` (editorial) | art is `public/char-art/<slug>.webp`, cut from the card named in `char_art.json`; alt text names that card |
| Your character collections | the visitor's own haves | filled in the browser only (see Privacy) |
| Browse by affiliation | `pipeline/character_affiliations.json` | filters the directory; no new pages or URLs |
| Explore all characters | every character page, plus their Most valuable / Most popular pages when those are live | search covers the homepage filter names, so Tobi, Nagato and The Fourth Hokage work; state is kept in the `#hash` only |

## Collection progress rules

Same rule as set completion (`set-progress.js`): a card counts as owned if you have any printing or edition of it as a
"have". Each card counts once per character, so foils, editions and extra copies never double count. A card with two
characters (e.g. Naruto & Pain) counts toward both. `-ALT` (Alt Art /20) cards are their own cards, as on set pages.

`public/char-cards.json` (written by the build) lists each character's card ids. It is fetched only by visitors who
have marked cards. Character pages reuse `set-progress.js` (box has `data-char`), which adds "Show only missing";
`/character/<slug>/#missing` opens with it on.

## Privacy and caching

The HTML is identical for everyone and stays cacheable. Signed-in members' haves come from one
`collection_items` query in their own browser (row-level security: owner only). Guests' haves come from
`localStorage`. Nothing personal is ever written into a page.

## Affiliations

Edit `pipeline/character_affiliations.json`. Canon groups only; characters can be in several. Groups with fewer than
2 characters that have pages are skipped. Deliberately left out: Hidden Mist (Haku was never a Mist ninja) and Madara in
Akatsuki (Obito used his name). Hidden Leaf includes those who left (Itachi, Orochimaru, Kabuto...).

## Future opportunities (not built)

- **Affiliation landing pages** (`/characters/akatsuki/` etc.). Worth it for Akatsuki, Uchiha, Team 7 and Hokage, which
  have real search demand and 58–417 cards each. Each page needs unique content to avoid thin duplicates: a short
  editorial intro, the cards grouped by set, key cards and most valuable across the group. Add to the sitemap only once
  that content exists.
- **Character master sets**: every printing x edition per character, like the set master count. Needs a printings
  count per character in `char-cards.json` (the data is already in `cards.json`).
- **Favorite character on the hub**: `profiles.fav_characters` already exists (set on `/welcome/`). The hub could pin
  the member's favorites first in "Your character collections". Needs only a profiles read in `characters.js`.
- **Character completion missions**: e.g. "Complete a character" in `xp_rules`, checked server-side. Needs a SQL
  function that counts a member's haves per character, so the reward can't be faked from the browser.
- **Alerts for missing character cards** (Jonin Club): one click to add a character's missing cards to Wants, which
  already feed `/alerts/`. Uses existing tables; needs a bulk-insert path and a cap.
- **Estimated character collection value**: sum of free price bands is too rough; needs per-version estimates, which
  are Jonin Club data, so this would be a Club feature.
- **Most popular characters sort**: skipped. Card votes are 8–14 voters per character, too few to rank characters
  honestly. Revisit once daily-battle or favorite-character counts are large enough.
