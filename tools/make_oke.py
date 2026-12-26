#!/usr/bin/env python3
"""Makes the pictures Oke Market wears: img/oke.webp (walls, shops, roofs, produce, cloth) and the two ground pictures.

Every slot has a painted version made here in code. A slot listed in PHOTOS uses a real photo instead:
cropped, straightened, cleaned of faces and plates, and painted over lightly so it sits next to the rest of the game.
Run:  python3 tools/make_oke.py   (needs numpy and opencv)   then   node tools/pack.mjs
"""
import json, os, sys
import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..'); T = 256; COLS, ROWS = 9, 8
cv2.setNumThreads(2)
# One name per square, left to right. "name*2" takes two squares side by side.
SLOTS = """win1 win2 win3 win4 win5 win6 win7 win8 win9
wall1 wall2 wall3 wall4 wall5 breeze door1 door2 door3
shop1 shop2 shop3 shop4 shop5 shop6 shut1 shut2 wall6
notsale*2 pwin1 pwin2 pwin3 pwin4 pwall1 mat1 carton
zinc1 zinc2 zinc3 zinc4 block1 plank1 plank2 bamboo sack1
tomato pepper onion yam orange plantain greens shombo melon
grain1 grain2 grain3 potato clothes rail stack1 stack2 net1
fabric1 fabric2 fabric3 fabric4 fabric5 cloth1 tarp1 basket pdoor""".split()
SRC = os.path.join(HERE, 'photos')  # the photos themselves are not kept here: tools/get_photos.py fetches them
PHOTOS = json.load(open(os.path.join(HERE, 'oke_photos.json')))

# ---------------------------------------------------------------- small helpers. Pictures are float RGB, 0 to 1.
def hx(s): s = s.lstrip('#'); return np.array([int(s[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)
def flat(c, h=T, w=None): return np.tile(hx(c) if isinstance(c, str) else np.asarray(c, np.float32), (h, w or h, 1)).astype(np.float32)
def noise(n, cell, seed, w=None):
    """Smooth noise that repeats at the edges, 0 to 1."""
    w = w or n; r = np.random.default_rng(seed); a = r.random((max(1, n // cell), max(1, w // cell)), np.float32); a = np.pad(a, 2, mode='wrap')
    b = cv2.resize(a, (a.shape[1] * cell, a.shape[0] * cell), interpolation=cv2.INTER_CUBIC); o = 2 * cell; return np.clip(b[o:o + n, o:o + w], 0, 1)
def fbm(n, seed, cells=(64, 32, 16, 8, 4), w=None):
    s = sum(noise(n, c, seed + i, w) * .5 ** i for i, c in enumerate(cells)); s -= s.min(); return s / s.max()
def mix(a, b, k): return a + (b - a) * (k[..., None] if isinstance(k, np.ndarray) and k.ndim == 2 else k)
def step(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def rect(im, c, x, y, w, h, k=1.):
    x0, y0, x1, y1 = [int(round(v)) for v in (x, y, x + w, y + h)]; x0, y0 = max(0, x0), max(0, y0)
    if x1 > x0 and y1 > y0: im[y0:y1, x0:x1] = mix(im[y0:y1, x0:x1], hx(c) if isinstance(c, str) else np.asarray(c, np.float32), k)
def line(im, c, p, q, w=1): cv2.line(im, tuple(int(v * 8) for v in p), tuple(int(v * 8) for v in q), tuple(float(v) for v in hx(c)), max(1, int(w)), cv2.LINE_AA, 3)
def shade_box(im, x, y, w, h, c, r=.25):
    """A lit little box: bright top edge, dark bottom and side."""
    c = hx(c) if isinstance(c, str) else np.asarray(c, np.float32); rect(im, c, x, y, w, h); rect(im, np.clip(c * 1.35 + .05, 0, 1), x, y, w, max(1, h * .12)); rect(im, c * .6, x, y + h - max(1, h * .1), w, max(1, h * .1)); rect(im, c * .72, x + w - max(1, w * .12), y, max(1, w * .12), h)

def ball(im, x, y, r, c, sy=1., ang=0., spec=.5, rough=0., seed=0, streak=0.):
    """One shaded fruit, drawn wrapped round the edges, with a soft shadow under it."""
    n = im.shape[0]; R = int(r * max(1, sy) + 7); g = np.arange(-R, R + 1, dtype=np.float32); X, Y = np.meshgrid(g, g); xi, yi = int(x), int(y); ca, sa = np.cos(ang), np.sin(ang); U = (X * ca + Y * sa) / (r * sy); V = (-X * sa + Y * ca) / r
    ix = (np.arange(-R, R + 1) + xi) % n; iy = (np.arange(-R, R + 1) + yi) % n; P = im[np.ix_(iy, ix)]
    sh = np.clip(1.25 - np.hypot((X - 2) / (r * sy + 4), (Y - 4) / (r + 4)), 0, 1); P = P * (1 - .38 * sh[..., None]); d = np.hypot(U, V); a = np.clip((1 - d) * r * .8, 0, 1); z = np.sqrt(np.clip(1 - d * d, 0, 1)); nx, ny = U * ca - V * sa, U * sa + V * ca
    l = np.clip(-.45 * nx - .62 * ny + .64 * z, 0, 1); c = np.asarray(c, np.float32); s = (.5 + .78 * l)[..., None] * c
    if streak: s = s * (1 + streak * np.sin(V * 9 + U * 1.5)[..., None])
    if rough: s = s * (1 + rough * (np.random.default_rng(seed).random(s.shape[:2]).astype(np.float32)[..., None] - .5))
    s = s + spec * np.clip(1 - np.hypot(nx + .36, ny + .46) * 3.1, 0, 1)[..., None] ** 1.6 + .05 * (1 - z)[..., None]; im[np.ix_(iy, ix)] = np.clip(mix(P, s, a), 0, 1)

def heap(seed, n, r, cols, bg='#3a1a10', sy=1., spec=.5, rough=.12, streak=0., stalk=None, spread=.35):
    q = np.random.default_rng(seed); im = flat(bg); g = int(np.sqrt(n)) + 1; pts = [((i + .5 + q.uniform(-spread, spread)) * T / g, (j + .5 + q.uniform(-spread, spread)) * T / g) for i in range(g) for j in range(g)]; pts += [(q.uniform(0, T), q.uniform(0, T)) for _ in range(n // 2)]; q.shuffle(pts)
    for i, (x, y) in enumerate(pts):
        c = hx(cols[q.integers(len(cols))]) * q.uniform(.82, 1.12); ra = q.uniform(*r); an = q.uniform(0, 3.14); ball(im, x, y, ra, c, sy if np.isscalar(sy) else q.uniform(*sy), an, spec * q.uniform(.5, 1), rough, i, streak)
        if stalk and q.random() < stalk[1]:
            for k in range(5): A = an + k * 1.257; line(im, stalk[0], (x, y), (x + np.cos(A) * ra * .42, y + np.sin(A) * ra * .42), 2)
    return im


LIT = []  # parts of the picture being made that light up at night: ('win' or 'shop', x, y, w, h)
# ---------------------------------------------------------------- the painted versions
def plaster(seed, base='#f3f0ea', dirt=1.):
    im = flat(base); im *= (1 + .07 * (fbm(T, seed) - .5) + .035 * (noise(T, 2, seed + 9) - .5))[..., None]; st = step(.55, .85, fbm(T, seed + 20, (64, 32, 16))) * .22 * dirt; im = mix(im, hx('#8d7b62'), st); q = np.random.default_rng(seed)
    for _ in range(int(7 * dirt)):
        x, w, h = q.integers(0, T), q.integers(3, 14), q.integers(60, 200); y0 = q.integers(0, 60); f = np.linspace(1, 0, h, dtype=np.float32)[:, None] * .22 * np.hanning(w + 2)[None, 1:-1].astype(np.float32); xs = (np.arange(w) + x) % T; ys = np.arange(y0, min(T, y0 + h)); im[np.ix_(ys, xs)] = mix(im[np.ix_(ys, xs)], hx('#4e4233'), f[:len(ys)])
    low = np.clip((np.arange(T, dtype=np.float32) - T * .8) / (T * .2), 0, 1)[:, None] * fbm(T, seed + 5, (32, 16, 8)); im = mix(im, hx('#7a6248'), low * .5 * dirt); pe = step(.86, .92, fbm(T, seed + 40, (32, 16, 8, 4))) * dirt; ed = np.clip(cv2.GaussianBlur(pe, (0, 0), 1.4) - pe * .5, 0, 1); im = mix(im, hx('#b3a695'), pe * .85); return mix(im, hx('#5b4d3e'), ed * .35 * dirt)
def cracks(im, seed, n=3):
    q = np.random.default_rng(seed)
    for _ in range(n):
        x, y, a = q.uniform(0, T), q.uniform(0, T), q.uniform(0, 6.3)
        for _ in range(q.integers(6, 16)): a += q.uniform(-.7, .7); l = q.uniform(5, 13); X, Y = x + np.cos(a) * l, y + np.sin(a) * l; line(im, '#6e6250', (x, y), (X, Y), 1); x, y = X, Y
    return im
def under(im, x, y, w, h=26, k=.42):
    y = int(y); h = min(int(h), T - y); f = np.linspace(k, 0, h, dtype=np.float32)[:, None] * np.ones(int(w), np.float32); im[y:y + h, int(x):int(x) + int(w)] = mix(im[y:y + h, int(x):int(x) + int(w)], hx('#2b2118'), f)
def louvre(im, x, y, w, h, seed, frame='#d9d2c4', bars=True, curtain=None):
    """A Lagos window: glass louvres, burglary bars, a sill and what the rain leaves under it."""
    q = np.random.default_rng(seed); rect(im, hx(frame) * .55, x - 9, y - 9, w + 20, h + 20, .55); rect(im, frame, x - 8, y - 8, w + 16, h + 16); rect(im, '#141a1e', x, y, w, h); LIT.append(('win', x, y, w, h))
    if curtain: cw = int(w * .42); X = np.arange(cw); s = (.75 + .25 * np.sin(X * .55))[None, :, None].astype(np.float32); im[y:y + h, x:x + cw] = hx(curtain) * s * .8
    n = int(h // 15)
    for i in range(n): Y = y + i * h / n; op = q.random() < .16; rect(im, '#a9c1c6' if not op else '#4f646b', x + 1, Y + 1, w - 2, h / n - (4 if not op else 9), .62); rect(im, '#e9f3f3', x + 1, Y + 1, w - 2, 1.6, .7)
    rect(im, hx(frame) * .8, x + w / 2 - 3, y, 6, h)
    if bars:
        for i in range(1, 9): line(im, '#2c2a28', (x + i * w / 9, y - 4), (x + i * w / 9, y + h + 4), 2)
        for j in (.3, .7): line(im, '#2c2a28', (x - 4, y + h * j), (x + w + 4, y + h * j), 2)
    rect(im, '#cfc6b5', x - 14, y + h + 8, w + 28, 9); under(im, x - 14, y + h + 17, w + 28, 40, .4); return im
def win(seed, kind):
    im = cracks(plaster(seed, dirt=.42), seed + 1, 1); q = np.random.default_rng(seed); cu = [None, '#b5474a', '#3f6f9e', '#d9a441', '#5d8a5a'][seed % 5]
    if kind == 0: louvre(im, 62, 52, 132, 112, seed, curtain=cu)
    if kind == 1: louvre(im, 26, 56, 84, 104, seed, curtain=cu); louvre(im, 146, 56, 84, 104, seed + 1)
    if kind == 2:  # window with an air conditioner on its bracket and its rust
        louvre(im, 34, 50, 110, 104, seed, curtain=cu); shade_box(im, 164, 150, 78, 52, '#d8d6cd'); rect(im, '#8b8a84', 170, 158, 46, 36)
        for i in range(8): rect(im, '#55544f', 170, 159 + i * 4.5, 46, 1.6)
        line(im, '#4a4a48', (228, 200), (228, 255), 3); under(im, 164, 202, 78, 50, .55)
    if kind == 3:  # laundry day
        louvre(im, 40, 34, 90, 118, seed, bars=False, curtain=cu); line(im, '#3b3b3b', (0, 62), (255, 70), 2)
        for i, c in enumerate(['#c8404a', '#2f7f86', '#e3b23c', '#f1ede4', '#3f559a', '#7b3f7a']): h = [70, 54, 84, 48, 76, 60][i]; X = 6 + i * 42; rect(im, '#20180f', X + 3, 68, 33, h, .25); shade_box(im, X, 64, 33, h, c); rect(im, hx(c) * .75, X + 14, 66, 3, h - 6, .7)
        rect(im, '#b1a692', 0, 196, T, 12); under(im, 0, 208, T - 1, 30, .5)
        for i in range(17): rect(im, '#8e8474', 4 + i * 15, 208, 5, 48)
    if kind == 4:  # veranda in shade
        rect(im, '#2a231c', 20, 30, 216, 178, .86); louvre(im, 48, 62, 66, 92, seed, curtain=cu); shade_box(im, 146, 56, 56, 152, '#6b4128'); rect(im, '#bdb29c', 0, 200, T, 14); under(im, 0, 214, T - 1, 24, .5)
        for i in range(12): shade_box(im, 6 + i * 21.4, 214, 10, 42, '#c9bfab')
    if kind == 5:  # breeze blocks beside a small window
        louvre(im, 126, 60, 98, 96, seed, curtain=cu)
        for i in range(3):
            for j in range(6): rect(im, '#3a3128', 30 + i * 25, 52 + j * 25, 18, 18); rect(im, '#cfc4b0', 37 + i * 25, 52 + j * 25, 4, 18); rect(im, '#cfc4b0', 30 + i * 25, 59 + j * 25, 18, 4)
    return im
def wall(seed): return cracks(plaster(seed, dirt=.8), seed + 1, 3)

def plank(seed, base, n=6):
    q = np.random.default_rng(seed); im = np.zeros((T, T, 3), np.float32); h = T / n
    for i in range(n): y0, y1 = int(i * h), int((i + 1) * h); g = cv2.resize(q.random((y1 - y0, 9)).astype(np.float32), (T, y1 - y0), interpolation=cv2.INTER_CUBIC); im[y0:y1] = hx(base) * q.uniform(.75, 1.12) * (.8 + .36 * g)[..., None]; rect(im, '#1c120a', 0, y1 - 3, T, 3, .8); rect(im, '#fff0d0', 0, y0, T, 1.5, .18); X = q.integers(30, T - 30); rect(im, '#1c120a', X, y0, 2, h, .6); [cv2.circle(im, (int(X + d), int(y0 + h / 2)), 2, (.1, .08, .06), -1, cv2.LINE_AA) for d in (-8, 9)]
    return np.clip(mix(im, hx('#5a4a39'), step(.55, .9, fbm(T, seed + 8, (64, 32, 16))) * .4), 0, 1)
def door(seed): im = plaster(seed, dirt=.45); shade_box(im, 74, 34, 108, 222, '#cbbfa9'); shade_box(im, 84, 44, 88, 212, '#70432a'); [shade_box(im, 92 + i * 38, 54 + j * 66, 32, 54, '#7f4f33') for i in range(2) for j in range(3)]; ball(im, 164, 156, 5, hx('#d9a93f'), 1, 0, .6); louvre(im, 14, 70, 36, 70, seed, bars=False); return im

def ankara(seed, a, b, c, d, kind):
    y, x = np.mgrid[0:T, 0:T].astype(np.float32); im = flat(a); g = 64
    if kind == 0:  # discs with dotted rings
        for i in range(5):
            for j in range(5):
                X, Y = i * g + (j % 2) * g // 2, j * g
                for r, k in ((29, b), (23, c), (17, a), (11, d), (5, b)): cv2.circle(im, (X, Y), r, tuple(float(v) for v in hx(k)), -1, cv2.LINE_AA)
                for t in range(12): cv2.circle(im, (int(X + 20 * np.cos(t * .5236)), int(Y + 20 * np.sin(t * .5236))), 2, tuple(float(v) for v in hx(d)), -1, cv2.LINE_AA)
    if kind == 1:  # zigzag bands
        z = np.abs((x / 32) % 2 - 1) * 26; v = ((y + z) / 10.67).astype(int) % 6; pal = [a, b, d, c, a, d]
        for k in range(6): im[v == k] = hx(pal[k])
        cv2.circle(im, (0, 0), 1, (0, 0, 0), -1)
    if kind == 2:  # leaves
        q = np.random.default_rng(seed)
        for i in range(4):
            for j in range(4):
                X, Y = i * 64 + 32, j * 64 + 32
                for t in range(6): A = t * 1.047 + (i + j) * .5; cv2.ellipse(im, (int(X + 17 * np.cos(A)), int(Y + 17 * np.sin(A))), (15, 6), np.degrees(A), 0, 360, tuple(float(v) for v in hx([b, c][t % 2])), -1, cv2.LINE_AA)
                cv2.circle(im, (X, Y), 6, tuple(float(v) for v in hx(d)), -1, cv2.LINE_AA); cv2.circle(im, (i * 64, j * 64), 4, tuple(float(v) for v in hx(d)), -1, cv2.LINE_AA)
    if kind == 3:  # adire, tied and dipped in indigo
        for i in range(3):
            for j in range(3): r = np.hypot((x - 43 - i * 85 + 128) % T - 128, (y - 43 - j * 85 + 128) % T - 128) + 5 * noise(T, 16, seed); w = np.clip(np.cos(r * .62), 0, 1) * np.exp(-(r / 34) ** 2) * 1.2; im = mix(im, hx(b), np.clip(w, 0, 1))
        im *= (.8 + .4 * fbm(T, seed))[..., None]
    fold = .86 + .2 * np.sin(x * 2 * np.pi / 85.33 + 1.2 * np.sin(y * 2 * np.pi / T)); return np.clip(im * fold[..., None] * (.95 + .1 * noise(T, 2, seed))[..., None], 0, 1)
def cloth(seed, stripe):
    im = flat('#f4f2ec'); y, x = np.mgrid[0:T, 0:T].astype(np.float32)
    if stripe: im[(x // 32).astype(int) % 2 == 1] *= .62
    im *= (.94 + .07 * np.sin(x * .049 * 2) + .05 * (noise(T, 2, seed) - .5))[..., None]; im = mix(im, hx('#8a7a60'), step(.55, .95, fbm(T, seed)) * .38); q = np.random.default_rng(seed); rect(im, '#d9d3c4', 150, 120, 44, 38, .7); [line(im, '#5b5140', p, r, 1) for p, r in (((150, 120), (194, 120)), ((194, 120), (194, 158)), ((194, 158), (150, 158)), ((150, 158), (150, 120)))]; rect(im, '#4d4435', 0, 0, T, 3, .5); return np.clip(im, 0, 1)
def tarp(seed):
    y, x = np.mgrid[0:T, 0:T].astype(np.float32); cr = np.abs(np.sin(x * .024 + 2.2 * noise(T, 64, seed)) * np.sin(y * .024 + 1.7 * noise(T, 64, seed + 1))); im = flat('#eceae4') * (.7 + .38 * fbm(T, seed + 3, (64, 32, 16)) + .1 * cr)[..., None]; im *= (1 + .05 * ((x // 2 + y // 2) % 2))[..., None]
    for k in (64, 128, 192): rect(im, '#ffffff', k, 0, 2, T, .25); rect(im, '#000000', k + 2, 0, 2, T, .18); rect(im, '#ffffff', 0, k, T, 2, .2); rect(im, '#000000', 0, k + 2, T, 2, .16)
    return np.clip(mix(im, hx('#5a4a36'), step(.62, .95, fbm(T, seed + 9)) * .5), 0, 1)
def clothes(seed):
    q = np.random.default_rng(seed); im = flat('#2b2430'); pal = ['#c23b4b', '#2f6fa8', '#e7b53c', '#efe9dc', '#3f8a5c', '#7d4a93', '#1f2430', '#e07a3a', '#6fb1c9', '#d98aa8', '#8a6a4a']
    for i in range(110):
        x, y, w, h, a = q.uniform(0, T), q.uniform(0, T), q.uniform(26, 58), q.uniform(14, 34), q.uniform(-1.2, 1.2); c = hx(pal[q.integers(len(pal))]) * q.uniform(.8, 1.1)
        for ox in (-T, 0, T):
            for oy in (-T, 0, T):
                if not (-70 < x + ox < T + 70 and -70 < y + oy < T + 70): continue
                B = cv2.boxPoints(((x + ox, y + oy), (w, h), np.degrees(a))); cv2.fillConvexPoly(im, (B + (2, 5)).astype(np.int32), tuple(float(v) for v in c * .25), cv2.LINE_AA); cv2.fillConvexPoly(im, B.astype(np.int32), tuple(float(v) for v in c), cv2.LINE_AA); m = (B[0] + B[1]) / 2, (B[2] + B[3]) / 2; cv2.line(im, tuple(int(v) for v in m[0]), tuple(int(v) for v in m[1]), tuple(float(v) for v in np.clip(c * 1.3, 0, 1)), 2, cv2.LINE_AA); cv2.line(im, tuple(int(v) for v in B[1]), tuple(int(v) for v in B[2]), tuple(float(v) for v in c * .6), 2, cv2.LINE_AA)
    return im
def basket(seed):
    y, x = np.mgrid[0:T, 0:T].astype(np.float32); u, v = x / 16, y / 10.667; o = (u.astype(int) + v.astype(int)) % 2; fu, fv = u % 1 - .5, v % 1 - .5; s = np.where(o == 0, 1 - 1.5 * fv ** 2 - .9 * fu ** 2, .72 - 1.1 * fu ** 2 - .8 * fv ** 2); q = np.random.default_rng(seed); k = q.uniform(.78, 1.15, (T // 10 + 2, 17))[v.astype(int), u.astype(int)]; im = flat('#c99a55') * (s * k)[..., None]; im = mix(im, hx('#6b4422'), step(.55, .9, fbm(T, seed)) * .45); rect(im, '#e2bd7c', 0, 0, T, 12, .8); rect(im, '#59391c', 0, 12, T, 3, .8); return np.clip(im * (1 + .1 * (noise(T, 2, seed) - .5))[..., None], 0, 1)
def net(seed):
    im = heap(seed, 150, (15, 20), ['#8a3a58', '#a34d63', '#7a2f4f', '#b56a6f'], '#2a0f18', streak=.1); y, x = np.mgrid[0:T, 0:T].astype(np.float32); m = np.maximum(np.clip(1.6 - np.abs((x + y) % 14.22 - 7.1), 0, 1), np.clip(1.6 - np.abs((x - y) % 14.22 - 7.1), 0, 1)); return mix(im * .9, hx('#d8322f'), m * .85)
def mat(seed): y, x = np.mgrid[0:T, 0:T].astype(np.float32); im = flat('#cdb27a') * (.78 + .26 * np.abs(np.sin(y * np.pi / 8)) + .06 * ((x // 21.33 + y // 8) % 2))[..., None]; [rect(im, c, X, 0, 9, T, .7) for X, c in ((22, '#8d2f3c'), (38, '#2f6b52'), (208, '#2f6b52'), (224, '#8d2f3c'))]; return np.clip(mix(im, hx('#6e5530'), step(.5, .95, fbm(T, seed)) * .45), 0, 1)
def carton(seed): im = flat('#bd9258') * (.88 + .2 * fbm(T, seed))[..., None]; rect(im, '#d9b57c', 104, 0, 48, T, .5); rect(im, '#8d6636', 0, 126, T, 4, .8); [line(im, '#7c4a2a', (30 + i * 9, 180), (30 + i * 9, 206), 3) for i in range(5)]; rect(im, '#7c4a2a', 176, 176, 48, 34, .5); return np.clip(mix(im, hx('#5b4325'), step(.6, .95, fbm(T, seed + 3)) * .5), 0, 1)

PAINT = {
    'pwin1': lambda: win(11, 0), 'pwin2': lambda: win(18, 1), 'pwin3': lambda: win(25, 2), 'pwin4': lambda: win(32, 3), 'pwall1': lambda: wall(3), 'pdoor': lambda: door(44),
    'plank1': lambda: plank(42, '#9a6d43'), 'plank2': lambda: plank(43, '#7b6a58', 5), 'clothes': lambda: clothes(68), 'net1': lambda: net(73), 'mat1': lambda: mat(74), 'carton': lambda: carton(75), 'cloth1': lambda: cloth(65, 0), 'tarp1': lambda: tarp(67), 'basket': lambda: basket(71),
    'fabric1': lambda: ankara(61, '#d8472b', '#f3c13a', '#1f4f8f', '#fff2d8', 0), 'fabric2': lambda: ankara(62, '#1c6e6a', '#f0b429', '#c2334d', '#fdf0d5', 1), 'fabric3': lambda: ankara(63, '#5b1f63', '#f29a2e', '#3aa678', '#ffe9b8', 2), 'fabric4': lambda: ankara(64, '#22407f', '#dfe8f3', '#22407f', '#dfe8f3', 3)}



# ---------------------------------------------------------------- real photos
def paint_over(im, k=1.):
    """Edge-keeping smoothing so a photo reads as painted, then a little more colour."""
    a = (np.clip(im, 0, 1) * 255).astype(np.uint8)
    for _ in range(2): a = cv2.bilateralFilter(a, 7, 32 * k, 5)
    h = cv2.cvtColor(a, cv2.COLOR_RGB2HSV).astype(np.float32); h[..., 1] = np.clip(h[..., 1] * 1.14, 0, 255); return cv2.cvtColor(h.astype(np.uint8), cv2.COLOR_HSV2RGB).astype(np.float32) / 255
def tileable(im, m=.18):
    """Blend the edges so the picture can repeat."""
    n = im.shape[0]; b = int(n * m); r = np.linspace(0, 1, b, dtype=np.float32); r = r * r * (3 - 2 * r)
    for ax in (0, 1):
        im = np.moveaxis(im, ax, 0); c = im[:n - b].copy(); c[:b] = c[:b] * r[:, None, None] + im[n - b:] * (1 - r[:, None, None]); im = np.moveaxis(c, 0, ax)
    return cv2.resize(im, (n, n), interpolation=cv2.INTER_CUBIC)
def photo(p, n=T, wide=1):
    """Cut a piece out of a photo, straighten it, tidy it up and paint over it."""
    im = cv2.cvtColor(cv2.imread(os.path.join(SRC, p['file'] + '.jpg')), cv2.COLOR_BGR2RGB); H, W = im.shape[:2]; q = p['quad']; q = [(q[0], q[1]), (q[2], q[1]), (q[2], q[3]), (q[0], q[3])] if np.isscalar(q[0]) else q; w = n * wide; k = 2
    m = cv2.getPerspectiveTransform(np.float32([(x * W, y * H) for x, y in q]), np.float32([(0, 0), (w * k, 0), (w * k, n * k), (0, n * k)])); im = cv2.warpPerspective(im, m, (w * k, n * k), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT); im = cv2.resize(im, (w, n), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    if p.get('grey'): im = mix(im, np.repeat(im.mean(2, keepdims=True), 3, 2), .7 * p['grey'])
    if p.get('even'): lo = cv2.GaussianBlur(im, (0, 0), n * .2, borderType=cv2.BORDER_REFLECT); im = np.clip(im * (lo.mean((0, 1)) / np.maximum(lo, .04)) ** p['even'], 0, 1)
    if p.get('words'): im = cv2.medianBlur((im * 255).astype(np.uint8), 5).astype(np.float32) / 255  # packets stay, brand names go
    for x, y, a, b in p.get('smudge', []): f = np.zeros((n, w), np.float32); f[y:y + b, x:x + a] = 1; im = mix(im, cv2.GaussianBlur(im, (0, 0), 7), cv2.GaussianBlur(f, (0, 0), 5))  # faces and logos on packets
    for x, y, a, b in p.get('shade', []): f = np.zeros((n, w), np.float32); f[y:y + b, x:x + a] = 1; im = mix(im, np.full_like(im, .045), cv2.GaussianBlur(f, (0, 0), 2) * .97)  # somebody standing at the back of the shop: leave only the dark
    if p.get('mosaic'): h = cv2.resize(im, (w // 2, n // 2), interpolation=cv2.INTER_AREA); h = np.hstack([h, h[:, ::-1]]); im = np.vstack([h, h[::-1]])
    if p.get('contrast'): im = np.clip((im - im.mean()) * p['contrast'] + im.mean(), 0, 1)
    if p.get('level'): l = float(np.percentile(im.max(2), 78)); im = np.clip(im * np.clip(p['level'] * 1.12 / max(l, .05), .6, 2.1), 0, 1)
    if p.get('tile'): im = tileable(im)
    if p.get('heal'): f = np.zeros((n, w), np.uint8); [cv2.circle(f, (x, y), r, 255, -1) for x, y, r in p['heal']]; im = cv2.inpaint((im * 255).astype(np.uint8), f, 6, cv2.INPAINT_TELEA).astype(np.float32) / 255; im = np.clip(im + (np.random.default_rng(1).random((n, w, 1)).astype(np.float32) - .5) * .07 * (f > 0)[..., None], 0, 1)  # lift out things the eye would spot repeating
    return np.clip(paint_over(im, p.get('paint', 1)), 0, 1)

def lights(im):
    """What this picture looks like when only its lamps are on."""
    g = np.zeros_like(im); lum = im.mean(2, keepdims=True)
    for kind, x, y, w, h in LIT:
        a = (slice(int(y), int(y + h)), slice(int(x), int(x + w)))
        if kind != 'win': g[a] = np.clip(im[a] * 1.7 + .06, 0, 1); continue
        l = cv2.GaussianBlur(lum[a][..., 0], (0, 0), 1.2); lo, hi = np.percentile(l, (6, 94)); l = np.clip((l - lo) / max(hi - lo, .05), 0, 1); H, W = l.shape; yy, xx = np.mgrid[0:H, 0:W]
        bulb = np.exp(-(((xx / W - .56) / .5) ** 2 + ((yy / H - .3) / .62) ** 2)); g[a] = ((.16 + .84 * l) * (.3 + .7 * bulb))[..., None] * np.array([1, .9, .74])  # warm near the bulb, bars and frames stay dark
    return g
def main():
    miss = sorted({p['file'] for p in PHOTOS.values() if not os.path.exists(os.path.join(SRC, p['file'] + '.jpg'))})
    if miss: sys.exit(f'{len(miss)} photos are not here yet. Run: python3 tools/get_photos.py')
    os.makedirs(os.path.join(ROOT, 'img'), exist_ok=True); sheet = np.full((ROWS * T, COLS * T, 3), .5, np.float32); glow = np.zeros_like(sheet); cells = {}; at = 0
    for k in SLOTS:
        k, w = (k.split('*') + ['1'])[:2]; w = int(w); c, r = at % COLS, at // COLS; at += w; LIT.clear(); im = photo(PHOTOS[k], T, w) if k in PHOTOS else PAINT[k](); assert im.shape == (T, T * w, 3), (k, im.shape); LIT.extend(tuple(l) for l in PHOTOS.get(k, {}).get('lit', [])); a = (slice(r * T, (r + 1) * T), slice(c * T, (c + w) * T)); sheet[a] = im; glow[a] = lights(im); cells[k] = [c, r, w] if w > 1 else [c, r]
    assert at <= COLS * ROWS, at
    save = lambda im, f, q: cv2.imwrite(os.path.join(ROOT, 'img', f), cv2.cvtColor((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_WEBP_QUALITY, q])
    save(sheet, 'oke.webp', 84); save(cv2.resize(glow, (COLS * T // 2, ROWS * T // 2), interpolation=cv2.INTER_AREA), 'oke-glow.webp', 74)
    G = {k: photo(PHOTOS[k], 512) for k in ('dirt', 'tar')}; mean = {k: [round(float(v), 4) for v in (np.where(G[k] <= .04045, G[k] / 12.92, ((G[k] + .055) / 1.055) ** 2.4)).mean((0, 1))] for k in G}
    for k in G: save(G[k], f'oke-{k}.webp', 84)
    open(os.path.join(ROOT, 'js', 'view', 'oketiles.js'), 'w').write(f'// Made by tools/make_oke.py: where each picture sits on img/oke.webp.\nexport const COLS = {COLS}, ROWS = {ROWS}, CELLS = ' + json.dumps(cells) + ', MEAN = ' + json.dumps(mean) + ';\n')
    print(len(cells), 'pictures,', len([k for k in cells if k in PHOTOS]) + 2, 'from photos;', {f: f"{os.path.getsize(os.path.join(ROOT, 'img', f)) // 1024} KB" for f in ('oke.webp', 'oke-glow.webp', 'oke-dirt.webp', 'oke-tar.webp')})
if __name__ == '__main__': main()
