"""Cuts the filmed clips onto the beat grid: python scripts/cut.py

Reads src/edit.json (a map value can also name a logged event, e.g. "sphere+0.5") and raw/<clip>/ (from scripts/record.mjs) and writes, for every shot:
  public/clips/<shot>.mp4  2400x1350, 60 fps, exactly as long as its place on the grid
  src/clips.json           per output frame: the pointer (CSS px of the 1600x900 page) and the speed;
                           the clicks and button boxes moved onto output frames

Retiming: each output frame shows the page at the time the shot's map gives. Where the shot plays fast, all the
filmed frames inside one output frame (a 0.75-frame shutter) are averaged, so fast parts get real motion blur;
elsewhere the two filmed frames either side are cross-faded, which smooths ~50 filmed frames a second into 60.
"""
import json, os, re, sys
from bisect import bisect_right
from functools import lru_cache
import numpy as np
from PIL import Image
import av

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
TOUR = '--tour' in sys.argv            # the full feature tour (src/tour.json) instead of the test cut (src/edit.json)
if TOUR: sys.argv.remove('--tour')
edit = json.load(open(os.path.join(ROOT, 'src', 'tour.json' if TOUR else 'edit.json'), encoding='utf-8'))
FPS, BEAT, PICKUP = edit['fps'], edit['beat'], edit['pickup']


def tour_shots(t):
    """The tour's shots on the beat grid: the cover, the numbers, then per chapter a title card and its footage."""
    shots = [dict(id='tour-cover', clip=t['cover']['clip'], **{'from': 0, 'to': 4}, map=t['cover']['map'])]
    b = t['intro']
    for ch in t['chapters']:
        b += t['card']
        if ch.get('clip'):
            shots.append({'id': 'tour-' + ch['id'], 'clip': ch['clip'], 'from': b, 'to': b + ch['beats'],
                          'map': [[b + x, v] for x, v in ch['map']]})
        b += ch['beats']
    return shots


if TOUR: edit['shots'] = tour_shots(edit)
SHUTTER = 0.75
os.makedirs(os.path.join(ROOT, 'public', 'clips'), exist_ok=True)


def piecewise(points):
    xs = [p[0] for p in points]; ys = [p[1] for p in points]
    def f(x):
        i = min(max(bisect_right(xs, x) - 1, 0), len(xs) - 2)
        return ys[i] + (ys[i + 1] - ys[i]) * (x - xs[i]) / (xs[i + 1] - xs[i])
    def inv(y):
        for i in range(len(ys) - 1):
            if ys[i] <= y <= ys[i + 1]:
                return xs[i] + (xs[i + 1] - xs[i]) * (y - ys[i]) / (ys[i + 1] - ys[i])
        return None
    return f, inv


def cut(shot):
    clip = shot['clip']; rawdir = os.path.join(ROOT, 'raw', clip)
    log = json.load(open(os.path.join(rawdir, 'log.json'), encoding='utf-8'))
    frames = log['frames']; ts = [f['t'] for f in frames]
    # a map value may name a logged event: "sort", "sphere+0.5", "done+0.40" (page seconds from that event)
    def when(v):
        if not isinstance(v, str): return v
        m = re.fullmatch(r'([A-Za-z0-9]+)([+-][0-9.]+)?', v)
        e = next(e for e in log['events'] if e.get('label') == m.group(1))
        return e['t'] + float(m.group(2) or 0)
    src, inv = piecewise([[b, when(v)] for b, v in shot['map']])
    n = round((shot['to'] - shot['from']) * BEAT)

    @lru_cache(maxsize=24)
    def img(i):
        return np.asarray(Image.open(os.path.join(rawdir, frames[i]['file'])).convert('RGB'))

    out = os.path.join(ROOT, 'public', 'clips', shot['id'] + '.mp4')
    box = av.open(out, 'w')
    st = box.add_stream('libx264', rate=FPS)
    h0, w0 = img(0).shape[:2]
    st.width, st.height, st.pix_fmt = w0, h0, 'yuv420p'
    st.options = {'crf': '15', 'preset': 'fast', 'x264-params': 'keyint=60:threads=4'}
    pointer, speed, blurred = [], [], 0
    P = log['pointer']; pt = [p['t'] for p in P]
    for k in range(n):
        b = shot['from'] + k / BEAT
        s = src(b)
        half = abs(src(b + SHUTTER / (2 * BEAT)) - src(b - SHUTTER / (2 * BEAT)))
        sp = abs(src(b + 0.5 / BEAT) - src(b - 0.5 / BEAT)) * FPS
        lo, hi = bisect_right(ts, s - half / 2), bisect_right(ts, s + half / 2)
        if hi - lo >= 2:
            acc = np.zeros(img(lo).shape, np.float32)
            for i in range(lo, hi): acc += img(i)
            arr = acc / (hi - lo); blurred += 1
        else:
            a = max(bisect_right(ts, s) - 1, 0); c = min(a + 1, len(ts) - 1)
            w = 0.0 if c == a else min(max((s - ts[a]) / (ts[c] - ts[a]), 0), 1)
            arr = img(a).astype(np.float32) * (1 - w) + img(c).astype(np.float32) * w
        fr = av.VideoFrame.from_ndarray(np.clip(arr + 0.5, 0, 255).astype(np.uint8), format='rgb24')
        for pkt in st.encode(fr): box.mux(pkt)
        # the pointer at this moment (held before the first move)
        if P:
            j = bisect_right(pt, s) - 1
            if j < 0: x, y = P[0]['x'], P[0]['y']
            elif j >= len(P) - 1: x, y = P[-1]['x'], P[-1]['y']
            else:
                u = (s - P[j]['t']) / max(P[j + 1]['t'] - P[j]['t'], 1e-6)
                x, y = P[j]['x'] + (P[j + 1]['x'] - P[j]['x']) * u, P[j]['y'] + (P[j + 1]['y'] - P[j]['y']) * u
            pointer.append([round(x, 1), round(y, 1)])
        speed.append(round(sp, 2))
    for pkt in st.encode(): box.mux(pkt)
    box.close()

    def to_frame(t):
        b = inv(t)
        return None if b is None else round((b - shot['from']) * BEAT, 2)
    events = [dict(e, frame=to_frame(e['t'])) for e in log['events']]
    boxes = {k: dict({kk: round(v, 1) for kk, v in bx.items() if kk != 't'}, frame=to_frame(bx['t'])) for k, bx in log['boxes'].items()}
    print(f"{shot['id']}: {n} frames -> {os.path.relpath(out, ROOT)} ({os.path.getsize(out) / 1e6:.1f} MB), {blurred} motion-blurred")
    return {'from': PICKUP + round(shot['from'] * BEAT), 'frames': n, 'file': 'clips/' + shot['id'] + '.mp4',
            'view': log['view'], 'size': [w0, h0], 'pointer': pointer, 'speed': speed, 'events': events, 'boxes': boxes}


if __name__ == '__main__':
    # shots are cut side by side, one process each (--jobs N, default 4); the results are merged into one file here
    from concurrent.futures import ProcessPoolExecutor
    args = sys.argv[1:]
    jobs = 4
    if '--jobs' in args:
        i = args.index('--jobs'); jobs = int(args[i + 1]); del args[i:i + 2]
    path = os.path.join(ROOT, 'src', 'tour-clips.json' if TOUR else 'clips.json')
    result = json.load(open(path, encoding='utf-8')) if os.path.exists(path) else {}
    todo = [shot for shot in edit['shots'] if not args or shot['id'] in args]
    with ProcessPoolExecutor(max_workers=jobs) as pool:
        for shot, res in zip(todo, pool.map(cut, todo)):
            result[shot['id']] = res
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(result, f, separators=(',', ':'))
