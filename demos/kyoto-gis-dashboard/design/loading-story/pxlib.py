# pixel canvas, sprites and train for the storyboard of the loading animation: everything on a 232 x 66 grid
import random, math
from PIL import Image, ImageDraw
W, H, C = 232, 66, 6


def hx(c):
    c = c.lstrip('#')
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))


B4 = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]


class P:
    def __init__(s):
        s.im = Image.new('RGB', (W, H)); s.d = ImageDraw.Draw(s.im); s.px = s.im.load()

    def r(s, x0, y0, x1, y1, c):
        x0, y0, x1, y1 = int(x0), int(y0), int(x1), int(y1)
        if x1 >= x0 and y1 >= y0: s.d.rectangle((x0, y0, x1, y1), fill=hx(c))

    def p(s, x, y, c):
        if 0 <= x < W and 0 <= y < H: s.px[int(x), int(y)] = hx(c)

    def dith(s, x, y, c, k):                    # colour c on a share k of the cells, in an ordered pattern
        if 0 <= x < W and 0 <= y < H and B4[int(y) % 4][int(x) % 4] / 16 < k: s.px[int(x), int(y)] = hx(c)

    def poly(s, pts, c): s.d.polygon([(int(a), int(b)) for a, b in pts], fill=hx(c))

    def line(s, a, c): s.d.line([int(v) for v in a], fill=hx(c))

    def sky(s, cols, y1=H):
        n = len(cols) - 1; q = [hx(c) for c in cols]
        for y in range(y1):
            v = y / (y1 - 1) * n; i = min(n - 1, int(v)); k = v - i
            for x in range(W): s.px[x, y] = q[i + 1] if B4[y % 4][x % 4] / 16 < k else q[i]

    def art(s, x, y, rows, pal, flip=False):
        for j, row in enumerate(rows):
            for i, ch in enumerate(row[::-1] if flip else row):
                if ch in pal: s.p(x + i, y + j, pal[ch])

    def hill(s, base, amp, f, ph, c, cap=None, lit=None):
        for x in range(W):
            y = int(base - amp * (.5 + .5 * math.sin(x * f + ph)) - amp * .35 * math.sin(x * f * 2.7 + ph * 2))
            s.d.line((x, y, x, H), fill=hx(c))
            if lit:
                for q in range(1, 6): s.dith(x, y + q, lit, .55 - q * .09)
            if cap:
                for q in range(0, 4 + (x * 7) % 3): s.dith(x, y + q, cap, 1 - q * .2)

    def peak(s, x, y, w, h, c, shade, cap=None):
        for j in range(h):
            half = w * j / h / 2; jag = ((j * 5) % 3) - 1
            for i in range(int(-half), int(half) + 1):
                sh = i > jag + half * .12
                s.p(x + i, y + j, shade if sh else c)
                if cap and j < h * .34 + ((i * 7) % 4): s.p(x + i, y + j, '#c3d2e4' if sh else cap)

    def cloud(s, x, y, w, c='#ffffff', sh=None):
        s.r(x + 2, y + 2, x + w - 2, y + 3, c); s.r(x + w * .25, y + 1, x + w * .7, y + 1, c); s.r(x + w * .35, y, x + w * .55, y, c); s.r(x, y + 3, x + w, y + 3, c)
        if sh: s.r(x + 2, y + 4, x + w - 3, y + 4, sh)


F = dict(zip('0123456789%', ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001010010010', '111101111101111', '111101111001111', '101001010100101']))


def num(p, x, y, t, c):
    for ch in t:
        for k, b in enumerate(F[ch]):
            if b == '1': p.p(x + k % 3, y + k // 3, c)
        x += 4


def sign(p, x, y, t, ink='#4b3a2c'):            # the progress, on a little board above the train
    w = len(t) * 4 + 4
    p.r(x, y, x + w, y + 10, '#5b4634'); p.r(x + 1, y + 1, x + w - 1, y + 9, '#fff6de'); p.r(x + 1, y + 9, x + w - 1, y + 9, '#e3d2a8')
    num(p, x + 3, y + 3, t, ink); p.r(x + w // 2 - 1, y + 11, x + w // 2 + 1, y + 11, '#5b4634'); p.p(x + w // 2, y + 12, '#5b4634')


HAIR, SKIN, RED = '#33211c', '#f6cfae', '#d8432e'


def cell(p, x, y, c='#9cc7b4'):                 # a square of the map, being carried
    p.r(x, y, x + 5, y + 5, '#6f5a45'); p.r(x + 1, y + 1, x + 4, y + 4, c); p.p(x + 1, y + 1, '#ffffff'); p.p(x + 2, y + 1, '#e6f3ec')


def cat(p, x, y, flip=False, box=False):
    p.art(x, y, ['a.o......', 'aaoo....a', 'aeae....o', 'aanaaoo.a', '.ssaaoaaa', '.aaaaaaa.', '.a.a.a.o.'],
          {'a': '#f3efe6', 'o': '#e39a4a', 'e': '#2a211d', 'n': '#ea8f8f', 's': RED}, flip)
    if box: cell(p, x + 1, y - 6)


def fox(p, x, y, flip=False, box=False):
    p.art(x, y, ['f...f......', 'ff.ff....w.', 'fffff...ff.', 'fefef..fff.', 'wfnfwffff..', '.wwwffff...', '..ffffff...', '..k.kk.k...'],
          {'f': '#e07a35', 'w': '#fbf0e0', 'e': '#2a1a14', 'n': '#3a231a', 'k': '#5a3322'}, flip)
    if box: cell(p, x + (4 if flip else 1), y - 6)


def tanuki(p, x, y, flip=False, box=False):
    p.art(x, y, ['.b...b.', '.bbbbb.', 'bkbbbkb', 'bbwnwbb', '.wwwww.', 'bwwwwwb', 'bwwwwwb', '.bbbbb.', '.k...k.'],
          {'b': '#8a6a4f', 'k': '#33261f', 'w': '#efe0c6', 'n': '#2a1c16'}, flip)
    if box: cell(p, x + 1, y - 6, '#e8b48a')


def man(p, x, y, coat='#3f5f8a', hat=None, flip=False, leg='#2c2a38'):
    p.art(x, y, [' hhh ', 'hhhhh', 'hsesh', ' sss ', 'ccccc', 'ccccc', 'scccs', ' ccc ', ' l l ', ' l l '],
          {'h': hat or HAIR, 's': SKIN, 'e': '#3a2620', 'c': coat, 'l': leg}, flip)


def kimono(p, x, y, c='#b04a6a', o='#f0c35a', um=None):
    p.art(x, y, ['  hh  ', ' hhhh ', ' hssh ', '  ss  ', ' cccc ', 'cccccc', ' oooo ', ' cccc ', ' cccc ', ' cccc ', '  ww  '],
          {'h': HAIR, 's': SKIN, 'c': c, 'o': o, 'w': '#ffffff'})
    if um:
        for j, w in enumerate((2, 5, 8)): p.r(x + 3 - w, y - 5 + j, x + 2 + w, y - 5 + j, um)
        for k in range(-7, 8, 3): p.p(x + 3 + k, y - 3, '#fff3df')
        p.r(x + 3, y - 2, x + 3, y, '#5b4634')


def girl(p, x, y):
    p.art(x, y, ['  rrrr  ', ' rrrrrr ', ' hhhhhh ', ' hsesh h', ' hsssh h', '  wwww  ', ' cMMMMMM', ' cMMMMMM', ' sMMMMMM', '  cccc  ', '  s  s  ', '  b  b  '],
          {'r': RED, 'h': HAIR, 's': SKIN, 'e': '#2a1a18', 'w': '#f2efe6', 'c': '#e2a13c', 'M': '#fbf3dd', 'b': '#6b3a2a'})
    p.p(x + 4, y + 7, '#cdb98c'); p.p(x + 6, y + 7, '#cdb98c')


def bird(p, x, y, box=True):
    p.art(x, y, ['w.....w', '.ww.ww.', '..www..', '...wwy.'], {'w': '#ffffff', 'y': '#e0a13a'})
    if box: p.p(x + 3, y + 4, '#8f8779'); cell(p, x + 1, y + 5, '#f0b9c8')


def speech(p, x, y):
    p.r(x, y, x + 6, y + 7, '#5b4634'); p.r(x + 1, y + 1, x + 5, y + 6, '#ffffff'); p.r(x + 3, y + 2, x + 3, y + 3, RED); p.p(x + 3, y + 5, RED); p.p(x + 3, y + 8, '#5b4634')


MAPC = ['#7fb3c9', '#e8b48a', '#e8eef4', '#b4584d', '#6f9e78', '#f0b9c8']


def train(p, x, y, night=False, maplit=0, aboard=True):      # two cars; y = the rail
    red, dk, cr, rf = '#c9472c', '#93301d', '#f4e8cf', '#b9b1a2'
    gl = '#ffd98c' if night else '#a9cfdd'; g2 = '#ffe9b8' if night else '#cfe6ec'
    for q, (a, w) in enumerate(((0, 35), (38, 37))):
        X = x + a
        p.r(X + 1, y - 17, X + w - 2, y - 17, rf); p.r(X, y - 16, X + w - 1, y - 16, '#8f8779')
        p.r(X + 5, y - 19, X + 13, y - 18, '#9a9284'); p.r(X + 20, y - 19, X + 26, y - 18, '#9a9284')
        p.r(X, y - 15, X + w - 1, y - 6, cr); p.r(X, y - 7, X + w - 1, y - 4, red); p.r(X, y - 4, X + w - 1, y - 4, dk)
        p.r(X, y - 15, X + w - 1, y - 15, '#fffaf0'); p.r(X, y - 8, X + w - 1, y - 8, '#e7a13b')
        for k in range(4):
            wx = X + 4 + k * 8
            if wx + 5 > X + w - 3: break
            p.r(wx, y - 14, wx + 5, y - 9, '#6b5a4c'); p.r(wx + 1, y - 13, wx + 4, y - 10, gl); p.r(wx + 1, y - 13, wx + 2, y - 13, g2)
        dx = X + w - 7 if q == 0 else X + 1; p.r(dx, y - 13, dx + 1, y - 5, '#d9cbb0')
        p.r(X + 1, y - 3, X + w - 2, y - 3, '#4a413a')
        for wx in (X + 4, X + 9, X + w - 12, X + w - 7): p.r(wx, y - 3, wx + 2, y - 1, '#2b2623'); p.p(wx + 1, y - 2, '#8c8378')
        p.r(X + 15, y - 2, X + 20, y - 2, '#5d534a')
    p.r(x + 35, y - 6, x + 37, y - 5, '#3a332d')
    n = x + 75
    p.r(n - 1, y - 14, n, y - 5, cr); p.r(n - 1, y - 7, n, y - 4, red); p.r(n - 3, y - 13, n, y - 9, '#ffe3a6' if night else '#33424e'); p.r(n, y - 6, n, y - 5, '#fff6c8'); p.r(n + 1, y - 3, n + 1, y - 2, '#4a413a')
    if night:
        for i in range(1, 30):
            for j in range(-int(i * .28) - 1, int(i * .2) + 2): p.dith(n + 1 + i, y - 6 + j, '#ffe9a8', .62 - i * .02)

    def head(wx, h, c):
        p.r(wx + 1, y - 13, wx + 3, y - 12, h); p.r(wx + 1, y - 12, wx + 3, y - 11, SKIN); p.p(wx + 1, y - 13, h); p.p(wx + 3, y - 12, '#2a1a18'); p.r(wx + 1, y - 10, wx + 4, y - 10, c)
    head(x + 4, '#d9d4cc', '#5b6b52'); head(x + 20, '#4a3226', '#e0b13f')
    p.p(x + 13, y - 12, '#e39a4a'); p.p(x + 15, y - 12, '#e39a4a'); p.r(x + 13, y - 11, x + 15, y - 10, '#e39a4a'); p.p(x + 14, y - 11, '#2a1a18')
    if not aboard: return
    gx = x + 50; head(gx, HAIR, '#e2a13c'); p.r(gx + 1, y - 14, gx + 3, y - 13, RED)
    p.r(gx + 5, y - 13, gx + 10, y - 9, '#fbf3dd'); p.r(gx + 5, y - 9, gx + 10, y - 9, '#d8c79d')
    for k in range(maplit): p.r(gx + 5 + (k % 3) * 2, y - 13 + (k // 3) * 2, gx + 6 + (k % 3) * 2, y - 12 + (k // 3) * 2, MAPC[k])


def track(p, y, a='#8a7a68', b='#5c4a3b', ball='#a79a86'):
    p.r(0, y + 1, W, y + 3, ball)
    for x in range(W):
        if (x * 13 + 7) % 5 < 2: p.p(x, y + 2, '#8f826f')
        if (x * 7) % 6 < 2: p.p(x, y + 3, '#c2b6a0')
    for x in range(0, W, 5): p.r(x, y + 1, x + 2, y + 1, b)
    p.r(0, y, W, y, a)


def pine(p, x, y, h, c='#2f6b52', l='#4d8d68', d='#1f4d3d', snow=False):
    p.r(x, y - h // 4, x, y, '#5a4030')
    for j in range(h - h // 5):
        w = int((j % 4 + 1) * .7 + j * .24); yy = y - h + j
        p.r(x - w, yy, x + w, yy, c); p.p(x - w, yy, l); p.p(x + w, yy, d)
        if snow and j % 4 < 2: p.r(x - w, yy, x + w // 2, yy, '#ffffff')


def matsu(p, x, y, s, c='#2f6b52', l='#5a9a70', d='#1f4d3d'):
    p.r(x, y - s, x, y, '#6b4a38'); p.p(x + 1, y - s // 2, '#6b4a38')
    for ox, oy, w in ((-s * .5, -s * .75, s * .62), (s * .35, -s * 1.0, s * .55), (0, -s * 1.4, s * .5)):
        cx, cy = x + ox, y + oy
        p.r(cx - w, cy, cx + w, cy + 1, c); p.r(cx - w * .6, cy - 1, cx + w * .6, cy - 1, l); p.r(cx - w * .7, cy + 2, cx + w * .8, cy + 2, d)


def sakura(p, x, y, r, seed=0, trunk=14):
    bark = '#5c3b38'
    p.r(x - 1, y - trunk, x + 1, y, bark); p.p(x + 2, y, bark); p.p(x - 2, y, bark)
    p.line((x, y - trunk + 4, x - r * .6, y - trunk - 4), bark); p.line((x, y - trunk + 3, x + r * .6, y - trunk - 5), bark)
    rnd = random.Random(seed); bl = [(rnd.uniform(-r, r), rnd.uniform(-r * .75, r * .35), rnd.uniform(r * .32, r * .6)) for _ in range(11)]
    for c, ox, oy, k in (('#c9708f', 1, 2, 1), ('#ec9fb8', 0, 0, 1), ('#fbcbd8', -1, -1, .72), ('#fff0f3', -1, -2, .4)):
        for a, b, q in bl:
            m = y - trunk - 3 + b
            p.d.ellipse((int(x + a - q * k + ox), int(m - q * k * .8 + oy), int(x + a + q * k + ox), int(m + q * k * .8 + oy)), fill=hx(c))
    for _ in range(int(r * 4)): p.p(x + rnd.uniform(-r * 1.2, r * 1.2), y - trunk - 3 + rnd.uniform(-r, r * .7), rnd.choice(['#fff6f8', '#e58ca9', '#fbcbd8']))


def water(p, y0, y1, c, l, d, seed=0):
    p.r(0, y0, W, y1, c); rnd = random.Random(seed)
    for y in range(y0, y1 + 1):
        for _ in range(int(3 + (y - y0) * .6)):
            x = rnd.randrange(W); n = rnd.randrange(2, 5 + (y - y0) // 3); p.r(x, y, x + n, y, rnd.choice([l, d]))
