/** Nadílka: padá volným pádem a kousek se dotáhne na nejbližší cíl, takže se nemusí mířit. */
import type { Bird } from './bird';
import type { Colliders } from './colliders';
import { terrainHeight } from './terrain';
import type { V3 } from './math';

/** Koho jde trefit. Souřadnice jsou vršek hlavy nebo střechy a u pohyblivých cílů se průběžně mění. */
export interface Target extends V3 { kind: 'person' | 'car' }
export interface Drop extends V3 { vx: number; vy: number; vz: number; target: Target | null }
export type Landing = { on: 'target'; target: Target; at: V3 } | { on: 'water' | 'ground' | 'roof'; at: V3 };

const G = 9.8, PAUSE = 0.3, MAX = 6;
/** Za jak dlouho drop klesne o `h` metrů při svislé rychlosti `vy`. */
const fallTime = (h: number, vy: number) => (h <= 0 ? 0 : (vy + Math.sqrt(vy * vy + 2 * G * h)) / G);

export class Droppings {
  readonly drops: Drop[] = [];
  private wait = 0;

  /** `find` vrátí nejbližší cíl kolem bodu, kam to zhruba dopadne. */
  constructor(private world: Colliders, private find: (x: number, z: number, r: number) => Target | null) {}

  /** Koho by to teď zasáhlo. */
  aim(b: Bird): Target | null {
    const f = b.forward, ground = Math.max(0, this.world.solid(b.pos.x, b.pos.z)), T = fallTime(b.pos.y - ground - 1, -1), v = b.speed * 0.75;
    return this.find(b.pos.x + f.x * v * T, b.pos.z + f.z * v * T, Math.min(9, 3 + 3.2 * T));
  }
  release(b: Bird): boolean {
    if (this.wait > 0 || this.drops.length >= MAX || b.mode === 'underwater' || b.mode === 'diving' || b.mode === 'floating') return false;
    this.wait = PAUSE;
    const f = b.forward, v = b.speed * 0.75;
    this.drops.push({ x: b.pos.x - f.x * 0.35, y: b.pos.y + (b.mode === 'perched' ? 0.25 : -0.1), z: b.pos.z - f.z * 0.35, vx: f.x * v, vy: -1, vz: f.z * v, target: this.aim(b) });
    return true;
  }
  /** Za kolik vteřin dopadne na svůj cíl. */
  left(d: Drop) { return d.target ? fallTime(d.y - d.target.y, d.vy) : Infinity; }
  update(dt: number, land: (l: Landing) => void) {
    this.wait -= dt;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]!, t = d.target;
      if (t) {
        const left = Math.max(this.left(d), dt);
        d.vx = (t.x - d.x) / left; d.vz = (t.z - d.z) / left;
      }
      d.vy -= G * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      let hit: Landing | null = null;
      if (t) { if (d.y <= t.y) hit = { on: 'target', target: t, at: { x: t.x, y: t.y, z: t.z } }; }
      else {
        const solid = this.world.solid(d.x, d.z), y = Math.max(solid, 0);
        if (d.y <= y) hit = { on: solid < 0 ? 'water' : solid > terrainHeight(d.x, d.z) + 0.3 ? 'roof' : 'ground', at: { x: d.x, y, z: d.z } };
      }
      if (hit) { this.drops.splice(i, 1); land(hit); }
    }
  }
}
