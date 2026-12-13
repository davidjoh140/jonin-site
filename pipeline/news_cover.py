"""News cover images (1200x630, also the social share image): Jonin logo, kicker, headline, subline and one to
three card photos on the dark theme, matching public/img/news/project-rasengan.jpg.

    python pipeline/news_cover.py            # (re)builds every cover in COVERS
    python pipeline/news_cover.py <slug>     # just one

Writes public/img/news/<slug>.jpg. Card photos must already be in the repo (public/img/...); PSA cert numbers and
barcodes are blurred via the 'blur' boxes (pixel boxes in the source photo)."""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
PUB = HERE.parent / 'public'
OUT = PUB / 'img' / 'news'
W, H = 1200, 630
BG, INK, MUTE, ACC = (22, 18, 15), (249, 243, 229), (189, 178, 162), (224, 96, 63)

# slug -> cover. cards: (photo under public/, crop box or None, blur boxes in the photo)
COVERS = {
    'naruto-card-market-report-week-of-nov-30-2026': {
        'kicker': 'MARKET REPORT', 'headline': 'Naruto card sales,\nNov 30 – Dec 6',
        'sub': '464 sales, $87,291 total.\nTop sale: Itachi PR058 at $3,550',
        'cards': [('img/sales/itachi-uchiha-pr058-psa-10-138.jpg', None, [(85, 160, 220, 195), (375, 160, 510, 197)])]},
    'naruto-ccg-175000-pain-itachi-lot': {
        'kicker': 'BIG SALE', 'headline': '$175,000 for\nnine Pain & Itachi',
        'sub': 'Led by a signed Alt Art /20\nPSA 8 at $95,000',
        'cards': [('img/sales/pain-itachi-n-1096-alt-psa-8-signed.jpg', None, [])]},
    'naruto-card-game-premier-demo-events': {
        'kicker': 'EVENTS', 'headline': 'Premier Demo\nEvents',
        'sub': 'Feb 5 – Mar 5, 2027 at Bandai\nTCG+ stores. How to sign up',
        'cards': [('img/guide/naruto-n-085-sample.webp', None, [])]},
    'naruto-card-game-2027': {
        'kicker': 'NEW GAME', 'headline': 'Naruto Card\nGame (2027)',
        'sub': 'Release date, rules, starter\ndecks and what we know',
        'cards': [('img/guide/wavy-foil-n-263-sasuke-itachi.webp', None, []),
                  ('img/sales/gaara-of-the-desert-n-058-raw-311.jpg', (189, 18, 795, 846), []),
                  ('img/guide/prism-foil-n-325-naruto.webp', None, [])]},
}


def font(name, size, variation=None):
    f = ImageFont.truetype(str(HERE / 'fonts' / name), size)
    if variation:
        try:
            f.set_variation_by_name(variation)
        except Exception:
            pass
    return f


def rounded(im, r):
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, im.width - 1, im.height - 1), r, fill=255)
    im = im.convert('RGBA')
    im.putalpha(m)
    return im


def card_photo(path, crop, blur, h):
    im = Image.open(PUB / path).convert('RGB')
    for box in blur:
        im.paste(im.crop(box).filter(ImageFilter.GaussianBlur(9)), box[:2])
    if crop:
        im = im.crop(crop)
    im = im.resize((round(im.width * h / im.height), h), Image.LANCZOS)
    return rounded(im, max(10, h // 40))


def place(base, card, cx, cy, angle):
    rot = card.rotate(angle, resample=Image.BICUBIC, expand=True)
    sh = Image.new('RGBA', (rot.width + 80, rot.height + 80), (0, 0, 0, 0))
    sh.paste((0, 0, 0, 170), (40, 52), rot.split()[3])
    sh = sh.filter(ImageFilter.GaussianBlur(18))
    base.alpha_composite(sh, (cx - sh.width // 2, cy - sh.height // 2 + 10))
    base.alpha_composite(rot, (cx - rot.width // 2, cy - rot.height // 2))


def build(slug, c):
    base = Image.new('RGBA', (W, H), BG + (255,))
    glow = Image.new('L', (W, H), 0)
    ImageDraw.Draw(glow).ellipse((620, 40, 1240, 620), fill=120)
    glow = glow.filter(ImageFilter.GaussianBlur(110))
    base.alpha_composite(Image.composite(Image.new('RGBA', (W, H), (150, 58, 30, 255)), Image.new('RGBA', (W, H), (0, 0, 0, 0)), glow))

    cards = c['cards']
    if len(cards) == 1:
        place(base, card_photo(*cards[0], 520), 930, 318, -4)
    else:
        spots = [(800, 340, 10), (1040, 340, -10), (920, 318, 0)] if len(cards) == 3 else [(860, 320, 6), (1010, 320, -6)]
        for (cx, cy, a), cd in zip(spots, cards):
            place(base, card_photo(*cd, 400), cx, cy, a)

    d = ImageDraw.Draw(base)
    logo = Image.open(PUB / 'logo-mark.png').convert('RGBA')
    logo = logo.resize((round(logo.width * 50 / logo.height), 50), Image.LANCZOS)
    base.alpha_composite(logo, (64, 58))
    d.text((64 + logo.width + 14, 83), 'JONIN', font=font('Baloo2.ttf', 40, 'ExtraBold'), fill=INK, anchor='lm')
    d.text((64, 194), c['kicker'], font=font('Inter.ttf', 24, 'Bold'), fill=ACC, anchor='lm')
    hf = font('Baloo2.ttf', 64, 'ExtraBold')
    d.multiline_text((64, 222), c['headline'], font=hf, fill=INK, spacing=0)
    hb = d.multiline_textbbox((64, 222), c['headline'], font=hf, spacing=0)
    d.multiline_text((64, hb[3] + 26), c['sub'], font=font('Inter.ttf', 24, 'Regular'), fill=MUTE, spacing=10)
    d.text((64, 575), 'jonin.cards', font=font('Inter.ttf', 22, 'Regular'), fill=MUTE, anchor='lm')
    OUT.mkdir(parents=True, exist_ok=True)
    out = OUT / f'{slug}.jpg'
    base.convert('RGB').save(out, quality=86)
    return out


if __name__ == '__main__':
    for s in (sys.argv[1:] or COVERS):
        print(build(s, COVERS[s]))
