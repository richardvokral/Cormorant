"""Kormorán velký: model, kostra, pózy a textury. Spuštění viz blender/README.md

Souřadnice v Blenderu: +Y dopředu, +X vpravo, +Z nahoru. Po exportu do glTF z toho je dopředu -Z, jak čeká hra.
Klidová póza = plachtění s nataženým krkem. Pózy `fold` (složená křídla) a `dry` (sušení) jsou jednosnímkové akce,
hra mezi nimi plynule míchá a mávání přidává sama.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
GLB = os.path.join(ROOT, 'src', 'assets', 'cormorant.glb')
TMP = os.environ.get('CORMORANT_TMP', os.path.join(ROOT, '.shots'))
PREVIEW = '--preview' in sys.argv
rng = np.random.default_rng(7)

# ---------------------------------------------------------------- tvar těla
# y, střed z, poloměr do stran, nahoru, dolů
PROFILE = np.array([
    [-0.345, 0.004, 0.010, 0.008, 0.010], [-0.29, 0.002, 0.044, 0.028, 0.034], [-0.19, -0.002, 0.082, 0.062, 0.074],
    [-0.06, -0.006, 0.110, 0.086, 0.104], [0.07, -0.006, 0.114, 0.090, 0.108], [0.17, 0.002, 0.097, 0.083, 0.092],
    [0.25, 0.010, 0.071, 0.068, 0.070], [0.32, 0.015, 0.050, 0.051, 0.052], [0.40, 0.017, 0.040, 0.041, 0.041],
    [0.50, 0.017, 0.0345, 0.036, 0.036], [0.56, 0.018, 0.0345, 0.036, 0.036], [0.60, 0.021, 0.0375, 0.038, 0.038],
    [0.635, 0.022, 0.0355, 0.034, 0.037], [0.665, 0.018, 0.0285, 0.025, 0.033], [0.69, 0.012, 0.0205, 0.0165, 0.024],
    [0.712, 0.009, 0.0135, 0.0115, 0.0145],
])
Y0, Y1 = PROFILE[0, 0], PROFILE[-1, 0]


def catmull(tab, x):
    k = tab[:, 0]
    i = int(np.clip(np.searchsorted(k, x) - 1, 0, len(k) - 2))
    p = [tab[max(i - 1, 0)], tab[i], tab[i + 1], tab[min(i + 2, len(k) - 1)]]
    t = (x - k[i]) / (k[i + 1] - k[i])
    h = k[i + 1] - k[i]
    m1 = (p[2] - p[0]) / max(p[2][0] - p[0][0], 1e-6) * h
    m2 = (p[3] - p[1]) / max(p[3][0] - p[1][0], 1e-6) * h
    return ((2 * t**3 - 3 * t**2 + 1) * p[1] + (t**3 - 2 * t**2 + t) * m1 + (-2 * t**3 + 3 * t**2) * p[2] + (t**3 - t**2) * m2)[1:]


# Hlava dostane v textuře víc místa než trup
def y_of_u(u):
    return np.interp(u, [0, 0.52, 0.72, 1], [Y0, 0.30, 0.54, Y1])


# ---------------------------------------------------------------- textura
W, H = 2048, 1024


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def srgb(h):
    return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], float) / 255


def mix(a, b, t):
    return a * (1 - t[..., None]) + b * t[..., None]


def value_noise(w, h, cx, cy, seed):
    g = np.random.default_rng(seed).random((cy, cx))
    x, y = np.arange(w) / w * cx, np.arange(h) / h * cy
    i, j = x.astype(int), y.astype(int)
    f, k = (x - i)[None], (y - j)[:, None]
    f, k = f * f * (3 - 2 * f), k * k * (3 - 2 * k)
    q = lambda a, b: g[np.ix_(b % cy, a % cx)]
    return (q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - k) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * k


def paint():
    col = np.zeros((H, W, 3))
    hgt = np.full((H, W), 0.5)
    rough = np.full((H, W), 0.5)

    # --- trup: x = délka (u), y = úhel; 0.5 = hřbet, 0/1 = břicho
    N = 1024
    u = (np.arange(N) + 0.5) / N
    Yp = np.broadcast_to(y_of_u(u)[None, :], (H, N))
    v = np.broadcast_to(((np.arange(H) + 0.5) / H)[:, None], (H, N))
    ang = (v - 0.5) * 2 * np.pi  # 0 = hřbet
    back = smooth(-0.25, 0.75, np.cos(ang))

    # Šupinovité překrývání pírek, přední leží na zadních
    best = np.full((H, N), -1.0)
    side = np.zeros((H, N))
    ident = np.zeros((H, N))
    step, length, around = 0.021, 0.047, 30
    row = np.floor((Yp - Y0) / step)
    for j in range(0, 4):
        r = row + j
        t = (r * step + Y0 + step * 0.0 - Yp + 0.0) / length
        off = (r % 2) * 0.5
        c = v * around + off
        cell = np.floor(c)
        lat = (c - cell - 0.5) * 2
        half = 1.18 * np.sqrt(np.clip(1 - np.clip((t - 0.35) / 0.65, 0, 1) ** 2.2, 0, 1))
        inside = (t >= 0) & (t < 1) & (np.abs(lat) < half) & (t > best)
        best = np.where(inside, t, best)
        side = np.where(inside, lat, side)
        ident = np.where(inside, np.sin(r * 12.9898 + (cell % around) * 78.233) * 43758.5453 % 1, ident)
    t = np.clip(best, 0, 1)
    edge = smooth(0.72, 0.93, np.sqrt(np.clip((t - 0.3) / 0.7, 0, 1) ** 2 + (side * 0.62) ** 2))
    shaft = np.exp(-(side / 0.07) ** 2) * (1 - t)

    ink, teal, bronze, dark = srgb(0x12181C), srgb(0x17343A), srgb(0x5E4B33), srgb(0x07090B)
    n1 = value_noise(N, H, 14, 9, 1)
    n2 = value_noise(N, H, 180, 160, 2)
    base = mix(np.broadcast_to(ink, (H, N, 3)), teal, 0.25 + 0.55 * n1)
    mantle = back * smooth(-0.30, -0.12, Yp) * (1 - smooth(0.17, 0.27, Yp))
    base = mix(base, bronze * (0.75 + 0.5 * ident[..., None]), mantle * 0.85)
    scale_amt = 0.35 + 0.65 * mantle
    scale_amt *= 1 - 0.75 * smooth(0.28, 0.4, Yp)
    base = mix(base, dark, edge * scale_amt * 0.85)
    base *= (1 + 0.25 * shaft * mantle)[..., None]
    # Krk a hlava: jemné vlasové pírko
    fine = value_noise(N, H, 60, 256, 3)
    neck = smooth(0.26, 0.36, Yp)
    base *= (1 + (fine - 0.5) * 0.5 * neck + (n2 - 0.5) * 0.12)[..., None]
    # Bílá tvář a hrdlo, žlutá holá kůže u zobáku
    wob = (n2 - 0.5) * 0.016 + (value_noise(N, H, 40, 40, 5) - 0.5) * 0.012
    below = np.abs(np.abs(ang) - np.pi)  # 0 = přímo dole
    cheek = smooth(0.604, 0.618, Yp + wob - 0.012 * below) * (1 - smooth(1.62, 1.86, below + wob * 14))
    base = mix(base, srgb(0xEDE8DA) * (0.9 + 0.12 * fine[..., None]), cheek)
    gular = smooth(0.648, 0.656, Yp + wob * 0.4 - 0.006 * np.abs(below - 0.7)) * (1 - smooth(1.55, 1.72, below))
    base = mix(base, srgb(0xE8A02E) * (0.88 + 0.24 * n2[..., None]), gular)
    ring = np.exp(-(((Yp - 0.650) / 0.0135) ** 2 + ((np.abs(ang) - 1.13) / 0.34) ** 2) ** 3)
    base = mix(base, srgb(0x2A3436), ring * 0.8)
    col[:, :N] = np.clip(base, 0, 1)
    hgt[:, :N] = 0.5 + (0.30 * (1 - t) - 0.22 * edge + 0.06 * shaft) * scale_amt + (fine - 0.5) * 0.10 * neck
    rough[:, :N] = 0.40 + 0.18 * edge + 0.12 * cheek - 0.05 * gular

    # --- pera: tři sloupce (letka, loketní letka, krovka), špička nahoře
    cw = 256
    for k in range(3):
        x0 = N + k * cw
        a = np.broadcast_to(((np.arange(cw) + 0.5) / cw * 2 - 1)[None], (H, cw))
        s = np.broadcast_to(((np.arange(H) + 0.5) / H)[:, None], (H, cw))
        rach = [-0.3, -0.12, 0.0][k]
        d = np.abs(a - rach)
        barb = 0.5 + 0.5 * np.sin((s * 190 - d * 34) + 2.5 * value_noise(cw, H, 4, 30, 20 + k))
        streak = value_noise(cw, H, 5, 46, 30 + k)
        rim = np.maximum(smooth(0.80, 0.97, np.abs(a)), smooth(0.90, 0.985, s))
        if k == 2:
            c = mix(np.broadcast_to(srgb(0x4E3F2C), (H, cw, 3)), srgb(0x705A3C), 0.8 * streak)
            rim = np.maximum(smooth(0.60, 0.80, np.abs(a)), smooth(0.80, 0.92, s))
            c = mix(c, srgb(0x080B0D), rim * 0.95)
        else:
            c = mix(np.broadcast_to(srgb(0x14191C), (H, cw, 3)), srgb([0x202B2E, 0x2B2D29][k]), streak)
            c = mix(c, srgb(0x0B0F11), rim * 0.65)
        c = c * (0.86 + 0.24 * barb)[..., None]
        sh = np.exp(-(d / 0.028) ** 2) * (1 - 0.6 * s)
        c = mix(c, srgb(0x8A7A62) if k == 2 else srgb(0x59564C), sh * 0.8)
        col[:, x0:x0 + cw] = np.clip(c, 0, 1)
        hgt[:, x0:x0 + cw] = 0.45 + 0.10 * barb + 0.4 * np.exp(-(d / 0.045) ** 2)
        rough[:, x0:x0 + cw] = 0.42 + 0.10 * streak

    # --- vzorky: zobák, nohy, oko, zornička
    x0 = N + 3 * cw
    s = (np.arange(512) + 0.5) / 512
    bill = mix(np.broadcast_to(srgb(0xD8A045), (512, 3)), srgb(0xA39C86), smooth(0.03, 0.2, s))
    bill = mix(bill, srgb(0x4A463C), smooth(0.66, 1, s))
    col[:512, x0:] = bill[:, None] * (0.88 + 0.2 * value_noise(cw, 512, 30, 8, 40))[..., None]
    rough[:512, x0:] = 0.32
    col[512:768, x0:] = srgb(0x25282B) * (0.8 + 0.5 * value_noise(cw, 256, 26, 26, 41))[..., None]
    hgt[512:768, x0:] = 0.5 + 0.2 * value_noise(cw, 256, 40, 40, 42)
    col[768:896, x0:] = srgb(0x1FB894)
    rough[768:, x0:] = 0.08
    col[896:, x0:] = srgb(0x030404)

    # Řádek 0 pole = v 0 v UV, obrázek je shora dolů
    def save(a, name, size=None):
        im = Image.fromarray((np.clip(a[::-1], 0, 1) * 255).astype(np.uint8))
        if size:
            im = im.resize(size, Image.LANCZOS)
        p = os.path.join(TMP, name)
        im.save(p)
        return p

    gx = (np.roll(hgt, 1, 1) - np.roll(hgt, -1, 1)) * 2.2
    gy = (np.roll(hgt, 1, 0) - np.roll(hgt, -1, 0)) * 2.2
    n = np.dstack([gx, gy, np.ones_like(gx)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    orm = np.dstack([np.ones_like(rough), rough, np.zeros_like(rough)])
    return save(col, 'bird_color.png'), save(n * 0.5 + 0.5, 'bird_normal.png', (1024, 512)), save(orm, 'bird_rough.png', (512, 256))


# ---------------------------------------------------------------- stavba sítě
class Build:
    def __init__(self):
        self.v, self.f, self.uv, self.w = [], [], [], []

    def vert(self, p, uv, w):
        self.v.append(tuple(p))
        self.uv.append(uv)
        self.w.append(w)
        return len(self.v) - 1

    def grid(self, rows, flip=False):
        for a, b in zip(rows, rows[1:]):
            for i in range(len(a) - 1):
                q = (a[i], a[i + 1], b[i + 1], b[i])
                self.f.append(q[::-1] if flip else q)


B = Build()
BONES = {}  # jméno: (rodič, hlava, konec)


def bone(name, parent, head, tail):
    BONES[name] = (parent, Vector(head), Vector(tail))


SPINE = [('body', -0.05), ('neckA', 0.25), ('neckB', 0.36), ('neckC', 0.47), ('head', 0.57)]


def spine_weights(y):
    """Plynulý přechod mezi obratli, aby se krk ohýbal bez zlomů."""
    if y < -0.27:
        return {'tail': 1.0} if y < -0.33 else {'body': 0.5, 'tail': 0.5}
    w, soft = {'body': 1.0}, 0.05
    for name, at in SPINE[1:]:
        t = float(smooth(at - soft, at + soft, y))
        if t > 0:
            w = {k: x * (1 - t) for k, x in w.items()}
            w[name] = t
    return {k: x for k, x in w.items() if x > 0.001}


def body():
    bone('base', None, (0, 0, 0), (0, 0.1, 0))
    bone('body', 'base', (0, 0, 0), (0, 0.25, 0))
    bone('neckA', 'body', (0, 0.25, 0.010), (0, 0.36, 0.016))
    bone('neckB', 'neckA', (0, 0.36, 0.016), (0, 0.47, 0.017))
    bone('neckC', 'neckB', (0, 0.47, 0.017), (0, 0.57, 0.018))
    bone('head', 'neckC', (0, 0.57, 0.018), (0, 0.66, 0.018))
    bone('tail', 'body', (0, -0.26, 0.005), (0, -0.4, 0.005))
    us = np.concatenate([np.linspace(0, 0.52, 20), np.linspace(0.52, 0.72, 13)[1:], np.linspace(0.72, 1, 16)[1:]])
    rows, n = [], 24
    for u in us:
        y = float(y_of_u(u))
        zc, rx, up, dn = catmull(PROFILE, y)
        # Plošší temeno a výraznější tváře
        headness = float(smooth(0.6, 0.63, y) * (1 - smooth(0.66, 0.7, y)))
        row = []
        for i in range(n + 1):
            a = (i / n - 0.5) * 2 * math.pi
            c, s = math.cos(a), math.sin(a)
            r = up if c > 0 else dn
            p = 1 - 0.14 * headness * max(c, 0) ** 4
            row.append(B.vert((s * rx * (1 + 0.05 * headness * max(0, 1 - abs(c) * 2)), y, zc + c * r * p), (u * 0.5, i / n), spine_weights(y)))
        rows.append(row)
    B.grid(rows, flip=False)


def swatch(x, y):  # x, y v 0..1 uvnitř sloupce vzorků
    return (0.875 + 0.125 * x, y)


def tube(points, radii, wfun, uvfun, n=8, squash=1.0):
    rows = []
    for i, p in enumerate(points):
        p = Vector(p)
        d = (Vector(points[min(i + 1, len(points) - 1)]) - Vector(points[max(i - 1, 0)])).normalized()
        a = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))).normalized()
        b = a.cross(d)
        rows.append([B.vert(p + (a * math.cos(t) + b * math.sin(t) * squash) * radii[i], uvfun(i / (len(points) - 1), j / n), wfun(i / (len(points) - 1)))
                     for j, t in enumerate(np.linspace(0, 2 * math.pi, n + 1))])
    B.grid(rows, flip=True)


def head_parts():
    hw = {'head': 1.0}
    uv = lambda s, a: swatch(0.1 + 0.8 * a, 0.01 + s * 0.47)
    # Horní čelist s hákem a dolní čelist
    up = [(0, 0.692, 0.0145), (0, 0.72, 0.0125), (0, 0.75, 0.0105), (0, 0.785, 0.009), (0, 0.805, 0.0082), (0, 0.8135, 0.0050), (0, 0.8155, -0.0015), (0, 0.8145, -0.0065)]
    tube(up, [0.0125, 0.0098, 0.0078, 0.0066, 0.0062, 0.0052, 0.0034, 0.0006], lambda s: hw, uv, 10, 0.86)
    low = [(0, 0.692, 0.0040), (0, 0.72, 0.0042), (0, 0.76, 0.0036), (0, 0.8, 0.0030), (0, 0.806, 0.0030)]
    tube(low, [0.0118, 0.0088, 0.0065, 0.0046, 0.001], lambda s: hw, uv, 8, 0.62)
    for s in (-1, 1):
        for r, cx, vv, off in ((0.0080, 0.0262, 0.81, 0), (0.0050, 0.0302, 0.94, 0)):
            c = Vector((s * cx, 0.651, 0.0325))
            rows = []
            for i in range(7):
                th = math.pi * i / 6
                rows.append([B.vert(c + Vector((s * math.cos(th) * r * 0.86, math.sin(th) * math.cos(p) * r, math.sin(th) * math.sin(p) * r)), swatch(0.5, vv), hw)
                             for p in np.linspace(0, 2 * math.pi, 11)])
            B.grid(rows, flip=s < 0)


FEATHER = {'prim': 0, 'sec': 1, 'cov': 2}


def feather(root, ang, L, wid, kind, w, lead=0.5, droop=0.05, z_tip=0.0, segs=6, sharp=1.0, tilt=0.0, mirror=1):
    """Pero jako prohnutá plocha s brkem uprostřed. `ang` ve stupních v rovině křídla (0 = +X, -90 = dozadu)."""
    a = math.radians(ang)
    d, s = Vector((math.cos(a), math.sin(a), 0)), Vector((math.sin(a), -math.cos(a), 0))  # s míří k odtokové hraně
    root = Vector(root)
    rows, col = [], FEATHER[kind]
    for i in range(segs + 1):
        t = i / segs
        tt = 1 - (1 - t) ** 1.35  # hustší síť u špičky
        base = min(1, 0.42 + tt * 2.2)
        tip = max(0.0, 1 - max(0, (tt - (0.45 if kind == 'cov' else 0.72)) / (0.55 if kind == 'cov' else 0.28)) ** (2.2 * sharp)) ** 0.5
        h = wid * base * tip
        c = root + d * (L * tt) + Vector((0, 0, -droop * L * tt * tt + z_tip * tt))
        row = []
        for x in (-1, 0, 1):
            k = (lead if x < 0 else 1 - lead) * 2 * abs(x)
            p = c + s * (x * h * k * 0.5) + Vector((0, 0, -0.10 * h * abs(x) + tilt * x * h * 0.5))
            p.x *= mirror
            row.append(B.vert(p, (0.5 + (col + 0.5 + x * 0.485 * (0.25 + 0.75 * base * max(tip, 0.3))) / 8, 0.01 + 0.98 * tt), w))
        rows.append(row)
    B.grid(rows, flip=mirror < 0)


# Kostra pravého křídla: rameno, loket, zápěstí, konec ruky
SH, EL, WR, HA = Vector((0.070, 0.135, 0.046)), Vector((0.305, 0.095, 0.058)), Vector((0.565, 0.150, 0.056)), Vector((0.715, 0.128, 0.050))
N_PRIM, N_SEC, N_TER = 10, 13, 5
WING = []  # (jméno pera, klidový úhel, článek)


def wing(m):
    S = 'R' if m > 0 else 'L'
    M = lambda p: (p[0] * m, p[1], p[2])
    bone('hum' + S, 'body', M(SH), M(EL))
    bone('uln' + S, 'hum' + S, M(EL), M(WR))
    bone('hand' + S, 'uln' + S, M(WR), M(HA))

    def group(prefix, n, a, b, seg, angle, length, width, kind, lead, z0):
        for i in range(n):
            t = i / (n - 1)
            p = a.lerp(b, t)
            ang, L, wd = angle(t), length(t), width(t)
            name = f'{prefix}{i}{S}'
            tip = p + Vector((math.cos(math.radians(ang)), math.sin(math.radians(ang)), 0)) * 0.1
            bone(name, seg + S, M(p), M(tip))
            if m > 0:
                WING.append((f'{prefix}{i}', ang, seg))
            w = {name: 1.0}
            z = z0 - i * 0.0011
            q = Vector((p.x, p.y, p.z + z))
            feather(q, ang, L, wd, kind, w, lead, 0.05, tilt=-0.10, mirror=m)
            # Tři řady krovek se otáčejí s letkou, takže se křídlo skládá i s nimi
            for k, (frac, wf, fwd, up) in enumerate(((0.50, 1.12, 0.004, 0.0075), (0.31, 1.12, 0.010, 0.0125), (0.19, 1.2, 0.022, 0.0165))):
                if kind == 'prim':
                    frac *= 0.80
                Lc = L * frac * (1 + 0.05 * math.sin(i * 2.1 + k))
                feather(q + Vector((0, fwd, up)), ang + (3 if k % 2 else -2), Lc, wd * wf, 'cov', w, 0.5, 0.06, segs=4, tilt=-0.10, mirror=m)
            # spodní krovky
            feather(q + Vector((0, 0.004, -0.006)), ang, L * 0.36, wd * 1.1, 'sec', w, 0.5, -0.02, segs=3, mirror=m)

    # Loketní letky u těla jsou nejvýš, ruční letky nejníž
    group('T', N_TER, SH + Vector((0.02, 0, 0)), EL - Vector((0.025, 0, 0)), 'hum', lambda t: -97 + 6 * t, lambda t: 0.235 + 0.02 * t, lambda t: 0.074, 'sec', 0.45, 0.004)
    group('S', N_SEC, EL, WR - Vector((0.012, 0, 0)), 'uln', lambda t: -91 + 9 * t, lambda t: 0.252 - 0.012 * t, lambda t: 0.049, 'sec', 0.42, 0.000)
    group('P', N_PRIM, WR + Vector((0.004, 0, 0)), HA, 'hand', lambda t: -80 + 74 * t**1.15, lambda t: 0.250 + 0.125 * math.sin(min(1, t * 1.18) * math.pi * 0.62), lambda t: 0.047 - 0.014 * t, 'prim', 0.36, -0.012)
    # Palcové křidélko
    for i in range(3):
        feather(WR + Vector((0.01 + i * 0.012, 0.014, 0.004 - i * 0.001)), -22 - i * 9, 0.095 - i * 0.012, 0.024, 'prim', {'hand' + S: 1.0}, 0.4, segs=3, mirror=m)

    # Paže s náběžnou hranou
    pts = [SH + Vector((-0.045, 0.0, -0.012)), SH, SH.lerp(EL, 0.5), EL, EL.lerp(WR, 0.5), WR, WR.lerp(HA, 0.5), HA + Vector((0.01, 0, 0))]
    names = ['body', 'hum', 'hum', 'uln', 'uln', 'hand', 'hand', 'hand']

    def wf(s):
        i = min(7, round(s * 7))
        n = names[i]
        if i in (1, 3, 5):  # kloub sdílí oba články
            return {names[i - 1] + ('' if names[i - 1] == 'body' else S): 0.5, n + S: 0.5}
        return {n + ('' if n == 'body' else S): 1.0}

    tube([M(p + Vector((0, 0.004, -0.002))) for p in pts], [0.036, 0.029, 0.021, 0.018, 0.0155, 0.014, 0.010, 0.002], wf,
         lambda s, a: (0.5 * (0.60 + 0.03 * s), 0.45 + 0.1 * a), 10, 0.72)


def tail():
    for i in range(-6, 7):
        L = 0.262 - abs(i) * 0.011
        feather((i * 0.0045, -0.255, 0.010 - abs(i) * 0.0012), -90 - i * 5.0, L, 0.040, 'sec' if abs(i) > 5 else 'prim', {'tail': 1.0}, 0.5, 0.03, segs=5)
    for i in range(-3, 4):
        feather((i * 0.010, -0.215, 0.030 - abs(i) * 0.003), -90 - i * 5.5, 0.115, 0.044, 'cov', {'tail': 0.6, 'body': 0.4}, 0.5, 0.10, segs=4)


def legs():
    for m, S in ((1, 'R'), (-1, 'L')):
        x = 0.047 * m
        hip, ank = (x, -0.012, 0.17), (x, -0.006, 0.014)
        bone('leg' + S, 'base', hip, ank)
        bone('foot' + S, 'leg' + S, ank, (x, 0.08, 0.004))
        skin = lambda s, a: swatch(0.1 + 0.8 * a, 0.52 + 0.2 * s)
        tube([(x * 0.9, -0.012, 0.30), (x, -0.018, 0.24), (x, -0.016, 0.17), (x, -0.012, 0.115)], [0.030, 0.042, 0.032, 0.0095], lambda s: {'leg' + S: 1.0}, lambda s, a: (0.5 * (0.60 + 0.08 * s), 0.3 + 0.4 * a), 10)
        tube([(x, -0.012, 0.125), (x, -0.006, 0.06), ank], [0.0088, 0.0078, 0.0105], lambda s: {'leg' + S: 1.0} if s < 0.9 else {'leg' + S: 0.5, 'foot' + S: 0.5}, skin, 8)
        # Kormorán má blánou spojené všechny čtyři prsty
        w = {'foot' + S: 1.0}
        toes = [(-118, 0.045), (-38, 0.072), (2, 0.094), (30, 0.102)]
        tips = []
        for a, L in toes:
            r = math.radians(90 + a * m)
            tips.append(Vector((x + math.cos(r) * L, -0.004 + math.sin(r) * L, 0.0035)))
        for t in tips:
            o = Vector(ank)
            tube([o + Vector((0, 0, -0.004)), o.lerp(t, 0.5) + Vector((0, 0, 0.003)), t, t + (t - o).normalized() * 0.009 + Vector((0, 0, -0.002))], [0.0085, 0.0062, 0.0042, 0.0006], lambda s: w, skin, 6)
        c = B.vert(Vector((x, -0.004, 0.007)), swatch(0.5, 0.6), w)
        ids = []
        for i, t in enumerate(tips):
            ids.append(B.vert(t + Vector((0, 0, 0.001)), swatch(0.2 + 0.2 * i, 0.72), w))
            if i < 3:
                md = (t + tips[i + 1]) / 2
                ids.append(B.vert(Vector((x, -0.004, 0)).lerp(Vector((md.x, md.y, 0)), 0.88) + Vector((0, 0, 0.0025)), swatch(0.3 + 0.2 * i, 0.70), w))
        for a, b in zip(ids, ids[1:]):
            B.f.append((c, a, b) if m < 0 else (c, b, a))


# ---------------------------------------------------------------- scéna
def rz(a): return Matrix.Rotation(math.radians(a), 3, 'Z')
def ry(a): return Matrix.Rotation(math.radians(a), 3, 'Y')
def rx(a): return Matrix.Rotation(math.radians(a), 3, 'X')


def poses():
    """Otočení kloubů pravého křídla v osách těla vůči klidu; levé je zrcadlové."""
    # složená: rameno dozadu, předloktí dopředu, ruka zase dozadu; pera se srovnají podél těla
    sh, el, wr = -72, 143, -154
    total = {'hum': sh, 'uln': sh + el, 'hand': sh + el + wr}
    fold = {'hum': ry(50) @ rz(sh), 'uln': rz(el), 'hand': rz(wr)}
    for name, ang, seg in WING:
        i = int(name[1:])
        want = {'T': -93 + i * 0.6, 'S': -92 + i * 0.5, 'P': -91 + i * 0.35}[name[0]]
        fold[name] = rz(want - ang - total[seg])
    # sušení: paže od těla a mírně nahoru, ruce svěšené, letky visí
    dry = {'hum': ry(8) @ rz(13), 'uln': ry(5) @ rz(3), 'hand': ry(6) @ rz(-27)}
    for name, ang, seg in WING:
        i = int(name[1:])
        dry[name] = rz({'T': -9, 'S': -13, 'P': 9 - i * 2.4}[name[0]])
    return {'fold': fold, 'dry': dry}


def mirror3(m):
    s = Matrix.Diagonal((-1, 1, 1))
    return s @ m @ s


def scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    arm = bpy.data.armatures.new('kostra')
    rig = bpy.data.objects.new('cormorant', arm)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for n, (p, h, t) in BONES.items():
        b = arm.edit_bones.new(n)
        b.head, b.tail = h, t
        if p:
            b.parent = arm.edit_bones[p]
    bpy.ops.object.mode_set(mode='OBJECT')

    me = bpy.data.meshes.new('cormorant')
    me.from_pydata(B.v, [], B.f)
    uvl = me.uv_layers.new(name='UVMap')
    for lp in me.loops:
        uvl.data[lp.index].uv = B.uv[lp.vertex_index]
    me.shade_smooth()
    ob = bpy.data.objects.new('ptak', me)
    bpy.context.collection.objects.link(ob)
    groups = {n: ob.vertex_groups.new(name=n) for n in BONES}
    for i, w in enumerate(B.w):
        for n, x in w.items():
            groups[n].add([i], x, 'REPLACE')
    ob.parent = rig
    ob.modifiers.new('kostra', 'ARMATURE').object = rig

    color, normal, orm = paint()
    mat = bpy.data.materials.new('peri')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')

    def tex(path, data):
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = bpy.data.images.load(path)
        n.image.pack()
        if data:
            n.image.colorspace_settings.name = 'Non-Color'
        return n

    nt.links.new(tex(color, False).outputs[0], bsdf.inputs['Base Color'])
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tex(normal, True).outputs[0], nm.inputs['Color'])
    nt.links.new(nm.outputs[0], bsdf.inputs['Normal'])
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tex(orm, True).outputs[0], sep.inputs[0])
    nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
    me.materials.append(mat)

    rig.animation_data_create()
    for pb in rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    for name, pose in poses().items():
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        rig.animation_data.action = act
        set_pose(rig, pose)
        for pb in rig.pose.bones:
            pb.keyframe_insert('rotation_quaternion', frame=1)
        tr = rig.animation_data.nla_tracks.new()
        tr.name = name
        tr.strips.new(name, 1, act)
        tr.mute = True
    rig.animation_data.action = None
    set_pose(rig, {})
    return rig, ob


def set_pose(rig, pose, extra=None):
    for pb in rig.pose.bones:
        n, D = pb.name, None
        if extra and n in extra:
            D = extra[n]
        elif n[-1] in 'RL' and n[:-1] in pose:
            D = pose[n[:-1]] if n[-1] == 'R' else mirror3(pose[n[:-1]])
        rest = pb.bone.matrix_local.to_3x3()
        pb.rotation_quaternion = (rest.inverted() @ D @ rest).to_quaternion() if D else (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    bpy.context.view_layer.update()


def preview(rig):
    """Kontrolní rendery v Cycles."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 24
    sc.cycles.use_denoising = False
    sc.render.resolution_x, sc.render.resolution_y = 760, 560
    sc.world = bpy.data.worlds.new('w')
    sc.world.use_nodes = True
    bg = next(n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (0.45, 0.62, 0.8, 1)
    bg.inputs[1].default_value = 0.9
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy, sun.data.angle = 4, 0.05
    sun.rotation_euler = Euler((math.radians(48), math.radians(18), math.radians(35)))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    bpy.context.collection.objects.link(sun)
    bpy.context.collection.objects.link(cam)
    sc.camera = cam

    P = poses()
    up = {'body': rx(58), 'neckA': rx(28), 'neckB': rx(2), 'neckC': rx(-34), 'head': rx(-54)}
    shots = {
        'glide': ({}, None, (1.1, -1.25, 0.95), (0, 0.05, 0), 38),
        'top': ({}, None, (0, 0, 2.4), (0, 0.1, 0), 40),
        'fold': (P['fold'], up, (0.95, -0.75, 0.75), (0, 0.08, 0.3), 50),
        'foldside': (P['fold'], up, (1.5, 0.1, 0.45), (0, 0.08, 0.3), 55),
        'dry': (P['dry'], up, (0.5, -1.7, 0.8), (0, 0.05, 0.3), 42),
        'head': ({}, None, (0.42, 0.98, 0.12), (0, 0.66, 0.01), 62),
    }
    for name, (pose, ex, at, to, lens) in shots.items():
        set_pose(rig, pose, ex)
        if ex:
            pb = rig.pose.bones['body']
            pb.location = pb.bone.matrix_local.to_3x3().inverted() @ Vector((0, 0, 0.36))
        cam.location = at
        cam.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = lens
        sc.render.filepath = os.path.join(TMP, f'bl_{name}.png')
        bpy.ops.render.render(write_still=True)
    set_pose(rig, {})


body()
head_parts()
wing(1)
wing(-1)
tail()
legs()
os.makedirs(TMP, exist_ok=True)
rig, ob = scene()
print('trojúhelníků', sum(len(p.vertices) - 2 for p in ob.data.polygons), 'kostí', len(BONES))
os.makedirs(os.path.dirname(GLB), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'cormorant.blend'), compress=True)
bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS', export_image_format='JPEG', export_image_quality=88,
                          export_yup=True, export_skins=True, export_force_sampling=False, export_optimize_animation_size=False)
print('GLB', os.path.getsize(GLB) // 1024, 'kB')
if PREVIEW:
    preview(rig)
