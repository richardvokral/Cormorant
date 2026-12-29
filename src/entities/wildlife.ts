import * as THREE from 'three';
import { damp, rng, type V3 } from '../sim/math';
import { SPECIES, nearestPlace, type Species } from '../sim/places';
import { terrainHeight } from '../sim/terrain';
import { Geo } from '../render/geo';
import { worldMaterial } from '../render/materials';

export function fishGeo() {
  const g = new Geo(rng(8)), W = 0xffffff, B = 0xcfd6d8;
  g.loft([[0.42, 0, 0.012, 0.03, W], [0.2, 0, 0.055, 0.12, W], [-0.1, 0, 0.085, 0.17, W], [-0.36, 0, 0.05, 0.1, B], [-0.5, 0, 0.012, 0.02, B]], 6);
  g.tri([0, 0, 0.38], [0, 0.17, 0.62], [0, 0, 0.54], B).tri([0, 0, 0.38], [0, 0, 0.54], [0, -0.17, 0.62], B);
  g.tri([0, 0.15, -0.12], [0, 0.27, 0.08], [0, 0.11, 0.2], B);
  return g.build(50);
}

interface School { x: number; y: number; z: number; home: V3; species: Species; scare: number; fish: { a: number; r: number; h: number; sp: number }[] }
const PER = 26;

/** Hejna ryb. Při potopení připlave jedno hejno poblíž, takže ponor vždycky něco najde. */
export class Fish {
  readonly mesh: THREE.InstancedMesh;
  readonly schools: School[] = [];
  private o = new THREE.Object3D();
  private col = new THREE.Color();

  constructor() {
    const r = rng(55);
    for (const [x, z] of [[830, 40], [790, 90], [880, 95], [-565, 95], [-150, 60], [310, 95], [150, 780], [-790, 540], [-430, 200]] as const) {
      const bed = terrainHeight(x, z), y = Math.max(bed * 0.55, -3);
      this.schools.push({
        x, y, z, home: { x, y, z }, scare: 0, species: SPECIES.find((s) => s.id === nearestPlace(x, z).fish)!,
        fish: Array.from({ length: PER }, () => ({ a: r.range(0, 6.28), r: r.range(0.8, 4.2), h: r.range(-0.55, 0.55), sp: r.range(0.35, 0.7) })),
      });
    }
    this.mesh = new THREE.InstancedMesh(fishGeo(), worldMaterial({ params: { side: THREE.DoubleSide } }), this.schools.length * PER);
    this.mesh.frustumCulled = false;
    this.paint();
  }

  private paint() {
    this.schools.forEach((s, i) => { for (let k = 0; k < PER; k++) this.mesh.setColorAt(i * PER + k, this.col.set(k % 3 ? s.species.color : s.species.belly)); });
    this.mesh.instanceColor!.needsUpdate = true;
  }

  /** Vrátí hejno poblíž místa ponoru, případně nejvzdálenější přesune. */
  summon(x: number, z: number): School {
    const d = (s: School) => Math.hypot(s.x - x, s.z - z);
    let s = this.schools.reduce((a, b) => (d(a) < d(b) ? a : b));
    if (d(s) > 16) {
      s = this.schools.reduce((a, b) => (d(a) > d(b) ? a : b));
      s.x = x; s.z = z;
      s.species = SPECIES.find((k) => k.id === nearestPlace(x, z).fish)!;
      this.paint();
    }
    s.y = Math.max(-2.8, terrainHeight(s.x, s.z) + 0.9);
    s.scare = 0;
    return s;
  }

  update(dt: number, t: number, bird: V3) {
    this.schools.forEach((s, i) => {
      const near = Math.hypot(s.x - bird.x, s.z - bird.z) < 220;
      s.scare = damp(s.scare, 0, 0.5, dt);
      s.fish.forEach((f, k) => {
        const a = f.a + t * f.sp * 0.6, R = f.r * (1 + s.scare * 1.6);
        this.o.position.set(s.x + Math.cos(a) * R, s.y + f.h * (1 + s.scare) + Math.sin(t + f.a) * 0.1, s.z + Math.sin(a) * R * 0.75);
        this.o.rotation.set(0, -a + Math.PI + Math.sin(t * 9 * f.sp + f.a) * 0.18, 0);
        this.o.scale.setScalar(near ? s.species.size * 1.5 : 0);
        this.o.updateMatrix();
        this.mesh.setMatrixAt(i * PER + k, this.o.matrix);
      });
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Rackové: krouží nad ostrovem, přístavem a pláží. Mávání řeší dvě poloviny křídel. */
export class Gulls {
  readonly group = new THREE.Group();
  private flocks: { c: V3; r: number; w: number; ph: number; s: number }[] = [];
  private body: THREE.InstancedMesh;
  private wings: THREE.InstancedMesh;
  private o = new THREE.Object3D();
  private w = new THREE.Object3D();

  constructor() {
    const r = rng(90);
    for (const [x, y, z, n] of [[150, 52, 640, 9], [330, 18, 110, 6], [-150, 22, 10, 5], [-800, 62, 400, 6], [830, 16, 80, 4]] as const)
      for (let i = 0; i < n; i++) this.flocks.push({ c: { x: x + r.range(-15, 15), y: y + r.range(-6, 8), z: z + r.range(-15, 15) }, r: r.range(16, 48), w: r.range(0.16, 0.3) * (r.chance(0.3) ? -1 : 1), ph: r.range(0, 6.28), s: r.range(0.9, 1.2) });
    const b = new Geo(), g = new Geo(), W = 0xf5f4ef;
    b.loft([[0.34, 0, 0.06, 0.012, W], [0.1, 0, 0.075, 0.07, W], [-0.12, 0, 0.075, 0.075, W], [-0.25, 0.02, 0.04, 0.045, W], [-0.36, 0, 0.006, 0.01, 0xe0a02c]], 6);
    g.quad([0, 0, 0.1], [0.4, 0.06, 0.06], [0.4, 0.06, -0.12], [0, 0, -0.1], 0xb4bcc2).tri([0.4, 0.06, 0.06], [0.82, 0, 0.12], [0.4, 0.06, -0.12], 0x9aa4ab).tri([0.68, 0.02, 0.1], [0.84, 0, 0.13], [0.68, 0.02, 0.02], 0x20242a);
    const mat = worldMaterial({ params: { side: THREE.DoubleSide } });
    this.body = new THREE.InstancedMesh(b.build(50), mat, this.flocks.length);
    this.wings = new THREE.InstancedMesh(g.build(), mat, this.flocks.length * 2);
    this.body.frustumCulled = this.wings.frustumCulled = false;
    this.group.add(this.body, this.wings);
    this.o.rotation.order = 'YXZ';
    this.o.add(this.w);
  }

  update(t: number) {
    this.flocks.forEach((f, i) => {
      const a = f.ph + t * f.w, flap = Math.max(0, Math.sin(t * 0.5 + f.ph)) * 0.55;
      this.o.position.set(f.c.x + Math.cos(a) * f.r, f.c.y + Math.sin(t * 0.3 + f.ph) * 3, f.c.z + Math.sin(a) * f.r);
      this.o.rotation.set(0, -a + (f.w > 0 ? Math.PI : 0), f.w > 0 ? -0.3 : 0.3);
      this.o.scale.setScalar(f.s);
      this.w.scale.setScalar(1); this.w.rotation.set(0, 0, 0);
      this.o.updateMatrixWorld(true);
      this.body.setMatrixAt(i, this.o.matrixWorld);
      for (const s of [1, -1]) {
        this.w.scale.set(s, 1, 1);
        this.w.rotation.z = s * (0.12 + Math.sin(t * 9 + f.ph) * flap);
        this.w.updateMatrixWorld(true);
        this.wings.setMatrixAt(i * 2 + (s > 0 ? 0 : 1), this.w.matrixWorld);
      }
    });
    this.body.instanceMatrix.needsUpdate = this.wings.instanceMatrix.needsUpdate = true;
  }
}
