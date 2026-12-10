"""The instruments of the demo video's soundtracks: synthesis only, no samples, so nothing here carries anyone
else's licence. Used by scripts/music.py (the test cut) and scripts/music_tour.py (the full tour)."""
import numpy as np
from scipy.signal import butter, sosfilt

SR = 48000
rng = np.random.default_rng(7)


def tt(d): return np.arange(int(d * SR)) / SR
def filt(x, kind, f, order=2): return sosfilt(butter(order, f, kind, fs=SR, output='sos'), x)
def noise(d): return rng.standard_normal(int(d * SR))
def hz(note):  # 'D4' style, sharps not needed in this scale; 'Eb', 'Bb' flats
    names = {'C': 0, 'D': 2, 'Eb': 3, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'Bb': 10, 'B': 11}
    n, o = note[:-1], int(note[-1])
    return 440 * 2 ** ((names[n] + 12 * (o + 1) - 69) / 12)


def kick(gain=1.0, d=0.5):
    t = tt(d); f = 46 + 120 * np.exp(-t * 30)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 6.0)
    click = filt(noise(0.006), 'highpass', 2500) * np.exp(-tt(0.006) * 600) * 0.5
    body[: len(click)] += click
    return np.tanh(body * 1.6) * gain

def clap(gain=1.0):
    d = 0.22; t = tt(d); env = np.zeros(len(t))
    for k, off in enumerate((0, 0.011, 0.022)):
        i = int(off * SR); env[i:] += np.exp(-(t[: len(t) - i]) * (90 if k < 2 else 16))
    return filt(noise(d), 'bandpass', [900, 4200]) * env * 0.55 * gain

def hat(open_=False, gain=1.0):
    d = 0.16 if open_ else 0.045
    return filt(noise(d), 'highpass', 7000) * np.exp(-tt(d) * (18 if open_ else 95)) * 0.32 * gain

def crash(d=1.6, gain=1.0):
    return filt(noise(d), 'highpass', 4500) * np.exp(-tt(d) * 2.6) * 0.38 * gain

def pluck(f, d=1.4, bright=0.5, gain=1.0):
    """Karplus-Strong string, one period per block."""
    p = max(int(SR / f), 2); n = int(d * SR)
    out = np.empty(n + p); out[:p] = filt(rng.uniform(-1, 1, p), 'lowpass', min(2000 + 9000 * bright, SR / 2 - 100), 1)
    k = p; decay = 0.9965
    while k < n + p:
        prev = out[k - p:k]
        nxt = decay * 0.5 * (prev + np.concatenate(([prev[-1] if k == p else out[k - p - 1]], prev[:-1])))
        m = min(p, n + p - k); out[k:k + m] = nxt[:m]; k += m
    y = out[p:]
    y *= np.minimum(1, tt(d)[: len(y)] * 400)                     # tiny attack, no click
    return y * gain * 0.6

def sub(f, d, gain=1.0):
    t = tt(d); y = np.sin(2 * np.pi * f * t) + 0.25 * np.sin(4 * np.pi * f * t)
    env = np.minimum(1, t * 80) * np.exp(-t * 2.2)
    return np.tanh(y * 1.3) * env * 0.5 * gain

def pad(fs, d, gain=1.0):
    t = tt(d); y = np.zeros(len(t))
    for f in fs:
        for det in (-0.12, 0.0, 0.13):
            ph = rng.uniform(0, 1)
            for h in range(1, 14):
                y += np.sin(2 * np.pi * (f * (1 + det / 100 * 3) * h * t + ph * h)) / h * 0.12
    y = filt(y, 'lowpass', 1400, 2)
    env = np.minimum(1, t / 0.35) * np.minimum(1, (d - t) / 0.6)
    return y * env * gain * 0.35

def stab(fs, gain=1.0):
    d = 0.42; t = tt(d); y = np.zeros(len(t))
    for f in fs:
        for h in range(1, 10): y += np.sin(2 * np.pi * f * h * t) / h
    y = filt(y, 'lowpass', 3200) * np.exp(-t * 9)
    return np.tanh(y * 0.8) * 0.4 * gain

def whoosh(d=0.55, up=True, gain=1.0):
    """noise whose band slides up (or down): eight fixed bands, cross-faded along the sweep"""
    n = noise(d); t = tt(d); u = t / d if up else 1 - t / d
    centres = 300 * 16 ** (np.arange(8) / 7)
    out = np.zeros(len(n))
    for k, fc in enumerate(centres):
        band = filt(n, 'bandpass', [fc / 1.5, min(fc * 1.5, 20000)], 1)
        out += band * np.exp(-((u * 7 - k) ** 2) / 1.2)
    env = np.sin(np.pi * np.clip(t / d, 0, 1)) ** 1.5
    return out * env * 0.9 * gain

def riser(d, gain=1.0):
    t = tt(d); f = 180 * (8 ** (t / d))
    tone = np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.15
    swell = filt(noise(d), 'highpass', 2500) * 0.35
    return (tone + swell) * (t / d) ** 2.2 * gain

def tick(gain=1.0):
    t = tt(0.03)
    return (np.sin(2 * np.pi * 3800 * t) * np.exp(-t * 400) + filt(noise(0.03), 'highpass', 5000) * np.exp(-t * 700) * 0.6) * 0.5 * gain

def boom(gain=1.0):
    d = 1.6; t = tt(d); f = 34 + 60 * np.exp(-t * 9)
    return np.tanh(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.4) * 2.0) * 0.7 * gain

