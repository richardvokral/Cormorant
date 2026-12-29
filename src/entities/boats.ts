import * as THREE from 'three';
import { rng } from '../sim/math';
import type { Colliders, Perch } from '../sim/colliders';
import { terrainHeight } from '../sim/terrain';
import { waveHeight } from '../sim/waves';
import { Geo } from '../render/geo';
import { worldMaterial } from '../render/materials';

function hull(g: Geo, L: number, B: number, H: number, color: number, deck: number, stripe: number) {
  // příď míří k -z
  const st = [[0.5, 0.78, 0], [0.25, 0.98, 0], [-0.05, 1, 0.02], [-0.28, 0.72, 0.07], [-0.42, 0.34, 0.14], [-0.5, 0.02, 0.2]] as const;
  for (let i = 1; i < st.length; i++) {
    const [z0, w0, y0] = st[i - 1]!, [z1, w1, y1] = st[i]!;
    for (const s of [-1, 1]) {
      const P = (z: number, w: number, y: number, k: number): [number, number, number] =>
        k === 0 ? [0, -H * 0.45, z * L * 0.94] : k === 1 ? [s * w * B * 0.42, 0.06, z * L * 0.98] : k === 2 ? [s * w * B * 0.49, H * 0.66 + y * H, z * L] : [s * w * B * 0.5, H + y * H * 1.5, z * L];
      for (let k = 0; k < 3; k++) {
        const c = k === 2 ? stripe : k === 0 ? 0x3c5f77 : color;
        const a = P(z0, w0, y0, k), b = P(z1, w1, y1, k), d = P(z0, w0, y0, k + 1), e = P(z1, w1, y1, k + 1);
        if (s > 0) g.quad(a, b, e, d, c); else g.quad(b, a, d, e, c);
      }
    }
    const a0 = w0 * B * 0.47, a1 = w1 * B * 0.47, h0 = H * 0.94 + y0 * H * 1.5, h1 = H * 0.94 + y1 * H * 1.5;
    g.quad([-a0, h0, z0 * L], [a0, h0, z0 * L], [a1, h1, z1 * L], [-a1, h1, z1 * L], deck);
  }
  const w = 0.78 * B * 0.5;
  g.quad([-w * 0.84, 0, L * 0.49], [w * 0.84, 0, L * 0.49], [w, H, L * 0.5], [-w, H, L * 0.5], color);
}

function sailboat(sails: boolean) {
  const g = new Geo(rng(4)), L = 9.5, H = 1.05, white = 0xf4f1ea;
  g.jitter = 0.03;
  hull(g, L, 3, H, white, 0xc99f6b, 0x27507e);
  g.box(0, H, -0.4, 1.7, 0.5, 3.4, white).box(0, H + 0.1, -0.4, 1.74, 0.22, 2.8, 0x22313c);
  g.box(0, H, 3, 1.5, 0.16, 1.7, 0xa77a4b);
  g.rod([0, H, -0.9], [0, 13, -0.9], 0.075, 0xd9dcdd, 6).rod([0, 2.5, -0.9], [0, 2.4, 3.2], 0.06, 0xd9dcdd);
  g.rod([-0.9, 8.4, -0.9], [0.9, 8.4, -0.9], 0.03, 0xd9dcdd);
  for (const p of [[0, H + 0.3, -4.6], [0, H, 4.6], [-1.4, H, -0.6], [1.4, H, -0.6]] as const) g.rod([p[0], p[1], p[2]], [0, 12.9, -0.9], 0.012, 0x8b9296, 3);
  if (sails) {
    g.quad([0, 2.6, -0.8], [0.35, 2.6, 3.1], [0.75, 7, 1.6], [0.1, 7, -0.8], 0xfffaf0).tri([0.1, 7, -0.8], [0.75, 7, 1.6], [0, 12.6, -0.85], 0xf6efe2);
    g.tri([0, 1.6, -4.5], [0.9, 2, -0.9], [0, 11.2, -1], 0xfdf6e8);
  } else for (let i = 0; i < 4; i++) g.blob(0, 2.62, -0.4 + i, 0.17, 0.2, 0.62, 0x2d5d8c, 0.1);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) g.blob(s * 1.5, 0.5, i * 1.6 - 1.4, 0.13, 0.34, 0.13, i % 2 ? 0x2d5d8c : 0xe8e8e4, 0);
  return g.build(32);
}

function motorboat() {
  const g = new Geo(rng(5)), H = 0.95;
  g.jitter = 0.03;
  hull(g, 6.6, 2.4, H, 0xf6f4ef, 0xe4ddcf, 0x1d2f45);
  g.box(0, H, 0.1, 1.5, 0.65, 1.5, 0xf3f0ea);
  g.quad([-0.72, H + 0.6, -0.6], [-0.6, H + 1.25, 0], [0.6, H + 1.25, 0], [0.72, H + 0.6, -0.6], 0x25394a).quad([0.72, H + 0.6, -0.6], [0.6, H + 1.25, 0], [-0.6, H + 1.25, 0], [-0.72, H + 0.6, -0.6], 0x25394a);
  g.box(0, H + 1.7, 0.6, 1.8, 0.07, 2, 0xf6f4ef);
  for (const s of [-1, 1]) g.rod([s * 0.75, H, 1.4], [s * 0.75, H + 1.7, 1.2], 0.03, 0xc9cdd0).rod([s * 0.75, H + 0.6, -0.2], [s * 0.75, H + 1.7, 0], 0.03, 0xc9cdd0);
  g.box(0, H, 2, 1.7, 0.35, 0.6, 0xd8c7a6).box(0, 0.2, 3.5, 0.5, 1.2, 0.5, 0x24282c);
  return g.build(32);
}

/** Llaut – tradiční rybářská bárka. */
function llaut() {
  const g = new Geo(rng(6)), H = 0.85;
  g.jitter = 0.05;
  hull(g, 6, 2.3, H, 0xf2ead9, 0xb7834e, 0x2f8a8f);
  g.box(0, H, 0.9, 1.2, 1.25, 1.3, 0xf7f1e4, 0x2f8a8f).box(0, H + 0.6, 0.9, 1.24, 0.4, 1, 0x2a3a42);
  g.rod([0, H, -0.7], [0, 4.2, -0.7], 0.05, 0xa9774a).rod([0, H, -2.8], [0, H + 1, -3.1], 0.08, 0xd2553f);
  g.blob(0.3, H + 0.1, -1.6, 0.55, 0.2, 0.5, 0x3d7f8c, 0.3);
  return g.build(32);
}

interface Boat { x: number; z: number; yaw: number; s: number; ph: number; seabed: number; seats: { p: Perch; at: readonly [number, number, number] }[]; cruise?: { cx: number; cz: number; r: number; w: number } }

/** Kam se dá na palubě dosednout (v souřadnicích lodi): plachetnice, člun, bárka, plachetnice pod plachtami. */
const SEATS = [[0, 1.56, -1.75], [0, 2.72, 0.6], [0, 2.1, 0.9], [0.75, 1.02, 4.2]] as const;
const MAST_TOP = [0, 13, -0.9] as const;

export class Boats {
  readonly group = new THREE.Group();
  private sets: { mesh: THREE.InstancedMesh; list: Boat[] }[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(world: Colliders, berths: { x: number; z: number; yaw: number }[]) {
    const r = rng(31);
    const kinds: Boat[][] = [[], [], [], []];
    const mk = (x: number, z: number, yaw: number): Boat => ({ x, z, yaw, s: r.range(0.92, 1.1), ph: r.range(0, 6), seabed: terrainHeight(x, z), seats: [] });
    const seat = (b: Boat, at: readonly [number, number, number]) => b.seats.push({ p: world.perch(b.x, 1, b.z), at });
    berths.forEach((b, i) => {
      const k = i % 5 < 3 ? 0 : i % 5 === 3 ? 1 : 2;
      const boat = mk(b.x, b.z, b.yaw);
      kinds[k]!.push(boat);
      if (k === 0) {
        const mx = b.x + Math.sin(b.yaw) * -0.9 * boat.s, mz = b.z + Math.cos(b.yaw) * -0.9 * boat.s;
        world.pole(mx, mz, 0.2, 13 * boat.s);
        if (i % 3 === 0) seat(boat, MAST_TOP);
      }
      world.box(b.x, b.z, 0.9, 2.6, b.yaw, 1.6);
    });
    // Kotvící lodě v zátokách a plachetnice na moři
    for (const [x, z, k] of [[-545, 95, 1], [-585, 120, 2], [-120, 40, 2], [-205, 70, 1], [60, 20, 2], [800, 95, 1], [870, 80, 2], [215, 585, 0], [-20, 95, 0], [40, 130, 0], [-575, 175, 0]] as const) {
      const b = mk(x, z, r.range(2.2, 3.4));
      kinds[k]!.push(b);
      if (k === 0) world.pole(x, z, 0.2, 13);
      world.box(x, z, 0.9, 2.6, b.yaw, 1.6);
    }
    for (const [cx, cz, rad, w] of [[-250, 420, 150, 0.018], [480, 520, 130, -0.02], [-500, 700, 170, 0.015], [150, 900, 160, -0.016], [780, 480, 150, 0.017]] as const)
      kinds[3]!.push({ ...mk(cx, cz, 0), ph: r.range(0, 6), cruise: { cx, cz, r: rad, w } });

    kinds.forEach((list, k) => list.forEach((b) => seat(b, SEATS[k]!)));

    const mat = worldMaterial({ params: { side: THREE.DoubleSide } });
    [sailboat(false), motorboat(), llaut(), sailboat(true)].forEach((g, i) => {
      const list = kinds[i]!, mesh = new THREE.InstancedMesh(g, mat, list.length);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.sets.push({ mesh, list });
    });
  }

  update(t: number) {
    for (const { mesh, list } of this.sets) {
      list.forEach((b, i) => {
        let { x, z, yaw } = b, heel = 0;
        if (b.cruise) {
          const a = b.ph + t * b.cruise.w;
          x = b.cruise.cx + Math.cos(a) * b.cruise.r; z = b.cruise.cz + Math.sin(a) * b.cruise.r;
          yaw = -a + (b.cruise.w > 0 ? Math.PI : 0);
          heel = 0.13;
        }
        const y = waveHeight(x, z, t, b.seabed) + Math.sin(t * 1.1 + b.ph) * 0.05;
        this.e.set(Math.sin(t * 0.9 + b.ph) * 0.022, yaw, Math.sin(t * 0.75 + b.ph * 2) * 0.04 - heel);
        this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e), this.s.setScalar(b.s));
        mesh.setMatrixAt(i, this.m);
        for (const { p, at } of b.seats) {
          this.p.set(at[0], at[1], at[2]).applyMatrix4(this.m);
          p.x = this.p.x; p.y = this.p.y; p.z = this.p.z; p.heading = yaw;
        }
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
