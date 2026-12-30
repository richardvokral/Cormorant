import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import propsUrl from '../assets/props.glb?url';
import { COAST_ROAD } from '../sim/roads';
import { type Rng, lerp } from '../sim/math';
import { inlandPoint, terrainHeight } from '../sim/terrain';
import { walkDepth, worldMaterial } from '../render/materials';
import { Joint } from './joint';

export type Who = 'swimmer' | 'tourist' | 'bather' | 'lady' | 'girl';
export type Pose = 'stand' | 'hips' | 'shade' | 'sit' | 'towel' | 'lounge' | 'crouch';
type Angles = Record<string, readonly [number, number, number]>;
interface Shape { drop: number; j: Angles }

/** Úhly kloubů v osách těla: x = předklon/zdvih dopředu, z = do strany (vpravo kladně). `drop` posune tělo dolů. */
const POSES: Record<Pose, Shape> = {
  stand: { drop: -0.005, j: { hips: [0, 0, 0.05], chest: [0.02, 0.1, -0.09], head: [-0.05, 0.25, 0.04], legUR: [-0.02, 0, 0], legUL: [0.2, 0.2, -0.1], legLL: [-0.28, 0, 0], armUR: [-0.06, 0, 0.1], armLR: [0.25, 0, 0], armUL: [0.08, 0, -0.08], armLL: [0.35, 0, 0] } },
  hips: { drop: 0, j: { chest: [0.05, -0.1, 0], head: [0, -0.35, 0], legUR: [0.02, 0, 0.1], legUL: [-0.02, 0, -0.1], armUR: [-0.35, 0, 0.8], armLR: [0.5, 0, -1.65], armUL: [-0.35, 0, -0.8], armLL: [0.5, 0, 1.65] } },
  shade: { drop: 0, j: { hips: [0, 0, -0.04], head: [-0.05, 0.1, 0], legUR: [0.14, 0, 0.05], legLR: [-0.2, 0, 0], armUR: [1.35, 0, 0.75], armLR: [1.2, 0, -1.75], armUL: [-0.05, 0, -0.1], armLL: [0.2, 0, 0] } },
  sit: { drop: 0.82, j: { hips: [0.32, 0, 0], chest: [-0.1, 0, 0], head: [-0.15, 0.3, 0], legUR: [1.82, 0, 0.08], legLR: [-1.36, 0, 0], legUL: [1.62, 0, -0.1], legLL: [-0.85, 0, 0], armUR: [-0.95, 0, 0.22], armUL: [-0.95, 0, -0.22] } },
  towel: { drop: 0.84, j: { hips: [Math.PI / 2, 0, 0], head: [-0.2, 0.2, 0], legUR: [0, 0, 0.09], legUL: [0.75, 0, -0.06], legLL: [-1.25, 0, 0], armUR: [0, 0, 0.3], armLR: [0, 0, 0.2], armUL: [0, 0, -2.5], armLL: [0, 0, -1.7] } },
  lounge: { drop: 0.47, j: { hips: [0.92, 0, 0], head: [-0.2, 0.15, 0], legUR: [0.7, 0, 0.05], legUL: [1.15, 0, -0.05], legLL: [-0.85, 0, 0], armUR: [-0.15, 0, 0.2], armLR: [0.5, 0, -0.3], armUL: [-0.1, 0, -0.2], armLL: [0.9, 0, 0.7] } },
  crouch: { drop: 0.6, j: { hips: [-0.42, 0, 0], head: [-0.1, 0, 0], legUR: [2.3, 0, 0.2], legLR: [-2.4, 0, 0], footR: [0.45, 0, 0], legUL: [2.3, 0, -0.2], legLL: [-2.4, 0, 0], footL: [0.45, 0, 0], armUR: [1.1, 0, 0.1], armLR: [0.4, 0, 0], armUL: [0.9, 0, -0.1], armLL: [0.6, 0, 0] } },
};
/** Jeden okamžik chůze, `f` = fáze 0..2π. */
const walk = (f: number): Shape => {
  const s = Math.sin(f), k = (a: number) => -0.1 - 0.95 * Math.max(0, Math.cos(a)) ** 1.4;
  return { drop: 0.035 * s * s, j: {
    hips: [-0.03, 0.09 * s, 0.03 * Math.cos(f)], chest: [0, -0.16 * s, -0.03 * Math.cos(f)], head: [0.02, 0.07 * s, 0],
    legUR: [0.46 * s + 0.06, 0, 0], legLR: [k(f), 0, 0], footR: [0.1 - 0.25 * Math.max(0, -s), 0, 0], legUL: [-0.46 * s + 0.06, 0, 0], legLL: [k(f + Math.PI), 0, 0], footL: [0.1 - 0.25 * Math.max(0, s), 0, 0],
    armUR: [-0.42 * s, 0, 0.07], armLR: [0.32 - 0.15 * s, 0, 0], armUL: [0.42 * s, 0, -0.07], armLL: [0.32 + 0.15 * s, 0, 0],
  } };
};
const FRAMES = 16, STRIDE = 1.5;

const SKINS = [0xd6a07c, 0xc08a64, 0xe3b595, 0x9a6a49, 0xcc9670], HAIRS = [0x2a1d16, 0x4a3020, 0xa8794a, 0x1c1614, 0x6e4a30, 0x9a948c];
const CLOTH = [0xe8e2d4, 0x2f6f92, 0xc9563f, 0xe0b04a, 0x39434f, 0x5a9484, 0xd98a8c, 0x7d9ab0, 0xf0ece2, 0x8a5a4a];
const PAINTS = [0xe9e6de, 0xe9e6de, 0x9aa0a4, 0x2f3438, 0x8f2f2a, 0x3b6a8c, 0xc7b48a, 0x5f7f78];
/** Pevné barvy oblastí 4 a výš: lak (násobí se), sklo, tmavé, světlé, zadní světla. */
const FIXED = [0xffffff, 0xffffff, 0xffffff, 0xffffff, 0xffffff, 0x1b2830, 0x26282a, 0xe4d9bd, 0x9c1f1a];
const lin = (h: number) => new THREE.Color(h);

interface Model { skin: THREE.SkinnedMesh; joints: Map<string, Joint>; region: Uint8Array; ao: Float32Array }
interface Placed { who: Who; pose: Pose; m: THREE.Matrix4; colors: THREE.Color[]; kid: boolean }

/** Lidé a auta z Blenderu (blender/props.py). */
export class Props {
  private models = new Map<string, Model>();
  private car!: THREE.Mesh;
  static async load(progress?: (e: ProgressEvent) => void) {
    const { scene } = await new GLTFLoader().loadAsync(propsUrl, progress);
    return new Props(scene);
  }
  private constructor(private scene: THREE.Object3D) {
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (o instanceof THREE.SkinnedMesh) {
        const uv = o.geometry.attributes.uv!, joints = new Map(o.skeleton.bones.map((b) => [b.name, new Joint(b)]));
        this.models.set(o.name, { skin: o, joints, region: Uint8Array.from({ length: uv.count }, (_, i) => Math.floor(uv.getX(i) * 16)), ao: Float32Array.from({ length: uv.count }, (_, i) => 1 - uv.getY(i)) });
      } else if (o instanceof THREE.Mesh) this.car = o;
    });
  }

  /** Spočítá polohy vrcholů v daném postoji. Dítě = menší tělo s větší hlavou. */
  private shape(name: string, s: Shape, kid = false) {
    const m = this.models.get(name)!, q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), n = m.region.length, pos = new Float32Array(n * 3);
    for (const [id, j] of m.joints) { const a = s.j[id]; j.set(a ? q.setFromEuler(e.set(a[0], a[1], a[2], 'ZYX')) : q.identity()); }
    m.joints.get('head')!.bone.scale.setScalar(kid ? 1.32 : 1);
    this.scene.updateMatrixWorld(true);
    m.skin.skeleton.update();
    for (let i = 0; i < n; i++) { m.skin.getVertexPosition(i, v).applyMatrix4(m.skin.matrixWorld); v.y -= s.drop; v.toArray(pos, i * 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(m.skin.geometry.index);
    g.computeVertexNormals();
    return { g, m };
  }

  private cache = new Map<string, ReturnType<Props['shape']>>();
  /** Slije stojící a ležící lidi z jedné buňky do jediné sítě. */
  merge(list: Placed[], far: boolean) {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], v = new THREE.Vector3(), nm = new THREE.Matrix3();
    for (const p of list) {
      const key = `${p.who}${far ? '_far' : ''}:${p.pose}:${p.kid}`;
      let s = this.cache.get(key);
      if (!s) this.cache.set(key, (s = this.shape(p.who + (far ? '_far' : ''), POSES[p.pose], p.kid)));
      const base = pos.length / 3, P = s.g.attributes.position!, N = s.g.attributes.normal!;
      nm.getNormalMatrix(p.m);
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(p.m); pos.push(v.x, v.y, v.z);
        v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z);
        const r = s.m.region[i]!, c = p.colors[r] ?? lin(FIXED[r]!), a = s.m.ao[i]!;
        col.push(c.r * a, c.g * a, c.b * a);
      }
      const ix = s.g.index!;
      for (let i = 0; i < ix.count; i++) idx.push(base + ix.getX(i));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  }

  /** Základ pro instance: pevné barvy ve vrcholech, měnitelné oblasti dobarví shader podle instance. */
  private paletted(g: THREE.BufferGeometry, region: ArrayLike<number>, ao: ArrayLike<number>) {
    const col = new Float32Array(region.length * 3);
    for (let i = 0; i < region.length; i++) { const c = lin(FIXED[region[i]!]!); col.set([c.r * ao[i]!, c.g * ao[i]!, c.b * ao[i]!], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('region', new THREE.BufferAttribute(Float32Array.from(region), 1));
    return g;
  }
  walkers(who: Who, count: number) {
    const frames = Array.from({ length: FRAMES }, (_, i) => this.shape(who, walk((i / FRAMES) * Math.PI * 2)));
    const { g, m } = frames[0]!, n = m.region.length, data = new Float32Array(n * FRAMES * 2 * 4);
    frames.forEach((f, k) => {
      for (let i = 0; i < n; i++) for (const [row, at] of [[k * 2, f.g.attributes.position!], [k * 2 + 1, f.g.attributes.normal!]] as const) data.set([at.getX(i), at.getY(i), at.getZ(i), 0], (row * n + i) * 4);
    });
    const tex = new THREE.DataTexture(data, n, FRAMES * 2, THREE.RGBAFormat, THREE.FloatType);
    tex.needsUpdate = true;
    const im = new THREE.InstancedMesh(this.paletted(g, m.region, m.ao), worldMaterial({ palette: true, walk: tex }), count);
    im.customDepthMaterial = walkDepth(tex);
    g.setAttribute('gait', new THREE.InstancedBufferAttribute(new Float32Array(count), 1));
    return im;
  }
  cars(count: number) {
    const src = this.car.geometry, uv = src.attributes.uv!, g = src.clone().applyMatrix4(this.car.matrixWorld);
    const region = Array.from({ length: uv.count }, (_, i) => Math.floor(uv.getX(i) * 16));
    return new THREE.InstancedMesh(this.paletted(g, region, region.map(() => 1)), worldMaterial({ palette: true, gloss: true, params: { roughness: 0.32 } }), count);
  }
}

const CELL = 60, NEAR = 62, FAR = 420, WALK_FAR = 170, CAR_FAR = 420, SIZE: Record<Who, number> = { swimmer: 1.02, tourist: 1.02, bather: 0.95, lady: 0.95, girl: 0.92 };

/** Kdo kde sedí, stojí a chodí, a auta na silnici. */
export class People {
  readonly group = new THREE.Group();
  private placed: Placed[] = [];
  private cells: { near: THREE.Mesh; far: THREE.Mesh; x: number; z: number }[] = [];
  private strolls: { im: THREE.InstancedMesh; list: Stroll[]; pal: THREE.InstancedBufferAttribute[] }[] = [];
  private traffic!: Traffic;

  constructor(private props: Props, private r: Rng) {}

  private look(r: Rng) {
    const top = lin(r.pick(CLOTH)), bottom = lin(r.pick(CLOTH));
    return [lin(r.pick(SKINS)), top, bottom, lin(r.pick(HAIRS))];
  }
  add(who: Who, pose: Pose, x: number, y: number, z: number, yaw: number, kid = false) {
    const s = SIZE[who] * (kid ? 0.64 : this.r.range(0.96, 1.05)), colors = this.look(this.r);
    if (who === 'bather') colors[2] = colors[1]!; // jednodílné plavky
    this.placed.push({ who, pose, kid, colors, m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(s, s, s)) });
  }

  /** Po rozmístění všech lokalit: postaví sítě, chodce a provoz. */
  finish(parked: readonly THREE.Matrix4[]) {
    const cells = new Map<string, Placed[]>(), mat = worldMaterial();
    for (const p of this.placed) {
      const k = `${Math.floor(p.m.elements[12]! / CELL)},${Math.floor(p.m.elements[14]! / CELL)}`, l = cells.get(k);
      if (l) l.push(p); else cells.set(k, [p]);
    }
    for (const list of cells.values()) {
      const [near, far] = [false, true].map((f) => { const m = new THREE.Mesh(this.props.merge(list, f), mat); m.castShadow = !f; m.receiveShadow = true; this.group.add(m); return m; }) as [THREE.Mesh, THREE.Mesh];
      const c = near.geometry.boundingSphere!.center;
      this.cells.push({ near, far, x: c.x, z: c.z });
    }
    const shore = (d: number) => (x: number) => inlandPoint(x, d), quay = (x: number) => ({ x, z: -5 });
    const { r } = this;
    for (const [who, n] of [['tourist', 7], ['lady', 6], ['girl', 5], ['bather', 4]] as const) {
      const im = this.props.walkers(who, n), list: Stroll[] = [];
      im.castShadow = im.receiveShadow = true;
      im.frustumCulled = false;
      const pal = ['cSkin', 'cTop', 'cBottom', 'cHair'].map((a) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); im.geometry.setAttribute(a, b); return b; });
      for (let i = 0; i < n; i++) {
        const beach = who === 'bather' || (who === 'girl' && i < 2), dock = !beach && i % 3 === 2, colors = this.look(r);
        if (who === 'bather') colors[2] = colors[1]!;
        const [a, b] = dock ? [228, 468] : [-325, 196];
        list.push({ path: dock ? quay : shore(beach ? r.range(1.2, 3) : r.range(43.3, 44)), a, b, at: r.range(0, 2 * (b - a)), speed: r.range(0.95, 1.25), size: SIZE[who], colors });
      }
      this.strolls.push({ im, list, pal });
      this.group.add(im);
    }
    this.traffic = new Traffic(this.props, parked, r);
    this.group.add(this.traffic.mesh);
  }

  private m = new THREE.Matrix4();
  update(t: number, cam: THREE.Vector3) {
    for (const c of this.cells) {
      const d = Math.hypot(c.x - cam.x, c.z - cam.z) - CELL * 0.4;
      c.near.visible = d < NEAR * 0.5;
      c.far.visible = !c.near.visible && d < FAR;
    }
    for (const { im, list, pal } of this.strolls) {
      const gait = im.geometry.attributes.gait as THREE.InstancedBufferAttribute;
      let i = 0; // jen chodci poblízku, zbytek se vůbec nekreslí
      for (const w of list) {
        // Tam a zpátky po téže trase
        const L = w.b - w.a, u = (w.at + t * w.speed) % (2 * L), dir = u < L ? 1 : -1, x = w.a + (u < L ? u : 2 * L - u);
        const p = w.path(x);
        if (Math.hypot(p.x - cam.x, p.z - cam.z) > WALK_FAR) continue;
        const q = w.path(x + dir * 0.5);
        place(this.m, p.x, Math.max(terrainHeight(p.x, p.z), -0.1), p.z, Math.atan2(p.x - q.x, p.z - q.z), 0, w.size);
        im.setMatrixAt(i, this.m);
        for (let k = 0; k < 4; k++) w.colors[k]!.toArray(pal[k]!.array, i * 3);
        gait.setX(i, ((w.at + t * w.speed) / (STRIDE * w.size)) % 1);
        i++;
      }
      im.count = i;
      im.visible = i > 0;
      for (const b of pal) b.needsUpdate = true;
      im.instanceMatrix.needsUpdate = gait.needsUpdate = true;
    }
    this.traffic.update(t, cam);
  }
}
interface Stroll { path: (x: number) => { x: number; z: number }; a: number; b: number; at: number; speed: number; size: number; colors: THREE.Color[] }

const E = new THREE.Euler(0, 0, 0, 'YXZ'), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3();
const place = (m: THREE.Matrix4, x: number, y: number, z: number, yaw: number, pitch = 0, s = 1) => m.compose(P.set(x, y, z), Q.setFromEuler(E.set(pitch, yaw, 0)), S.setScalar(s));

/** Pár aut, která pomalu projíždějí pobřežní silnici, a zaparkovaná v uličkách. */
class Traffic {
  readonly mesh: THREE.InstancedMesh;
  private x: number[] = []; private y: number[] = []; private z: number[] = []; private s: number[] = [0];
  private count = 6;
  private paint: THREE.InstancedBufferAttribute;
  private colors: THREE.Color[];
  constructor(props: Props, private parked: readonly THREE.Matrix4[], r: Rng) {
    const n = this.count + parked.length, paint = this.paint = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.mesh = props.cars(n);
    this.colors = Array.from({ length: n }, () => lin(r.pick(PAINTS)));
    for (const a of ['cSkin', 'cTop', 'cBottom', 'cHair']) this.mesh.geometry.setAttribute(a, paint);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    COAST_ROAD.pts.forEach(([x, z], i) => {
      this.x.push(x); this.z.push(z); this.y.push(surface(x, z));
      if (i) this.s.push(this.s[i - 1]! + Math.hypot(x - this.x[i - 1]!, z - this.z[i - 1]!));
    });
  }
  /** Bod na silnici `d` metrů od majáku. */
  private at(d: number) {
    let lo = 0, hi = this.s.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.s[m]! <= d) lo = m; else hi = m; }
    const k = (d - this.s[lo]!) / (this.s[hi]! - this.s[lo]!);
    return [lerp(this.x[lo]!, this.x[hi]!, k), lerp(this.y[lo]!, this.y[hi]!, k), lerp(this.z[lo]!, this.z[hi]!, k)] as const;
  }
  private m = new THREE.Matrix4();
  update(t: number, cam: THREE.Vector3) {
    let n = 0;
    const put = (m: THREE.Matrix4, c: number) => {
      if (Math.hypot(m.elements[12]! - cam.x, m.elements[14]! - cam.z) > CAR_FAR) return;
      this.mesh.setMatrixAt(n, m);
      this.colors[c]!.toArray(this.paint.array, n++ * 3);
    };
    this.parked.forEach((m, i) => put(m, this.count + i));
    const A = 4, L = this.s[this.s.length - 1]! - A * 2, turn = 12, loop = 2 * (L + turn), wheel = 1.2, lane = 1.3;
    for (let i = 0; i < this.count; i++) {
      const u = (t * 8.5 + (i / this.count) * loop) % loop;
      // Na koncích se auto otočí na místě kolem osy silnice
      const spin = u < L ? 0 : u < L + turn ? (u - L) / turn : u < 2 * L + turn ? 1 : 1 + (u - 2 * L - turn) / turn;
      const d = A + (u < L ? u : u < L + turn ? L : u < 2 * L + turn ? 2 * L + turn - u : 0);
      const [x0, y0, z0] = this.at(Math.max(0, d - wheel)), [x1, y1, z1] = this.at(d + wheel);
      const yaw = Math.atan2(x0 - x1, z0 - z1) + spin * Math.PI, rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const slope = Math.atan2(y1 - y0, 2 * wheel) * Math.cos(spin * Math.PI);
      place(this.m, (x0 + x1) / 2 + rx * lane, (y0 + y1) / 2, (z0 + z1) / 2 + rz * lane, yaw, slope);
      put(this.m, i);
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.paint.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
/** Výška tak, jak ji kreslí síť terénu (body po 6 m), aby kola nevisela ve vzduchu. */
export function surface(x: number, z: number) {
  const i = Math.floor(x / 6) * 6, j = Math.floor(z / 6) * 6, u = (x - i) / 6, v = (z - j) / 6;
  return lerp(lerp(terrainHeight(i, j), terrainHeight(i + 6, j), u), lerp(terrainHeight(i, j + 6), terrainHeight(i + 6, j + 6), u), v);
}
