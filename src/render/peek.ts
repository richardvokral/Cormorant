/** Druhý pohled v rohu obrazovky: zblízka ukáže toho, na koho dopadla nadílka. Pod letícím ptákem by jinak nebyl vidět. */
import * as THREE from 'three';
import type { People, Victim } from '../entities/people';
import type { Colliders } from '../sim/colliders';

const FAR = 3.1;

export class Peek {
  /** Vidí jen zblízka, na malém obrázku vzdálené kopce nechybí a snímek je o polovinu levnější. */
  private cam = new THREE.PerspectiveCamera(36, 1, 0.2, 420);
  /** Kamera vůči oběti; chodec ještě kousek popojde, tak jde s ním. */
  private off = new THREE.Vector3();
  get target() { return this.people.focus as Victim | null; }
  close() { this.people.focus = null; }

  constructor(private world: Colliders, private people: People) {}

  /** Postaví kameru před obličej, pokud možno tak, aby nikdo nestál v záběru. `heading` = kam letí pták. */
  show(v: Victim, heading: number) {
    this.people.focus = v;
    const face = v.lower === 'stand' ? heading : v.yaw, spot = (a: number) => [v.x - Math.sin(face + a) * FAR, v.z - Math.cos(face + a) * FAR] as const;
    const free = [0.5, -0.5, 1, -1, 1.6, -1.6, 0.5].find((a) => { const [x, z] = spot(a); return this.world.solid(x, z) < v.feet + 1 && this.people.clear(v.x, v.z, x, z, v); }) ?? 0.5;
    const [x, z] = spot(free), tall = v.y - v.feet;
    this.off.set(x - v.x, Math.max(0.75 + tall * 0.5, this.world.solid(x, z) + 0.4 - v.feet), z - v.z);
    this.cam.position.set(v.x, v.feet, v.z).add(this.off);
    this.cam.lookAt(v.x, v.feet + Math.max(0.75, tall * 0.74), v.z);
  }
  /** Vykreslí se přes hotový snímek do čtverce `r` (v pixelech stránky). */
  render(R: THREE.WebGLRenderer, scene: THREE.Scene, r: DOMRect, w: number, h: number) {
    const v = this.target!;
    this.cam.position.set(v.x, v.feet, v.z).add(this.off);
    R.shadowMap.autoUpdate = false;
    R.setScissorTest(true);
    R.setViewport(r.left, h - r.bottom, r.width, r.height);
    R.setScissor(r.left, h - r.bottom, r.width, r.height);
    R.render(scene, this.cam);
    R.setScissorTest(false);
    R.setViewport(0, 0, w, h);
    R.shadowMap.autoUpdate = true;
  }
}
