/** Padající nadílka a kaňky, které po ní zůstanou na zemi a na autech. */
import * as THREE from 'three';
import type { Drop, Target } from '../sim/droppings';
import { rng, smoothstep } from '../sim/math';
import { terrainHeight } from '../sim/terrain';
import { Geo } from './geo';
import { worldMaterial } from './materials';

const MARKS = 40, UP = new THREE.Vector3(0, 1, 0);

/** Nepravidelná kaňka s cákanci kolem, v rovině xz. */
function markGeo() {
  const r = rng(12), g = new Geo(r), white = 0xf5f4ea, n = 30;
  const blot = (x: number, z: number, R: number, y: number, rough: number, color: number) => {
    const [f, h] = [r.range(0, 6.28), r.range(0, 6.28)];
    const rim = Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.283, k = R * (1 + rough * (0.6 * Math.cos(5 * a + f) + 0.4 * Math.cos(3 * a + h))); return [x + Math.cos(a) * k, y, z + Math.sin(a) * k] as const; });
    for (let i = 0; i < n; i++) g.tri([x, y + R * 0.12, z], rim[(i + 1) % n]!, rim[i]!, color);
  };
  blot(0, 0, 0.21, 0, 0.42, white);
  blot(0.03, -0.02, 0.065, 0.02, 0.4, 0x6f7054);
  for (let i = 0; i < 7; i++) { const a = r.range(0, 6.28), d = r.range(0.28, 0.5); blot(Math.cos(a) * d, Math.sin(a) * d, r.range(0.018, 0.045), 0, 0.25, white); }
  return g.build(60);
}

export class Splats {
  readonly group = new THREE.Group();
  private drops: THREE.InstancedMesh;
  private marks: THREE.InstancedMesh;
  private list: { at: THREE.Vector3; q: THREE.Quaternion; age: number; size: number; follow: Target | null }[] = [];
  private next = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor() {
    this.drops = new THREE.InstancedMesh(new Geo(rng(3)).blob(0, 0, 0, 0.075, 0.075, 0.075, 0xfbfaf4, 0.12, 2).build(60), worldMaterial(), 8);
    this.marks = new THREE.InstancedMesh(markGeo(), worldMaterial({ params: { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 } }), MARKS);
    for (const m of [this.drops, this.marks]) { m.count = 0; m.frustumCulled = false; m.receiveShadow = true; this.group.add(m); }
  }

  /** `follow` = kaňka na střeše auta, které může jet dál. */
  add(x: number, y: number, z: number, follow: Target | null = null) {
    const e = 0.8, n = follow ? UP : new THREE.Vector3(terrainHeight(x - e, z) - terrainHeight(x + e, z), 2 * e, terrainHeight(x, z - e) - terrainHeight(x, z + e)).normalize();
    this.list[this.next] = { at: new THREE.Vector3(x, y + (follow ? 0.02 : 0.05), z), q: new THREE.Quaternion().setFromUnitVectors(UP, n).multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.random() * 6.28)), age: 0, size: 0.85 + Math.random() * 0.5, follow };
    this.next = (this.next + 1) % MARKS;
  }
  update(dt: number, drops: readonly Drop[]) {
    this.drops.count = Math.min(drops.length, 8);
    for (let i = 0; i < this.drops.count; i++) {
      const d = drops[i]!, v = Math.hypot(d.vx, d.vy, d.vz);
      this.q.setFromUnitVectors(UP, this.p.set(d.vx, d.vy, d.vz).divideScalar(v || 1));
      this.drops.setMatrixAt(i, this.m.compose(this.p.set(d.x, d.y, d.z), this.q, this.s.set(1, 1 + v * 0.09, 1)));
    }
    this.drops.instanceMatrix.needsUpdate = this.drops.count > 0;
    this.marks.count = this.list.length;
    this.list.forEach((k, i) => {
      if (k.age > 0.5 && !k.follow) return;
      k.age += dt;
      if (k.follow) k.at.set(k.follow.x, k.follow.y + 0.02, k.follow.z);
      this.marks.setMatrixAt(i, this.m.compose(k.at, k.q, this.s.setScalar(k.size * smoothstep(-0.05, 0.12, k.age))));
      this.marks.instanceMatrix.needsUpdate = true;
    });
  }
}
