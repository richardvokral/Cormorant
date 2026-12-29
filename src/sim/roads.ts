/** Silnice a uličky jako čáry v mapě. Čte je shader terénu, stavba světa i auta. */
import { inlandPoint } from './terrain';

export type Kind = 'asphalt' | 'cobble' | 'dirt';
/** Poloviční šířka v metrech. */
export const HALF: Record<Kind, number> = { asphalt: 2.7, cobble: 2.4, dirt: 1.7 };
export interface Road { kind: Kind; pts: [number, number][]; /** Rozšíření nad běžnou šířku (náměstí). */ extra?: number }

/** Osy ulic od moře do kopce, `x` na pobřeží. */
export const STREETS = [-274, -190, -106, -22, 62, 146] as const;
/** Náměstí s kostelem. */
export const PLAZA = -70;

/** Uhladí lomenou čáru (Catmull–Rom) s krokem zhruba 4 m. */
function smooth(p: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[Math.max(0, i - 1)]!, b = p[i]!, c = p[i + 1]!, d = p[Math.min(p.length - 1, i + 2)]!;
    const n = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 4));
    for (let k = 0; k < n; k++) {
      const t = k / n, f = (q: 0 | 1) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p[p.length - 1]!);
  return out;
}
const along = (x0: number, x1: number, d: number, step = 14) => {
  const out: [number, number][] = [], n = Math.ceil(Math.abs(x1 - x0) / step);
  for (let i = 0; i <= n; i++) { const p = inlandPoint(x0 + ((x1 - x0) * i) / n, d); out.push([p.x, p.z]); }
  return out;
};
const inland = (x: number, d0: number, d1: number) => {
  const out: [number, number][] = [], n = Math.ceil((d1 - d0) / 12);
  for (let i = 0; i <= n; i++) { const p = inlandPoint(x, d0 + ((d1 - d0) * i) / n); out.push([p.x, p.z]); }
  return out;
};

/** Pobřežní silnice od majáku přes městečko a přístav až k vilám u laguny. */
export const COAST_ROAD: Road = {
  kind: 'asphalt',
  pts: smooth([
    [-796, 316], [-778, 262], [-752, 196], [-716, 116], [-668, 30], [-612, -52], [-560, -84], [-505, -50],
    [-452, 12], [-410, 4], [-372, -26],
    ...along(-340, 190, 48),
    [222, -64], [250, -68], [320, -69], [400, -69], [462, -66], [505, -42],
    ...along(560, 960, 44, 25),
  ]),
};

export const ROADS: readonly Road[] = [
  COAST_ROAD,
  ...STREETS.map((x): Road => ({ kind: 'cobble', pts: inland(x, 46, x === -274 ? 214 : 204) })),
  { kind: 'cobble', pts: smooth(along(-326, -88, 94)) },
  { kind: 'cobble', pts: smooth(along(-52, 176, 94)) },
  { kind: 'cobble', pts: smooth(along(-300, 160, 146)) },
  { kind: 'cobble', pts: smooth(along(-318, -190, 214)) },
  { kind: 'cobble', pts: inland(PLAZA, 66, 116), extra: 12 },
  // Polní cesta do kopců
  { kind: 'dirt', pts: smooth([...inland(62, 204, 216), [48, -345], [82, -410], [58, -480], [-10, -540], [-24, -620], [40, -690]]) },
];

const CELL = 32, grid = new Map<number, [number, number, number, number, number][]>();
const key = (i: number, j: number) => i * 4096 + j;
for (const r of ROADS) for (let i = 1; i < r.pts.length; i++) {
  const [ax, az] = r.pts[i - 1]!, [bx, bz] = r.pts[i]!, w = HALF[r.kind] + (r.extra ?? 0), m = w + 12;
  for (let gi = Math.floor((Math.min(ax, bx) - m) / CELL); gi <= Math.floor((Math.max(ax, bx) + m) / CELL); gi++)
    for (let gj = Math.floor((Math.min(az, bz) - m) / CELL); gj <= Math.floor((Math.max(az, bz) + m) / CELL); gj++) {
      const k = key(gi, gj), l = grid.get(k);
      if (l) l.push([ax, az, bx, bz, w]); else grid.set(k, [[ax, az, bx, bz, w]]);
    }
}
/** Vzdálenost od okraje nejbližší cesty; záporná = na cestě. Dál než 12 m vrací 12. */
export function roadDist(x: number, z: number) {
  let best = 12;
  for (const [ax, az, bx, bz, w] of grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t) - w);
  }
  return best;
}
