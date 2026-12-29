/**
 * Tvar světa jako čistá funkce `terrainHeight(x, z)`.
 * +x = východ, +z = jih (moře), hladina je y = 0. Jednotky jsou metry.
 * Používá ji fyzika letu, mesh terénu i shader moře (hloubka) – je to jediný zdroj pravdy.
 */
import { clamp01, lerp, smoothstep } from './math';
import { fbm, noise, ridged } from './noise';

export const WORLD_HALF = 1200;

type Curve = readonly (readonly [number, number])[];

/** Pobřežní čára: pro dané x je pevnina severně (z menší) od této hodnoty. */
const COAST: Curve = [
  [-3500, 150], [-1200, 120], [-960, 230], [-840, 400], [-760, 390], [-690, 210], [-630, 40], [-565, 0],
  [-510, 60], [-450, 130], [-390, 70], [-310, -30], [-120, -90], [50, -80], [170, -30], [225, 0],
  [470, 0], [530, 70], [620, 90], [700, 10], [830, -50], [960, 0], [1060, 90], [1300, 130], [3500, 220],
];
/** 1 = písečná pláž, 0 = skály. */
const BEACH: Curve = [
  [-3500, 0], [-620, 0], [-592, 0.95], [-538, 0.95], [-505, 0], [-400, 0], [-350, 1], [190, 1], [240, 0.4],
  [470, 0.3], [540, 0], [660, 0], [720, 1], [940, 1], [1000, 0], [3500, 0],
];
const CLIFF: Curve = [
  [-3500, 40], [-1200, 38], [-960, 40], [-810, 50], [-700, 40], [-600, 28], [-560, 24], [-500, 24], [-430, 17],
  [-370, 7], [-300, 3], [480, 3], [580, 10], [660, 8], [740, 3], [950, 3], [1050, 16], [1300, 28], [3500, 40],
];

function sample(curve: Curve, x: number) {
  if (x <= curve[0]![0]) return curve[0]![1];
  for (let i = 1; i < curve.length; i++) {
    const b = curve[i]!;
    if (x <= b[0]) {
      const a = curve[i - 1]!;
      const t = (x - a[0]) / (b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * t * t * (3 - 2 * t);
    }
  }
  return curve[curve.length - 1]![1];
}

export const coastZ = (x: number) => sample(COAST, x);
export const beachiness = (x: number) => sample(BEACH, x);
export const coastSlope = (x: number) => (coastZ(x + 4) - coastZ(x - 4)) / 8;

/** Bod `d` metrů do vnitrozemí od pobřeží (záporné = v moři). */
export const inlandPoint = (x: number, d: number) => {
  const s = coastSlope(x), k = Math.sqrt(1 + s * s);
  return { x: x + (s / k) * d, z: coastZ(x) - d / k };
};

export const HARBOR = { x0: 215, x1: 478, quayZ: 0, quayY: 1.7 } as const;
export const BREAKWATER = [[503, 40], [508, 125], [445, 163], [330, 174], [228, 162]] as const;
export const ISLA = { x: 150, z: 640, r: 92, h: 42 } as const;
export const FARO = { x: -806, z: 338 } as const;

/** Samostatné skalní jehly v moři: x, z, poloměr, výška. */
export const STACKS = [
  [-900, 470, 20, 24], [-868, 505, 11, 11], [-655, 175, 13, 13], [-470, 215, 12, 8], [-452, 236, 7, 4],
  [245, 600, 14, 8], [262, 622, 8, 4], [600, 150, 11, 5], [1010, 175, 15, 12],
] as const;

export function distToBreakwater(x: number, z: number) {
  let best = 1e9;
  for (let i = 1; i < BREAKWATER.length; i++) {
    const [ax, az] = BREAKWATER[i - 1]!, [bx, bz] = BREAKWATER[i]!;
    const dx = bx - ax, dz = bz - az;
    const t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

export function terrainHeight(x: number, z: number): number {
  const beach = beachiness(x), rough = 1 - beach;
  const s = Math.max(-1.8, Math.min(1.8, coastSlope(x)));
  let d = (coastZ(x) - z) / Math.sqrt(1 + s * s);
  if (rough > 0.01 && d > -160 && d < 260) d += fbm(x * 0.022, z * 0.022, 3) * 20 * rough;
  else if (d > -60 && d < 60) d += noise(x * 0.012, z * 0.012) * 3;

  let h: number;
  if (d > 0) {
    const cliff = sample(CLIFF, x) * (0.88 + 0.3 * noise(x * 0.017 + 5, z * 0.017));
    let cliffH = 0;
    if (rough > 0.01) {
      const t = clamp01(d / (7 + cliff * 0.42));
      // Dva skalní stupně místo hladkého svahu
      cliffH = cliff * (0.42 * smoothstep(0, 0.3, t) + 0.58 * smoothstep(0.45, 1, t));
    }
    const beachH = 3.4 * (1 - Math.exp(-d * 0.021));
    h = lerp(cliffH, beachH, beach);
    h += Math.min(Math.max(d - 70, 0) * 0.075, 16);
    // Hory se řídí vzdáleností na sever, ne klikatým pobřežím – jinak by za zátokami vznikaly hřebínky
    const north = 40 - z, inland = smoothstep(200, 1000, north);
    if (inland > 0) {
      const r = ridged(x * 0.0014 + 2.3, z * 0.0014 + 0.7, 4);
      h += inland * (16 + r * 190);
      h += smoothstep(800, 2400, north) * r * 330;
    }
    if (rough > 0.01 && d < 120) {
      const crag = ridged(x * 0.045, z * 0.045, 2) - 0.55;
      h += (noise(x * 0.13, z * 0.13) * 1.1 + noise(x * 0.29, z * 0.29) * 0.5) * rough * smoothstep(0, 6, d) * (1 - smoothstep(40, 90, d));
      h += crag * rough * Math.min(cliff * 0.42, 11) * smoothstep(1, 14, d) * (1 - smoothstep(45, 110, d));
    }
    if (d > 25) h += fbm(x * 0.03, z * 0.03, 2) * 1.6 * smoothstep(25, 90, d) * (0.35 + 0.65 * rough);
  } else {
    const e = -d;
    const lagoon = smoothstep(690, 760, x) * (1 - smoothstep(920, 990, x));
    const sandy = -Math.min(e * lerp(0.036, 0.013, lagoon), 60);
    const drop = smoothstep(110, 480, e) * 24;
    const rocky = -(Math.min(e * 0.32, 5.5) + e * 0.02);
    h = Math.max(lerp(rocky, sandy, beach) - drop * (1 - lagoon * 0.4), -38);
    h += fbm(x * 0.02, z * 0.02, 2) * Math.min(e * 0.03, 1.4);
  }

  // Přístav: rovné molo a vybagrovaný bazén
  const inX = smoothstep(200, 222, x) * (1 - smoothstep(472, 492, x));
  if (inX > 0 && z > -100 && z < 190) {
    const quay = inX * smoothstep(-98, -70, z) * (1 - smoothstep(-3, 0, z));
    h = lerp(h, HARBOR.quayY, quay);
    const basin = inX * smoothstep(-2, 3, z) * (1 - smoothstep(150, 185, z));
    h = lerp(h, Math.min(h, -4), basin);
  }
  if (x > 200 && x < 535 && z > 10 && z < 200) h = Math.max(h, 2.7 - Math.max(0, distToBreakwater(x, z) - 2) * 0.72);

  const ix = x - ISLA.x, iz = z - ISLA.z;
  if (ix * ix + iz * iz < 200 * 200) {
    const r = Math.hypot(ix * 0.82, iz * 1.15) + fbm(x * 0.03, z * 0.03, 3) * 16;
    const t = 1 - r / ISLA.r;
    h = Math.max(h, t > 0 ? ISLA.h * (0.3 * smoothstep(0, 0.14, t) + 0.7 * Math.pow(t, 1.25)) + ((ridged(x * 0.05, z * 0.05, 2) - 0.5) * 11 + noise(x * 0.13, z * 0.13) * 1.3) * smoothstep(0, 0.2, t) : t * 34);
  }
  for (const [sx, sz, sr, sh] of STACKS) {
    const dx = x - sx, dz = z - sz;
    if (dx * dx + dz * dz > sr * sr * 9) continue;
    const t = 1 - (Math.hypot(dx, dz) + noise(x * 0.12, z * 0.12) * sr * 0.3) / sr;
    h = Math.max(h, t > 0 ? sh * smoothstep(0, 0.62, t) : t * sr * 0.9);
  }
  return h;
}
