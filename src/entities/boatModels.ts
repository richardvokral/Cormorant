/** Modely lodí. Příď míří k -z, y = 0 je čára ponoru. `far` = zjednodušená verze do dálky. */
import { clamp01, lerp, rng, smoothstep } from '../sim/math';
import { Geo } from '../render/geo';

type P = [number, number, number];
/** Oblasti barvené podle lodi: trup, pruhy, plátno (kryty, stínítka, polstry), plachta. */
const HULL = 0, TRIM = 1, CLOTH = 2, SAIL = 3, FIXED = 5;
const TEAK = 0xb98a55, TEAK2 = 0xa97a48, STEEL = 0xcfd4d6, WIRE = 0x9aa1a5, GLASS = 0x1c2a34, ANTIFOUL = 0x3a566b;

interface HullSpec {
  L: number; B: number; H: number;
  /** Zdvih boku na přídi a na zádi (násobek výšky). */
  bow: number; stern: number;
  /** Šířka zrcadla vůči největší šířce; 0 = špičatá záď. */
  transom: number;
  rake: number;
  /** Výšky řádků od kýlu; záporné = pod čárou ponoru, 0..1 = podíl výšky boku. */
  rows: number[]; region: number[]; paint: number[];
  rail: number; deck: (x: number, z: number, i: number, k: number) => number | null;
  /** Příčné dělení paluby v metrech od osy. */
  cols: number[]; zs?: number[];
}

/** Trup s palubou. Vrací polovinu šířky a výšku boku v místě z, aby šlo na palubu osazovat výbavu. */
function hull(g: Geo, o: HullSpec, far: boolean) {
  const m = 0.42, half = (u: number) => o.B / 2 * Math.max(0.012, u < m ? 1 - (1 - o.transom) * ((m - u) / m) ** (o.transom ? 2 : 2.3) : 1 - ((u - m) / (1 - m)) ** 2.15);
  const sheer = (u: number) => o.H * (1 + o.bow * clamp01((u - 0.35) / 0.65) ** 2 + o.stern * clamp01((0.35 - u) / 0.35) ** 2);
  const at = (z: number) => clamp01(0.5 - z / o.L);
  const n = far ? 7 : 15, us = Array.from({ length: n + 1 }, (_, i) => i / n);
  // Hrany kokpitu musí ležet přesně na řezech trupu
  if (!far) for (const z of o.zs ?? []) us[us.reduce((b, u, i) => (Math.abs(u - at(z)) < Math.abs(us[b]! - at(z)) ? i : b), 0)] = at(z);
  const rows = us.map((u) => {
    const s = sheer(u), w = half(u), e = lerp(0.26, 0.85, smoothstep(0.35, 1, u)) + (o.transom ? 0 : 0.4 * smoothstep(0.35, 0, u));
    return o.rows.map((r): P => {
      const y = r < 0 ? r : r * s, t = clamp01((y + 0.42) / (s + 0.42));
      return [w * t ** e, y, o.L * (0.5 - u) + o.rake * (1 - t) * (smoothstep(0.55, 1, u) - smoothstep(0.45, 0, u) * (o.transom ? 0.35 : 1))];
    });
  });
  const strip = (j: number) => { g.region = o.region[j]!; return o.paint[j]!; };
  for (const s of [1, -1]) g.skin(rows.map((r) => r.map((p): P => [p[0] * s, p[1], p[2]])), (_, j) => strip(j));
  if (o.transom) g.skin([rows[0]!, rows[0]!.map((p): P => [-p[0], p[1], p[2]])], (_, j) => strip(j));
  g.region = FIXED;
  // Madlo na hraně boku a paluba s mírným prohnutím
  const edge = rows.map((r) => r[r.length - 1]!), top = (p: P, x: number) => p[1] - 0.07 + 0.05 * (1 - (x / Math.max(p[0], 0.1)) ** 2);
  for (const s of [1, -1]) g.skin(edge.map((p): P[] => [[p[0] * s, p[1], p[2]], [p[0] * s * 1.012, p[1] + 0.045, p[2]], [Math.max(0, p[0] - 0.075) * s, p[1] + 0.045, p[2]], [Math.max(0, p[0] - 0.085) * s, p[1] - 0.07, p[2]]]), o.rail);
  const cols = far ? [-1e3, 0, 1e3] : [-1e3, ...o.cols, 1e3];
  g.skin(edge.map((p) => cols.map((c): P => { const lim = Math.max(0, p[0] - 0.08), x = Math.max(-lim, Math.min(lim, c)); return [x, top(p, x), p[2]]; })), (i, k) =>
    o.deck((cols[k]! + cols[k + 1]!) / 2, (edge[i]![2] + edge[i + 1]![2]) / 2, i, k));
  return { half: (z: number) => half(at(z)), sheer: (z: number) => sheer(at(z)), deckY: (z: number) => sheer(at(z)) - 0.03 };
}

/** Prostor vyříznutý do paluby: dno, stěny s nízkým lemem a dvě lavice. */
function well(g: Geo, x: number, z0: number, z1: number, deck: (z: number) => number, depth: number, wall: number, floor: number, seat: number) {
  const zc = (z0 + z1) / 2, L = z1 - z0, y = deck(zc) - depth, top = (z: number) => deck(z) + 0.07;
  g.quad([-x, y, z1], [x, y, z1], [x, y, z0], [-x, y, z0], floor);
  for (const s of [-1, 1]) g.quad([s * x, y, z0], [s * x, y, z1], [s * x, top(z1), z1], [s * x, top(z0), z0], wall).box(s * (x - 0.2), y, zc, 0.4, depth * 0.55, L, wall, seat);
  for (const z of [z0, z1]) g.quad([-x, y, z], [x, y, z], [x, top(z), z], [-x, top(z), z], wall);
}
/** Nástavba se zaoblenou střechou: řezy [z, polovina šířky, výška]. */
function cabin(g: Geo, base: (z: number) => number, cuts: readonly (readonly [number, number, number])[], color: number, roof: number, far: boolean) {
  const arc = far ? [[1, 0], [0.8, 0.95], [-0.8, 0.95], [-1, 0]] : [[1, 0], [0.93, 0.62], [0.82, 0.9], [0.55, 1.02], [0, 1.08], [-0.55, 1.02], [-0.82, 0.9], [-0.93, 0.62], [-1, 0]];
  const rows = cuts.map(([z, w, h]) => arc.map(([x, y]): P => [x! * w, base(z) - 0.02 + y! * h, z]));
  g.skin(rows, (_, j) => (j < 1 || j >= arc.length - 2 ? color : roof));
  for (const r of [rows[0]!, rows[rows.length - 1]!]) for (let j = 1; j + 1 < r.length; j++) g.tri(r[0]!, r[j]!, r[j + 1]!, color);
}
/** Okno na boku nástavby (obě strany). */
const pane = (g: Geo, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, lean: number) => {
  for (const s of [-1, 1]) g.quad([s * x0, y0, z0], [s * x1, y0, z1], [s * (x1 - lean), y1, z1 - 0.08], [s * (x0 - lean), y1, z0 + 0.12], GLASS);
};
/** Zábradlí z ohýbané trubky přes dané body. */
const tube = (g: Geo, pts: P[], r: number, color = STEEL) => { for (let i = 1; i < pts.length; i++) g.rod(pts[i - 1]!, pts[i]!, r, color, 3); };
/** Fendr se zaoblenými konci. */
const fender = (g: Geo, x: number, y: number, z: number, color: number) => g.cyl(x, y, z, 0.05, 0.12, 0.08, color, 6).cyl(x, y + 0.08, z, 0.12, 0.12, 0.36, color, 6).cyl(x, y + 0.44, z, 0.12, 0.04, 0.08, color, 6).rod([x, y + 0.5, z], [x * 0.97, y + 0.95, z], 0.012, WIRE, 3);
/** Vlaječka na zádi. */
function ensign(g: Geo, x: number, y: number, z: number) {
  g.rod([x, y, z], [x, y + 1.05, z + 0.28], 0.018, TEAK, 3);
  const row = (k: number): P[] => [0, 0.2, 0.42, 0.62].map((d, i): P => [x + (i % 2 ? 0.05 : -0.02) * (i ? 1 : 0), y + 0.62 + k * 0.36 - d * 0.12, z + 0.18 + k * 0.1 + d]);
  g.skin([row(0), row(0.25), row(0.75), row(1)], (i) => (i === 1 ? 0xf2b933 : 0xb8232b));
}
/** Vypnutá plachta: spodní lem `foot`, přední hrana od `tack` k `head`, břicho vyboulené do závětří. */
function sail(g: Geo, tack: P, head: P, clew: P, belly: number, roach: number, n: number) {
  const rows: P[][] = [];
  for (let i = 0; i <= n; i++) {
    const v = i / n, row: P[] = [];
    for (let j = 0; j <= 5; j++) {
      const u = j / 5, w = (1 - v) * (1 + roach * Math.sin(v * Math.PI)), l = (k: 0 | 1 | 2) => lerp(tack[k], head[k], v) + (clew[k] - tack[k]) * w * u;
      row.push([l(0) + belly * Math.sin(Math.PI * u ** 0.75) * Math.sin(Math.PI * (0.12 + v * 0.8)), l(1), l(2)]);
    }
    rows.push(row);
  }
  const { jitter } = g;
  g.jitter = 0;
  g.region = SAIL;
  g.skin(rows, (i) => (i % 2 ? 0xffffff : 0xfaf9f6)); // sotva znatelné pásy látky
  g.region = FIXED;
  g.jitter = jitter;
}

const YACHT_L = 9.6;
/** Plachetnice; `sails` = pluje s plachtami, jinak kotví se sbalenými. */
export function yacht(sails: boolean, far: boolean) {
  const g = new Geo(rng(4)), white = 0xf7f4ec;
  g.jitter = far ? 0 : 0.018;
  const h = hull(g, {
    L: YACHT_L, B: 3.05, H: 1.02, bow: 0.3, stern: 0.05, transom: 0.8, rake: 0.55,
    rows: [-0.36, -0.08, 0.08, 0.15, 0.5, 0.8, 0.87, 1], region: [FIXED, FIXED, TRIM, HULL, HULL, TRIM, HULL], paint: [ANTIFOUL, ANTIFOUL, 0xffffff, 0xffffff, 0xffffff, 0xffffff, 0xffffff],
    rail: TEAK2, cols: [-0.72, -0.36, 0, 0.36, 0.72], zs: [1.35, 3.75],
    deck: (x, z, _, k) => (Math.abs(x) < 0.72 && z > 1.35 && z < 3.75 && !far ? null : z > 1 || far ? (k % 2 ? TEAK : TEAK2) : 0xe9e3d4),
  }, far);
  cabin(g, h.deckY, [[1.32, 1.02, 0.5], [0.4, 1.06, 0.5], [-1.2, 0.95, 0.46], [-2.5, 0.66, 0.32], [-3.0, 0.42, 0.06]], white, 0xf1ece0, far);
  pane(g, 1.045, 1.0, h.deckY(0) + 0.13, h.deckY(0) + 0.35, 0.85, -1.0, 0.045);
  if (!far) pane(g, 0.955, 0.74, h.deckY(-1.6) + 0.13, h.deckY(-1.6) + 0.29, -1.25, -2.15, 0.03);

  // Stěžeň, ráhno a lana
  const mz = -0.95, mast = 13.1, deck = h.deckY(mz), bow = -YACHT_L / 2 + 0.2, stern = YACHT_L / 2 - 0.25;
  g.cyl(0, deck, mz, 0.085, 0.055, mast - deck, STEEL, far ? 4 : 8).rod([0, 2.35, mz], [0, 2.28, 3.1], 0.065, STEEL, far ? 3 : 6);
  g.rod([0, h.sheer(stern), stern], [0, mast - 0.1, mz], 0.013, WIRE, 3);
  for (const s of [-1, 1]) {
    g.rod([s * 1.42, deck, mz + 0.25], [s * 0.86, 8.3, mz + 0.05], 0.013, WIRE, 3).rod([s * 0.86, 8.3, mz + 0.05], [0, mast - 0.1, mz], 0.013, WIRE, 3);
    g.rod([0, 8.35, mz], [s * 0.86, 8.3, mz + 0.05], 0.028, STEEL, 3);
    if (!far) g.rod([0, 5, mz], [s * 1.02, 4.95, mz + 0.05], 0.028, STEEL, 3).rod([s * 1.36, deck, mz + 0.6], [0, 5, mz], 0.012, WIRE, 3);
  }
  if (sails) {
    sail(g, [0, 2.5, mz + 0.1], [0, 12.9, mz + 0.05], [0.55, 2.45, 3.1], 0.62, 0.55, far ? 5 : 10);
    sail(g, [0, 1.5, bow + 0.05], [0, 11.6, mz - 0.25], [0.85, 1.85, 0.2], 0.75, 0.12, far ? 5 : 10);
  } else {
    // Svinutá kosatka na předním stěhu a hlavní plachta v krytu na ráhně
    g.region = SAIL; g.rod([0, h.sheer(bow) + 0.35, bow], [0, 11.4, mz - 0.3], 0.075, 0xf2efe6, far ? 3 : 6);
    g.region = CLOTH;
    const rings = Array.from({ length: far ? 4 : 13 }, (_, i) => i / (far ? 3 : 12));
    g.skin(rings.map((t) => { const r = (0.3 - 0.14 * t) * (1 + (far ? 0 : 0.09 * Math.cos(t * 37))) * (t === 0 ? 0.75 : 1), z = mz + 0.12 + t * 3.75; return Array.from({ length: 8 }, (_, k): P => { const a = (k / 7) * 6.283; return [Math.sin(a) * r * 0.55, 2.52 + r * 0.55 - t * 0.06 + Math.cos(a) * r, z]; }); }), 0xffffff);
    g.region = FIXED;
  }
  if (far) return g.build(32);

  // Kokpit s kormidelním kolem
  const cy = h.deckY(2.5);
  well(g, 0.72, 1.35, 3.75, h.deckY, 0.5, white, TEAK2, TEAK);
  g.box(0, cy - 0.5, 3.05, 0.16, 0.75, 0.16, white);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283, b = ((i + 1) / 12) * 6.283, p = (q: number): P => [Math.cos(q) * 0.4, cy + 0.32 + Math.sin(q) * 0.4, 3.18]; g.rod(p(a), p(b), 0.022, STEEL, 3); if (i % 4 === 0) g.rod([0, cy + 0.32, 3.18], p(a), 0.014, STEEL, 3); }
  for (const s of [-1, 1]) g.cyl(s * 0.98, cy, 1.9, 0.09, 0.07, 0.17, STEEL, 7);
  // Plátěná stříška nad vstupem s průhledným okénkem
  const hood = (z: number, w: number, y: number): P[] => [[w, h.deckY(1) + 0.38, z], [w * 0.97, y * 0.6 + 0.62, z], [w * 0.72, y - 0.06, z], [0, y, z], [-w * 0.72, y - 0.06, z], [-w * 0.97, y * 0.6 + 0.62, z], [-w, h.deckY(1) + 0.38, z]];
  g.region = CLOTH; g.skin([hood(1.62, 1.0, 2.02), hood(1.05, 0.98, 2.04), hood(0.45, 0.94, 1.5)], 0xffffff); g.region = FIXED;
  g.quad([-0.55, 1.66, 0.55], [0.55, 1.66, 0.55], [0.55, 1.93, 0.88], [-0.55, 1.93, 0.88], 0x9fb6c0);
  // Poklopy, kotva, zábradlí s lankem, koš na přídi a na zádi
  g.box(0, h.deckY(-3.5) + 0.02, -3.45, 0.5, 0.05, 0.5, GLASS).box(0, h.deckY(-1.7) + 0.44, -1.75, 0.5, 0.05, 0.5, GLASS).box(0, h.sheer(bow), bow - 0.12, 0.12, 0.08, 0.5, STEEL);
  const post = (z: number, s: number, y = 0.62): P => [s * Math.max(0.06, h.half(z) - 0.1), h.sheer(z) + y, z], zs = [-3.7, -2.4, -1.1, 0.3, 1.7, 3.1];
  for (const s of [-1, 1]) {
    for (const z of zs) g.rod(post(z, s, 0), post(z, s), 0.016, STEEL, 3);
    for (const y of [0.6, 0.33]) tube(g, zs.map((z) => post(z, s, y)), 0.008, WIRE);
    tube(g, [post(-3.7, s), [s * 0.2, h.sheer(bow) + 0.66, bow + 0.05], [0, h.sheer(bow) + 0.66, bow - 0.1]], 0.02);
    g.rod([s * 0.2, h.sheer(bow), bow + 0.3], [s * 0.2, h.sheer(bow) + 0.66, bow + 0.05], 0.018, STEEL, 3);
    tube(g, [post(3.1, s), post(4.5, s), [s * 0.45, h.sheer(4.5) + 0.62, 4.6]], 0.02);
    g.rod(post(4.5, s, 0), post(4.5, s), 0.018, STEEL, 3);
  }
  for (const s of [-1, 1]) for (const [z, c] of [[-1.7, 0xf2efe6], [0.2, 0x2c4a6b], [2.1, 0xf2efe6]] as const) if (!sails) fender(g, s * (h.half(z) + 0.09), 0.25, z, c);
  ensign(g, 0.75, h.sheer(4.5), 4.55);
  return g.build(32);
}

/** Motorový člun s čelním sklem, polstry a stínítkem. */
export function motorboat(far: boolean) {
  const g = new Geo(rng(5)), L = 6.7, white = 0xf7f4ec;
  g.jitter = far ? 0 : 0.018;
  const h = hull(g, {
    L, B: 2.45, H: 0.88, bow: 0.42, stern: 0, transom: 0.9, rake: 0.95,
    rows: [-0.34, -0.06, 0.09, 0.16, 0.55, 0.72, 0.8, 1], region: [FIXED, FIXED, TRIM, HULL, HULL, TRIM, HULL], paint: [ANTIFOUL, ANTIFOUL, 0xffffff, 0xffffff, 0xf4f4f4, 0xffffff, 0xffffff],
    rail: 0xe4e2da, cols: [-0.8, 0, 0.8], zs: [-0.35, 2.55],
    deck: (x, z) => (Math.abs(x) < 0.8 && z > -0.35 && z < 2.55 && !far ? null : white),
  }, far);
  const y = h.deckY(1);
  // Čelní sklo s rámem
  const glass = (k: number): P[] => [-0.92, -0.7, -0.3, 0.3, 0.7, 0.92].map((x): P => [x * (1 - k * 0.1), y + 0.02 + k * 0.4, 0.35 - (1 - (x / 0.92) ** 2) * 0.95 + k * 0.38]);
  g.skin([glass(0), glass(1)], 0x567685);
  if (!far) tube(g, glass(1), 0.022);
  // Stínítko na trubkách
  g.region = CLOTH;
  g.skin([-0.1, 0.6, 1.4, 2.1].map((z, i) => [-1, -0.55, 0, 0.55, 1].map((x): P => [x * 0.98, y + 1.62 + 0.13 * (1 - x * x) + (i === 1 || i === 2 ? 0.05 : 0), z])), 0xffffff);
  g.region = FIXED;
  for (const s of [-1, 1]) g.rod([s * 1.0, y, 1.1], [s * 0.98, y + 1.64, 0], 0.02, STEEL, 3).rod([s * 1.0, y, 1.1], [s * 0.98, y + 1.64, 2.05], 0.02, STEEL, 3);
  // Závěsný motor
  g.box(0, 0.05, 3.62, 0.2, 0.75, 0.28, 0x2a2e31).loft([[4.0, 0.98, 0.02, 0.05, 0x272c30], [3.96, 1.0, 0.15, 0.22, 0x272c30], [3.82, 1.02, 0.2, 0.3, 0x272c30], [3.55, 1.02, 0.2, 0.3, 0x272c30], [3.4, 0.98, 0.13, 0.2, 0x272c30], [3.36, 0.96, 0.02, 0.05, 0x272c30]], far ? 5 : 9);
  if (far) return g.build(32);

  well(g, 0.8, -0.35, 2.55, h.deckY, 0.5, white, 0xcfc6b2, white);
  g.box(0.42, y - 0.5, 0.25, 0.55, 0.62, 0.4, white, 0x39424a).box(0.42, y - 0.5, 1.05, 0.5, 0.45, 0.45, white);
  for (let i = 0; i < 9; i++) { const p = (q: number): P => [0.42 + Math.cos(q) * 0.17, y + 0.13 + Math.sin(q) * 0.15, 0.5 + Math.sin(q) * -0.07]; g.rod(p((i / 9) * 6.283), p(((i + 1) / 9) * 6.283), 0.017, 0x23282b, 3); }
  // Polstry: zadní lavice, sedadlo řidiče a lehátko na přídi
  g.region = CLOTH;
  g.box(0, y - 0.2, 2.25, 1.5, 0.12, 0.5, 0xf4f4f4).box(0, y - 0.08, 2.5, 1.5, 0.32, 0.12, 0xffffff).box(0.42, y - 0.05, 1.05, 0.5, 0.1, 0.45, 0xf4f4f4).box(0.42, y, 1.25, 0.5, 0.38, 0.1, 0xffffff);
  g.region = FIXED;
  g.skin([-0.75, -1.4, -2.1, -2.6].map((z) => { const w = Math.min(0.72, h.half(z) - 0.22); return [[w, h.deckY(z), z], [w * 0.94, h.deckY(z) + 0.11, z], [0, h.deckY(z) + 0.14, z], [-w * 0.94, h.deckY(z) + 0.11, z], [-w, h.deckY(z), z]] as P[]; }), (i) => (i % 2 ? 0xe8dfca : 0xf0e8d6));
  for (const s of [-1, 1]) {
    const rail = [-0.6, -1.6, -2.5, -3.1].map((z): P => [s * Math.max(0.08, h.half(z) - 0.1), h.sheer(z) + 0.3, z]);
    tube(g, [[rail[0]![0], h.sheer(-0.4), -0.4], ...rail, [0, h.sheer(-3.2) + 0.3, -3.3]], 0.019);
    for (const p of rail.slice(1)) g.rod([p[0], p[1] - 0.3, p[2]], p, 0.014, STEEL, 3);
    for (const z of [-0.9, 1.5]) fender(g, s * (h.half(z) + 0.09), 0.2, z, z < 0 ? 0xf2efe6 : 0x2c4a6b);
  }
  ensign(g, -0.8, h.sheer(3.2), 3.2);
  return g.build(32);
}

/** Llaut – tradiční katalánská bárka: špička vpředu i vzadu a latinská plachta na šikmém ráhně. */
export function llaut(sails: boolean, far: boolean) {
  const g = new Geo(rng(6)), L = 6.6, wood = 0xa9713f;
  g.jitter = far ? 0 : 0.03;
  const h = hull(g, {
    L, B: 2.35, H: 0.74, bow: 0.62, stern: 0.55, transom: 0, rake: 0.22,
    rows: [-0.34, -0.06, 0.1, 0.17, 0.5, 0.7, 0.88, 1], region: [FIXED, FIXED, TRIM, HULL, HULL, TRIM, FIXED], paint: [0x7a3b2c, 0x7a3b2c, 0xffffff, 0xffffff, 0xfafafa, 0xffffff, wood],
    rail: wood, cols: [-0.62, -0.31, 0, 0.31, 0.62], zs: [0.55, 2.0],
    deck: (x, z, _, k) => (Math.abs(x) < 0.62 && z > 0.55 && z < 2.0 && !far ? null : k % 2 ? 0xc08c55 : 0xb27f4a),
  }, far);
  // Vysoká vazba na přídi s barevnou hlavicí
  const b = -L / 2 + 0.05;
  g.rod([0, h.sheer(b) - 0.5, b + 0.12], [0, h.sheer(b) + 0.42, b - 0.04], 0.085, wood, 6);
  g.region = TRIM; g.cyl(0, h.sheer(b) + 0.4, b - 0.04, 0.1, 0.12, 0.2, 0xffffff, 6); g.region = FIXED;
  g.rod([0, h.sheer(3.2) - 0.3, L / 2 - 0.12], [0, h.sheer(3.2) + 0.2, L / 2], 0.07, wood, 5);
  cabin(g, h.deckY, [[0.5, 0.74, 0.62], [-0.3, 0.76, 0.62], [-1.0, 0.66, 0.52], [-1.45, 0.5, 0.3]], 0xf8f3e6, 0xf8f3e6, far);
  g.region = TRIM; g.skin([0.62, -0.3, -1.1].map((z) => [-0.7, -0.35, 0, 0.35, 0.7].map((x): P => [x * (z < -1 ? 0.86 : 1), h.deckY(z) + (z < -1 ? 0.55 : 0.63) + 0.07 * (1 - x * x * 2), z])), 0xffffff); g.region = FIXED;

  // Krátký stěžeň a dlouhé šikmé ráhno
  const mz = -1.75, my = 3.9, a: P = [0.12, 1.55, -3.35], c: P = [0.12, 6.6, 1.6];
  g.cyl(0, h.deckY(mz), mz, 0.075, 0.05, my - h.deckY(mz) + 0.15, wood, far ? 4 : 7).rod(a, c, 0.045, 0xb98350, far ? 3 : 5);
  for (const s of [-1, 1]) g.rod([0, my, mz], [s * 0.95, h.sheer(-0.6), -0.6], 0.012, WIRE, 3);
  if (sails) sail(g, [0.16, 1.62, -3.25], [0.16, 6.45, 1.45], [0.75, 1.5, 1.9], 0.55, 0.05, far ? 5 : 10);
  else {
    // Plachta svinutá k ráhnu, převázaná provázkem
    g.region = SAIL;
    const n = far ? 3 : 14;
    g.skin(Array.from({ length: n + 1 }, (_, i) => { const t = 0.05 + (i / n) * 0.88, r = 0.115 * Math.sin(Math.PI * (0.12 + t * 0.76)) * (far || i % 3 ? 1.1 : 0.72); return Array.from({ length: 6 }, (_, k): P => { const q = (k / 5) * 6.283; return [lerp(a[0], c[0], t) + Math.sin(q) * r, lerp(a[1], c[1], t) - 0.09 + Math.cos(q) * r, lerp(a[2], c[2], t)]; }); }), 0xffffff);
    g.region = FIXED;
  }
  if (far) return g.build(32);

  for (const s of [-1, 1]) for (const z of [-0.05, -0.6]) {
    // Kulatá okénka s mosazným rámem
    const w = lerp(0.745, 0.7, clamp01(-z)), y = h.deckY(z) + 0.27;
    for (const [r, off, col] of [[0.14, 0.012, 0xc99b4c], [0.1, 0.02, GLASS]] as const) for (let i = 0; i < 9; i++) { const p = (q: number): P => [s * (w + off - Math.sin(q) * r * 0.1), y + Math.sin(q) * r, z + Math.cos(q) * r]; g.tri([s * (w + off), y, z], p((i / 9) * 6.283), p(((i + 1) / 9) * 6.283), col); }
  }
  const y = h.deckY(1.3);
  well(g, 0.62, 0.55, 2.0, h.deckY, 0.4, 0xd9c7a2, 0x9a6b3d, 0xb27f4a);
  g.quad([-0.3, y - 0.35, 0.53], [0.3, y - 0.35, 0.53], [0.3, y + 0.42, 0.53], [-0.3, y + 0.42, 0.53], 0x6d4526);
  g.rod([0, h.sheer(3) + 0.12, 2.95], [0, y + 0.35, 1.75], 0.035, wood, 5).box(0, -0.3, L / 2 + 0.02, 0.07, h.sheer(3) + 0.35, 0.4, wood);
  // Síť s korkovými plováky a bedýnka
  g.blob(0.28, h.deckY(2.4) + 0.08, 2.35, 0.36, 0.16, 0.3, 0x2f7d86, 0.22);
  for (let i = 0; i < 7; i++) g.blob(0.28 + Math.cos(i * 0.9) * 0.34, h.deckY(2.4) + 0.13, 2.35 + Math.sin(i * 0.9) * 0.27, 0.055, 0.045, 0.055, i % 3 ? 0xe2a04a : 0xf2efe6, 0, 0);
  g.box(-0.36, h.deckY(2.35), 2.35, 0.4, 0.16, 0.3, 0xc9a26c);
  if (!sails) for (const s of [-1, 1]) for (const z of [-0.8, 1.1]) fender(g, s * (h.half(z) + 0.08), 0.12, z, 0xe8772e);
  return g.build(32);
}

/** Kam se dá na palubě dosednout (v souřadnicích lodi), podle druhu v `Boats`. Na plující jachtě na zábradlí na zádi. */
export const SEATS = [[0, 1.55, -1.45], [0, 2.63, 1], [0, 1.44, -0.3], [-1.16, 1.7, 4.5], [0, 1.44, -0.3]] as const;
export const MAST_TOP = [0, 13.1, -0.95] as const;
