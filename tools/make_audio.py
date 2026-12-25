# Needs numpy, scipy and ffmpeg.
# Makes every sound and song in the game from scratch (engines, skid and impact are Kenney's, MIT). Run: python3 tools/make_audio.py <kenney audio dir>
import numpy as np, subprocess, base64, json, sys, os, tempfile
SR = 32000; rs = np.random.RandomState(4); T = lambda d: np.arange(int(SR * d)) / SR; TAU = 2 * np.pi
def lp(x, f):  # one-pole low pass, twice
    a = 1 - np.exp(-TAU * np.asarray(f, float) / SR); from scipy.signal import lfilter
    for _ in range(2): x = lfilter([a], [1, a - 1], x)
    return x
hp = lambda x, f: x - lp(x, f); noise = lambda d: rs.uniform(-1, 1, int(SR * d)); env = lambda t, a, d: np.minimum(1, t / a) * np.exp(-t / d)
def bp(x, f0, f1): return hp(lp(x, f1), f0)
def tone(d, f, k=(1,), vib=0): t = T(d); ph = TAU * np.cumsum(np.broadcast_to(f, t.shape) * (1 + vib * np.sin(TAU * 5.5 * t))) / SR; return sum(a * np.sin((i + 1) * ph) for i, a in enumerate(k))
def norm(x, p=.89): return x / (np.abs(x).max() + 1e-9) * p
def enc(x, br='64k', sr=SR):
    x = np.atleast_2d(x); y = (np.clip(x.T, -1, 1) * 32767).astype('<i2'); f = tempfile.mktemp('.mp3'); subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(SR), '-ac', str(x.shape[0]), '-i', '-', '-ar', str(sr), '-b:a', br, f], input=y.tobytes(), check=True); b = open(f, 'rb').read(); os.unlink(f); return base64.b64encode(b).decode()
def loop(x, n): f = int(SR * n); y = x[:-f].copy(); r = np.linspace(0, 1, f); y[:f] = x[:f] * np.sqrt(r) + x[-f:] * np.sqrt(1 - r); return y
S = {}
def horn(fs, d, k): t = T(d); return norm(sum(tone(d, f, k) for f in fs) * np.minimum(1, t / .012) * np.minimum(1, (d - t) / .03)) * .7
br = [1, .8, .65, .5, .4, .3, .2, .15]; S['horn_car'] = horn([405, 510], .42, br); S['horn_beep'] = horn([620], .22, [1, .6, .7, .3, .4]); S['horn_big'] = horn([330, 415, 523], .6, br); S['horn_truck'] = horn([155, 185, 233], .9, br); S['horn_danfo'] = np.concatenate([horn([f, f * 1.26], d, br) for f, d in ((440, .13), (587, .13), (494, .13), (659, .26))])
def shot(d, f, dec, body, crack=1.): t = T(d); x = noise(d) * np.exp(-t / dec); return norm(np.tanh((lp(x, f) * 2.2 + hp(x, 3000) * np.exp(-t / .008) * crack + np.sin(TAU * (body * t + 40 * np.exp(-t / .02) * .02)) * np.exp(-t / .06) * .9 + lp(noise(d), 900) * np.exp(-t / (dec * 3.2)) * .35) * 1.8))
S['pistol'] = shot(.55, 2600, .035, 120); S['smg'] = shot(.3, 3200, .022, 150); S['rifle'] = shot(.6, 3600, .04, 95, 1.4); S['shotgun'] = shot(.85, 1700, .075, 70, .7)
t = T(2.6); x = noise(2.6); S['boom'] = norm(np.tanh((lp(x, 420) * np.exp(-t / .5) * 3 + np.sin(TAU * (48 * t + 3 * np.exp(-t / .07))) * np.exp(-t / .45) * 1.4 + hp(x, 1500) * np.exp(-t / .07) * .8 + bp(noise(2.6), 200, 1800) * np.exp(-t / .9) * .4) * 1.6))
def hit(d, f0, f1, dec, th=0, g=1.): t = T(d); return norm(bp(noise(d), f0, f1) * np.exp(-t / dec) + th * np.sin(TAU * (th * 90 * t + 2 * np.exp(-t / .02))) * np.exp(-t / .05)) * g
S['punch'] = hit(.22, 120, 1500, .03, .9); S['thud'] = hit(.35, 60, 700, .06, .8); S['swing'] = norm(bp(noise(.22), 500, 2400) * np.sin(np.pi * T(.22) / .22) ** 2) * .5; S['step'] = hit(.1, 200, 2200, .014) * .6; S['jump'] = hit(.16, 300, 1600, .04) * .5; S['land'] = hit(.4, 60, 900, .07, 1); S['bump'] = hit(.3, 90, 1300, .045, .7)
def clang(d, fs, dec, n=.3): t = T(d); return norm(sum(np.sin(TAU * f * t + i) * np.exp(-t / (dec / (1 + i * .35))) for i, f in enumerate(fs)) + noise(d) * np.exp(-t / .02) * n * 4)
S['metal'] = clang(.45, [420, 733, 1190, 1874], .09); S['ping'] = clang(.4, [2300, 3410, 5120], .07, .15) * .7; x = clang(1., [180, 311, 540, 902, 1403], .13, .8); y = np.zeros(int(SR * 1.)); 
for i in range(46): k = int(SR * (.03 + rs.rand() ** 1.7 * .7)); g = clang(.12, [rs.uniform(2500, 7000), rs.uniform(3000, 9000)], .02, .1) * rs.uniform(.08, .35); y[k:k + len(g)] += g[:len(y) - k]
S['crash'] = norm(np.tanh(x * 1.2 + y + lp(noise(1.), 700) * np.exp(-T(1.) / .12) * 2.4)); y = np.zeros(int(SR * .6))
for i in range(16): k = int(SR * rs.rand() ** 1.5 * .32); g = hit(.1, 300, 3500, .012) * rs.uniform(.2, 1); y[k:k + len(g)] += g
S['break'] = norm(y); S['door'] = np.concatenate([hit(.12, 200, 2500, .02) * .5, np.zeros(int(SR * .06)), hit(.25, 60, 1200, .04, .9)]); S['click'] = hit(.05, 1500, 7000, .004) * .6; S['reload'] = np.concatenate([hit(.12, 900, 6000, .01) * .6, np.zeros(int(SR * .28)), hit(.15, 500, 5000, .016) * .9])
t = T(.9); S['splash'] = norm(bp(noise(.9), 300, 4200) * np.minimum(1, t / .03) * np.exp(-t / .22)); S['swim'] = norm(bp(noise(.35), 300, 2000) * np.sin(np.pi * T(.35) / .35)) * .4; S['eat'] = np.concatenate([hit(.09, 600, 4000, .012) * .5 for _ in range(4)])
bell = lambda f, d=.5, dec=.16: sum(a * np.sin(TAU * f * m * T(d)) * np.exp(-T(d) / (dec / m ** .5)) for a, m in ((1, 1), (.5, 2.76), (.25, 5.4))) * np.minimum(1, T(d) / .002)
def seq(L, d): y = np.zeros(int(SR * d)); [y.__setitem__(slice(int(SR * a), int(SR * a) + len(n)), y[int(SR * a):int(SR * a) + len(n)] + n[:len(y) - int(SR * a)]) for a, n in L]; return norm(y)
S['cash'] = seq([(0, bell(1760, .3)), (.07, bell(2637, .5))], .6) * .7; S['mark'] = seq([(0, bell(880, .35)), (.09, bell(1318, .5))], .6) * .7; S['beep'] = norm(tone(.18, 740, [1, .3]) * np.minimum(1, (.18 - T(.18)) / .05)) * .5; S['phone'] = seq([(a, bell(f, .25, .08)) for a, f in ((0, 988), (.11, 1175), (.22, 988), (.33, 1480), (.75, 988), (.86, 1175), (.97, 988), (1.08, 1480))], 1.5) * .6
S['alarm'] = norm(np.concatenate([tone(.25, f, [1, .5, .4]) for _ in range(5) for f in (880, 660)])) * .4; t = T(1.6); S['powerdown'] = norm(tone(1.6, 210 * np.exp(-t * 1.6) + 28, [1, .6, .5, .3, .2]) * np.exp(-t / .8)) * .8
br2 = lambda f, d: tone(d, f, [1, .7, .6, .45, .3, .2], .004) * np.minimum(1, T(d) / .02) * np.minimum(1, (d - T(d)) / .08); n2 = lambda m: 440 * 2 ** ((m - 69) / 12)
S['win'] = seq([(a, sum(br2(n2(m + k), d) for k in (0, 4, 7))) for a, m, d in ((0, 65, .16), (.17, 65, .1), (.29, 67, .18), (.5, 72, .75))], 1.35) * .75; S['lose'] = seq([(a, br2(n2(m), d) + br2(n2(m - 12), d)) for a, m, d in ((0, 64, .22), (.25, 63, .22), (.5, 62, .22), (.75, 57, .8))], 1.65) * .6; S['start'] = seq([(a, br2(n2(m), d)) for a, m, d in ((0, 60, .1), (.12, 67, .32))], .5) * .5
def voices(d, n, f0, f1, sy): # a crowd: many vowel-like murmurs
    y = np.zeros(int(SR * (d + 1)));
    for i in range(n):
        k = rs.randint(0, int(SR * d)); L = rs.uniform(*sy); t = T(L); f = rs.uniform(f0, f1) * (1 + rs.uniform(-.12, .12) * t / L); s = tone(L, f, [1 / (j + 1) ** .8 for j in range(14)]); F = rs.choice([500, 650, 800, 950]); s = bp(s, F * .6, F * 1.7) * np.sin(np.pi * t / L) ** .7 * rs.uniform(.2, 1); y[k:k + len(s)] += s
    return y
t = T(2.6); x = voices(1.6, 90, 170, 420, (.5, 1.0)); S['cheer'] = norm(x[:len(t)] * np.minimum(1, t / .15) * np.exp(-np.maximum(0, t - 1.1) / .5)) * .9
L = {}; L['siren'] = norm(tone(4., 640 + 330 * np.sin(TAU * .5 * T(4.) - np.pi / 2), [1, .5, .45, .25, .2])) * .5; x = noise(3.4); L['rain'] = norm(loop(lp(hp(x, 700), 5200) + lp(noise(3.4), 300) * .7, .4)) * .6; L['crowd'] = norm(loop(voices(7., 420, 95, 300, (.12, .32))[:int(SR * 7.6)], .6)) * .6; t = T(1.); L['gen'] = norm(sum(np.sin(TAU * 47 * k * t + k) / k ** .8 for k in range(1, 14)) + lp(noise(1.), 1500) * .3) * .5
t = T(1.); x = lp(noise(1.), 900) * (.35 + .65 * (np.sin(TAU * 12 * t) > .2)); L['heli'] = norm(lp(x, 1200)) * .7; t = T(4.); L['night'] = norm(sum(np.sin(TAU * f * t) * (np.sin(TAU * r * t) > .3) * (np.sin(TAU * q * t + f) > -.2) for f, r, q in ((4300, 18, 1), (4900, 23, .75), (3800, 14, .5)))) * .25; L['wind'] = norm(loop(lp(noise(3.4), 380), .4)) * .6
if len(sys.argv) < 2: sys.exit('Give the audio folder from github.com/KenneyNL/Starter-Kit-Racing')
kd = sys.argv[1]
def dec(f): return np.frombuffer(subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', f, '-f', 's16le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout, '<i2') / 32768.
L['car'] = norm(dec(kd + '/engine.ogg')) * .8; L['bike'] = norm(dec(kd + '/engine-motorcycle.ogg')) * .8; L['skid'] = norm(dec(kd + '/skid.ogg')) * .7
json.dump({'one': {k: enc(v) for k, v in S.items()}, 'loop': {k: enc(v, '56k') for k, v in L.items()}}, open('snd/sfx.json', 'w'))

# ---- music
def pluck(m, d, br=.5, dec=.996): # Karplus-Strong guitar
    f = n2(m); N = int(SR / f); b = lp(rs.uniform(-1, 1, N), 1800 + 5200 * br); n = int(SR * d); y = np.zeros(n + N); y[:N] = b; k = N
    while k < n: e = min(N, n - k); s = y[k - N:k - N + e]; p = y[k - N - 1:k - N - 1 + e] if k > N else np.concatenate([[0], y[:e - 1]]); y[k:k + e] = dec * (.5 * s + .5 * p); k += e
    return y[:n] * np.minimum(1, (d - T(d)[:n]) / .03)
def logd(m, d): t = T(d); f = n2(m) * (1 + .9 * np.exp(-t / .022)); return np.tanh(np.sin(TAU * np.cumsum(f) / SR) * np.exp(-t / (d * .5)) * 2.2) * np.minimum(1, (d - t) / .02)
def bass(m, d): t = T(d); return np.tanh(tone(d, n2(m), [1, .35, .15]) * 1.4) * np.minimum(1, t / .006) * np.exp(-t / (d * .9)) * np.minimum(1, (d - t) / .02)
def rhodes(m, d): t = T(d); f = n2(m); return (np.sin(TAU * f * t + .9 * np.exp(-t / .25) * np.sin(TAU * f * 2 * t)) * np.exp(-t / .9) + .12 * np.sin(TAU * f * 7 * t) * np.exp(-t / .05)) * np.minimum(1, (d - t) / .05)
def pad(m, d): t = T(d); return lp(sum(((t * n2(m) * r) % 1 - .5) for r in (.996, 1, 1.005)), 900) * np.minimum(1, t / .3) * np.minimum(1, (d - t) / .35)
def lead(m, d): t = T(d); return lp(tone(d, n2(m), [1, .2, .33, .1, .2], .008), 3200) * np.minimum(1, t / .015) * np.minimum(1, (d - t) / .05) * np.exp(-t / 1.2)
def kick(): t = T(.3); return np.sin(TAU * (50 * t + 3.4 * (1 - np.exp(-t / .03)))) * np.exp(-t / .11)
def snare(): t = T(.2); return bp(noise(.2), 900, 7000) * np.exp(-t / .045) + np.sin(TAU * 190 * t) * np.exp(-t / .04) * .5
def rim(): t = T(.08); return (np.sin(TAU * 1700 * t) + np.sin(TAU * 820 * t)) * np.exp(-t / .012) * .6
def shk(g=1): t = T(.07); return hp(noise(.07), 5000) * np.sin(np.pi * t / .07) ** 2 * g
def hat(): t = T(.05); return hp(noise(.05), 7000) * np.exp(-t / .012)
def conga(f): t = T(.25); return np.sin(TAU * (f * t + f * .012 * np.exp(-t / .02) * -1)) * np.exp(-t / .07) + bp(noise(.25), 500, 3000) * np.exp(-t / .006) * .4
def talk(f0, f1): t = T(.28); return np.sin(TAU * np.cumsum(f0 + (f1 - f0) * np.minimum(1, t / .16)) / SR) * np.exp(-t / .11) * np.minimum(1, t / .003)
def cow(f=560): t = T(.16); return (np.sign(np.sin(TAU * f * t)) + np.sign(np.sin(TAU * f * 1.48 * t))) * .25 * np.exp(-t / .045)
class Mix:
    def __init__(s, bpm, bars): s.b = 60 / bpm; s.n = int(SR * bars * 4 * s.b); s.y = np.zeros((2, s.n)); s.bars = bars
    def put(s, x, beat, g=1, pan=0, echo=0): k = int(beat * s.b * SR) % s.n; ch = (np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)); idx = (k + np.arange(len(x))) % s.n
    # everything wraps, so the loop has no seam
    def add(s, x, beat, g=1, pan=0, echo=0):
        for e in range(1 + (3 if echo else 0)):
            k = int((beat + e * .75) * s.b * SR); idx = (k + np.arange(len(x))) % s.n; q = g * (echo ** e if e else 1); p = pan if e % 2 == 0 else -pan
            for c, w in enumerate((np.cos((p + 1) * np.pi / 4), np.sin((p + 1) * np.pi / 4))): np.add.at(s.y[c], idx, x * w * q)
    def out(s, name, gain=1.15): y = s.y - np.array([lp(c, 28) for c in s.y]); y = np.tanh(y / np.percentile(np.abs(y), 99.6) * gain) * .86; json.dump(enc(y, '96k'), open(f'snd/{name}.json', 'w')); print(name, round(s.n / SR, 1), 's')
st = lambda s: [i / 4 for i, c in enumerate(s) if c not in '.-']
def drums(M, bars, pat): # pattern strings are sixteenths over one bar
    for b in bars:
        for (f, g, pan, s) in pat:
            for a in st(s): M.add(f(), b * 4 + a, g * rs.uniform(.85, 1.05), pan)
def detty():
    M = Mix(104, 24); ch = [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62]]; ro = [33, 29, 31, 28]; full = [b for b in range(24) if b not in (8, 20)]
    drums(M, full, [(kick, 1, 0, 'x.....x...x.....'), (snare, .5, .1, '......x.....x...'), (rim, .5, -.3, '...x......x..x..'), (lambda: shk(.5), .5, .4, 'x.xxx.xxx.xxx.xx'), (lambda: conga(210), .35, -.4, '..x....x..x...x.')])
    for b in range(24):
        c = ch[b % 4]; r = ro[b % 4]
        for a in (.75, 1.5, 2.75, 3.5): [M.add(pluck(n + 12, .45, .35), b * 4 + a, .16, -.35, .3) for n in c]
        if b >= 2: [M.add(logd(r + o + 12, d), b * 4 + a, .75) for a, o, d in ((0, 0, .5), (.75, 0, .3), (1.5, 7, .3), (2.5, 0, .4), (3.25, 5, .25), (3.5, 7, .3))]
        [M.add(pad(n, 4 * M.b), b * 4, .1, .2) for n in c]
    mel = [(0, 76, .5), (.75, 74, .4), (1.5, 72, .5), (2.5, 69, .9), (4, 72, .4), (4.75, 74, .4), (5.5, 76, 1.2), (8, 79, .5), (8.75, 76, .4), (9.5, 74, .5), (10.5, 71, .9), (12, 74, .4), (12.75, 72, .4), (13.5, 71, .4), (14.25, 67, 1.2)]
    for s in (4, 12, 16): [M.add(lead(n, d * M.b * 1.2), s * 4 + a, .3, .15, .35) for a, n, d in mel]
    for b in (7, 11, 19, 23): [M.add(talk(*f), b * 4 + a, .5, .3) for a, f in ((2, (160, 240)), (2.5, (240, 170)), (3, (170, 280)), (3.5, (280, 150)))]
    M.out('m_detty')
def highlife():
    M = Mix(118, 24); ch = [(60, [60, 64, 67]), (65, [60, 65, 69]), (67, [59, 62, 67]), (60, [60, 64, 67])]; drums(M, range(24), [(kick, .8, 0, 'x.......x.......'), (rim, .5, .2, 'x..x..x...x.x...'), (hat, .4, .35, '..x...x...x...x.'), (lambda: conga(180), .5, -.35, 'x...x.xx..x.x.x.'), (lambda: conga(270), .4, -.2, '..x.....x....x..'), (lambda: cow(620), .22, .5, 'x...x...x...x...'), (lambda: shk(.45), .45, -.5, 'x.x.x.x.x.x.x.x.')])
    for b in range(24):
        r, c = ch[b % 4]; A = [c[0] + 12, c[1] + 12, c[2] + 12, c[1] + 12, c[2] + 12, c[0] + 24, c[2] + 12, c[1] + 12]; [M.add(pluck(n, .5, .8), b * 4 + i * .5, .5, -.45) for i, n in enumerate(A)]; [M.add(pluck(n, .22, .6), b * 4 + a, .2, .45) for a in (.5, 1.5, 2.5, 3.5) for n in c]; [M.add(bass(r - 24 + o, .42), b * 4 + a, .6) for a, o in ((0, 0), (1, 4), (1.5, 7), (2.5, 9), (3, 7), (3.5, 4))]
    mel = [(0, 84, .5), (.5, 83, .5), (1, 81, .5), (1.5, 79, 1), (3, 76, .5), (3.5, 79, .5), (4, 81, 1.5), (6, 84, .5), (6.5, 81, .5), (7, 77, 1), (8, 79, .5), (8.5, 83, .5), (9, 86, 1), (10.5, 83, .5), (11, 79, 1), (12, 76, .5), (12.5, 79, .5), (13, 84, 2)]
    for s in (4, 8, 16, 20): [M.add(pluck(n, max(.4, d * M.b * 1.4), 1.), s * 4 + a, .62, .1, .25) for a, n, d in mel]
    for s in (12,): [M.add(br2(n2(n), d * M.b) * np.exp(-T(d * M.b) / .8), s * 4 + a, .16, .2, .2) for a, n, d in mel if a < 16]
    M.out('m_highlife')
def piano():
    M = Mix(113, 24); ch = [[53, 60, 63, 67], [56, 60, 63, 67], [51, 58, 62, 65], [55, 58, 62, 65]]; ro = [29, 32, 27, 31]; drums(M, range(24), [(lambda: shk(.6), .55, .3, 'x.xxx.xxx.xxx.xx'), (rim, .4, -.3, '...x..x....x..x.')]); drums(M, [b for b in range(24) if b % 8 != 7 and b > 1], [(kick, .8, 0, 'x...x...x...x...'), (snare, .25, 0, '....x.......x...')])
    pat = [(0, 0), (.75, 12), (1.25, 0), (1.75, 7), (2.5, 12), (3, 0), (3.25, 3), (3.75, 0)]
    for b in range(24):
        c = ch[b % 4]; [M.add(rhodes(n + 12, 1.5 * M.b), b * 4 + a, .17, -.2, .35) for a in (0, 1.5, 3) for n in c]; [M.add(pad(n + 12, 4 * M.b), b * 4, .09, .3) for n in c]
        if b > 3: [M.add(logd(ro[b % 4] + o + (12 if b % 2 else 0) * (a > 2), .32), b * 4 + a, .8) for a, o in pat if rs.rand() > .12]
    for s in (8, 16): [M.add(lead(n, .5 * M.b * 1.5), s * 4 + a, .22, .2, .45) for a, n in ((1, 72), (1.5, 75), (2.5, 74), (5, 72), (5.5, 70), (6.5, 67), (9, 70), (9.5, 74), (10.5, 72), (13, 70), (13.5, 67), (14.5, 65))]
    M.out('m_log')
def night():
    M = Mix(86, 16); ch = [[50, 57, 60, 65, 69], [55, 59, 62, 65, 69], [48, 55, 59, 64, 67], [45, 55, 60, 64, 67]]; ro = [38, 31, 36, 33]; drums(M, range(16), [(kick, .7, 0, 'x.....x..x......'), (rim, .5, .1, '....x.......x...'), (hat, .25, .3, 'x.x.x.x.x.x.x.xx'), (lambda: conga(160), .25, -.4, '...x......x...x.')])
    for b in range(16): c = ch[b % 4]; [M.add(rhodes(n, 3 * M.b), b * 4 + i * .04, .3, -.15 + i * .08, .25) for i, n in enumerate(c)]; [M.add(rhodes(n, 1 * M.b), b * 4 + 2.5, .16, .2, .25) for n in c[2:]]; [M.add(bass(ro[b % 4] + o, d), b * 4 + a, .55) for a, o, d in ((0, 0, .7), (1.5, 0, .3), (2.25, 7, .4), (3.25, 12, .3))]
    for s, L in ((4, ((0, 76), (.75, 74), (1.5, 72), (3, 69), (4.5, 71), (5.25, 74), (6, 71), (8.5, 72), (9.25, 76), (10, 79), (12, 76), (13.5, 72))), (12, ((0, 81), (1.5, 79), (2.25, 76), (4, 74), (6, 71), (8, 72), (9.5, 74), (10.25, 76), (12, 72)))): [M.add(lead(n, .9 * M.b), s * 4 + a, .2, .15, .45) for a, n in L]
    M.out('m_night')
def chase():
    M = Mix(132, 16); drums(M, range(16), [(kick, 1, 0, 'x..x..x.x..x..x.'), (lambda: conga(140), .6, -.4, 'x.xx.xx.x.xx.xxx'), (lambda: conga(230), .5, .4, '..x..x..x.x..x..'), (lambda: shk(.6), .6, 0, 'xxxxxxxxxxxxxxxx'), (lambda: cow(700), .3, .3, 'x..x..x...x.x...'), (snare, .4, 0, '....x.......x...')])
    for b in range(16): r = [28, 28, 31, 27][b // 2 % 4]; [M.add(np.tanh(bass(r + 12 * (i % 4 == 3), .2) * 2), b * 4 + i * .5, .6) for i in range(8)]; [M.add(talk(*f), b * 4 + a, .55, .35) for a, f in ((1, (150, 260)), (1.75, (260, 180)), (2.5, (180, 300)), (3.25, (300, 140)))] if b % 2 else None
    for s in (4, 8, 12): [M.add(sum(br2(n2(n + k), .16) for k in (0, 7, 12)), s * 4 + a, .13, -.1, .3) for a, n in ((0, 52), (.75, 52), (1.5, 55), (4, 52), (4.75, 52), (5.5, 51), (8, 52), (8.75, 55), (9.5, 58), (12, 57), (12.75, 55), (13.5, 52))]
    M.out('m_chase')
detty(); highlife(); piano(); night(); chase()
