import * as THREE from 'three';
import { rng } from '../sim/math';
import type { Colliders, Perch } from '../sim/colliders';
import { terrainHeight } from '../sim/terrain';
import { waveHeight } from '../sim/waves';
import { worldMaterial } from '../render/materials';
import { MAST_TOP, SEATS, llaut, motorboat, yacht } from './boatModels';

interface Boat { colors: THREE.Color[]; x: number; z: number; yaw: number; s: number; ph: number; seabed: number; seats: { p: Perch; at: readonly [number, number, number] }[]; cruise?: { cx: number; cz: number; r: number; w: number } }

/** Lak trupu, pruhy, plátno a plachta. Bílá převládá, ať přístav nepůsobí pestře. */
const PAINT: readonly (readonly (readonly number[])[])[] = [
  [[0xf7f5ef, 0x24507f, 0x27476b, 0xfbf7ee], [0xf7f5ef, 0x9c2f2b, 0x9a3a33, 0xfbf7ee], [0x1f3a5c, 0xf2ead6, 0xe9e2d0, 0xfbf7ee], [0xf7f5ef, 0x2c6b62, 0x2f6f66, 0xf4ead4], [0xf3ead6, 0x7a4a2c, 0xc9b48c, 0xf4ead4], [0x7b2a2c, 0xf2ead6, 0xe9e2d0, 0xfbf7ee]],
  [[0xf7f5ef, 0x1f3650, 0xe9e2d0, 0xffffff], [0xf7f5ef, 0xc4623c, 0xc9704a, 0xffffff], [0xe9eef0, 0x2f7f93, 0x3b8aa0, 0xffffff], [0x25405f, 0xf2ead6, 0xf0e8d6, 0xffffff]],
  [[0xf6efdf, 0x2f8a8f, 0xffffff, 0xf3e6c8], [0xf6efdf, 0x2b5c94, 0xffffff, 0xf3e6c8], [0xf6efdf, 0xb8432f, 0xffffff, 0xf3e6c8], [0x3f86a6, 0xf4ecd8, 0xffffff, 0xd98a5a], [0xf6efdf, 0x4f7d3e, 0xffffff, 0xf3e6c8]],
];
/** Zblízka podrobný model se stínem, dál jednoduchý bez stínu (ten je tam stejně už vybledlý). */
const NEAR = 70;

interface Lod { mesh: THREE.InstancedMesh; paint: THREE.InstancedBufferAttribute[] }

export class Boats {
  readonly group = new THREE.Group();
  private sets: { lods: Lod[]; list: Boat[] }[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(world: Colliders, berths: { x: number; z: number; yaw: number }[]) {
    const r = rng(31);
    const kinds: Boat[][] = [[], [], [], [], []];
    const look = (k: number) => r.pick(PAINT[k]!).map((c) => new THREE.Color(c));
    const mk = (k: number, x: number, z: number, yaw: number): Boat => ({ colors: look(k), x, z, yaw, s: r.range(0.92, 1.1), ph: r.range(0, 6), seabed: terrainHeight(x, z), seats: [] });
    const seat = (b: Boat, at: readonly [number, number, number]) => b.seats.push({ p: world.perch(b.x, 1, b.z), at });
    berths.forEach((b, i) => {
      const k = i % 5 < 3 ? 0 : i % 5 === 3 ? 1 : 2;
      const boat = mk(k, b.x, b.z, b.yaw);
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
      const b = mk(k, x, z, r.range(2.2, 3.4));
      kinds[k]!.push(b);
      if (k === 0) world.pole(x, z, 0.2, 13);
      world.box(x, z, 0.9, 2.6, b.yaw, 1.6);
    }
    for (const [cx, cz, rad, w, k] of [[-250, 420, 150, 0.018, 3], [480, 520, 130, -0.02, 4], [-500, 700, 170, 0.015, 3], [150, 900, 160, -0.016, 3], [780, 480, 150, 0.017, 4]] as const)
      kinds[k]!.push({ ...mk(k === 3 ? 0 : 2, cx, cz, 0), ph: r.range(0, 6), cruise: { cx, cz, r: rad, w } });

    kinds.forEach((list, k) => list.forEach((b) => seat(b, SEATS[k]!)));

    const mat = worldMaterial({ palette: true, gloss: true, params: { side: THREE.DoubleSide, roughness: 0.5, metalness: 0 } });
    [(f: boolean) => yacht(false, f), motorboat, (f: boolean) => llaut(false, f), (f: boolean) => yacht(true, f), (f: boolean) => llaut(true, f)].forEach((build, i) => {
      const list = kinds[i]!, lods = [false, true].map((far): Lod => {
        const mesh = new THREE.InstancedMesh(build(far), mat, list.length);
        const paint = ['cSkin', 'cTop', 'cBottom', 'cHair'].map((a) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3); mesh.geometry.setAttribute(a, b); return b; });
        mesh.castShadow = !far;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        this.group.add(mesh);
        return { mesh, paint };
      });
      this.sets.push({ lods, list });
    });
  }

  update(t: number, cam: THREE.Vector3) {
    for (const { lods, list } of this.sets) {
      for (const l of lods) l.mesh.count = 0;
      for (const b of list) {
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
        const { mesh, paint } = lods[Math.hypot(x - cam.x, z - cam.z) < NEAR ? 0 : 1]!, i = mesh.count++;
        mesh.setMatrixAt(i, this.m);
        paint.forEach((a, k) => b.colors[k]!.toArray(a.array, i * 3));
        for (const { p, at } of b.seats) {
          this.p.set(at[0], at[1], at[2]).applyMatrix4(this.m);
          p.x = this.p.x; p.y = this.p.y; p.z = this.p.z; p.heading = yaw;
        }
      }
      for (const { mesh, paint } of lods) {
        mesh.visible = mesh.count > 0;
        mesh.instanceMatrix.needsUpdate = true;
        for (const a of paint) a.needsUpdate = true;
      }
    }
  }
}
