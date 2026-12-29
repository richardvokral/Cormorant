import * as THREE from 'three';
import { type Cormorant, perchedGeo } from '../entities/cormorant';
import { People, type Props, surface } from '../entities/people';
import { Colliders } from '../sim/colliders';
import { rng } from '../sim/math';
import { Geo, mat4, scatter } from '../render/geo';
import { worldMaterial } from '../render/materials';

/** Společné zázemí pro stavitele lokalit: kolize, materiály a sběrné geometrie. */
export class WorldContext {
  /** Kormoráni na skalách: podrobný model jen na pár desítek metrů, dál silueta. */
  private colony: { near: THREE.BufferGeometry; far: THREE.BufferGeometry }[];
  constructor(private bird: Cormorant, props: Props) {
    this.people = new People(props, rng(77));
    this.colony = [false, true].map((dry) => ({ near: bird.bake(dry), far: perchedGeo(dry) }));
  }
  /** `dry` = suší si křídla. */
  birds(items: THREE.Matrix4[], dry: boolean) {
    const c = this.colony[dry ? 1 : 0]!;
    this.scatterLod(c.near, c.far, items, this.bird.material, 40, 20, 420, this.twoSided);
  }

  readonly people: People;
  /** Zaparkovaná auta. */
  readonly parked: THREE.Matrix4[] = [];
  readonly colliders = new Colliders();
  readonly group = new THREE.Group();
  readonly r = rng(1234);
  readonly solid = worldMaterial({ plaster: true });
  readonly rock = worldMaterial({ terrain: true });
  readonly leaves = worldMaterial({ wind: true, leafy: true });
  readonly twoSided = worldMaterial({ params: { side: THREE.DoubleSide } });
  readonly foliage = worldMaterial({ wind: true, params: { side: THREE.DoubleSide } });
  readonly glass = worldMaterial({ glow: 0xffb45e, params: { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 } });
  readonly bulbs = worldMaterial({ glow: 0xffd08a });

  /** Postaví auto na zem ve směru svahu. */
  park(x: number, z: number, yaw: number) {
    const s = Math.sin(yaw) * 1.2, c = Math.cos(yaw) * 1.2, front = surface(x - s, z - c), back = surface(x + s, z + c);
    this.parked.push(mat4(x, (front + back) / 2, z, yaw, 1, Math.atan2(front - back, 2.4)));
    this.colliders.box(x, z, 0.85, 1.95, yaw, (front + back) / 2 + 1.5);
  }
  geo(jitter = 0.04) {
    const g = new Geo(this.r);
    g.jitter = jitter;
    return g;
  }
  add(g: Geo, mat: THREE.Material = this.solid, shadow = true) {
    if (g.empty) return;
    const m = new THREE.Mesh(g.build(32), mat);
    m.castShadow = shadow;
    m.receiveShadow = true;
    this.group.add(m);
  }
  scatter(g: THREE.BufferGeometry, items: THREE.Matrix4[], mat: THREE.Material = this.solid, shadow = true, cell?: number, maxDist = Infinity) {
    for (const m of scatter(this.group, g, mat, items, cell, shadow)) if (maxDist < Infinity) this.detail.push({ m, maxDist });
  }
  /** Zblízka podrobný model, z dálky jednoduchý. */
  scatterLod(near: THREE.BufferGeometry, far: THREE.BufferGeometry, items: THREE.Matrix4[], mat: THREE.Material, cell: number, swap: number, maxDist: number, farMat = mat) {
    for (const m of scatter(this.group, near, mat, items, cell)) this.detail.push({ m, maxDist: swap });
    for (const m of scatter(this.group, far, farMat, items, cell)) this.detail.push({ m, maxDist, minDist: swap });
  }
  /** Drobnosti, které v dálce stejně nejsou vidět, se tam ani nekreslí. */
  private detail: { m: THREE.InstancedMesh; maxDist: number; minDist?: number }[] = [];
  cull(cam: THREE.Vector3) {
    for (const { m, maxDist, minDist = -1e9 } of this.detail) {
      // Obě úrovně se rozhodují podle téže (instanční) vzdálenosti středu buňky
      const d = Math.hypot(m.boundingSphere!.center.x - cam.x, m.boundingSphere!.center.z - cam.z) - m.userData.reach;
      m.visible = d < maxDist && d >= minDist;
    }
  }
}
