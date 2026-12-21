# storyboard of the loading animation (a draft to agree on; nothing of it is in the site yet)
# python px.py <folder> all | <frame number>: writes <folder>/z/story2.png; the last frame needs a screenshot of the cover at <folder>/z/cover.png
import sys
from PIL import ImageFont, ImageFilter
from pxscenes import *
S = sys.argv[1] + '/'


def lum(c): return c[0] * .3 + c[1] * .59 + c[2] * .11


def paper(full):                                # before it is coloured in: squared paper with a pencil sketch
    im = Image.new('RGB', (W, H), hx('#f3ead6')); q = im.load(); f = full.im.load()
    for y in range(H):
        for x in range(W):
            if x % C == 0 or y % C == 0: q[x, y] = hx('#e4d6b8')
            if x and y and (abs(lum(f[x, y]) - lum(f[x - 1, y])) > 52 or abs(lum(f[x, y]) - lum(f[x, y - 1])) > 52) and (x + y * 3) % 5: q[x, y] = hx('#cbb994')
    return im


def build(full, front, seed=1, spread=7):       # left of the front the squares are coloured; at the front they are turning over
    p = P(); p.im.paste(paper(full)); rnd = random.Random(seed); f = full.im
    for gx in range(W // C + 1):
        for gy in range(H // C):
            x, y = gx * C, gy * C; k = (front - x) / C + rnd.uniform(-spread / 2, spread / 2) + math.sin(gy * 1.3) * 1.1; box = (x, y, x + C, y + C)
            if k > 1.2: p.im.paste(f.crop(box), box[:2])
            elif k > .1:                        # half way round: a narrower square with a bright edge
                p.r(x, y, x + C - 1, y + C - 1, '#d2c19b'); p.im.paste(f.crop(box).resize((C - 2, C)), (x + 1, y)); p.r(x + 1, y, x + C - 2, y, '#ffffff')
            elif k > -1.6 and rnd.random() < .5:   # on its way: a loose square above its place
                yy = y - 3 - rnd.randrange(4); p.r(x + 1, y + 1, x + C - 2, y + C - 2, '#d9c9a3'); p.r(x, yy, x + C - 1, yy + C - 1, '#fffdf5'); p.im.paste(f.crop(box).resize((C - 2, C - 2)), (x + 1, yy + 1))
    p.px = p.im.load(); p.d = ImageDraw.Draw(p.im); return p


def s1():
    p = build(ine(), 34, 2, 6)
    p.r(0, 46, 96, 51, '#d8cbb0'); p.r(0, 46, 96, 46, '#fffaf0'); p.r(0, 48, 96, 48, '#e0b13f')
    p.r(6, 22, 44, 24, '#7a4a38'); p.r(4, 24, 46, 25, '#5c3528'); p.r(9, 26, 10, 45, '#6b4a38'); p.r(40, 26, 41, 45, '#6b4a38')
    p.r(14, 28, 34, 34, '#fff6de'); p.r(14, 28, 34, 28, '#c8a878'); p.r(17, 31, 31, 31, '#4b3a2c'); p.r(14, 41, 34, 42, '#a4774a'); p.r(16, 43, 16, 45, '#6b4a38'); p.r(32, 43, 32, 45, '#6b4a38')
    p.r(50, 26, 50, 45, '#4a413a'); p.d.ellipse((46, 20, 54, 28), fill=hx('#fffaf0'), outline=hx('#4a413a')); p.line((50, 24, 50, 21), '#2a211d'); p.line((50, 24, 52, 25), '#2a211d')
    girl(p, 60, 34); cat(p, 73, 39, True); p.r(18, 35, 24, 40, '#8a4a34'); p.r(20, 34, 22, 34, '#5c3528')
    track(p, 52); p.im.paste(build(ine(), 34, 2, 6).im.crop((196, 52, W, 56)), (196, 52)); p.r(0, 46, 96, 51, '#d8cbb0'); p.r(0, 46, 96, 46, '#fffaf0'); p.r(0, 48, 96, 48, '#e0b13f'); train(p, 104, 52, False, 0, False); sign(p, 136, 20, '0%'); fox(p, 206, 47, True, True); tanuki(p, 194, 55); bird(p, 96, 12); speech(p, 82, 28); return p


def run(fn, front, tx, pct, ml, night=False, seed=1):
    p = build(fn(), front, seed); train(p, tx, 52, night, ml); sign(p, tx + 47, 18, pct)
    ax = min(front + 4, W - 40); fox(p, ax, 47, False, True); tanuki(p, ax + 15, 55, True, True); cat(p, ax - 16, 58); bird(p, ax - 4, 8); return p


def s2(): return run(ine, 156, 34, '14%', 1, True, 4)
def s3(): return run(amano, 150, 48, '36%', 2, False, 5)
def s4(): return run(miyama, 166, 60, '58%', 3, False, 6)
def s5(): return run(kyoto, 186, 70, '83%', 5, True, 7)


def s6():
    p = build(tunnel(), W + 60, 3); train(p, 78, 52, False, 5, False)
    girl(p, 158, 40); sign(p, 118, 18, '99%', '#c9382a'); fox(p, 18, 55); tanuki(p, 32, 55); cat(p, 44, 57); speech(p, 21, 45); speech(p, 154, 22)
    for x, y in ((186, 40), (179, 33), (172, 44), (171, 25), (149, 45)): p.r(x, y, x + 1, y, '#ffc2d2'); p.p(x, y + 1, '#f08aa8')
    mx, my = 58, 3                              # her map, enlarged: a strip for each place, the very last square still empty
    p.r(mx - 1, my - 1, mx + 37, my + 25, '#5b4634'); p.r(mx, my, mx + 36, my + 24, '#fff6de')
    for j, f in enumerate((ine, amano, miyama, kyoto)):
        q = f().im.crop((20, 8, 200, 50)).resize((36, 6), Image.BOX)
        for g in range(6):
            x, y = mx + g * 6, my + j * 6
            if j == 3 and g == 5: p.r(x + 1, y + 1, x + 5, y + 5, RED); p.r(x + 2, y + 2, x + 4, y + 4, '#ffffff')
            else: p.im.paste(q.crop((g * 6, 0, g * 6 + 5, 5)), (x + 1, y + 1))
    return p


def s7():
    p = spring(); train(p, 84, 52, False, 6, False); sign(p, 130, 18, '100%', '#2f7a4c'); fox(p, 182, 46); tanuki(p, 198, 52); cat(p, 212, 55); bird(p, 176, 14, False); bird(p, 60, 10, False); girl(p, 40, 52); rnd = random.Random(21)
    for k in range(60):
        a = rnd.uniform(0, 6.28); r = rnd.uniform(14, 60); x, y = 134 + math.cos(a) * r * 1.5, 30 + math.sin(a) * r * .6; p.r(x, y, x + 1, y, rnd.choice(['#ffffff', '#ff9fbb', '#ffd45e', '#ffc2d2']))
    return p


def FT(n, b=False): return ImageFont.truetype('C:/Windows/Fonts/' + ('msyhbd.ttc' if b else 'msyh.ttc'), n)


BG = '#ece2cf'


def capsule(im, k):                             # the scene in its rounded window, on the page
    w, h = W * k, H * k; pad = 26; o = Image.new('RGB', (w + pad * 2, h + pad * 2), hx(BG))
    sh = Image.new('L', o.size, 0); ImageDraw.Draw(sh).rounded_rectangle((pad - 6, pad + 4, pad + w + 6, pad + h + 14), (h + 12) // 2, fill=80); sh = sh.filter(ImageFilter.GaussianBlur(9)); o.paste(Image.new('RGB', o.size, hx('#8a745a')), (0, 0), sh)
    A = 4
    m = Image.new('L', (o.width * A, o.height * A), 0); ImageDraw.Draw(m).rounded_rectangle(((pad - 8) * A, (pad - 8) * A, (pad + w + 8) * A, (pad + h + 8) * A), (h + 16) * A // 2, fill=255); o.paste(Image.new('RGB', o.size, hx('#fffaf0')), (0, 0), m.resize(o.size, Image.LANCZOS))
    m = Image.new('L', (w * A, h * A), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, w * A - 1, h * A - 1), h * A // 2, fill=255); o.paste(im.resize((w, h), Image.NEAREST), (pad, pad), m.resize((w, h), Image.LANCZOS)); return o


def last(w, h):                                 # the squares leave the window and become the cover's own video
    o = Image.new('RGB', (w, h), hx(BG)); c = Image.open(S + 'z/cover.png').convert('RGB'); n = 3; g = 14; cw = (w - 52 - g * (n - 1)) // n; ch = int(cw * 860 / 1440); y = (h - ch) // 2; c = c.resize((cw, ch), Image.LANCZOS)
    for i, b in enumerate((22, 9, 0)):
        q = c if not b else c.resize((max(1, cw // b), max(1, ch // b)), Image.BOX).resize((cw, ch), Image.NEAREST)
        if i == 0:
            m = Image.new('L', (cw, ch), 0); d = ImageDraw.Draw(m)
            for gx in range(0, cw, b):
                for gy in range(0, ch, b):
                    if math.hypot((gx - cw / 2) / cw, (gy - ch / 2) / ch * 1.5) + random.Random(gx * 99 + gy).uniform(-.09, .09) < .55: d.rectangle((gx + 1, gy + 1, gx + b - 1, gy + b - 1), fill=255)
            t = Image.new('RGB', (cw, ch), hx('#f3ead6')); t.paste(q, (0, 0), m); q = t
        o.paste(q, (26 + i * (cw + g), y))
    return o


T = [('① 0 – 1 秒 · 空白的地图', '小站台，女孩拿着一张空白地图。整个世界还是方格纸，只有铅笔草图。'),
     ('② 1 – 2.2 秒 · 伊根，天刚亮', '火车开过去，格子一格一格翻成颜色：船屋、渔船、远山。'),
     ('③ 2.2 – 3.6 秒 · 天桥立，日出', '狐狸、狸猫和小鸟在前面搬格子。有人弯腰倒着看天桥立。'),
     ('④ 3.6 – 4.9 秒 · 美山，下雪', '茅草屋顶冒着烟，雪灯笼、雪人、小鹿，孩子在玩雪橇。'),
     ('⑤ 4.9 – 6 秒 · 京都市，傍晚', '五重塔、鸟居、町家和灯笼，绿色市巴士，屋顶上的黑猫。'),
     ('⑥ 6 – 6.8 秒 · 99%，隧道口', '红灯，停一下：地图还差最后一格。隧道里飘出第一片花瓣。'),
     ('⑦ 6.8 – 7.4 秒 · 100%，春天', '穿过隧道，最后一格贴上，樱花全开，大家跳起来。'),
     ('⑧ 7.4 – 8.4 秒 · 变成你的封面', '格子飞出窗框铺满画面，越变越小，最后就是封面的樱花影片。')]
if __name__ == '__main__':
    fr = [s1, s2, s3, s4, s5, s6, s7]
    if sys.argv[2].isdigit(): capsule(fr[int(sys.argv[2]) - 1]().im, 7).save(S + f'z/px{sys.argv[2]}.png'); sys.exit()
    k = 4; cells = [capsule(f().im, k) for f in fr]; w, h = cells[0].size; cells.append(last(w, h)); th = 92
    o = Image.new('RGB', (w * 2 + 40, (h + th) * 4 + 150), hx(BG)); d = ImageDraw.Draw(o)
    d.text((46, 34), '加载动画故事板 · 一张空白的地图', font=FT(44, True), fill=hx('#3a2c22')); d.text((48, 98), '约 8 秒，每个小方块都是一个格子；进度牌跟着火车走，点一下角色会跳，随时可以跳过', font=FT(24), fill=hx('#7a6654'))
    for i, c in enumerate(cells):
        x = 10 + (i % 2) * (w + 20); y = 146 + (i // 2) * (h + th); o.paste(c, (x, y))
        d.text((x + 34, y + h - 6), T[i][0], font=FT(27, True), fill=hx('#3a2c22')); d.text((x + 34, y + h + 34), T[i][1], font=FT(22), fill=hx('#6b5848'))
    o.save(S + 'z/story2.png'); print(o.size)
