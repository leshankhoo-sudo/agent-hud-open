# the six places the little train passes, each a full 232 x 66 pixel picture
from pxlib import *


def ine():
    p = P(); p.sky(['#2c3a68', '#5a5f92', '#b98299', '#f0ab86', '#ffd9a0'], 34)
    for x, y in ((20, 4), (47, 9), (90, 3), (131, 7), (176, 5), (205, 11), (66, 13)): p.p(x, y, '#fff2cf')
    p.cloud(100, 9, 26, '#e7a7a0', '#b87f93'); p.cloud(182, 14, 22, '#f2b89a', '#c98a92'); p.cloud(8, 16, 20, '#c78b9c', '#8f6d92')
    p.hill(28, 11, .045, 1.2, '#4a5680', lit='#7a7fa6'); p.hill(33, 9, .07, 3.2, '#32506a', lit='#4d7486')
    for x in range(2, W, 7): pine(p, x + (x * 3) % 4, 36, 7 + (x * 5) % 5, '#27455a', '#3e6878', '#1d3448')
    water(p, 36, 49, '#4a7396', '#86a9bd', '#365a7c', 4)
    walls = ['#7a5138', '#8c6146', '#6a4531', '#9a7050', '#75503c']; roofs = ['#3b4256', '#4c5468', '#343a4c']
    for k in range(9):                          # boathouses: a room above, the boat below
        x = 4 + k * 26; wl = walls[k % 5]; rf = roofs[k % 3]; top = 20 + (k * 5) % 4
        p.poly([(x - 2, top + 7), (x + 11, top - 1), (x + 24, top + 7)], rf)
        for q in range(13): p.p(x - 2 + q, top + 7 - int(q * .62), '#77809a')
        p.r(x, top + 7, x + 22, 38, wl)
        for q in range(x + 1, x + 22, 3): p.r(q, top + 8, q, 38, '#5d3d2b' if k % 2 else '#6b4833')
        p.r(x + 3, top + 9, x + 19, top + 13, '#33241d')
        for q in range(4): p.r(x + 4 + q * 4, top + 10, x + 6 + q * 4, top + 12, '#ffce7a' if (k + q) % 4 else '#8a6a52')
        p.r(x + 3, top + 15, x + 19, 39, '#1c2436'); p.r(x + 3, top + 15, x + 19, top + 15, '#a57a55')
        p.r(x + 5, 36, x + 17, 37, '#e9e2d0' if k % 2 else '#3f7f9a'); p.r(x + 6, 38, x + 16, 38, '#b34a35'); p.r(x + 4, 35, x + 5, 36, '#e9e2d0')
        if k % 3 == 0: p.r(x + 11, top + 3, x + 12, top + 4, '#e9d7a8')
        for q in range(x, x + 23):
            for j in range(41, 46): p.dith(q, j, wl if j < 44 else rf, .42 - (j - 41) * .06)
        if k % 2 == 0: p.r(x + 20, top + 15, x + 22, top + 20, RED); p.p(x + 21, top + 17, '#fff3df')
    p.r(116, 45, 136, 46, '#f2ecdd'); p.r(118, 47, 134, 47, '#c9472c'); p.r(124, 41, 129, 44, '#e4ddcb'); p.r(125, 42, 128, 43, '#ffd98c')
    p.r(132, 37, 132, 44, '#5b4634'); p.r(129, 38, 132, 38, '#ff8b4a'); man(p, 118, 36, '#e0b13f', '#e0b13f')
    for x, y in ((118, 15), (126, 18), (138, 13), (170, 25), (60, 14)):
        for a, b in ((-1, -1), (0, 0), (1, 1), (2, 0), (3, -1)): p.p(x + a, y + b, '#ffffff')
    p.r(90, 45, 92, 47, '#e2553a'); p.p(91, 44, '#ffffff')
    p.r(0, 49, W, H, '#6c7b72'); track(p, 52); p.r(0, 56, W, H, '#57695f')
    for x in range(W):
        for j in range(4): p.dith(x, 56 + j, '#7f9382', .5 - j * .12)
    water(p, 61, H, '#3c6488', '#7fa3b8', '#2d4d70', 9)
    for x in range(6, W, 31): p.r(x, 57, x + 1, 62, '#6b4a38'); p.r(x, 57, x + 1, 57, '#c9a77c')
    for x in range(0, W):
        if x % 31 > 7 or x % 31 < 6: p.p(x, 58, '#d9c9a4' if x % 2 else '#a8946e')
    for k, x in enumerate((20, 83, 146, 208)): p.r(x, 55, x + 7, 59, '#4f7ea0' if k % 2 else '#c98b3c'); p.r(x, 55, x + 7, 55, '#8fb4cc' if k % 2 else '#efbd6e')
    return p


def amano():
    p = P(); p.sky(['#5e9dc9', '#8fc3dc', '#c9e2dc', '#fbe2b0', '#ffc98c'], 30)
    for r, c in ((13, '#ffdca0'), (10, '#ffe9b4'), (7, '#fffbe4')): p.d.ellipse((122 - r, 19 - r, 122 + r, 19 + r), fill=hx(c))
    p.cloud(20, 6, 30, '#ffffff', '#d5e4ea'); p.cloud(78, 4, 22, '#ffffff', '#d5e4ea'); p.cloud(196, 9, 26, '#fff3df', '#f2cfa4')
    p.hill(28, 8, .04, .4, '#8fb0c6', lit='#b3cbd6'); p.hill(31, 7, .06, 2.3, '#6d97a8', lit='#8db3b8')
    water(p, 29, 50, '#5fa6bf', '#bfe3e4', '#4a8dab', 2)
    for y in range(29, 48):
        for x in range(122 - (y - 26), 122 + (y - 26)):
            if (x * 5 + y * 3) % 7 < 4: p.dith(x, y, '#ffe7b0', .38)
    for k in range(150):                        # the sandbar, from the far shore to the near one
        t = k / 149; x = 214 - t * 196; y = 30 + t * t * 16; w = 1 + t * 4.2
        p.r(x, y, x + 3, y + w * .75, '#f7e8c4'); p.p(x, y + w * .75 + 1, '#dcc48e')
    for k in range(34):
        t = (k / 33) ** .8; x = 214 - t * 196; y = 30 + t * t * 16
        matsu(p, int(x), int(y), int(3 + t * 8), *(('#2f6b52', '#63a477', '#1f4d3d') if k % 2 else ('#3b7a5a', '#79b483', '#27583f')))
    p.poly([(136, 41), (136, 31), (143, 41)], '#ffffff'); p.poly([(134, 41), (134, 33), (129, 41)], '#f3d9c0'); p.r(127, 42, 144, 43, '#a4482f'); p.r(129, 44, 142, 44, '#4a8dab')
    p.r(186, 42, 198, 43, '#7a5138'); man(p, 189, 34, '#4c7a5c', '#e9d7a8'); p.line((195, 39, 201, 44), '#5b4634')
    p.line((0, 9, 70, 24), '#5c6f78')
    for k, x in enumerate((12, 34, 56)):        # the chairlift up to the viewpoint
        y = 9 + x * 15 // 70; p.r(x, y, x, y + 4, '#5c6f78'); p.r(x - 2, y + 5, x + 2, y + 5, '#e0b13f'); p.r(x - 1, y + 2, x, y + 4, [RED, '#3f5f8a', '#6b8f4e'][k])
    p.art(140, 40, ['..w.', '..wy', '..w.', '.ww.', 'www.', '.ww.', '..k.', '..k.', '..k.'], {'w': '#ffffff', 'y': '#e0a13a', 'k': '#4b4038'})
    p.r(0, 49, W, H, '#7da36b'); track(p, 52); p.r(0, 56, W, H, '#6d9a5f')
    for x in range(W):
        for j in range(5): p.dith(x, 56 + j, '#96be7a', .6 - j * .12)
        if (x * 11) % 7 < 2: p.p(x, 57 + (x * 5) % 8, '#4f7d4c')
    for x in range(3, W, 9):
        if 78 < x < 106: continue
        p.r(x, 60 + (x % 3), x + 2, 61 + (x % 3), ['#f2f0ff', '#ffd45e', '#e8799a', '#ffffff'][x % 4]); p.p(x + 1, 63 + (x % 3), '#3e6a3f')
    matsu(p, 10, 60, 13, '#2a6049', '#5a9a70', '#1c4636'); matsu(p, 222, 59, 12, '#2a6049', '#5a9a70', '#1c4636')
    # looking at the sandbar upside down, between one's own legs, as visitors do here
    p.r(81, 63, 96, 64, '#8a6a4c')
    p.art(84, 55, ['..ccc...', '.ccccc..', '.cc.ccc.', '.ll..cc.', '.ll.sll.', '.ll.sll.', '.ll.hll.', '.ll.hll.', '.bb..bb.'], {'c': RED, 'l': '#3a4a6a', 's': SKIN, 'h': HAIR, 'b': '#2c2420'})
    man(p, 100, 55, '#e2a13c', '#5b7a4c'); return p


def miyama():
    p = P(); p.sky(['#7fa9c8', '#a9c9dc', '#d6e6ee', '#f2f6f8'], 36)
    p.peak(52, 3, 86, 34, '#8aa6b8', '#6d8ba2', '#ffffff'); p.peak(120, 8, 70, 30, '#96b0c0', '#7894a8', '#ffffff'); p.peak(188, 1, 96, 36, '#7f9db2', '#64839b', '#ffffff')
    p.hill(36, 6, .06, 1, '#6f8f86', '#ffffff')
    for x in range(1, W, 6): pine(p, x + (x * 7) % 4, 39 + (x % 3), 9 + (x * 5) % 6, '#3c6a5b', '#5b8a74', '#2a4d45', True)
    p.r(0, 39, W, H, '#eef4f8')
    for x in range(W):
        for j in range(3): p.dith(x, 39 + j, '#d3e0ea', .5 - j * .12)
    for k, (x, s) in enumerate(((4, 1), (47, 0), (98, 1), (150, 0), (192, 1))):     # steep thatched roofs under snow
        w = 34 if s else 28; top = 17 if s else 21; b = 37
        p.poly([(x - 3, b - 3), (x + w * .3, top), (x + w * .7, top), (x + w + 3, b - 3)], '#a5804f')
        for j in range(top, b - 2):
            a = (j - top) / (b - 3 - top); x0 = x + w * .3 - (w * .3 + 3) * a; x1 = x + w * .7 + (w * .3 + 3) * a
            for q in range(int(x0), int(x1) + 1):
                if (q * 3 + j * 5) % 7 == 0: p.p(q, j, '#86643c')
            for q in range(int(x0), int(x0 + (x1 - x0) * (.62 - a * .35))): p.dith(q, j, '#ffffff', 1.05 - a * .55)
        p.r(x + w * .28, top - 1, x + w * .72, top, '#6b4c30')
        for q in range(4): qx = int(x + w * .32 + q * w * .12); p.p(qx - 1, top - 2, '#6b4c30'); p.p(qx + 1, top - 2, '#6b4c30'); p.p(qx, top - 1, '#8a6844')
        p.r(x, b - 3, x + w, b + 5, '#6a4c38'); p.r(x, b - 3, x + w, b - 3, '#8d6a4c'); p.r(x - 2, b + 6, x + w + 2, b + 6, '#c8d6e2')
        for q in range(3): qx = x + 4 + q * (w // 3); p.r(qx, b - 1, qx + 5, b + 3, '#ffd486'); p.r(qx + 2, b - 1, qx + 2, b + 3, '#a4774a'); p.r(qx, b + 1, qx + 5, b + 1, '#a4774a')
        if k % 2 == 0:
            for j in range(9): sx = x + w * .6 + math.sin(j * .9) * 2; p.p(sx, top - 3 - j, '#ffffff'); p.p(sx + 1, top - 3 - j, '#e3ebf1')
    for x in (39, 85, 139, 186): p.r(x, 42, x + 5, 46, '#ffffff'); p.r(x + 1, 40, x + 4, 41, '#ffffff'); p.r(x + 2, 43, x + 3, 45, '#ffb54d')
    p.r(0, 48, W, H, '#e3ecf3'); track(p, 52, '#8a7a68', '#6d5a4a', '#dfe7ee'); p.r(0, 56, W, H, '#f7fafc')
    for x in range(W):
        for j in range(10): p.dith(x, 56 + j, '#d8e4ee', .12 + ((x // 9) % 3) * .12)
    p.d.ellipse((60, 58, 68, 65), fill=hx('#ffffff'), outline=hx('#b9cbdb')); p.d.ellipse((61, 52, 67, 58), fill=hx('#ffffff'), outline=hx('#b9cbdb'))
    p.p(63, 55, '#2a211d'); p.p(65, 55, '#2a211d'); p.r(65, 56, 67, 56, '#ef8b3c'); p.r(61, 58, 67, 58, RED); p.r(62, 50, 66, 52, '#3a3340'); p.line((58, 61, 55, 57), '#6b4a38')
    p.r(120, 55, 125, 63, '#c9382a'); p.r(119, 54, 126, 54, '#ffffff'); p.r(121, 57, 124, 57, '#5a1a14'); p.r(121, 60, 124, 61, '#fff3df'); p.r(121, 64, 124, 65, '#8c251b')
    p.art(38, 56, ['b.b......', '.bb......', '.dd......', 'ddd......', '.dddddddw', '.ddwdwdd.', '.dddddd..', '.d.d.d.d.', '.d.d.d.d.'], {'b': '#6b4a38', 'd': '#a97a4f', 'w': '#ffffff'})
    man(p, 101, 55, '#4c7aa8', RED); p.r(86, 64, 96, 65, '#b5512f'); p.line((97, 63, 100, 61), '#6b4a38'); man(p, 88, 55, '#e0b13f', '#5b8f6a', leg='#b5512f'); man(p, 22, 55, '#7a5aa0', '#f0e6d4')
    rnd = random.Random(5)
    for _ in range(120): p.p(rnd.randrange(W), rnd.randrange(H), '#ffffff')
    return p


def kyoto():
    p = P(); p.sky(['#161b40', '#2b2a5c', '#5b3a70', '#a84e6c', '#e8855f', '#ffbf7a'], 38); rnd = random.Random(8)
    for _ in range(46): p.p(rnd.randrange(W), rnd.randrange(20), rnd.choice(['#fff3c8', '#a9a4d8', '#fff3c8']))
    [p.p(x, y, '#fff2c6') for x in range(26, 38) for y in range(5, 17) if math.hypot(x - 31.5, y - 10.5) < 6 <= math.hypot(x - 35.5, y - 8.5)]   # a crescent
    p.cloud(60, 10, 24, '#7a4a78', '#573a6c'); p.cloud(176, 8, 30, '#6a4476', '#4a3466'); p.cloud(104, 16, 20, '#c4627a', '#96506f')
    p.hill(33, 9, .05, 3, '#34305c', lit='#544878'); p.hill(37, 6, .08, 1, '#292650')
    for k in range(9): x = 60 + k * 4; y = int(36 - k * 1.1); p.r(x, y - 5, x, y, RED); p.r(x + 3, y - 5, x + 3, y, RED); p.r(x - 1, y - 6, x + 4, y - 6, '#f06a45')
    cx = 150
    for k in range(5):                          # the five-storey pagoda
        y = 38 - k * 6; w = 13 - k * 1.5; p.r(cx - w + 4, y - 3, cx + w - 4, y, '#8c3b32')
        for q in range(int(cx - w + 5), int(cx + w - 4), 3): p.r(q, y - 2, q + 1, y - 1, '#ffcf7c')
        p.r(cx - w, y - 4, cx + w, y - 4, '#1f1d3a'); p.r(cx - w + 2, y - 5, cx + w - 2, y - 5, '#57547e'); p.p(cx - w - 1, y - 5, '#57547e'); p.p(cx + w + 1, y - 5, '#57547e'); p.r(cx - w + 2, y - 3, cx + w - 2, y - 3, '#c9784a')
    p.r(cx, 1, cx, 8, '#e0b45c')
    for q in (2, 4, 6): p.r(cx - 1, q, cx + 1, q, '#e0b45c')
    for k in range(11):                         # town houses with lattice, paper lamps and shop curtains
        x = k * 22 - 6
        if 128 < x + 10 < 170 and k % 2: continue
        h = 36 + (k * 3) % 4; p.r(x, h, x + 20, 49, ['#5a3f3c', '#6b4a42', '#4c3638', '#735044'][k % 4]); p.poly([(x - 2, h), (x + 2, h - 4), (x + 18, h - 4), (x + 22, h)], '#2c2b48')
        for q in range(x, x + 21, 3): p.p(q, h - 2, '#5d5c86')
        for q in range(x + 2, x + 18, 3): p.r(q, h + 2, q + 1, h + 5, '#ffc56a' if (q + k) % 5 else '#7a5a50')
        p.r(x + 2, h + 8, x + 9, 49, '#ffb95c')
        for q in range(x + 3, x + 9, 2): p.r(q, h + 8, q, 49, '#6a4434')
        nc = ['#33548c', '#a83a3a', '#3f7a5a', '#7a4a8c'][k % 4]; p.r(x + 11, h + 7, x + 18, h + 10, nc); p.p(x + 14, h + 10, '#1c1a34'); p.p(x + 13, h + 8, '#fff3df'); p.r(x + 11, h + 11, x + 18, 49, '#ffd58a')
        p.r(x + 19, h + 5, x + 21, h + 8, '#ff6a45'); p.p(x + 20, h + 6, '#ffe0a0')
    p.art(44, 29, ['k.k....k', 'kkk....k', 'kykkkkkk', '.kkkkkk.', '.k.k.k.k'], {'k': '#0f0e22', 'y': '#ffd75e'})
    p.r(0, 49, W, H, '#3a3350'); track(p, 52, '#a58a70', '#2a2440', '#5a5068'); p.r(0, 56, W, H, '#4a4060')
    for y in range(56, H, 3):
        for x in range((y % 2) * 4, W, 8): p.r(x, y, x + 6, y + 1, '#584c70' if (x + y) % 3 else '#635678')
    for x in range(0, W, 15):
        p.r(x + 6, 55, x + 8, 58, '#ff8a4e'); p.p(x + 7, 56, '#fff0b8'); p.p(x + 7, 59, '#e0b45c')
        for a in range(-5, 6):
            for j in range(4): p.dith(x + 7 + a, 61 + j, '#ffb26a', .42 - abs(a) * .06 - j * .05)
    p.r(94, 53, 124, 63, '#5b9a62'); p.r(94, 53, 124, 54, '#e9e4d0'); p.r(94, 60, 124, 61, '#e9e4d0')          # a green city bus
    for q in range(5): p.r(96 + q * 6, 55, 100 + q * 6, 58, '#ffe09a')
    p.r(98, 63, 101, 65, '#1c1a28'); p.r(117, 63, 120, 65, '#1c1a28'); p.r(97, 59, 103, 59, '#2f5f3c'); p.p(124, 62, '#fff0b8')
    kimono(p, 28, 55, '#c2486e', '#f0c35a', '#e4573f'); kimono(p, 42, 55, '#4c6ab0', '#f3b0c0'); man(p, 54, 55, '#e0b13f')
    p.r(140, 54, 147, 65, '#e8e4dc'); p.r(141, 55, 146, 59, '#9fd8ff'); p.r(141, 56, 141, 57, RED); p.r(143, 56, 143, 57, '#ffd45e'); p.r(145, 56, 145, 57, '#5b9a62'); p.r(141, 61, 146, 62, '#5a5468'); man(p, 151, 55, '#3f7a5a')
    return p


def tunnel():
    p = P(); p.sky(['#10163a', '#1c2350', '#2f3470', '#4a4a86'], 40); rnd = random.Random(3)
    for _ in range(70): p.p(rnd.randrange(W), rnd.randrange(30), rnd.choice(['#fff3c8', '#8f95cf', '#d6daf5']))
    p.d.ellipse((18, 5, 30, 17), fill=hx('#f6efcf')); p.p(22, 9, '#ddd2a4'); p.p(26, 12, '#ddd2a4'); p.line((98, 5, 112, 10), '#cdd4ff'); p.r(113, 11, 114, 11, '#ffffff')
    p.hill(38, 10, .05, 2, '#262c5c', lit='#3f4780'); p.poly([(116, 49), (140, 22), (165, 6), (196, 1), (232, 0), (232, 49)], '#22324e')
    base = hx('#22324e')
    for x in range(118, W):
        for y in range(2, 49):
            if p.px[x, y] == base and (x * 7 + y * 5) % 11 < 3: p.p(x, y, '#304766' if (x + y) % 2 else '#1a2740')
    for x in range(124, W, 8): pine(p, x + (x * 3) % 5, int(44 - (x - 116) * .33 if x < 190 else 20) + (x % 4), 10 + (x % 5), '#1f4048', '#33605f', '#142c36')
    for x in range(2, 112, 8): pine(p, x + (x * 3) % 4, 44 + (x % 3), 9 + (x * 5) % 6, '#1d3a50', '#31566a', '#132a3c')
    cx = 196                                    # the brick mouth, with the first light of the other side
    for y in range(18, 53):
        for x in range(cx - 26, cx + 27):
            o = (y // 3 % 2) * 3
            p.p(x, y, '#5c2c28' if y % 3 == 0 or (x + o) % 6 == 0 else ['#8f4a3c', '#a4584a', '#7c3e33'][((x + o) // 6 + y // 3) % 3])
    p.r(cx - 28, 16, cx + 28, 18, '#c9bda6'); p.r(cx - 28, 18, cx + 28, 18, '#8f8573')
    for r, c in ((18, '#d9ccb2'), (16, '#0b0d1e')): p.d.pieslice((cx - r, 40 - r, cx + r, 40 + r), 180, 360, fill=hx(c)); p.r(cx - r, 40, cx + r, 52, c)
    for r, c in ((10, '#241a34'), (8, '#4a2c4c'), (6, '#8a4a68'), (4, '#f0a3b8'), (2, '#fff4ee')): p.d.pieslice((cx - r, 42 - r, cx + r, 42 + r), 180, 360, fill=hx(c)); p.r(cx - r, 42, cx + r, 42 + r, c)
    p.r(cx - 9, 19, cx + 9, 23, '#33241d'); p.r(cx - 8, 20, cx + 8, 22, '#e9dcb8')
    for q in range(-6, 7, 2): p.p(cx + q, 21, '#4b3a2c')
    p.r(0, 49, W, H, '#2c3a4e'); p.r(cx - 15, 49, cx + 15, 55, '#0b0d1e')
    track(p, 52, '#8f8a94', '#1c2030', '#4b5468'); p.r(0, 56, W, H, '#24344a')
    for x in range(W):
        for j in range(6): p.dith(x, 56 + j, '#365068', .5 - j * .08)
        if (x * 13) % 9 < 2: p.r(x, 58 + (x * 5) % 6, x, 60 + (x * 5) % 6, '#41627a')
    p.r(164, 34, 165, 52, '#6b6f80'); p.r(162, 28, 167, 36, '#14161f'); p.r(164, 30, 165, 31, '#ff4a3a'); p.p(165, 30, '#ff9a80'); p.r(164, 33, 165, 34, '#24402e')
    for x, y in ((62, 59), (74, 62), (103, 58), (139, 63), (12, 62)): p.p(x, y, '#e6ff8a'); p.p(x - 1, y, '#7d9a58'); p.p(x + 1, y, '#7d9a58')
    return p


def spring():
    p = P(); p.sky(['#6fb6e0', '#9fd2ea', '#d3ecf0', '#fff1e4'], 40); p.cloud(20, 7, 28, '#ffffff', '#d5e8f0'); p.cloud(120, 4, 36, '#ffffff', '#d5e8f0')
    p.hill(36, 8, .05, 1, '#94bda8', lit='#b7d6b6'); p.hill(40, 6, .08, 2, '#7bae8c', lit='#9ccb98')
    for k in range(4):                          # white walls and dark roofs behind the trees, as on the cover
        x = 64 + k * 30; p.r(x, 33, x + 24, 49, '#f6f0e2'); p.r(x, 42, x + 24, 49, '#5a4034'); p.poly([(x - 3, 33), (x + 4, 26), (x + 20, 26), (x + 27, 33)], '#4a5268'); p.r(x + 8, 36, x + 15, 40, '#3a2f2c')
        for q in range(x, x + 25, 3): p.r(q, 42, q, 49, '#6f5140')
    for k, x in enumerate((14, 46, 82, 122, 160, 196, 226)): sakura(p, x, 50, 13 + (k % 3) * 2, k + 3, 17)
    p.r(0, 49, W, H, '#8fc07c'); track(p, 52); p.r(0, 56, W, H, '#86bd74')
    for x in range(W):
        for j in range(5): p.dith(x, 56 + j, '#b4dc93', .6 - j * .12)
        if (x * 11) % 6 < 2: p.p(x, 57 + (x * 5) % 8, '#f7b9ca')
        if (x * 7) % 13 < 2: p.p(x, 57 + (x * 3) % 8, '#ffffff')
    rnd = random.Random(12)
    for _ in range(90): x, y = rnd.randrange(W), rnd.randrange(H); p.p(x, y, '#ffd9e3'); p.p(x + 1, y, '#f59db6')
    return p
