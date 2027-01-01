"""Match a listing title (or a PSA cert) to a card in the Supabase card list."""
import re
from collections import defaultdict

NUM_RE = re.compile(r"(?<![A-Z0-9])(?:(PR|PS)\s?-?\s?(US)?\s?-?\s?(\d{1,4})|([NJMC])\s?-?\s?(US|C)?\s?-?\s?(\d{2,4})(B)?)(?![0-9])")
FOIL_WORDS = [("BLACK & GOLD", "Black & Gold foil"), ("BLACK AND GOLD", "Black & Gold foil"), ("BLACK GOLD", "Black & Gold foil"),
              ("BLACK/GOLD", "Black & Gold foil"), ("GOLD & BLACK", "Black & Gold foil"), ("GOLD AND BLACK", "Black & Gold foil"),
              ("DIAMOND", "Diamond foil"), ("WAVY", "Wavy foil"), ("PRISM", "Prism foil"), ("CHECKER", "Prism foil"),
              ("SPIRAL", "Spiral foil"), ("FLAT", "Flat foil"), ("FULL FOIL", "Flat foil")]
# A05 (Nov 30): titles that aren't one English Bandai card, even with a card number in them. PLACEHOLDER lists.
# "Card not included" displays/stands/cases (listing 4354).
NOT_A_CARD = re.compile(r"\bCARDS?\s+(IS\s+|ARE\s+)?NOT\s+INCLUDED\b|\bNO\s+CARDS?\s+INCLUDED\b|\bDOES\s+NOT\s+INCLUDE\s+(THE\s+)?CARD"
                        r"|\b(DISPLAY|STAND|CASE|HOLDER|FRAME|SLEEVE)S?\s+ONLY\b")
# Japanese/Chinese/Korean cards and Carddass (N001 PSA 10, N-325). Words only: an English card's title can carry a
# decorative kanji ("Playing Possum Jutsu 術 167"). Jonin is English cards only:
# "Japanese text" listings are Japanese cards too (David, Nov 30).
OTHER_LANG = re.compile(r"\b(JAPANESE|JAPAN|JPN?|CHINESE|KOREAN|CARDDASS|NARUTIMATE)\b")
# Untouchables tin alternate-art (full-art) Ninja cards share their number with the regular set card
# (David, Dec 6): a title that says alt art / alternate / Untouchables goes to the tin card.
ALT_ART = re.compile(r"\b(ALT(ERNATE)?\.?\s*ART|ALTERNATE|UNTOUCHABLES?)\b")
# Promo twins (David, Dec 16): a promo printed with the same number and name as a set card. Per number:
# (words that make it the promo, words that rule the promo out). A title with the first and without the second goes
# to the Promos card; any other title goes to the set card. PLACEHOLDER rules from the card notes and the Dec 16
# cleanup; David to adjust.
PROMO_WORDS = re.compile(r"\b(PROMO|PROMOTIONAL|WINNERS?|1ST\s*PLACE|FIRST\s*PLACE|ORGANI[SZ]ED\s*PLAY)\b")
_GOLD_NAME = re.compile(r"\bGOLD(EN)?\s*(TEXT|NAME|LETTER(ING|S)?|FOIL\s*(TEXT|NAME))\b")   # gold name text promos
_PROMO = re.compile(r"\bPROMO(TIONAL)?\b")
PROMO_TWINS = {
    "N-1511": (PROMO_WORDS, None),                                             # Itachi, Organized Play winner
    "N-1494": (re.compile(r"\b(PROMO(TIONAL)?|FULL\s*ART|ORGANI[SZ]ED\s*PLAY)\b"), None),  # Shikamaru full art
    "N-1413": (re.compile(r"\b(PROMO(TIONAL)?|FULL\s*ART)\b"), None),        # Sakura full art, Sage's Legacy stamp
    # Might Guy: unstamped foil is the promo; David filed "Kage Summit Super Rare Foil" sales there.
    "N-1456": (re.compile(r"\b(PROMO(TIONAL)?|FULL\s*ART|FOIL)\b"), re.compile(r"\b1ST\b|FIRST\s*ED")),
    "N-685": (re.compile(r"\b(GEN\s*CON|INDY|PROMO(TIONAL)?)\b"), None),      # Sakura & Tsunade Gen Con
    # Gold foil promos: only the gold name tells them apart ("Promo Wavy Foil" titles were regular cards).
    "N-046": (_GOLD_NAME, None), "N-095": (_GOLD_NAME, None), "N-102": (_GOLD_NAME, None),
    "N-120": (_GOLD_NAME, None), "J-103": (_GOLD_NAME, None), "M-072": (_GOLD_NAME, None),
    "M-102": (_PROMO, None), "M-138": (_PROMO, None),                         # set launch promos
    # Gen Con Indy cards (David, Jan 1 2027): the 2009 chibis and the 2011 Naruto & Yamato have their own art.
    **{n: (re.compile(r"\b(GEN\s*CON|INDY|SJC|CHIBI|PROMO(TIONAL)?)\b"), None) for n in ("N-419", "N-465", "N-524", "N-548")},
    "N-616": (re.compile(r"\b(GEN\s*CON|INDY|PROMO(TIONAL)?)\b"), None),
}
GAME_PHRASES = re.compile(r"\bNARUTO(?=\s+(CCG|TCG|CARD|CARDS|SHIPPUDEN|COLLECTIBLE|TRADING|BANDAI)\b)")
# Dec 13 name-confirmed fallback: a number in the title ("#375", "N-761" for M-761, "C004" for N-C-004, "us008"
# for PRUS008) plus the card's full name. A token must stand alone or carry a card-number prefix, so Kayou codes
# ("NR-UR-046", "#002LS") and set numbers glued to letters ("S21") never count.
DIGIT_TOKEN = re.compile(r"(?<![\w-])(?:#\s?|NO\.\s?)?(?:JUTSU-|[NJMC]-?(?:US-?|C-?)?|US-?|PR-?(?:US-?)?|PS-?)?(\d{2,4})(?![\w%/.]|-\d)")
OTHER_GAME = re.compile(r"\b(KAYOU|MYTHOS|BORUTO|NR-?[A-Z]{1,3}-?\d)")
# Dec 31 (David): NREA-PR-001 / NRSA-PR-005 are another game's promo numbers. The "PR-001" inside them was read as
# Bandai's PR001, so those cards landed in PR001/PR005 listings and prices. A title with either code is never a match.
OTHER_GAME_CODE = re.compile(r"\bNR(EA|SA)(?![A-Z])")
# PLACEHOLDER (Dec 13): one-letter typos in card-name words this long or longer still count, on bare US numbers only.
NAME_TYPO_MIN_LEN = 6
# Tournament Pack reprints (David, Jan 1 2027): TP1 reprints older cards under the same printed number. We file them
# with a "b" ("N-019b"), but sellers write "N-019 TP1", so those listings used to land on the original set card.
# Every way of writing the pack is turned into "TOURNAMENT PACK 1 TP1" so the set's name and code both match.
# The chibi cards among them are also sold as just "Chibi". PLACEHOLDER word list.
TP_WORDS = re.compile(r"\b(?:(?:TOURNAMENT|TOURNEY|TOURN\.?)\s*PACKS?\s*(?:SERIES|SET|NO\.?)?\s*[-#]?\s*|TP\s*[-#]?\s*)([1-4])(?!\d)")
REPRINT_WORDS = re.compile(r"\bTP1\b|\bCHIBIS?\b")
REPRINT_NUM = re.compile(r"(?<=\d)B$")
# Hero's Ascension reprinted older cards under their old number with an S27 symbol (Gama N-912, Gamaken N-1065).
S27_WORDS = re.compile(r"\b(S\s?27|SET\s?27|SERIES\s?27|HERO[\u2019']?S\s+ASCENSION)\b")
STOP = {"THE", "OF", "A", "AN", "AND", "TO", "NO", "JUTSU", "STYLE"}


def norm_num(s):
    """'n064', 'N-064', 'N 64', 'N-US-12', 'PRUS 5' -> the card list's format ('N-064', 'N-US-012', 'PRUS005')."""
    m = NUM_RE.search(s.upper())
    return _fmt(m) if m else None


def _fmt(m):
    if m.group(1):
        return f"{m.group(1)}{m.group(2) or ''}{m.group(3).zfill(3)}"
    mid = f"-{m.group(5)}" if m.group(5) else ""
    return f"{m.group(4)}{mid}-{m.group(6).zfill(3)}{'b' if m.group(7) else ''}"


def _key(n):
    """Compare numbers without dashes or padding differences."""
    n = n.upper().replace("-", "")
    return re.sub(r"(?<=[A-Z])0+(?=\d)", "", n)


def is_promo(c, sets):
    s = sets.get(c["set_id"], {})
    return c["set_id"] == "P" or s.get("kind") == "Promo"


def promo_twin_words(c):
    return PROMO_TWINS.get(printed_num(c))


def says_promo(rule, t):
    yes, no = rule
    return bool(yes.search(t)) and not (no and no.search(t))


def promo_twin_pick(cards, t, sets):
    """Same card printed in a set and as a promo (PROMO_TWINS): the words in the title decide which one."""
    if len(cards) < 2 or len({tuple(words(c["name"])) for c in cards}) != 1:
        return cards
    rx = {promo_twin_words(c) for c in cards}
    if len(rx) != 1 or None in rx:
        return cards
    want = says_promo(rx.pop(), t)
    keep = [c for c in cards if is_promo(c, sets) == want]
    return keep or cards


def norm_packs(t):
    """Every spelling of a Tournament Pack -> "TOURNAMENT PACK 1 TP1"."""
    return TP_WORDS.sub(r" TOURNAMENT PACK \1 TP\1 ", t)


def is_reprint(c):
    """A Tournament Pack reprint we number with a "b"."""
    return str(c.get("set_id", "")).startswith("TP") and bool(REPRINT_NUM.search((c.get("number") or "").upper()))


def printed_num(c):
    """The number printed on the card: our own label is dropped ("N-548-GENCON" reads 548, "N-019b" reads 019)."""
    n = (c.get("number") or "").upper()
    return REPRINT_NUM.sub("", n) if is_reprint(c) else re.sub(r"-GENCON$", "", n)


def reprint_pick(cards, t):
    """A card and its TP1 reprint share the printed number: the title has to say TP1 (or chibi) for the reprint.
    Any other title goes to the original card, as before."""
    s27 = [c for c in cards if c.get("set_id") == "27"]
    if s27 and len(s27) < len(cards):
        cards = s27 if S27_WORDS.search(t) else [c for c in cards if c.get("set_id") != "27"]
    re_, orig = [c for c in cards if is_reprint(c)], [c for c in cards if not is_reprint(c)]
    if not re_ or not orig:
        return cards
    if re.search(r"\bTP1\b", t) or (REPRINT_WORDS.search(t) and not re.search(r"\bTP[2-4]\b", t)):
        return re_
    return orig


def set_named(s, t, tw):
    """The title names this set (by name or code). Tournament Packs go by code only: norm_packs always writes it, and
    the loose "1" of "POP 1" used to turn "TP2 ... POP 1" into Tournament Pack 1 as well."""
    code = bool(s.get("code")) and f" {s['code'].upper()} " in t
    if str(s.get("id", "")).startswith("TP"):
        return code
    sw = set(words(s.get("name", "")))
    return bool(sw and sw <= tw) or code


def words(s):
    return [w for w in re.findall(r"[A-Z0-9']+", s.upper()) if w not in STOP]

def _near(a, b):
    """Same word, or one letter swapped/added/dropped in a word of NAME_TYPO_MIN_LEN+ letters ("INUZUKI" for "INUZUKA")."""
    if a == b:
        return True
    if min(len(a), len(b)) < NAME_TYPO_MIN_LEN or abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        return sum(x != y for x, y in zip(a, b)) == 1
    if len(a) > len(b):
        a, b = b, a
    return any(b[:i] + b[i + 1:] == a for i in range(len(b)))


def name_in(name_words, title_words):
    """Every word of the card name is in the title, allowing one typo per long word."""
    return bool(name_words) and all(w in title_words or any(_near(w, x) for x in title_words) for w in name_words)



class Matcher:
    def __init__(self, cards, sets):
        self.by_num = defaultdict(list)
        for c in cards:
            self.by_num[_key(c["number"])].append(c)
            if printed_num(c) != (c["number"] or "").upper():   # also under the number printed on the card
                self.by_num[_key(printed_num(c))].append(c)
        # Promos printed with the same number as a different card (PR025 "To the Same Place" vs PR025B
        # "Sasuke Uchiha & Kakashi Hatake"): the B/R is Jonin's own label, eBay titles say "PR025".
        # File the labelled card under the printed number too, so the name decides which one it is.
        # Only when the names differ; same-name pairs (PS002/PS002B) can't be told apart by title.
        self.split = set()
        for c in cards:
            m = re.fullmatch(r"(PR|PS)(\d+)[A-Z]", (c["number"] or "").upper())
            base = self.by_num.get(_key(f"{m.group(1)}{m.group(2)}"), []) if m else []
            base = [b for b in base if b["set_id"] == c["set_id"]]
            if base and all(words(b["name"]) != words(c["name"]) for b in base):
                self.by_num[_key(base[0]["number"])].append(c)
                self.split.add(_key(base[0]["number"]))
        self.sets = {s["id"]: s for s in sets}
        self.by_digits = defaultdict(list)
        for c in cards:
            d = re.search(r"\d+", c.get("number") or "")
            if d:
                self.by_digits[int(d.group())].append(c)

    def match(self, title, lot_words=(), allow_bare=False):
        """Returns (card, confidence, reason, printing, edition) or None.
        allow_bare: also try a bare number ("Third Hokage 968") when the title has no N-/J-/M- number;
        then the card's name must be in the title."""
        t = " " + re.sub(r"\s+", " ", norm_packs(title.upper())).strip() + " "
        if any(f" {w.upper()} " in t or w.upper() in t and " " in w for w in lot_words):
            return None
        if NOT_A_CARD.search(t) or OTHER_LANG.search(t) or OTHER_GAME_CODE.search(t):
            return None
        nums = {_fmt(m) for m in NUM_RE.finditer(t)}
        if not nums:
            # "Kiba Inuzuka US010" / "Itachi Uchiha US061" (Dec 13): N-US/J-US/M-US number written without its letter.
            hit = self._bare_us(t)
            if hit or not allow_bare:
                return hit
            return self._bare(t) or self._by_digits(t)
        if len(nums) != 1:            # no number, or several cards in one listing
            return None
        num = nums.pop()
        cands = self._r_card(num, t) or reprint_pick(self.by_num.get(_key(num), []), t)
        if not cands:
            return self._by_digits(t)
        tw = set(words(GAME_PHRASES.sub(" ", t)))  # "Naruto CCG" is the game, not the character
        scored = []
        for c in cands:
            nw = words(c["name"])
            name = sum(w in tw for w in nw) / len(nw) if nw else 0
            s = self.sets.get(c["set_id"], {})
            set_hit = set_named(s, t, tw) or \
                bool(ALT_ART.search(t) and (s.get("kind") == "Tin" or "(TIN)" in s.get("name", "").upper())
                     and "BLACK & GOLD" not in " ".join(c.get("printings") or []).upper())
            rx = promo_twin_words(c)
            twin = bool(rx) and len(cands) > 1 and is_promo(c, self.sets) == says_promo(rx, t)
            if twin and is_promo(c, self.sets):
                set_hit = True       # "1st Place Winner Promo" names the Promos set
            scored.append((name, set_hit, twin, c))
        scored.sort(key=lambda x: (x[0], x[1], x[2]), reverse=True)
        name, set_hit, _, card = scored[0]
        if name < 0.5:
            return self._by_digits(t)     # right digits, wrong letter ("Passing Fates N-761" is M-761)
        conf = 0.6 + 0.3 * name
        reason = [f"number {num}", f"name {int(name * 100)}%"]
        if _key(num) in self.split and len(scored) > 1 and name > scored[1][0]:
            reason.append("printed-number twin told apart by name")
        elif len(cands) > 1:            # reprint: same number in several sets
            if set_hit and not (len(scored) > 1 and scored[1][:3] == scored[0][:3]):
                conf += 0.05
                reason.append("set named")
            else:
                conf -= 0.25
                reason.append(f"number in {len(cands)} sets")
        elif set_hit:
            conf += 0.05
            reason.append("set named")
        printing = ""
        for w, p in FOIL_WORDS:
            if w in t and p in (card.get("printings") or []):
                printing = p
        if not printing and len(card.get("printings") or []) == 1:
            printing = card["printings"][0]
        edition = "1st Edition" if re.search(r"1ST\s?(ED|EDITION)?\b", t) else "Unlimited" if "UNLIMITED" in t else ""
        if edition and edition not in (card.get("editions") or []):
            edition = ""
        return card, round(min(conf, 0.99), 2), ", ".join(reason), printing, edition

    def _r_card(self, num, t):
        """R promos (Dec 22): PR005R and PR009R print the R on the card, and titles write it ("PR 005R", "PR005R").
        They were filed under PR005 / PR009, the promo without the R. A title with the R goes to the R card.
        Not when that card only exists as foil in the card list and the title doesn't name that foil."""
        m = re.fullmatch(r"PR(\d+)", num)
        if not m or not re.search(rf"(?<![A-Z0-9])PR\s?-?\s?0*{int(m.group(1))}\s?R(?![A-Z0-9])", t):
            return []
        return [c for c in self.by_num.get(_key(num + "R"), [])
                if any(not p.lower().endswith("foil") for p in c.get("printings") or [])
                or any(w in t and p in (c.get("printings") or []) for w, p in FOIL_WORDS)]

    def _bare_us(self, t):
        """'US010' with no N/J/M in front: keep the one N-US/J-US/M-US card whose full name is in the title
        (a one-letter typo in a long name word is OK: "Kiba Inuzuki us010")."""
        tw = set(words(GAME_PHRASES.sub(" ", t)))
        hits = []
        for m in re.finditer(r"(?<![A-Z0-9])US\s?-?\s?(\d{2,3})(?![0-9])", t):
            n = int(m.group(1))
            for pre in ("N", "J", "M"):
                for c in self.by_num.get(_key(f"{pre}-US-{n:03d}"), []):
                    if name_in(words(c["name"]), tw):
                        hits.append(c)
        hits = reprint_pick(hits, t)
        if len({c["id"] for c in hits}) != 1:
            return None
        card = hits[0]
        printing = ""
        for w, p in FOIL_WORDS:
            if w in t and p in (card.get("printings") or []):
                printing = p
        if not printing and len(card.get("printings") or []) == 1:
            printing = card["printings"][0]
        edition = "1st Edition" if re.search(r"1ST\s?(ED|EDITION)?\b", t) else "Unlimited" if "UNLIMITED" in t else ""
        if edition and edition not in (card.get("editions") or []):
            edition = ""
        return card, 0.8, f"number {card['number']} (written without its letter), full name", printing, edition

    def _by_digits(self, t):
        """Name-confirmed fallback (Dec 13): one card whose number's digits are a number in the title and whose
        full name is in the title (one typo allowed in long words). Reprints are told apart by set or foil."""
        if OTHER_GAME.search(t):
            return None
        tw = set(words(GAME_PHRASES.sub(" ", t)))
        hits = {}
        for m in DIGIT_TOKEN.finditer(t):
            n = int(m.group(1))
            if 1990 <= n <= 2030:     # a year
                continue
            for c in self.by_digits.get(n, []):
                if name_in(words(c["name"]), tw):
                    hits[c["id"]] = c
        cards = list(hits.values())
        if REPRINT_WORDS.search(t) or any(c.get("set_id") == "27" for c in cards):   # only when the title says so; "#019 ... Naruto Uzumaki" alone stays unclear, as before
            cards = reprint_pick(cards, t)
        if len(cards) > 1:            # same card in several sets: the set named in the title, else the foil named
            def set_hit(c):
                return set_named(self.sets.get(c["set_id"], {}), t, tw)
            cards = [c for c in cards if set_hit(c)] or cards
        cards = promo_twin_pick(cards, t, self.sets)
        if len(cards) > 1:
            foils = {p for w, p in FOIL_WORDS if w in t}
            cards = [c for c in cards if foils & set(c.get("printings") or [])] if foils else cards
        if len({c["id"] for c in cards}) != 1:
            return None
        card = cards[0]
        printing = ""
        for w, p in FOIL_WORDS:
            if w in t and p in (card.get("printings") or []):
                printing = p
        if not printing and len(card.get("printings") or []) == 1:
            printing = card["printings"][0]
        edition = "1st Edition" if re.search(r"1ST\s?(ED|EDITION)?\b", t) else "Unlimited" if "UNLIMITED" in t else ""
        if edition and edition not in (card.get("editions") or []):
            edition = ""
        return card, 0.75, f"number {card['number']} (written another way), full name", printing, edition

    def _bare(self, t):
        """Bare 2-4 digit numbers: keep the card whose number and full name are both in the title."""
        tw = set(words(GAME_PHRASES.sub(" ", t)))
        hits = []
        for m in re.finditer(r"(?<![\w.$/#-])(\d{2,4})(?![\w.%/-])", t):
            n = int(m.group(1))
            if 1990 <= n <= 2030 or n < 10:
                continue
            for pre in ("N", "J", "M"):
                for c in self.by_num.get(_key(f"{pre}-{n:03d}"), []):
                    nw = words(c["name"])
                    if nw and all(w in tw for w in nw):
                        hits.append(c)
        hits = promo_twin_pick(reprint_pick(list({c["id"]: c for c in hits}.values()), t), t, self.sets)
        ids = {c["id"] for c in hits}
        if len(ids) != 1:             # nothing, or ambiguous (reprint in several sets / several cards)
            return None
        card = hits[0]
        printing = ""
        for w, p in FOIL_WORDS:
            if w in t and p in (card.get("printings") or []):
                printing = p
        edition = "1st Edition" if re.search(r"1ST\s?(ED|EDITION)?\b", t) else "Unlimited" if "UNLIMITED" in t else ""
        if edition and edition not in (card.get("editions") or []):
            edition = ""
        return card, 0.75, f"bare number {card['number']}, full name", printing, edition
