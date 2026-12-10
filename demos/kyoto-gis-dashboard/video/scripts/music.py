"""Writes the test cut's soundtrack: python scripts/music.py -> public/audio/test-cut.wav

Made from scratch here (synthesis only, no samples), so it carries no licence of anyone else's. 120 BPM on the grid of
src/edit.json: a one-second riser, then the drop on beat 0. The melody is a plucked string (Karplus-Strong, close to
a koto) in the miyako-bushi scale on D (D Eb G A Bb). The cues (clicks, whooshes, the seal's impact) sit on the same
beats as the picture.
"""
import json, os
import numpy as np
from scipy.io import wavfile
from synth import *

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
edit = json.load(open(os.path.join(ROOT, 'src', 'edit.json'), encoding='utf-8'))
PICK = edit['pickup'] / edit['fps']                 # seconds before beat 0
SPB = edit['beat'] / edit['fps']                    # seconds per beat (0.5)
LEN = PICK + edit['beats'] * SPB                    # 15.0 s
N = int(LEN * SR)
T = lambda b: PICK + b * SPB
bus = {k: np.zeros(N) for k in ('drums', 'music', 'fx')}


def put(buf, sig, t, gain=1.0, pan=0.0):
    i = int(round(t * SR))
    if i >= N: return
    sig = sig[: N - i] * gain
    if i < 0: sig = sig[-i:]; i = 0
    if isinstance(buf, str):
        lg, rg = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        bus[buf + '_L'] = bus.get(buf + '_L', np.zeros(N)); bus[buf + '_R'] = bus.get(buf + '_R', np.zeros(N))
        bus[buf + '_L'][i:i + len(sig)] += sig * lg * 1.414; bus[buf + '_R'][i:i + len(sig)] += sig * rg * 1.414


# ---- arrangement (beats)
scale = ['D4', 'Eb4', 'G4', 'A4', 'Bb4', 'D5', 'Eb5', 'G5', 'A5']
motif = [0, 3, 5, 4, 3, 2, 3, 1]                                     # one bar of eighths
put('fx', riser(PICK - 0.03, 1.0), 0.0)
for b in range(0, 28):
    t = T(b)
    if b < 26 and b not in (9, 25):
        put('drums', kick(1.0 if b % 4 == 0 else 0.92), t)
    if b in (5, 7) or (10 <= b < 24 and b % 2 == 1):
        put('drums', clap(0.9), t, pan=0.05)
    if 4 <= b < 8 or 10 <= b < 24:
        for e in (0, 0.5):
            put('drums', hat(open_=(e == 0.5 and b >= 10)), T(b + e), 0.9, pan=0.25)
    if 20 <= b < 24:
        for e in (0.25, 0.75): put('drums', hat(gain=0.7), T(b + e), pan=-0.25)
    # bass: root on the beat, octave on the off-beat in the groove
    if b < 8 or 10 <= b < 24:
        root = hz('D2') if (b // 4) % 2 == 0 else hz('Bb1')
        put('music', sub(root, 0.42, 0.95), t)
        if b >= 10: put('music', sub(root * 2, 0.2, 0.45), T(b + 0.5))
    # koto motif in eighths
    if b < 8 or 10 <= b < 20:
        for k, e in enumerate((0, 0.5)):
            idx = motif[(b * 2 + k) % len(motif)]
            put('music', pluck(hz(scale[idx]), 1.2, 0.45, 0.55), T(b + e), pan=-0.3 + 0.6 * ((b * 2 + k) % 2))
    if 20 <= b < 24:                                                   # the fast-forward: a rising run in sixteenths
        for k in range(4):
            idx = (b - 20) * 2 + k % 3
            put('music', pluck(hz(scale[min(idx + k // 2, len(scale) - 1)]), 0.6, 0.7, 0.45), T(b + k / 4), pan=0.4 * (1 if k % 2 else -1))
# the four number cards: one rising stab each
for b, chord in zip(range(4, 8), (['D4', 'A4'], ['G4', 'D5'], ['A4', 'Eb5'], ['D5', 'A5'])):
    put('music', stab([hz(c) for c in chord], 0.8), T(b), pan=0.1 * (b % 2 * 2 - 1))
# chapter card: a clap roll into the footage
for k in range(8):
    put('drums', clap(0.35 + 0.08 * k), T(8 + k / 4))
put('fx', riser(1.0, 0.6), T(8))
# hits, whooshes and the clicks seen on screen
put('drums', crash(1.8, 1.0), T(0)); put('music', boom(0.8), T(0))
put('fx', whoosh(0.5, True, 0.9), T(8) - 0.25, pan=-0.4)
put('fx', whoosh(0.45, True, 0.8), T(9.5), pan=0.4)
put('drums', crash(1.2, 0.6), T(10))
put('fx', tick(1.0), T(13)); put('fx', whoosh(0.45, False, 0.8), T(13) + 0.03)
put('fx', tick(1.0), T(19)); put('fx', tick(0.9), T(19) + 0.12)
put('fx', riser(T(24.5) - T(22), 0.7), T(22))
put('fx', whoosh(0.3, True, 0.8), T(24.5) - 0.02)
put('drums', kick(1.2), T(25)); put('music', boom(1.1), T(25)); put('drums', crash(2.0, 1.1), T(25)); put('drums', clap(1.0), T(25))
for c, d in (('D4', 0), ('A4', 0.02), ('D5', 0.04)):
    put('music', pluck(hz(c), 2.2, 0.6, 0.6), T(25) + d)
put('music', pad([hz('D3'), hz('A3'), hz('D4')], T(28) - T(25) + 0.1, 0.9), T(25))
put('fx', whoosh(0.6, False, 0.7), T(26) - 0.1, pan=-0.2)
for k, n in enumerate(['A4', 'G4', 'Eb4', 'D4']):
    put('music', pluck(hz(n), 1.4, 0.35, 0.45), T(26 + k * 0.5), pan=0.2 * (k % 2 * 2 - 1))

# ---- mix: the music ducks under every kick
duck = np.ones(N)
for b in range(28):
    i = int(T(b) * SR); m = min(int(0.24 * SR), N - i)
    if m > 0: duck[i:i + m] = np.minimum(duck[i:i + m], 1 - 0.55 * np.exp(-np.arange(m) / SR * 12))
mix = []
for side in ('_L', '_R'):
    x = bus.get('drums' + side, np.zeros(N)) * 0.9 + bus.get('music' + side, np.zeros(N)) * duck * 0.8 + bus.get('fx' + side, np.zeros(N)) * 0.7
    mix.append(x)
mix = np.stack(mix, 1)
mix = np.tanh(mix * 0.9) / np.tanh(0.9)                                # soft clip
fade = np.minimum(1, (N - np.arange(N)) / (0.35 * SR))[:, None]       # last 0.35 s fade
mix = mix * fade
mix = mix / np.max(np.abs(mix)) * 10 ** (-1 / 20)                      # peak -1 dBFS
os.makedirs(os.path.join(ROOT, 'public', 'audio'), exist_ok=True)
out = os.path.join(ROOT, 'public', 'audio', 'test-cut.wav')
wavfile.write(out, SR, (mix * 32767).astype(np.int16))
rms = 20 * np.log10(np.sqrt(np.mean(mix ** 2)))
print(f'{os.path.relpath(out, ROOT)}: {LEN:.2f} s, RMS {rms:.1f} dBFS')
