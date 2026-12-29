import * as THREE from 'three';
import { Colliders } from '../sim/colliders';
import { rng } from '../sim/math';
import { Geo, scatter } from '../render/geo';
import { worldMaterial } from '../render/materials';

/** Společné zázemí pro stavitele lokalit: kolize, materiály a sběrné geometrie. */
export class WorldContext {
  readonly colliders = new Colliders();
  readonly group = new THREE.Group();
  readonly r = rng(1234);
  readonly solid = worldMaterial();
  readonly twoSided = worldMaterial({ params: { side: THREE.DoubleSide } });
  readonly foliage = worldMaterial({ wind: true, params: { side: THREE.DoubleSide } });
  readonly glass = worldMaterial({ glow: 0xffb45e, params: { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 } });
  readonly bulbs = worldMaterial({ glow: 0xffd08a });

  geo(jitter = 0.04) {
    const g = new Geo(this.r);
    g.jitter = jitter;
    return g;
  }
  add(g: Geo, mat: THREE.Material = this.solid, shadow = true) {
    if (g.empty) return;
    const m = new THREE.Mesh(g.build(), mat);
    m.castShadow = shadow;
    m.receiveShadow = true;
    this.group.add(m);
  }
  scatter(g: THREE.BufferGeometry, items: THREE.Matrix4[], mat: THREE.Material = this.solid, shadow = true, cell?: number, maxDist = Infinity) {
    for (const m of scatter(this.group, g, mat, items, cell, shadow)) if (maxDist < Infinity) this.detail.push({ m, maxDist });
  }
  /** Drobnosti, které v dálce stejně nejsou vidět, se tam ani nekreslí. */
  private detail: { m: THREE.InstancedMesh; maxDist: number }[] = [];
  cull(cam: THREE.Vector3) {
    for (const { m, maxDist } of this.detail) m.visible = m.boundingSphere!.center.distanceTo(cam) - m.boundingSphere!.radius < maxDist;
  }
}
