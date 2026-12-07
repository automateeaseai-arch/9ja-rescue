# Code-synthesised Afrobeats-style track for the showreel (no samples, all generated).
import numpy as np, wave, sys
SR = 44100; DUR = 43.27
N = int(SR * DUR)
L = np.zeros(N); R = np.zeros(N)
rng = np.random.default_rng(7)
T0 = 2.53                     # groove starts at first asset cut
BEAT = 21.5 / 40              # 10 bars between 2.53 and 24.03 -> drop lands on the game footage
STEP = BEAT / 4
BREAK = (22.03, 24.03); DROP = 24.03; OUT = 39.53

def add(sig, t, gain=1.0, pan=0.0):
    i = int(t * SR)
    if i >= N or i + len(sig) <= 0: return
    s = sig[: N - i] * gain
    L[i:i+len(s)] += s * np.sqrt(0.5 * (1 - pan)); R[i:i+len(s)] += s * np.sqrt(0.5 * (1 + pan))

def tt(d): return np.arange(int(d * SR)) / SR
def lp(x, n): k = np.ones(n) / n; return np.convolve(x, k, 'same')
def hp(x, n=1):
    for _ in range(n): x = np.diff(x, prepend=0)
    return x

def kick():
    t = tt(0.45); f = 45 + 85 * np.exp(-t * 28)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-t * 7) + 0.3 * np.exp(-t * 300) * rng.standard_normal(len(t)) * 0.2
def clap():
    t = tt(0.25); n = hp(rng.standard_normal(len(t)), 1)
    env = np.exp(-t * 22) + sum(np.exp(-((t - d) * 900) ** 2) for d in (0.0, 0.012, 0.024)) * 0.6
    return lp(n, 3) * env * 0.5
def shaker(acc):
    t = tt(0.07); n = hp(rng.standard_normal(len(t)), 2)
    return n * np.exp(-t * 60) * (0.12 if acc else 0.06)
def conga(f, slap=False):
    t = tt(0.3); ff = f * (1 + 0.25 * np.exp(-t * 40))
    s = np.sin(2 * np.pi * np.cumsum(ff) / SR) * np.exp(-t * (14 if not slap else 25))
    if slap: s += hp(rng.standard_normal(len(t)), 1) * np.exp(-t * 80) * 0.3
    return s * 0.5
def logdrum(f):
    t = tt(0.55); ff = f * (1.6 * np.exp(-t * 30) + 1)
    ph = 2 * np.pi * np.cumsum(ff) / SR
    return (np.sin(ph) + 0.25 * np.sin(2 * ph)) * np.exp(-t * 5.5) * np.minimum(t * 400, 1)
def talking(f):
    t = tt(0.32); ff = f * (1 + 0.5 * np.sin(np.pi * np.minimum(t / 0.25, 1)))
    return np.sin(2 * np.pi * np.cumsum(ff) / SR) * np.exp(-t * 9) * 0.45
def marimba(f, d=0.6):
    t = tt(d)
    return (np.sin(2*np.pi*f*t) * np.exp(-t*7) + 0.35*np.sin(2*np.pi*4*f*t)*np.exp(-t*30) + 0.1*np.sin(2*np.pi*10*f*t)*np.exp(-t*60)) * np.minimum(t*800, 1) * 0.35
def pad(freqs, d):
    t = tt(d); s = np.zeros(len(t))
    for f in freqs:
        for det in (-0.4, 0.4):
            for h, a in ((1, 1), (2, 0.35), (3, 0.15)):
                s += a * np.sin(2 * np.pi * f * h * (1 + det / 1200 * 10) * t + rng.uniform(0, 6))
    a = min(0.4, d / 3); env = np.minimum(np.minimum(t / a, 1), np.minimum((d - t) / a, 1))
    return s * env * 0.035

hz = lambda m: 440 * 2 ** ((m - 69) / 12)
# A minor: Am F C G
CH = [(57, 60, 64), (53, 57, 60), (48, 52, 55), (55, 59, 62)]
ROOT = [45, 41, 48, 43]
HOOK = [(0, 76), (3, 72), (6, 69), (8, 72), (10, 74), (12, 76), (14, 79)]   # step, midi
HOOK2 = [(0, 81), (2, 79), (3, 76), (6, 74), (8, 76), (11, 72), (14, 74)]

# ---- intro: pad swell, shaker in, talking-drum pickup
add(pad([hz(m) for m in CH[0]], T0 + 0.3), 0, 1.4)
sw = tt(T0); add(lp(hp(rng.standard_normal(len(sw)), 1), 6) * (sw / T0) ** 3 * 0.12, 0)
for k in range(int(T0 / STEP)):
    t = T0 - (k + 1) * STEP
    if t > 0.9: add(shaker(k % 4 == 0), t, 0.7, 0.3)
for i, (st, m) in enumerate([(0, 62), (2, 64), (3, 67)]):
    add(talking(hz(m) / 2), T0 - BEAT + st * STEP, 0.9, -0.2)

# ---- grooves
def bar(b, t, full):
    c = b % 4
    for s in range(16):
        ts = t + s * STEP + (0.012 if s % 2 else 0)        # light swing
        if s in (0, 7, 8) or (full and s == 14): add(kick(), ts, 0.9)
        if s in (4, 12): add(clap(), ts, 0.7, 0.05)
        add(shaker(s % 4 == 2), ts, 1, 0.35)
        if s in (0, 3, 6, 10, 13): add(logdrum(hz(ROOT[c]) * (2 if s in (6, 13) else 1)), ts, 0.55)
        if s in (2, 6, 11): add(conga(hz(64 if s != 6 else 60)), ts, 0.5, -0.4)
        if full and s in (9, 15): add(conga(hz(67), True), ts, 0.45, -0.4)
    add(pad([hz(m) for m in CH[c]], BAR), t, 0.9 if full else 0.75)
    hook = HOOK2 if (full and b % 2) else HOOK
    for s, m in hook:
        mm = m + (CH[c][0] - 57 if s >= 8 else 0) * 0          # keep hook stable
        add(marimba(hz(mm)), t + s * STEP, 0.8 if full else 0.6, 0.25)
    if full and c == 3:
        for k, m in enumerate((67, 69, 72, 74)): add(talking(hz(m) / 2), t + (12 + k) * STEP, 0.7, -0.3)

BAR = BEAT * 4
t, b = T0, 0
while t + BAR <= BREAK[0] + 0.05: bar(b, t, False); t += BAR; b += 1
# breakdown into the game footage
bd = DROP - t
add(pad([hz(m) for m in CH[2]], bd + 0.2), t, 1.5)
x = tt(bd); add(lp(hp(rng.standard_normal(len(x)), 1), 6) * (x / bd) ** 2 * 0.18, t)
ss = np.sin(2 * np.pi * np.cumsum(200 + 600 * (x / bd) ** 2) / SR) * (x / bd) ** 2 * 0.08; add(ss, t)
for k in range(int(bd / STEP)):
    if k >= int(bd / STEP) - 8: add(conga(hz(64 + (k % 3) * 3), True), t + k * STEP, 0.4 + 0.05 * (k % 8), -0.3)
t, b = DROP, 0
add(clap(), t, 0.9); add(kick(), t, 1.1)
while t + BAR <= OUT + 0.6: bar(b, t, True); t += BAR; b += 1
# outro: final hit, ringing chord
add(kick(), t, 1.1); add(clap(), t, 0.8)
for m in (69, 72, 76, 81): add(marimba(hz(m), 2.5), t + 0.002 * m, 0.7, 0.2)
add(pad([hz(m) for m in CH[0]], DUR - t), t, 1.6)

mix = np.stack([L, R], 1)
mix = np.tanh(mix / np.abs(mix).max() * 1.6) * 0.9
fade = int(1.6 * SR); mix[-fade:] *= np.linspace(1, 0, fade)[:, None]
mix[:int(0.05*SR)] *= np.linspace(0, 1, int(0.05*SR))[:, None]
pcm = (mix * 32767).astype('<i2')
with wave.open(sys.argv[1], 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print('bars to', round(t, 2))
