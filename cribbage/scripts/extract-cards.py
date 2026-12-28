"""Prepare Chris Aguilar's Vectorized Playing Cards 1.3 (LGPL-3.0, shipped in the cardsJS
package) for the table.

Usage: npm run cards  (python3 scripts/extract-cards.py node_modules/cardsJS/cards public/cards)
Writes KH.svg, TD.svg, ... (two-colour), 4c/KD.svg ... (clubs green, diamonds blue) and back.svg.
Each file gets a viewBox so it scales, loses its white card shape (the page draws the paper),
its crop marks and the editor's metadata.
"""
import re
import shutil
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

SVG = 'http://www.w3.org/2000/svg'
ET.register_namespace('', SVG)
ET.register_namespace('xlink', 'http://www.w3.org/1999/xlink')
KEEP_NS = (SVG, 'http://www.w3.org/1999/xlink')
RED, BLACK = '#d40000', '#000000'
BLUE, GREEN = '#1c5fd4', '#13853e'

src, out = Path(sys.argv[1]), Path(sys.argv[2])
(out / '4c').mkdir(parents=True, exist_ok=True)


def ns(tag):
    return tag[1:].split('}')[0] if tag.startswith('{') else SVG


def clean(path):
    root = ET.parse(path).getroot()
    w, h = (float(re.sub(r'[a-z]+$', '', root.get(k))) for k in ('width', 'height'))
    root.set('viewBox', f'0 0 {w:g} {h:g}')
    root.set('preserveAspectRatio', 'none')
    for parent in list(root.iter()):
        for el in list(parent):
            # editor metadata, crop marks
            if ns(el.tag) not in KEEP_NS or el.tag.endswith('metadata') or el.get('id') == 'CropMarks':
                parent.remove(el)
    for el in root.iter():
        for k in list(el.attrib):
            if ns(k) not in KEEP_NS:
                del el.attrib[k]
        # the card's own white rounded shape (it fills the whole card)
        if el.tag.endswith('rect') and float(el.get('width', 0)) > w * 0.95 and 'fill:#ffffff' in el.get('style', ''):
            el.set('style', 'fill:none;stroke:none')
    return ET.tostring(root, encoding='unicode')


def four_colour(svg, suit):
    # Number cards and aces: every suit-coloured shape changes. Court cards: the suit colour
    # is also in the clothing, which four-colour decks recolour as well.
    if suit == 'D':
        return svg.replace(RED, BLUE)
    if suit == 'C':
        return svg.replace(f'fill:{BLACK}', f'fill:{GREEN}')
    return svg


NOTE = '<!-- Vectorized Playing Cards 1.3, (c) 2011 Chris Aguilar, LGPL-3.0. Modified: see README.md -->\n'
for suit in 'SHDC':
    for rank in ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']:
        svg = clean(src / f'{rank}{suit}.svg')
        name = f"{'T' if rank == '10' else rank}{suit}.svg"
        (out / name).write_text(NOTE + svg)
        if suit in 'CD':
            (out / '4c' / name).write_text(NOTE + four_colour(svg, suit))
(out / 'back.svg').write_text(NOTE + clean(src / 'Red_Back.svg'))
for f in ('COPYING.LESSER.txt', 'COPYING.txt'):
    shutil.copy(src / f, out / f)
print('cards written to', out)
