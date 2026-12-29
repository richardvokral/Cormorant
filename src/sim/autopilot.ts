import { clamp, wrapAngle } from './math';
import type { Bird, Steer } from './bird';

/** Vyhlídková trasa pro režim „spořič obrazovky“: x, z, výška. */
const ROUTE = [
  [180, 40, 5], [40, -20, 2.5], [-150, -45, 4], [-330, 20, 7], [-480, 180, 12], [-590, 130, 6], [-700, 330, 30],
  [-830, 520, 40], [-700, 640, 22], [-400, 520, 4], [-120, 560, 7], [60, 740, 25], [270, 700, 22], [330, 480, 5],
  [560, 260, 8], [720, 130, 4], [880, 70, 3], [960, 220, 18], [760, 320, 28], [560, 220, 14], [380, 110, 13], [250, 80, 8],
] as const;

export class Autopilot {
  private i = -1;
  reset() { this.i = -1; }

  steer(b: Bird): Steer {
    if (this.i < 0) {
      let best = 1e9;
      ROUTE.forEach(([x, z], i) => {
        const a = Math.abs(wrapAngle(Math.atan2(-(x - b.pos.x), -(z - b.pos.z)) - b.yaw));
        const s = Math.hypot(x - b.pos.x, z - b.pos.z) * (1 + a);
        if (s < best) { best = s; this.i = i; }
      });
    }
    const [x, z, y] = ROUTE[this.i]!;
    const dx = x - b.pos.x, dz = z - b.pos.z, d = Math.hypot(dx, dz);
    if (d < 45) this.i = (this.i + 1) % ROUTE.length;
    const a = wrapAngle(Math.atan2(-dx, -dz) - b.yaw);
    return { x: clamp(-a * 0.9, -0.62, 0.62), y: clamp((y - b.pos.y) * 0.05, -0.45, 0.5), brake: false };
  }
}
