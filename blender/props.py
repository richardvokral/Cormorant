"""Lidé a auto. Spuštění stejné jako cormorant.py, viz blender/README.md

Člověk se skládá z objemů (kužely a elipsoidy), které voxel remesh spojí do jednoho oblého těla. Postoj i chůzi
dělá až hra otáčením kostí (src/entities/people.ts). Barvy tu nejsou: U souřadnice nese číslo oblasti
(kůže, svršek, spodek, vlasy…) a V zastínění, takže hra každého obleče jinak.
+Y dopředu, +Z nahoru, metry.
"""
import math
import os
import sys


import bpy
import bmesh  # dostupný až po bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GLB = os.path.join(ROOT, 'src', 'assets', 'props.glb')
SKIN, TOP, BOTTOM, HAIR, PAINT, GLASS, DARK, LIGHT, RED = range(9)

# ---------------------------------------------------------------- kostra
J = {
    'hips': (0, 0, 0.95), 'chest': (0, 0, 1.12), 'head': (0, -0.005, 1.50),
    'armU': (0.185, 0, 1.415), 'armL': (0.228, -0.008, 1.135), 'hand': (0.262, 0.012, 0.885),
    'legU': (0.088, 0, 0.92), 'legL': (0.094, 0.006, 0.50), 'foot': (0.098, -0.012, 0.085),
}
END = {'hips': (0, 0, 1.12), 'chest': (0, 0, 1.44), 'head': (0, 0.0, 1.74), 'armU': J['armL'], 'armL': J['hand'], 'hand': (0.272, 0.03, 0.74),
       'legU': J['legL'], 'legL': J['foot'], 'foot': (0.105, 0.15, 0.03)}
PARENT = {'hips': None, 'chest': 'hips', 'head': 'chest', 'armU': 'chest', 'armL': 'armU', 'hand': 'armL', 'legU': 'hips', 'legL': 'legU', 'foot': 'legL'}
PAIRED = ('armU', 'armL', 'hand', 'legU', 'legL', 'foot')


def bones():
    for n in J:
        if n in PAIRED:
            for s, S in ((1, 'R'), (-1, 'L')):
                p = PARENT[n]
                yield n + S, p + S if p in PAIRED else p, Vector((J[n][0] * s, J[n][1], J[n][2])), Vector((END[n][0] * s, END[n][1], END[n][2]))
        else:
            yield n, PARENT[n], Vector(J[n]), Vector(END[n])


BONES = list(bones())


# ---------------------------------------------------------------- tělo
def ellipsoid(bm, c, r, rot=None):
    m = Matrix.Translation(c) @ (rot.to_4x4() if rot else Matrix()) @ Matrix.Diagonal((*r, 1))
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1, matrix=m)


def cone(bm, a, b, ra, rb, flat=1.0):
    """Zakulacený kužel mezi dvěma klouby."""
    a, b = Vector(a), Vector(b)
    q = (b - a).to_track_quat('Z', 'Y').to_matrix()
    L = (b - a).length
    n = max(2, int(L / 0.035))
    for i in range(n + 1):
        t = i / n
        r = ra + (rb - ra) * t
        ellipsoid(bm, a.lerp(b, t), (r, r * flat, r), q)


def body(o):
    """o: ramena, pas, boky, prsa, svaly – násobky základních poloměrů."""
    bm = bmesh.new()
    sh, wa, hi, limb = o['shoulder'], o['waist'], o['hip'], o['limb']
    ellipsoid(bm, (0, 0.0, 1.30), (0.148 * sh, 0.102, 0.165))
    ellipsoid(bm, (0, 0.022, 1.335), (0.125 * sh, 0.085, 0.095))
    ellipsoid(bm, (0, 0.0, 1.12), (0.130 * wa, 0.092 * wa, 0.16))
    ellipsoid(bm, (0, -0.004, 0.965), (0.150 * hi, 0.102, 0.115))
    for s in (-1, 1):
        ellipsoid(bm, (s * 0.070, -0.045, 0.905), (0.085 * hi, 0.082, 0.092))
        if o['bust']:
            ellipsoid(bm, (s * 0.064, 0.070, 1.295), (0.062, 0.055, 0.058))
        cone(bm, (s * 0.05, -0.008, 1.445), (s * 0.170 * sh, 0, 1.418), 0.052, 0.054 * limb)
        X = lambda p: (p[0] * s, p[1], p[2])
        cone(bm, X(J['armU']), X(J['armL']), 0.048 * limb, 0.037 * limb)
        cone(bm, X(J['armL']), X(J['hand']), 0.038 * limb, 0.025)
        cone(bm, X(J['hand']), (s * 0.270, 0.026, 0.785), 0.027, 0.019, 0.62)
        cone(bm, (s * 0.250, 0.034, 0.862), (s * 0.248, 0.055, 0.805), 0.013, 0.010)
        cone(bm, X(J['legU']), X(J['legL']), 0.083 * hi * limb ** 0.5, 0.052)
        cone(bm, X(J['legL']), X(J['foot']), 0.050, 0.033)
        ellipsoid(bm, (s * 0.096, -0.020, 0.36), (0.050 * limb, 0.052, 0.115))
        cone(bm, (s * 0.098, -0.035, 0.036), (s * 0.106, 0.135, 0.026), 0.034, 0.027, 1.0)
    cone(bm, (0, -0.012, 1.43), (0, 0.004, 1.565), 0.054 * o['neck'], 0.049 * o['neck'])
    ellipsoid(bm, (0, -0.004, 1.672), (0.074, 0.092, 0.092))
    ellipsoid(bm, (0, 0.028, 1.615), (0.054, 0.062, 0.062))
    ellipsoid(bm, (0, 0.094, 1.628), (0.011, 0.016, 0.018))
    for s in (-1, 1):
        ellipsoid(bm, (s * 0.076, -0.008, 1.640), (0.010, 0.018, 0.026))
    return bm


def to_mesh(bm, name):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def apply(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear()
    ob.data = me


def fuse(ob, voxel, faces, smooth=6):
    m = ob.modifiers.new('r', 'REMESH')
    m.mode, m.voxel_size = 'VOXEL', voxel
    s = ob.modifiers.new('s', 'SMOOTH')
    s.factor, s.iterations = 0.5, smooth
    apply(ob)
    d = ob.modifiers.new('d', 'DECIMATE')
    d.ratio = min(1, faces / sum(len(p.vertices) - 2 for p in ob.data.polygons))
    apply(ob)


def seg_dist(p, a, b):
    d = b - a
    t = max(0, min(1, (p - a).dot(d) / d.length_squared))
    return (p - a - d * t).length


def weights(p, loose=False):
    """Váhy kostí podle vzdálenosti; paže a nohy se neovlivňují navzájem."""
    if p.z > 1.515 and abs(p.x) < 0.15:
        return {'head': 1.0}
    side = 'R' if p.x > 0 else 'L'
    # široká sukně sahá až k předloktí, ale za rukou se zvedat nemá
    arm = not loose and abs(p.x) > 0.158 + max(0, 1.30 - p.z) * 0.10 and p.z > 0.70
    c = {}
    if arm:
        # rameno přechází do hrudníku
        t = max(0, min(1, (abs(p.x) - 0.125) / 0.075))
        if p.z > 1.30:
            return {'armU' + side: t, 'chest': 1 - t} if t < 1 else {'armU' + side: 1.0}
        chain = [('armU', J['armL'][2]), ('armL', J['hand'][2]), ('hand', -9)]
        soft = 0.035
    elif p.z < 0.98:
        chain = [('legU', J['legL'][2]), ('legL', J['foot'][2]), ('foot', -9)]
        soft = 0.055
    else:
        t = max(0, min(1, (p.z - 1.04) / 0.16))
        if p.z > 1.44:
            k = max(0, min(1, (p.z - 1.44) / 0.075))
            return {'chest': 1 - k, 'head': k}
        return {'hips': 1 - t, 'chest': t}
    top = 1.0
    for n, z in chain:
        k = max(0, min(1, (p.z - z + soft) / (2 * soft))) if z > -9 else 1
        if top * k > 0.001:
            c[n + side] = top * k
        top *= 1 - k
    if not arm:
        # kyčel: plynule do pánve, uprostřed těla patří obě nohy k sobě
        h = max(0, min(1, (p.z - 0.80) / 0.16))
        c = {n: w * (1 - h) for n, w in c.items() if w * (1 - h) > 0.001}
        if h > 0:
            c['hips'] = h
        if loose:  # sukně visí mezi oběma nohama
            m = max(0, min(1, 0.5 + p.x / 0.16))
            c = {}
            t = max(0, min(1, (0.98 - p.z) / 0.22))
            c['hips'] = 1 - t * 0.85
            c['legUR'], c['legUL'] = t * 0.85 * m, t * 0.85 * (1 - m)
            c = {n: w for n, w in c.items() if w > 0.001}
    return c


def cut(bm, co, no):
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, dist=0.0015)


def dress(ob, o, far=False):
    """Rozřeže tělo v lemech, určí oblasti a oblečení odsadí od kůže."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    leg, waist, neck, sleeve = o['leg'], o['waist_z'], o['neck_z'], o['sleeve']
    if not far:
        for z in {leg, waist, neck, sleeve} - {None}:
            cut(bm, (0, 0, z), (0, 0, 1))
        cut(bm, (0, 0.02, 1.70), (0, 0.62, 0.78))
        cut(bm, (0, -0.018, 1.6), (0, 1, 0))
        if o['strap']:
            for s in (-1, 1):
                cut(bm, (s * o['strap'], 0, 1.4), (1, 0, 0))
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    reg = {}
    for f in bm.faces:
        c = f.calc_center_median()
        arm = abs(c.x) > 0.158 + max(0, 1.30 - c.z) * 0.10 and c.z > 0.70
        r = SKIN
        crown = (c - Vector((0, 0.02, 1.70))).dot(Vector((0, 0.62, 0.78))) > 0
        if c.z > 1.575 and (crown and c.y < 0.075 or c.y < -0.018):
            r = HAIR
        elif arm:
            if sleeve and c.z > sleeve:
                r = TOP
        elif c.z < waist and c.z > leg:
            r = BOTTOM
        elif neck and waist <= c.z < neck and (not o['strap'] or abs(c.x) < o['strap'] or c.z < 1.36):
            r = TOP
        elif o['shoes'] and c.z < 0.062:
            r = DARK if o['shoes'] == 1 else LIGHT
        reg[f] = r
    out_v, out_f, out_r = [], [], []
    puff = {SKIN: 0, TOP: o['puff'], BOTTOM: o['puff_b'], HAIR: 0.013, DARK: 0.004, LIGHT: 0.004}
    bm.normal_update()
    bm.verts.index_update()
    remap = {}
    for f in bm.faces:
        r = reg[f]
        ids = []
        for v in f.verts:
            k = (v.index, r)
            if k not in remap:
                p = v.co + v.normal * puff[r]
                if r == BOTTOM and leg < 0.85 and v.co.z < 0.86:  # volné nohavice
                    cx = math.copysign(0.092, v.co.x)
                    grow = 1 + o['flare'] * (0.86 - v.co.z)
                    p.x, p.y = cx + (p.x - cx) * grow, p.y * grow
                remap[k] = len(out_v)
                out_v.append(p)
            ids.append(remap[k])
        out_f.append(ids)
        out_r.append(r)
    bm.free()
    return out_v, out_f, out_r, [False] * len(out_v)


def add_grid(mesh, rows, r, loose=False, closed=True):
    V, F, R, L = mesh
    base = len(V)
    n = len(rows[0])
    for row in rows:
        V.extend(Vector(p) for p in row)
        L.extend([loose] * n)
    for i in range(len(rows) - 1):
        for j in range(n if closed else n - 1):
            a, b = base + i * n + j, base + i * n + (j + 1) % n
            c, d = a + n, b + n
            F.append([a, b, d]); F.append([a, d, c])
            R.extend([r, r])


def ring(cx, cy, z, rx, ry, n):
    return [(cx + math.cos(a) * rx, cy + math.sin(a) * ry, z) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]


def person(name, o, far):
    ob = to_mesh(body(o), name)
    fuse(ob, 0.030 if far else 0.0125, 130 if far else 950, 2 if far else 5)
    mesh = dress(ob, o, far)
    n = 6 if far else 16
    if o['skirt']:
        z0, z1 = 1.10, o['skirt']
        rows = []
        for t in np.linspace(0, 1, 2 if far else 7):
            z = z0 + (z1 - z0) * t
            rx, ry = 0.124 + 0.105 * t ** 0.8 + 0.055 * t, 0.094 + 0.075 * t ** 0.7 + 0.06 * t
            rows.append([(x * (1 + 0.05 * t * math.sin(j * 2.4)), y * (1 + 0.05 * t * math.sin(j * 2.4)), z) for j, (x, y, z) in enumerate(ring(0, -0.006, z, rx, ry, n))])
        add_grid(mesh, rows[::-1], TOP, True)
    if o['hair'] == 'long':
        rows = []
        for t in np.linspace(0, 1, 2 if far else 6):
            z = 1.70 - 0.27 * t
            w = 0.080 * (1 - 0.35 * t * t)
            rows.append(ring(0, -0.052 - 0.012 * math.sin(t * 3), z, w, 0.046 * (1 - 0.4 * t), 6 if far else 10))
        rows.append([(0, -0.055, 1.42)] * len(rows[0]))
        add_grid(mesh, rows[::-1], HAIR)
    if o['hair'] == 'bun' and not far:
        c = Vector((0, -0.095, 1.745))
        add_grid(mesh, [ring(c.x, c.y, c.z + 0.036 * math.sin(a), 0.036 * math.cos(a) + 1e-4, 0.036 * math.cos(a) + 1e-4, 8) for a in np.linspace(-1.57, 1.57, 5)], HAIR)
    if o['hat']:
        k = 8 if far else 18
        rows = [ring(0, 0.0, z, r * 0.94, r * 1.08, k) for z, r in ((1.700, 0.185), (1.712, 0.150), (1.716, 0.094), (1.775, 0.086), (1.800, 0.060), (1.803, 0.001))]
        add_grid(mesh, rows, LIGHT)
    bpy.data.objects.remove(ob)
    return finish(name, *mesh)


def finish(name, V, F, R, loose, rig=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in V], [], F)
    uv = me.uv_layers.new(name='UVMap')
    me.shade_smooth()
    for p in me.polygons:
        for li in p.loop_indices:
            v = me.vertices[me.loops[li].vertex_index]
            # V = zastínění: mezi nohama, pod paží a pod bradou míň světla
            ao = 1.0
            if rig:
                z, x, y = v.co.z, abs(v.co.x), v.co.y
                ao -= 0.35 * max(0, 1 - x / 0.05) * (z < 0.86) + 0.25 * math.exp(-((z - 1.545) / 0.03) ** 2) * (y > 0)
                ao -= 0.25 * math.exp(-((z - 1.22) / 0.12) ** 2) * (0.135 < x < 0.20)
            uv.data[li].uv = ((R[p.index] + 0.5) / 16, max(0, min(1, ao)))
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if rig:
        gs = {b[0]: ob.vertex_groups.new(name=b[0]) for b in BONES}
        for i, v in enumerate(V):
            w = weights(Vector(v), loose[i])
            s = sum(w.values())
            for n, x in w.items():
                gs[n].add([i], x / s, 'REPLACE')
        ob.parent = RIG
        ob.modifiers.new('kostra', 'ARMATURE').object = RIG
    print(name, len(F), 'trojúhelníků')
    return ob


# ---------------------------------------------------------------- auto
def car():
    """Malý hatchback 3,9 × 1,7 m. Řezy podél délky, zaoblené superelipsou."""
    #  y, spodek, výška boku, výška střechy, poloviční šířka
    st = [(-1.93, .36, .60, .60, .66), (-1.90, .27, .84, .84, .76), (-1.80, .24, .92, .98, .82), (-1.55, .22, .94, 1.30, .845), (-1.20, .20, .94, 1.44, .85),
          (-0.60, .20, .93, 1.49, .85), (0.05, .20, .92, 1.47, .85), (0.42, .20, .915, 1.36, .85), (0.98, .20, .90, .945, .845), (1.40, .21, .85, .87, .83), (1.75, .24, .76, .77, .78), (1.90, .28, .66, .67, .71), (1.95, .36, .56, .56, .62)]
    V, F, R = [], [], []
    n = 9
    rows = []
    for y, zb, zs, zr, w in st:
        half = [(0, zb), (w * .80, zb), (w * .97, zb + .10), (w, (zb + zs) / 2), (w * .985, zs)]
        cab = max(0, zr - zs)
        k = min(1, cab / 0.35)
        half += [(w * (.985 - .10 * k), zs + cab * .52 + 1e-3), (w * (.93 - .15 * k), zs + cab * .90 + 2e-3), (w * (.62 - .02 * k), zr + 3e-3), (0, zr + .018)]
        rows.append([(x, y, z) for x, z in half] + [(-x, y, z) for x, z in half[-2:0:-1]])
    m = len(rows[0])
    for r in rows:
        V += [Vector(p) for p in r]
    for i in range(len(rows) - 1):
        for j in range(m):
            q = [i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j]
            jj = j if j < n - 1 else m - 1 - j  # zrcadlově
            y = (st[i][0] + st[i + 1][0]) / 2
            r = PAINT
            tall = (st[i][3] - st[i][2] + st[i + 1][3] - st[i + 1][2]) / 2
            if jj in (4, 5) and tall > .17 and -1.6 < y < 0.75:
                r = GLASS
            if jj in (5, 6, 7) and (0.42 <= y < 0.98 or -1.80 < y < -1.55):
                r = GLASS
            if jj in (0, 1):
                r = DARK
            if jj == 3 and y > 1.75 and i == len(rows) - 3:
                r = LIGHT
            if jj == 3 and y < -1.8:
                r = RED
            F += [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]
            R += [r, r]
    for row, flip in ((0, False), (len(rows) - 1, True)):
        base = row * m
        for j in range(1, m - 1):
            t = [base, base + j, base + j + 1]
            F.append(t[::-1] if not flip else t)
            R.append(PAINT)
    for y in (-1.22, 1.20):
        for s in (-1, 1):
            for rad, x0, x1, r in ((.31, .66, .862, DARK), (.19, .84, .872, LIGHT)):
                b = len(V)
                k = 16
                for x in (x0, x1):
                    V += [Vector((s * x, y + math.cos(a) * rad, .31 + math.sin(a) * rad)) for a in np.linspace(0, 2 * math.pi, k, endpoint=False)]
                V.append(Vector((s * x1, y, .31)))
                for j in range(k):
                    a, c = b + j, b + (j + 1) % k
                    tr = [[a, c, c + k], [a, c + k, a + k], [a + k, c + k, b + 2 * k]]
                    F += tr if s > 0 else [t[::-1] for t in tr]
                    R += [r] * 3
    ob = finish('car', V, F, R, [False] * len(V), rig=False)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    # Ostré hrany kolem skel a kol, jinde hladká karoserie
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(38):
            e.smooth = False
    bm.to_mesh(ob.data)
    bm.free()


# ---------------------------------------------------------------- scéna
bpy.ops.wm.read_factory_settings(use_empty=True)
arm = bpy.data.armatures.new('postava')
RIG = bpy.data.objects.new('postava', arm)
bpy.context.collection.objects.link(RIG)
bpy.context.view_layer.objects.active = RIG
bpy.ops.object.mode_set(mode='EDIT')
for n, p, a, b in BONES:
    e = arm.edit_bones.new(n)
    e.head, e.tail = a, b
    if p:
        e.parent = arm.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')

MALE = dict(shoulder=1.12, waist=1.03, hip=0.97, limb=1.08, bust=False, neck=1.08)
FEMALE = dict(shoulder=0.95, waist=0.90, hip=1.04, limb=0.88, bust=True, neck=0.88)
BASE = dict(leg=0.62, waist_z=1.02, neck_z=None, sleeve=None, strap=None, puff=0.008, puff_b=0.011, flare=0.45, skirt=None, hair='short', hat=False, shoes=0)
WHO = {
    'swimmer': {**BASE, **MALE},
    'tourist': {**BASE, **MALE, 'leg': 0.55, 'neck_z': 1.475, 'sleeve': 1.22, 'puff': 0.013, 'shoes': 2},
    'bather': {**BASE, **FEMALE, 'leg': 0.875, 'waist_z': 1.00, 'neck_z': 1.36, 'puff': 0.004, 'puff_b': 0.004, 'flare': 0, 'hair': 'bun'},
    'lady': {**BASE, **FEMALE, 'leg': 0.875, 'waist_z': 1.00, 'neck_z': 1.44, 'strap': 0.11, 'puff': 0.007, 'puff_b': 0.004, 'flare': 0, 'skirt': 0.60, 'hair': 'long', 'hat': True, 'shoes': 1},
    'girl': {**BASE, **FEMALE, 'leg': 0.70, 'waist_z': 1.04, 'neck_z': 1.46, 'sleeve': 1.27, 'puff': 0.011, 'flare': 0.3, 'hair': 'long', 'shoes': 2},
}
for name, o in WHO.items():
    person(name, o, False)
    person(name + '_far', o, True)
car()

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'blender', 'props.blend'), compress=True)
bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', export_animations=False, export_skins=True, export_yup=True, export_materials='NONE', export_normals=False)
print('GLB', os.path.getsize(GLB) // 1024, 'kB')
