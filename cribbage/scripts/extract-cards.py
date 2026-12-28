"""Split the SVG-cards sprite (LGPL-2.1, David Bellot / Huub de Beer) into one SVG per card.

Usage: npm run cards  (python3 scripts/extract-cards.py node_modules/svg-cards/svg-cards.svg public/cards)
Writes KH.svg, TD.svg, ... (two-colour) and 4c/KD.svg ... (clubs green, diamonds blue)
plus back.svg. Each file holds only the shapes its card uses.
"""
import copy
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

SVG = 'http://www.w3.org/2000/svg'
XL = 'http://www.w3.org/1999/xlink'
ET.register_namespace('', SVG)
ET.register_namespace('xlink', XL)
W, H = 169.075, 244.640

src, out = Path(sys.argv[1]), Path(sys.argv[2])
root = ET.parse(src).getroot()
by_id = {el.get('id'): el for el in root.iter() if el.get('id')}
REF = re.compile(r'url\(#([^)]+)\)')


def refs(el):
    found = set()
    for e in el.iter():
        h = e.get(f'{{{XL}}}href') or e.get('href')
        if h and h.startswith('#'):
            found.add(h[1:])
        for v in e.attrib.values():
            found.update(REF.findall(v))
    return found


def closure(start):
    seen, todo = set(), [start]
    while todo:
        i = todo.pop()
        if i in seen or i not in by_id:
            continue
        seen.add(i)
        todo.extend(refs(by_id[i]))
    return seen


RANKS = {'1': 'A', 'jack': 'J', 'queen': 'Q', 'king': 'K', '10': 'T'}
SUITS = {'club': 'C', 'diamond': 'D', 'heart': 'H', 'spade': 'S'}
RED, BLUE, GREEN = '#e6180a', '#1c5fd4', '#138a46'


INDEX_IDS = {f'n_{i}' for i in range(1, 11)} | {'ace', 'king', 'queen', 'jack'}


def green_clubs(card, defs):
    # Clubs are drawn in inherited black: colour the club shape and the corner indices.
    for el in defs:
        if el.get('id') == 'club':
            el.set('style', f'fill:{GREEN}')
    for u in card.iter(f'{{{SVG}}}use'):
        if (u.get(f'{{{XL}}}href') or '')[1:] in INDEX_IDS:
            u.set('style', f'fill:{GREEN}')


def bare_base(defs):
    # The card's paper, edge and shadow come from CSS, so the printed outline goes.
    for el in defs:
        if el.get('id') == 'base':
            for p in el.iter(f'{{{SVG}}}path'):
                p.set('style', 'fill:none;stroke:none')


def write(card_id, path, recolor=None, fix=None, fill=None):
    ids = closure(card_id)
    svg = ET.Element(f'{{{SVG}}}svg', {'viewBox': f'0 0 {W} {H}', 'width': str(W), 'height': str(H)})
    svg.append(ET.Comment(' SVG-cards 4.0.2, (C) 2005 David Bellot, (C) 2016-2017 Huub de Beer. LGPL-2.1: see LICENSE in this folder. '))
    defs = ET.SubElement(svg, f'{{{SVG}}}defs')
    for i in sorted(ids - {card_id}):
        defs.append(copy.deepcopy(by_id[i]))
    card = copy.deepcopy(by_id[card_id])
    if fill:
        card.set('style', f'fill:{fill}')
    bare_base(defs)
    if fix:
        fix(card, defs)
    svg.append(card)
    text = ET.tostring(svg, encoding='unicode')
    if recolor:
        text = recolor(text)
    path.write_text(text)
    return len(text)


out.mkdir(parents=True, exist_ok=True)
(out / '4c').mkdir(exist_ok=True)
total = 0
for sname, s in SUITS.items():
    for rname in ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'jack', 'queen', 'king']:
        cid = f'{sname}_{rname}'
        code = RANKS.get(rname, rname) + s
        total += write(cid, out / f'{code}.svg')
        if s == 'D':
            write(cid, out / '4c' / f'{code}.svg', recolor=lambda t: t.replace(RED, BLUE).replace(RED.upper(), BLUE))
        elif s == 'C':
            write(cid, out / '4c' / f'{code}.svg', fix=green_clubs)
# Only clubs and diamonds change in the four-colour deck; the app falls back to the two-colour file.
write('back', out / 'back.svg', fill='#9b1b24')
print('cards written, two-colour total bytes:', total)
