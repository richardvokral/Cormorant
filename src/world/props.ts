import type { Rng } from '../sim/math';
import type { Geo } from '../render/geo';

export function umbrella(g: Geo, r: Rng, x: number, y: number, z: number) {
  const [a, b] = r.pick([[0xf4efe2, 0xe0c48d], [0x2f86a8, 0xf4f1e8], [0xe2604a, 0xf6f0e4], [0xf0bb45, 0xf8f3e6]] as const);
  g.at(x, y, z, r.range(0, 1), 0, r.range(-0.08, 0.08)).cyl(0, 0, 0, 0.035, 0.035, 2.3, 0xe9e2d2, 5).cyl(0, 1.95, 0, 1.35, 0.03, 0.55, a, 12, a, b).cyl(0, 1.94, 0, 1.33, 0.02, 0.4, b, 12, b, b);
}

export function lounger(g: Geo, r: Rng, x: number, y: number, z: number, yaw: number) {
  const c = r.pick([0xf5f1e6, 0x3a8fb0, 0xf5f1e6]);
  g.at(x, y, z, yaw).box(0, 0.26, 0.25, 0.62, 0.08, 1.3, c).quad([-0.31, 0.34, -0.4], [0.31, 0.34, -0.4], [0.31, 0.78, -0.95], [-0.31, 0.78, -0.95], c).quad([0.31, 0.3, -0.4], [-0.31, 0.3, -0.4], [-0.31, 0.74, -0.95], [0.31, 0.74, -0.95], c);
  for (const s of [-1, 1]) g.box(s * 0.26, 0, 0.8, 0.05, 0.27, 0.05, 0xc9c4b8).box(s * 0.26, 0, -0.35, 0.05, 0.27, 0.05, 0xc9c4b8);
}

/** Věž majáku. Vrací výšku lucerny. */
export function lighthouse(g: Geo, x: number, y: number, z: number, h: number, r0: number, body: number, band: number) {
  const n = 12, segs = 5;
  g.at(x, y, z);
  for (let i = 0; i < segs; i++) {
    const a = i / segs, b = (i + 1) / segs, rad = (t: number) => r0 * (1 - t * 0.36);
    g.cyl(0, a * h, 0, rad(a), rad(b), h / segs, i % 2 ? band : body, n);
  }
  const t = r0 * 0.64;
  g.cyl(0, h, 0, t * 1.55, t * 1.55, 0.28, 0xeae4d8, n).cyl(0, h + 0.28, 0, t * 0.8, t * 0.8, h * 0.13, 0xffedb8, 8).cyl(0, h + 0.28 + h * 0.13, 0, t * 1.02, 0.08, h * 0.09, band === body ? 0x3a4a55 : band, 10);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283, b = ((i + 1) / n) * 6.283, R = t * 1.48, Y = h + 1.15;
    g.rod([Math.cos(a) * R, h + 0.28, Math.sin(a) * R], [Math.cos(a) * R, Y, Math.sin(a) * R], 0.03, 0xd8d4ca).rod([Math.cos(a) * R, Y, Math.sin(a) * R], [Math.cos(b) * R, Y, Math.sin(b) * R], 0.03, 0xd8d4ca);
  }
  return y + h + 0.28 + h * 0.22;
}
