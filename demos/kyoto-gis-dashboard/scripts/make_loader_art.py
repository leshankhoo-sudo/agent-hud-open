"""Pictures for the loading animation (public/loader/art.js), drawn from the agreed storyboard (design/loading-story).

    python scripts/make_loader_art.py [folder]    writes public/loader/art.js (and the PNG files into the folder, to look at)

world     the whole journey, 1160 x 66 pixels in colour with the same journey as a pencil sketch on squared paper
          below it: Ine, Amanohashidate, Miyama, Kyoto City, the tunnel; the seams between places are dithered
spring    the place behind the tunnel, 232 x 66
sprites   the train (day and night, with and without the girl), the girl, the animals, her map, a speech bubble
at        where each sprite is and how far its corner lies from the point it is placed by

They travel inside one small script (PNG as base64) because the animation has to start before anything else has arrived.
Every picture is drawn on the storyboard's grid, one square per pixel; public/loader/worker.js only moves them.
"""
import base64
import io
import json
import os
import random
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'design', 'loading-story'))
from pxlib import P, W, H, C, RED, girl, fox, tanuki, cat, bird, train, track, speech, hx   # noqa: E402
import pxscenes   # noqa: E402

OUT = os.path.join(HERE, '..', 'public', 'loader')
KEY = (255, 0, 255)          # a colour no picture uses: everything left in it becomes transparent


def lum(c): return c[0] * .3 + c[1] * .59 + c[2] * .11


def paper(im):               # the same picture as a pencil sketch on squared paper
    w, h = im.size; out = Image.new('RGB', (w, h), hx('#f3ead6')); q = out.load(); f = im.load()
    for y in range(h):
        for x in range(w):
            if x % C == 0 or y % C == 0: q[x, y] = hx('#e4d6b8')
            if x and y and (abs(lum(f[x, y]) - lum(f[x - 1, y])) > 52 or abs(lum(f[x, y]) - lum(f[x, y - 1])) > 52) and (x + y * 3) % 5: q[x, y] = hx('#cbb994')
    return out


def without_edge_pines(im):                   # the two big pines at the rim of Amanohashidate would be cut in half by the seams
    src = im.load(); out = im.copy(); q = out.load(); green = {hx('#2a6049'), hx('#5a9a70'), hx('#1c4636'), hx('#6b4a38')}
    for x in list(range(0, 28)) + list(range(204, W)):
        for y in range(36, H):
            if src[x, y] in green:
                m = 40 + (x % 13) if x < 28 else 170 + (x % 12); q[x, y] = src[m, y]
    return out


def world():
    places = [pxscenes.ine(), pxscenes.amano(), pxscenes.miyama(), pxscenes.kyoto(), pxscenes.tunnel()]
    fresh = pxscenes.amano().im; places[1].im = without_edge_pines(fresh)
    n = len(places); full = Image.new('RGB', (W * n, H))
    for k, p in enumerate(places): full.paste(p.im, (k * W, 0))
    px = full.load(); src = [p.im.load() for p in places]; half = 11
    from pxlib import B4
    for k in range(1, n):                     # one place turns into the next through an ordered pattern of squares
        s = k * W
        for x in range(s - half, s + half):
            share = (x - s + half + .5) / (2 * half)
            for y in range(H):
                left = src[k - 1][min(W - 1, W - 1 - max(0, x - s)), y] if x >= s else px[x, y]
                right = src[k][0 if x < s else x - s, y] if x >= s else src[k][min(W - 1, s - 1 - x), y]
                px[x, y] = right if B4[y % 4][x % 4] / 16 < share else left
    pap = Image.new('RGB', full.size)          # sketched place by place: the dithered seams would leave a scribble on the paper
    for k, p in enumerate(places): pap.paste(paper(p.im), (k * W, 0))
    rails = [(), (), ('#8a7a68', '#6d5a4a', '#dfe7ee'), ('#a58a70', '#2a2440', '#5a5068'), ('#8f8a94', '#1c2030', '#4b5468')]
    for k, c in enumerate(rails):              # the rails are there from the start, each in its place's colours
        r = P(); track(r, 52, *c); pap.paste(r.im.crop((0, 52, W, 56)), (k * W, 52))
    out = Image.new('RGB', (full.width, H * 2)); out.paste(full, (0, 0)); out.paste(pap, (0, H)); return out


def sprite(fn, x=60, y=52, fix=None):         # draw on the key colour, crop, make the key transparent
    p = P(); p.r(0, 0, W - 1, H - 1, '#ff00ff'); fn(p, x, y)
    if fix: fix(p, x, y)
    px = p.im.load(); xs = [i for i in range(W) for j in range(H) if px[i, j] != KEY]; ys = [j for i in range(W) for j in range(H) if px[i, j] != KEY]
    x0, x1, y0, y1 = min(xs), max(xs) + 1, min(ys), max(ys) + 1
    out = Image.new('RGBA', (x1 - x0, y1 - y0)); q = out.load()
    for i in range(x0, x1):
        for j in range(y0, y1):
            if px[i, j] != KEY: q[i - x0, j - y0] = px[i, j] + (255,)
    return out, (x0 - x, y0 - y)


def legs(dx, dy, w, rows):                    # the second step of a walk: other legs in place of the first ones
    def fix(p, x, y):
        p.r(x + dx, y + dy, x + dx + w - 1, y + dy + len(rows) - 1, '#ff00ff')
        for j, (row, c) in enumerate(rows):
            for i, ch in enumerate(row):
                if ch != ' ': p.p(x + dx + i, y + dy + j, c)
    return fix


def her_map(p, x, y):                         # her map enlarged: a strip for each place; the last square is still empty
    p.r(x - 1, y - 1, x + 37, y + 25, '#5b4634'); p.r(x, y, x + 36, y + 24, '#fff6de')
    for j, f in enumerate((pxscenes.ine, pxscenes.amano, pxscenes.miyama, pxscenes.kyoto)):
        q = f().im.crop((20, 8, 200, 50)).resize((36, 6), Image.BOX)
        for g in range(6):
            if j == 3 and g == 5: p.r(x + g * 6 + 1, y + j * 6 + 1, x + g * 6 + 5, y + j * 6 + 5, '#ece0c4')
            else: p.im.paste(q.crop((g * 6, 0, g * 6 + 5, 5)), (x + g * 6 + 1, y + j * 6 + 1))
    p.px = p.im.load()


def station(p, x, y):                         # the little station where the journey starts; x, y is its top left corner
    r = lambda a, b, c, d, k: p.r(x + a, y + b, x + c, y + d, k)
    r(0, 46, 96, 51, '#d8cbb0'); r(0, 46, 96, 46, '#fffaf0'); r(0, 48, 96, 48, '#e0b13f')
    r(6, 22, 44, 24, '#7a4a38'); r(4, 24, 46, 25, '#5c3528'); r(9, 26, 10, 45, '#6b4a38'); r(40, 26, 41, 45, '#6b4a38')
    r(14, 28, 34, 34, '#fff6de'); r(14, 28, 34, 28, '#c8a878'); r(17, 31, 31, 31, '#4b3a2c')
    r(14, 41, 34, 42, '#a4774a'); r(16, 43, 16, 45, '#6b4a38'); r(32, 43, 32, 45, '#6b4a38')
    r(50, 26, 50, 45, '#4a413a'); p.d.ellipse((x + 46, y + 20, x + 54, y + 28), fill=hx('#fffaf0'), outline=hx('#4a413a'))
    p.line((x + 50, y + 24, x + 50, y + 21), '#2a211d'); p.line((x + 50, y + 24, x + 52, y + 25), '#2a211d')
    r(18, 35, 24, 40, '#8a4a34'); r(20, 34, 22, 34, '#5c3528')


def main():
    os.makedirs(OUT, exist_ok=True)
    sprites = {
        'train_day': sprite(lambda p, x, y: train(p, x, y, False, 0, False)),
        'train_day_girl': sprite(lambda p, x, y: train(p, x, y, False, 0, True)),
        'train_night': sprite(lambda p, x, y: train(p, x, y, True, 0, False)),
        'train_night_girl': sprite(lambda p, x, y: train(p, x, y, True, 0, True)),
        'girl': sprite(girl, 60, 30), 'girl2': sprite(girl, 60, 30, legs(2, 10, 5, [('  s s ', '#f6cfae'), ('  b b ', '#6b3a2a')])),
        'fox': sprite(lambda p, x, y: fox(p, x, y, True), 60, 40),
        'fox2': sprite(lambda p, x, y: fox(p, x, y, True), 60, 40, legs(0, 7, 11, [('   kk  kk  ', '#5a3322')])),
        'fox_l': sprite(lambda p, x, y: fox(p, x, y, False), 60, 40),
        'tanuki': sprite(lambda p, x, y: tanuki(p, x, y, True), 60, 40),
        'tanuki2': sprite(lambda p, x, y: tanuki(p, x, y, True), 60, 40, legs(0, 8, 7, [('  k k  ', '#33261f')])),
        'cat': sprite(lambda p, x, y: cat(p, x, y, True), 60, 40),
        'cat2': sprite(lambda p, x, y: cat(p, x, y, True), 60, 40, legs(0, 6, 9, [('  a a a ', '#f3efe6')])),
        'cat_l': sprite(lambda p, x, y: cat(p, x, y, False), 60, 40),
        'bird': sprite(lambda p, x, y: bird(p, x, y, False), 60, 30),
        'bird2': sprite(lambda p, x, y: p.art(x, y, ['.......', 'w.....w', 'wwwwwww', '...wwy.'], {'w': '#ffffff', 'y': '#e0a13a'}), 60, 30),
        'speech': sprite(speech, 60, 30), 'map': sprite(her_map, 60, 20), 'station': sprite(station, 40, 0),
    }
    x = y = row = 0; placed = []; width = 256
    for name, (im, off) in sprites.items():
        if x + im.width > width: x = 0; y += row + 1; row = 0
        placed.append((name, im, off, x, y)); x += im.width + 1; row = max(row, im.height)
    sheet = Image.new('RGBA', (width, y + row)); meta = {}
    for name, im, off, a, b in placed: sheet.paste(im, (a, b)); meta[name] = [a, b, im.width, im.height, off[0], off[1]]
    out = {}
    for name, im in (('world', world()), ('spring', pxscenes.spring().im), ('sprites', sheet)):
        colours = im.getcolors(65536)
        if colours and len(colours) <= 256 and im.mode == 'RGB': im = im.quantize(len(colours), dither=Image.Dither.NONE)
        f = io.BytesIO(); im.save(f, 'PNG', optimize=True); out[name] = base64.b64encode(f.getvalue()).decode()
        if len(sys.argv) > 1: im.save(os.path.join(sys.argv[1], name + '.png'))
        print(name, im.size, im.mode, len(colours or []), 'colours', len(f.getvalue()), 'bytes')
    if len(sys.argv) > 1: json.dump(meta, open(os.path.join(sys.argv[1], 'sprites.json'), 'w'), separators=(',', ':'))
    out['at'] = meta; path = os.path.join(OUT, 'art.js')
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write('/* Made by scripts/make_loader_art.py: the pictures of the loading animation (PNG as base64). */\nself.KyotoLoaderArt = ' + json.dumps(out, separators=(',', ':')) + ';\n')
    print('art.js', os.path.getsize(path), 'bytes,', len(meta), 'sprites')


if __name__ == '__main__':
    main()
