"""One picture per team member for the closing cards: python scripts/make_face_sheets.py <face-stretch-studio folder>

The owner's "Face Stretch Studio" keeps seven 1280 px PNGs per person (six expressions and a mask of the skin that may
blush), 20 MB in all. Every face sits in the same place on its picture, so the empty border is cut off and the seven are
laid side by side in one WebP per person, which src/lib/faceStretch.js reads by cell:
    neutral surprised fear pain
    happy   blink     skin -
The box that was kept is printed: it is BOX in faceStretch.js. The faces themselves are not changed.
"""
import os, sys
from PIL import Image

src = os.path.join(sys.argv[1], 'assets'); out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', 'people')
CELLS = ['neutral', 'surprised', 'fear', 'pain', 'happy', 'blink', 'skin_mask']
CW, CH = 448, 560            # one cell
people = ['p1', 'p2', 'p3', 'p4']
pics = {p: [Image.open(os.path.join(src, p, c + '.png')) for c in CELLS] for p in people}
boxes = [im.convert('RGBA').getchannel('A').point(lambda a: 255 if a > 3 else 0).getbbox() for p in people for im in pics[p][:6]]
x0, y0, x1, y1 = min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes)
cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
h = max(y1 - y0, (x1 - x0) * CH / CW) + 28; w = h * CW / CH      # a little air, so the soft edge is never cut
box = [round(v) for v in (cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)]
print('kept', box, 'of 1280 -> BOX', [round(v / 1280, 5) for v in (box[0], box[1], box[2] - box[0], box[3] - box[1])])
for p in people:
    sheet = Image.new('RGBA', (CW * 4, CH * 2))
    for i, im in enumerate(pics[p]):
        # premultiplied while shrinking, so no colour from outside the outline bleeds into the edge
        cell = im.convert('RGBA').crop(box).convert('RGBa').resize((CW, CH), Image.LANCZOS).convert('RGBA')
        if i == 6: cell = im.convert('L').crop(box).resize((CW, CH), Image.LANCZOS).convert('RGBA')
        sheet.paste(cell, (i % 4 * CW, i // 4 * CH))
    f = os.path.join(out, p + '.webp'); sheet.save(f, quality=84, alpha_quality=92, method=6)
    print(f, f'{os.path.getsize(f) / 1000:.0f} KB')
