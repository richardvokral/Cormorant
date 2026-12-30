/** Silnice a uličky jako čáry v mapě. Čte je tvar terénu, jeho shader, stavba světa i auta. */
import { inlandPoint, naturalHeight } from './land';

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
/** Rozdělí čáru na stejně dlouhé úseky a zaoblí ji, `sigma` = dosah vyhlazení v metrech. Konce zůstanou na místě. */
function relax(p: [number, number][], sigma: number, step = 4): [number, number][] {
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1]! + Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1]));
  const L = s[s.length - 1]!, n = Math.round(L / step), even: [number, number][] = [];
  for (let k = 0, i = 1; k <= n; k++) {
    const d = (k / n) * L;
    while (i < p.length - 1 && s[i]! < d) i++;
    const a = p[i - 1]!, b = p[i]!, t = (d - s[i - 1]!) / (s[i]! - s[i - 1]! || 1);
    even.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  const x = blur(even.map((q) => q[0]), sigma / step), z = blur(even.map((q) => q[1]), sigma / step);
  return x.map((v, i) => [v, z[i]!]);
}
/** Gaussovské vyhlazení řady; u konců se okno zužuje, aby krajní body držely. */
function blur(v: number[], sigma: number) {
  return v.map((_, i) => {
    const R = Math.min(i, v.length - 1 - i, Math.ceil(sigma * 2.6));
    let sum = 0, w = 0;
    for (let k = -R; k <= R; k++) { const g = Math.exp((-k * k) / (2 * sigma * sigma)); sum += v[i + k]! * g; w += g; }
    return sum / w;
  });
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

/**
 * Pobřežní silnice od majáku přes městečko a přístav až k vilám u laguny. Řídicí body musí jít za sebou:
 * `along()` jde po kolmicích k pobřeží, u jeho ohybů proto začíná jinde, než říká `x`.
 */
export const COAST_ROAD: Road = {
  kind: 'asphalt',
  pts: relax(smooth([
    [-796, 316], [-778, 262], [-752, 196], [-716, 116], [-668, 30], [-618, -44], [-560, -80], [-505, -64], [-455, -42], [-410, -38],
    ...along(-326, 180, 48),
    [250, -68], [320, -69], [400, -69], [462, -65], [520, -52], [580, -37], [640, -32],
    ...along(710, 960, 44, 25),
  ]), 9),
};

/** Nejprudší stoupání silnice. */
const MAX_GRADE = 0.12;
/** Rovná pláň i s krajnicí; širší než vozovka, protože síť terénu má body po 3 až 6 m. */
const BED = 6.2, REACH = 52;

/** Výška vozovky v každém bodě osy: krajina bez hrbolů a s omezeným stoupáním. */
export const COAST_PROFILE: readonly number[] = (() => {
  const { pts } = COAST_ROAD, n = pts.length, h = blur(pts.map(([x, z]) => naturalHeight(x, z)), 5);
  const lo = [...h], hi = [...h];
  const step = (i: number) => Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]) * MAX_GRADE;
  for (let i = 1; i < n; i++) { lo[i] = Math.min(lo[i]!, lo[i - 1]! + step(i)); hi[i] = Math.max(hi[i]!, hi[i - 1]! - step(i)); }
  for (let i = n - 1; i > 0; i--) { lo[i - 1] = Math.min(lo[i - 1]!, lo[i]! + step(i)); hi[i - 1] = Math.max(hi[i - 1]!, hi[i]! - step(i)); }
  // Zářez vypadá přirozeněji než vysoký násep, proto blíž ke spodní mezi
  return blur(lo.map((l, i) => l * 0.82 + hi[i]! * 0.18), 6);
})();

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

const CELL = 32, key = (i: number, j: number) => i * 4096 + j;
/** Zařadí úsečku do buněk mřížky, do kterých zasahuje do vzdálenosti `m`. */
function index<T>(grid: Map<number, T[]>, ax: number, az: number, bx: number, bz: number, m: number, item: T) {
  for (let gi = Math.floor((Math.min(ax, bx) - m) / CELL); gi <= Math.floor((Math.max(ax, bx) + m) / CELL); gi++)
    for (let gj = Math.floor((Math.min(az, bz) - m) / CELL); gj <= Math.floor((Math.max(az, bz) + m) / CELL); gj++) {
      const k = key(gi, gj), l = grid.get(k);
      if (l) l.push(item); else grid.set(k, [item]);
    }
}
const near = <T>(grid: Map<number, T[]>, x: number, z: number) => grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));

type Seg = readonly [number, number, number, number, number];
const lines = new Map<number, Seg[]>();
for (const r of ROADS) for (let i = 1; i < r.pts.length; i++) {
  const [ax, az] = r.pts[i - 1]!, [bx, bz] = r.pts[i]!, w = HALF[r.kind] + (r.extra ?? 0);
  index(lines, ax, az, bx, bz, w + 12, [ax, az, bx, bz, w]);
}
/** Vzdálenost od okraje nejbližší cesty; záporná = na cestě. Dál než 12 m vrací 12. */
export function roadDist(x: number, z: number) {
  let best = 12;
  for (const [ax, az, bx, bz, w] of near(lines, x, z) ?? []) {
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t) - w);
  }
  return best;
}

const beds = new Map<number, number[]>();
for (let i = 1; i < COAST_ROAD.pts.length; i++) {
  const [ax, az] = COAST_ROAD.pts[i - 1]!, [bx, bz] = COAST_ROAD.pts[i]!;
  index(beds, ax, az, bx, bz, REACH, i);
}
/** Zavolá `fn` s boční vzdáleností od osy (kladná = k moři) a výškou vozovky v nejbližším bodě, pokud je silnice na dosah. */
function onRoad(x: number, z: number, fn: (side: number, y: number) => void) {
  const list = near(beds, x, z), { pts } = COAST_ROAD;
  if (!list) return;
  let best = REACH, side = 1, y = 0;
  for (const i of list) {
    const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!, dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) { best = d; side = dx * (z - az) - dz * (x - ax) > 0 ? 1 : -1; y = COAST_PROFILE[i - 1]! + (COAST_PROFILE[i]! - COAST_PROFILE[i - 1]!) * t; }
  }
  if (best < REACH) fn(best * side, y);
}
/** Vzdálenost od osy pobřežní silnice, nejvýš `REACH`. */
export const coastRoadDist = (x: number, z: number) => { let d = REACH; onRoad(x, z, (e) => { d = Math.abs(e); }); return d; };

/**
 * Zapustí do krajiny pobřežní silnici: pod ní je rovná pláň, vedle zářez nebo násep, dokud nenarazí na původní svah.
 * Směrem k moři je zářez pozvolný, aby mezi silnicí a útesem nezůstal hřbet a bylo vidět na vodu.
 */
export function grade(x: number, z: number, natural: number) {
  let h = natural;
  onRoad(x, z, (side, y) => {
    const e = Math.max(0, Math.abs(side) - BED), fill = e * 0.8 + e * e * 0.03, cut = side > 0 ? e * 0.26 + e * e * 0.011 : e * 0.95 + e * e * 0.03;
    h = Math.max(y - fill, Math.min(y + cut, natural));
  });
  return h;
}
