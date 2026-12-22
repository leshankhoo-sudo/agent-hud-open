"""Writes the full tour's soundtrack: python scripts/music_tour.py -> public/audio/tour.wav

Same instruments as the test cut (scripts/synth.py: synthesis only, no samples), 120 BPM on the grid of src/tour.json,
played softer: this one sits under captions. The arrangement follows the picture: a riser into the cover, a koto line up
through the four numbers; at every stop the wheels of the train over the rail joints and a run of the koto; under the footage
a groove whose bass moves to a new root each chapter, with a tick on every click and key press seen on screen (from
src/tour-clips.json, moved by the moments the film stands still: src/tour-pace.json). The sort chapter keeps the test cut's
cues (its fast-forward run and the seal's impact); the keys chapter drops to half time; the end is a pad and a falling line.
"""
import json, os
import numpy as np
from scipy.io import wavfile
from synth import *

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
tour = json.load(open(os.path.join(ROOT, 'src', 'tour.json'), encoding='utf-8'))
clips = json.load(open(os.path.join(ROOT, 'src', 'tour-clips.json'), encoding='utf-8'))
pace = json.load(open(os.path.join(ROOT, 'src', 'tour-pace.json'), encoding='utf-8'))   # node scripts/pace.mjs
FPS = tour['fps']
PICK = tour['pickup'] / FPS
SPB = tour['beat'] / FPS
CARD, INTRO, OUTRO = tour['card'], tour['intro'], tour['outro']

# the same layout as src/Tour.jsx
segs, b = [], INTRO
for i, ch in enumerate(tour['chapters']):
    segs.append(('card', ch, i, b, b + CARD)); b += CARD
    segs.append(('shot' if ch.get('clip') else ch['id'], ch, i, b, b + pace[ch['id']]['beats'])); b += int(pace[ch['id']]['beats'])
segs.append(('outro', None, None, b, b + OUTRO))
BEATS = b + OUTRO
LEN = PICK + BEATS * SPB
N = int(LEN * SR)
T = lambda b: PICK + b * SPB
bus = {}
kicks = []


def put(buf, sig, t, gain=1.0, pan=0.0):
    i = int(round(t * SR))
    if i >= N: return
    sig = sig[: N - i] * gain
    if i < 0: sig = sig[-i:]; i = 0
    lg, rg = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    for side, g in (('_L', lg), ('_R', rg)):
        bus.setdefault(buf + side, np.zeros(N))[i:i + len(sig)] += sig * g * 1.414


def kick_at(t, gain=1.0):
    put('drums', kick(gain * 0.78), t); kicks.append(t)


def shown(cid, c):
    """the frame at which frame c of a clip is first shown (src/pace.js: shownAt)"""
    return c + sum(n for h, n in pace[cid]['holds'] if c > h)


def wheels(t, gain=1.0):
    """two axles over a rail joint: da-dum"""
    for d, g in ((0, 1.0), (0.085, 0.75)):
        n = int(0.05 * SR); x = np.arange(n) / SR
        put('fx', (np.sin(2 * np.pi * 150 * x) * 0.7 + filt(noise(0.05)[:n], 'low', 900) * 0.8) * np.exp(-x * 70) * gain * g, t + d)


scale = ['D4', 'Eb4', 'G4', 'A4', 'Bb4', 'D5', 'Eb5', 'G5', 'A5']
motifs = [[0, 3, 5, 4, 3, 2, 3, 1], [2, 4, 5, 7, 5, 4, 3, 4], [5, 4, 3, 1, 3, 4, 2, 0], [0, 2, 3, 5, 6, 5, 3, 2]]
roots = [('D2', 'Bb1'), ('G1', 'A1'), ('Bb1', 'G1'), ('D2', 'A1'), ('Eb2', 'Bb1'), ('G1', 'D2'), ('A1', 'G1'), ('D2', 'Bb1'), ('Bb1', 'A1')]

# ---- the opening (as the test cut): riser, drop, cover, four number stabs
put('fx', riser(PICK - 0.03, 1.0), 0.0)
put('drums', crash(1.8, 0.6), T(0)); put('music', boom(0.6), T(0))
for k in range(5): wheels(0.35 + k * 0.16, 0.25 + 0.12 * k)
for b in range(0, INTRO):
    kick_at(T(b), 1.0 if b % 4 == 0 else 0.92)
    if b in (5, 7): put('drums', clap(0.5), T(b), pan=0.05)
    if 4 <= b < 8:
        for e in (0, 0.5): put('drums', hat(), T(b + e), 0.9, pan=0.25)
    root = hz('D2') if (b // 4) % 2 == 0 else hz('Bb1')
    put('music', sub(root, 0.42, 0.95), T(b))
    for k, e in enumerate((0, 0.5)):
        idx = motifs[0][(b * 2 + k) % 8]
        put('music', pluck(hz(scale[idx]), 1.2, 0.45, 0.55), T(b + e), pan=-0.3 + 0.6 * ((b * 2 + k) % 2))
for k, c in enumerate(('D4', 'G4', 'A4', 'D5')):                         # one note for each number as it lands (Tour.jsx: every 0.62 beat)
    put('music', pluck(hz(c), 2.0, 0.6, 0.7), T(4 + k * 0.62), pan=-0.3 + 0.2 * k); put('music', pluck(hz(c) * 2, 1.4, 0.4, 0.3), T(4 + k * 0.62) + 0.02, pan=0.2)


def card(b0, i):
    """a stop, two beats: the train's wheels, a run up the koto, a breath of air as the squares turn"""
    put('fx', whoosh(0.4, True, 0.45), T(b0) - 0.2, pan=-0.3)
    for k in range(4): wheels(T(b0 + k / 2), 0.55)
    for k in range(5): put('music', pluck(hz(scale[min(len(scale) - 1, i % 3 + k)]), 1.6, 0.5, 0.42 + 0.05 * k), T(b0 + k / 4), pan=-0.4 + 0.2 * k)
    put('music', sub(hz('D2'), 0.9, 0.6), T(b0))
    put('fx', whoosh(0.45, True, 0.5), T(b0 + 1.5), pan=0.3)


def groove(b0, b1, i, fill=True):
    """the footage's beat: four on the floor, claps on the backbeat, eighth hats, bass and koto"""
    lo, hi = roots[i % len(roots)]
    motif = motifs[i % len(motifs)]
    for b in range(b0, b1):
        r = b - b0
        kick_at(T(b), 1.0 if r % 4 == 0 else 0.9)
        if r % 4 == 3: put('drums', clap(0.42), T(b), pan=0.05)
        for e in (0, 0.5): put('drums', hat(open_=(e == 0.5)), T(b + e), 0.5, pan=0.25)
        if fill and b >= b1 - 2:
            for e in (0.25, 0.75): put('drums', hat(gain=0.7), T(b + e), pan=-0.25)
        root = hz(lo) if (r // 4) % 2 == 0 else hz(hi)
        put('music', sub(root, 0.42, 0.9), T(b))
        put('music', sub(root * 2, 0.2, 0.4), T(b + 0.5))
        if (r // 8) % 2 == 0 or r >= b1 - b0 - 4:                       # the melody rests every other 8 beats
            for k, e in enumerate((0, 0.5)):
                idx = motif[(r * 2 + k) % 8]
                put('music', pluck(hz(scale[idx]), 1.1, 0.45, 0.5), T(b + e), pan=-0.3 + 0.6 * ((r * 2 + k) % 2))


def cues(cid, b0):
    """a tick on every click, a lower blip on every key press, as the picture shows them"""
    c = clips.get(cid)
    if not c: return
    for e in c['events']:
        if e.get('frame') is None or e['frame'] < 0 or e['frame'] >= c['frames']: continue
        t = T(b0) + shown(cid[5:], round(e['frame'])) / FPS
        if e['type'] in ('click', 'dblclick'):
            put('fx', tick(1.0), t)
            if e['type'] == 'dblclick': put('fx', tick(0.9), t + 0.12)
        elif e['type'] == 'key':
            put('fx', pluck(hz('A5'), 0.3, 0.9, 0.5), t); put('fx', tick(0.6), t)
        elif e['type'] == 'type':
            for k in range(len(e['text'])): put('fx', tick(0.35), t + k * e['per'])   # about right where it plays at 1x


def sort(b0, i):
    """the test cut's sort: clicks, the fast-forward run, the riser into the seal, the impact"""
    holds, total = pace['sort']['holds'], pace['sort']['beats']
    S = lambda b: T(b0) + (shown('sort', b * 30 - 0.5) + 0.5) / FPS          # beat b of the clip, where it is shown
    for o in range(total):
        f, b = o * 30, None                                                  # which beat of the clip is on screen, None: standing still
        for h, n in holds:
            if h < f <= h + n - 1: b = -1
            elif f > h: f -= n
        b = None if b == -1 else round(f / 30)
        t = T(b0 + o)
        if b is not None and b >= 14: continue
        kick_at(t, 1.0 if o % 4 == 0 else 0.92)
        if o % 4 == 3: put('drums', clap(0.42), t, pan=0.05)
        for e in (0, 0.5): put('drums', hat(open_=(e == 0.5)), t + e * SPB, 0.5, pan=0.25)
        root = hz('D2') if (o // 4) % 2 == 0 else hz('Bb1')
        put('music', sub(root, 0.42, 0.95), t); put('music', sub(root * 2, 0.2, 0.45), t + SPB / 2)
        if b is None or b < 10:
            for k, e in enumerate((0, 0.5)):
                idx = motifs[0][(o * 2 + k) % 8]
                put('music', pluck(hz(scale[idx]), 1.2, 0.45, 0.45), t + e * SPB, pan=-0.3 + 0.6 * ((o * 2 + k) % 2))
        else:
            for k in range(4):
                idx = (b - 10) * 2 + k % 3
                put('music', pluck(hz(scale[min(idx + k // 2, len(scale) - 1)]), 0.6, 0.7, 0.45), t + k / 4 * SPB, pan=0.4 * (1 if k % 2 else -1))
    put('fx', whoosh(0.45, False, 0.6), S(3) + 0.03)
    put('fx', riser(S(14.5) - S(12), 0.5), S(12))
    put('fx', whoosh(0.3, True, 0.6), S(14.5) - 0.02)
    kick_at(S(15), 1.2); put('music', boom(0.9), S(15)); put('drums', crash(2.0, 0.7), S(15)); put('drums', clap(0.8), S(15))
    for c, d in (('D4', 0), ('A4', 0.02), ('D5', 0.04)): put('music', pluck(hz(c), 2.2, 0.6, 0.6), S(15) + d)
    put('music', pad([hz('D3'), hz('A3'), hz('D4')], T(b0 + total) - S(15) + 0.1, 0.7), S(15))


def keys(b0, b1):
    """half time: kick on 1 and the and of 3, clap on 3; a pluck as each row lands"""
    for b in range(b0, b1):
        r = b - b0
        if r % 4 in (0,): kick_at(T(b), 0.95)
        if r % 4 == 2: put('drums', clap(0.45), T(b))
        if r % 4 == 2: kick_at(T(b + 0.5), 0.8)
        put('drums', hat(gain=0.6), T(b + 0.5), pan=0.25)
        if r % 2 == 0: put('music', sub(hz('G1') if (r // 4) % 2 == 0 else hz('A1'), 0.9, 0.8), T(b))
    put('music', pad([hz('G3'), hz('D4'), hz('A4')], (b1 - b0) * SPB, 0.6), T(b0))
    for k in range(6):
        t = T(b0) + (6 + k * 26 + 4) / FPS
        put('music', pluck(hz(scale[[0, 2, 3, 5, 4, 7][k]]), 1.0, 0.6, 0.55), t, pan=0.3 * (k % 2 * 2 - 1)); put('fx', tick(0.7), t)


def outro(b0, b1):
    kick_at(T(b0), 1.2); put('music', boom(1.0), T(b0)); put('drums', crash(2.4, 0.5), T(b0))
    for c, d in (('D4', 0), ('A4', 0.02), ('D5', 0.04), ('G5', 0.06)): put('music', pluck(hz(c), 2.6, 0.55, 0.55), T(b0) + d)
    put('music', pad([hz('D3'), hz('A3'), hz('D4'), hz('G4')], (b1 - b0) * SPB + 0.2, 0.9), T(b0))
    for k, n in enumerate(['A5', 'G5', 'Eb5', 'D5', 'A4', 'G4', 'Eb4', 'D4']):
        put('music', pluck(hz(n), 1.6, 0.35, 0.42), T(b0 + 1 + k * 0.5), pan=0.25 * (k % 2 * 2 - 1))


for kind, ch, i, b0, b1 in segs:
    if kind == 'card': card(b0, i)
    elif kind == 'shot' and ch['id'] == 'sort': sort(b0, i); cues('tour-sort', b0)
    elif kind == 'shot': groove(b0, b1, i); cues('tour-' + ch['id'], b0)
    elif kind == 'keys': keys(b0, b1)
    elif kind == 'outro': outro(b0, b1)

# ---- mix: the music ducks under every kick
duck = np.ones(N)
for t in kicks:
    i = int(t * SR); m = min(int(0.24 * SR), N - i)
    if m > 0: duck[i:i + m] = np.minimum(duck[i:i + m], 1 - 0.55 * np.exp(-np.arange(m) / SR * 12))
mix = np.stack([bus.get('drums' + s, np.zeros(N)) * 0.9 + bus.get('music' + s, np.zeros(N)) * duck * 0.8 + bus.get('fx' + s, np.zeros(N)) * 0.7 for s in ('_L', '_R')], 1)
mix = np.tanh(mix * 0.9) / np.tanh(0.9)
mix = mix * np.minimum(1, (N - np.arange(N)) / (0.6 * SR))[:, None]
mix = mix / np.max(np.abs(mix)) * 10 ** (-2 / 20)                      # peak -2 dBFS: room for the AAC encoder, whose output overshoots a -1 dB peak to 0 dB
os.makedirs(os.path.join(ROOT, 'public', 'audio'), exist_ok=True)
out = os.path.join(ROOT, 'public', 'audio', 'tour.wav')
wavfile.write(out, SR, (mix * 32767).astype(np.int16))
print(f'{os.path.relpath(out, ROOT)}: {LEN:.2f} s ({BEATS} beats), RMS {20 * np.log10(np.sqrt(np.mean(mix ** 2))):.1f} dBFS')
