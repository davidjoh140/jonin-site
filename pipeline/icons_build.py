"""Redraw the card-detail filter icons (turn cost, hand cost, villages) as clean vectors.

Writes SVG sources to pipeline/icons_src/ and 128px transparent PNGs to public/icons/
(same filenames as before, so nothing else needs to change). Needs rsvg-convert.

    python3 pipeline/icons_build.py
"""
import math
import os
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'icons_src')
OUT = os.path.join(HERE, '..', 'public', 'icons')
PX = 128

TC_VALUES = range(0, 10)   # turn cost 0-9 (data has up to 9)
HC_VALUES = range(0, 4)    # hand cost 0-3

INK = '#2a1a06'            # outline used everywhere
NUM = ("font-family:'Inter','DejaVu Sans',sans-serif;font-weight:900;"
       "paint-order:stroke;stroke-linejoin:round")


def svg(body, defs=''):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">'
            f'<defs>{defs}</defs>{body}</svg>')


def number(v, x, y, size, stroke):
    return (f'<text x="{x}" y="{y}" text-anchor="middle" dominant-baseline="central" font-size="{size}" '
            f'fill="#fff" stroke="{stroke}" stroke-width="3.2" style="{NUM}">{v}</text>')


# ---- Turn cost: teal four-point shuriken, faceted, number on top ----
def shuriken(v):
    cx, cy, ro, ri, rot = 32, 32, 31, 14, -12
    pt = lambda r, a: (cx + r * math.cos(math.radians(a + rot)), cy + r * math.sin(math.radians(a + rot)))
    outline, facets = [], []
    for i in range(4):
        a = i * 90 - 90
        o, l, r = pt(ro, a), pt(ri, a - 45), pt(ri, a + 45)
        outline += [l, o]
        facets.append(f'<path d="M{cx},{cy} L{o[0]:.2f},{o[1]:.2f} L{r[0]:.2f},{r[1]:.2f}Z" fill="url(#tl)"/>')
        facets.append(f'<path d="M{cx},{cy} L{l[0]:.2f},{l[1]:.2f} L{o[0]:.2f},{o[1]:.2f}Z" fill="url(#td)"/>')
    d = 'M' + ' L'.join(f'{x:.2f},{y:.2f}' for x, y in outline) + 'Z'
    defs = ('<linearGradient id="tl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c9fbf3"/>'
            '<stop offset="1" stop-color="#4fc7bb"/></linearGradient>'
            '<linearGradient id="td" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3fb0a5"/>'
            '<stop offset="1" stop-color="#11665f"/></linearGradient>')
    body = (f'<path d="{d}" fill="#0b4b46" stroke="#0b3f3b" stroke-width="3" stroke-linejoin="round"/>'
            + ''.join(facets)
            + f'<path d="{d}" fill="none" stroke="#e9fffb" stroke-opacity=".35" stroke-width=".8" stroke-linejoin="round"/>'
            + f'<circle cx="{cx}" cy="{cy}" r="12.5" fill="#0e5a54" fill-opacity=".6"/>'
            + number(v, cx, cy + 1, 27, '#073a36'))
    return svg(body, defs)


# ---- Hand cost: fanned stack of three red cards, number on the front card ----
def cards(v):
    defs = ('<linearGradient id="hc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ef7a52"/>'
            '<stop offset=".55" stop-color="#c2401f"/><stop offset="1" stop-color="#8a2410"/></linearGradient>'
            '<linearGradient id="hb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b8462a"/>'
            '<stop offset="1" stop-color="#6e1c0c"/></linearGradient>')
    card = lambda fill, rot, dx: (
        f'<g transform="translate({dx} 0) rotate({rot} 30 52)">'
        f'<rect x="5" y="5" width="36" height="52" rx="4.5" fill="{fill}" stroke="#3d0f06" stroke-width="2.6"/>'
        f'<rect x="9" y="9" width="28" height="44" rx="2.5" fill="none" stroke="#ffd9c4" stroke-opacity=".45" stroke-width="1.1"/></g>')
    body = (card('url(#hb)', 14, 14) + card('url(#hb)', 7, 7) + card('url(#hc)', 0, 0)
            + number(v, 23, 32, 32, "#4a1206"))
    return svg(body, defs)


# ---- Villages: gold metal symbols (drawn as an ink outline + gold stroke/fill) ----
GOLD = ('<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="6" x2="0" y2="58">'
        '<stop offset="0" stop-color="#fff1b0"/><stop offset=".45" stop-color="#e0b24a"/>'
        '<stop offset="1" stop-color="#8f6518"/></linearGradient>')


def strokes(d, w=6.5, cap='round'):
    """A line symbol: thick ink stroke under a gold stroke."""
    return (f'<path d="{d}" fill="none" stroke="{INK}" stroke-width="{w + 3.6}" stroke-linecap="{cap}" stroke-linejoin="round"/>'
            f'<path d="{d}" fill="none" stroke="url(#g)" stroke-width="{w}" stroke-linecap="{cap}" stroke-linejoin="round"/>')


def filled(d, rule='nonzero'):
    return (f'<path d="{d}" fill="url(#g)" fill-rule="{rule}" stroke="{INK}" stroke-width="2.6" stroke-linejoin="round"/>')


def spiral(cx, cy, r0, r1, turns, a_end):
    pts, n = [], 80
    for i in range(n + 1):
        t = i / n
        a = math.radians(a_end - 360 * turns * (1 - t))
        r = r0 + (r1 - r0) * t
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return 'M' + ' L'.join(f'{x:.2f},{y:.2f}' for x, y in pts)


def leaf_path():
    # Konoha: spiral opening into a pointed leaf tip at the upper right
    s = spiral(28, 36, 1.5, 17, 1.75, -60)
    return s + ' L56,8 L44.5,44.5'


VILLAGES = {
    'leaf': lambda: strokes(leaf_path(), 5.6),
    'rogue': lambda: strokes(leaf_path(), 5.6) + strokes('M4,33 L60,33', 4.6),
    'rain': lambda: ''.join(filled(f'M{x},10 h8 v44 h-8Z') for x in (9, 21.5, 34, 46.5)),
    'mist': lambda: ''.join(strokes(f'M{x},{y} c1,-6 7,-6 9,-11 c2,-5 7,-6 9,-11', 5)
                            for x, y in ((6, 32), (20, 32), (26, 56), (40, 56))),
    'sound': lambda: filled('M30,12 L33.5,11 L33.5,44 C33.5,52 25,57 18,55 C11,53 12,45 19,43 C23.5,41.8 27,42.5 30,44Z')
                     + strokes('M33.5,13 C40,20 50,22 48,34', 4.6),
    'sand': lambda: strokes('M14,10 H50 M14,54 H50 M18,10 C18,24 32,26 32,32 C32,38 18,40 18,54 '
                            'M46,10 C46,24 32,26 32,32 C32,38 46,40 46,54', 4.8)
                    + strokes('M22,16 H42 M25,21 H39', 3.4),
    'rock': lambda: strokes('M8,50 L14,26 L28,10 L44,14 L56,32 L54,50Z', 5.2)
                    + strokes('M18,50 L31,26 L44,50', 4.6),
    'cloud': lambda: strokes('M10,22 H54 M10,22 C4,22 4,32 10,32 H54 C60,32 60,22 54,22', 4.6)
                     + strokes('M20,38 H44 C49,38 49,46 44,46 H20 C15,46 15,38 20,38Z', 4.2)
                     + strokes('M32,32 V38', 4),
}


def render(name, content):
    os.makedirs(SRC, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    sp = os.path.join(SRC, f'{name}.svg')
    with open(sp, 'w') as f:
        f.write(content)
    subprocess.run(['rsvg-convert', '-w', str(PX), '-h', str(PX), '-o', os.path.join(OUT, f'{name}.png'), sp], check=True)


def main():
    for v in TC_VALUES:
        render(f'tc-{v}', shuriken(v))
    for v in HC_VALUES:
        render(f'hc-{v}', cards(v))
    for k, fn in VILLAGES.items():
        render(f'vil-{k}', svg(fn(), GOLD))


if __name__ == '__main__':
    main()
