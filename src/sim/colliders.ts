import { terrainHeight } from './terrain';

export interface Pole { x: number; z: number; r: number; top: number }
interface Box { x: number; z: number; hx: number; hz: number; c: number; s: number; top: number }
/** Místo k dosednutí. U lodí se souřadnice průběžně mění a sedící pták jede s nimi; `heading` je natočení paluby. */
export interface Perch { x: number; y: number; z: number; yaw?: number; heading?: number }

const CELL = 40;
const key = (i: number, j: number) => i * 4096 + j;

/** Budovy se chovají jako vyvýšený povrch, tenké věci (stěžně, kmeny) jako sloupy, kterým se pták vyhne. */
export class Colliders {
  private boxes = new Map<number, Box[]>();
  private poles = new Map<number, Pole[]>();
  readonly perches: Perch[] = [];

  box(x: number, z: number, hx: number, hz: number, yaw: number, top: number) {
    const b: Box = { x, z, hx: hx + 0.8, hz: hz + 0.8, c: Math.cos(yaw), s: Math.sin(yaw), top };
    const r = Math.hypot(b.hx, b.hz);
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) push(this.boxes, key(i, j), b);
  }
  pole(x: number, z: number, r: number, top: number) {
    push(this.poles, key(Math.floor(x / CELL), Math.floor(z / CELL)), { x, z, r, top });
  }
  perch(x: number, y: number, z: number, yaw?: number): Perch {
    const p: Perch = { x, y, z, yaw };
    this.perches.push(p);
    return p;
  }

  /** Výška pevného povrchu včetně střech; moře může být záporné. */
  solid = (x: number, z: number) => {
    let h = terrainHeight(x, z);
    const list = this.boxes.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (list)
      for (const b of list) {
        if (b.top <= h) continue;
        const dx = x - b.x, dz = z - b.z;
        if (Math.abs(dx * b.c - dz * b.s) < b.hx && Math.abs(dx * b.s + dz * b.c) < b.hz) h = b.top;
      }
    return h;
  };

  eachPoleNear(x: number, z: number, fn: (p: Pole) => void) {
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++) this.poles.get(key(i, j))?.forEach(fn);
  }
}

function push<T>(m: Map<number, T[]>, k: number, v: T) {
  const l = m.get(k);
  if (l) l.push(v);
  else m.set(k, [v]);
}
