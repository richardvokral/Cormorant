/** Barevné městečko nad pláží – inspirace Villajoyosou. */
import type { Geo } from '../render/geo';
import { STREETS, coastRoadDist } from '../sim/roads';
import { coastSlope, inlandPoint, terrainHeight } from '../sim/terrain';
import type { WorldContext } from './context';

const FACADE = [0xe8874f, 0xf0c05a, 0x4f93b8, 0xd9604f, 0xf3e4c4, 0x8bb48a, 0xe9a6a0, 0xf6efe0, 0xc9584a, 0x6fb0b8, 0xf2d58a, 0xb77a9b, 0xe39a3e];
const WHITE = [0xf8f3e8, 0xf3ecdd, 0xfaf6ee];
const SHUTTER = [0x2f6b5e, 0x35597a, 0x7a4a32, 0xf2efe6, 0x3f7f6a];
const GLASS = 0x2b3b46;

interface House { w: number; d: number; floors: number; color: number; gable: boolean; front?: boolean; fh?: number }

/** Dům v lokálních souřadnicích, průčelí míří k +z. */
export function house(ctx: WorldContext, g: Geo, gl: Geo, x: number, y: number, z: number, yaw: number, o: House) {
  const { r } = ctx, fh = o.fh ?? 3, H = o.floors * fh + 0.4, { w, d } = o;
  g.at(x, y, z, yaw);
  gl.at(x, y, z, yaw);
  g.box(0, -5, 0, w, 5 + H, d, o.color, 0xd9c9b0);
  g.box(0, 0, d / 2 + 0.03, w, 0.55, 0.06, 0xcbb89c);
  const bays = Math.max(1, Math.round(w / 2.7)), bw = w / bays, sh = r.pick(SHUTTER);
  for (const side of [1, -1]) {
    const Z = (d / 2) * side;
    for (let f = 0; f < o.floors; f++) for (let b = 0; b < bays; b++) {
      const cx = (-w / 2 + (b + 0.5) * bw) * side, by = f * fh;
      const door = f === 0 && side === 1, ww = door ? 1.3 : 0.95, wh = door ? 2.3 : 1.5, wy = by + (door ? 0.05 : 0.95);
      const q = (G: Geo, x0: number, x1: number, y0: number, y1: number, off: number, c: number) =>
        side === 1 ? G.quad([x0, y0, Z + off], [x1, y0, Z + off], [x1, y1, Z + off], [x0, y1, Z + off], c) : G.quad([x1, y0, Z - off], [x0, y0, Z - off], [x0, y1, Z - off], [x1, y1, Z - off], c);
      q(g, cx - ww / 2 - 0.13, cx + ww / 2 + 0.13, wy - 0.12, wy + wh + 0.14, 0.05, 0xf4ecdc);
      q(gl, cx - ww / 2, cx + ww / 2, wy, wy + wh, 0.09, GLASS);
      if (!door && r.chance(0.8)) for (const s of [-1, 1]) q(g, cx + s * (ww / 2 + 0.27) - 0.24, cx + s * (ww / 2 + 0.27) + 0.24, wy, wy + wh, 0.1, sh);
      if (side === 1 && f > 0 && r.chance(0.45)) {
        g.box(cx, by + 0.72, Z + 0.5, ww + 1, 0.13, 1, 0xefe5d3);
        g.box(cx, by + 1.6, Z + 0.98, ww + 1, 0.06, 0.05, 0x3a3f42);
        for (let k = 0; k <= 6; k++) g.box(cx - (ww + 1) / 2 + (k / 6) * (ww + 1), by + 0.85, Z + 0.98, 0.035, 0.78, 0.035, 0x3a3f42);
        if (r.chance(0.5)) g.blob(cx + r.range(-0.5, 0.5), by + 1.05, Z + 0.7, 0.3, 0.26, 0.2, r.pick([0xd94f70, 0x5f8a45, 0xe0683f]), 0.3);
      }
      if (door && o.front && r.chance(0.5)) {
        const c = r.pick([0xe7e0cf, 0xc94f3f, 0x2f7f8f, 0xe2a63c]);
        for (let k = 0; k < 6; k++) {
          const a = cx - bw / 2 + (k / 6) * bw, e = cx - bw / 2 + ((k + 1) / 6) * bw;
          g.quad([a, 2.35, Z + 1.9], [e, 2.35, Z + 1.9], [e, 2.95, Z + 0.06], [a, 2.95, Z + 0.06], k % 2 ? 0xf6f1e4 : c);
        }
      }
    }
  }
  if (o.gable) {
    const e = 0.4, rh = d * 0.24, c = r.pick([0xc0673f, 0xb35a38, 0xcb7a4c]);
    g.quad([-w / 2 - e, H - 0.1, d / 2 + e], [w / 2 + e, H - 0.1, d / 2 + e], [w / 2 + e, H + rh, 0], [-w / 2 - e, H + rh, 0], c);
    g.quad([w / 2 + e, H - 0.1, -d / 2 - e], [-w / 2 - e, H - 0.1, -d / 2 - e], [-w / 2 - e, H + rh, 0], [w / 2 + e, H + rh, 0], c);
    g.tri([w / 2, H, d / 2], [w / 2, H, -d / 2], [w / 2, H + rh, 0], o.color).tri([-w / 2, H, -d / 2], [-w / 2, H, d / 2], [-w / 2, H + rh, 0], o.color);
    g.box(w * 0.28, H, -d * 0.2, 0.55, rh + 0.5, 0.55, 0xefe6d5);
  } else {
    for (const s of [-1, 1]) g.box(0, H, s * (d / 2 - 0.1), w, 0.6, 0.2, o.color).box(s * (w / 2 - 0.1), H, 0, 0.2, 0.6, d, o.color);
    if (r.chance(0.6)) g.box(-w * 0.2, H, -d * 0.2, w * 0.36, 2.1, d * 0.34, WHITE[0]!);
    if (r.chance(0.3)) g.cyl(w * 0.25, H, d * 0.15, 0.55, 0.55, 1.1, 0xb9b4a8, 8);
  }
  // Hřeben sedlové střechy, u ploché přední atika
  const ry = o.gable ? 0 : d / 2 - 0.1;
  ctx.colliders.perch(x + Math.sin(yaw) * ry, y + H + (o.gable ? d * 0.24 : 0.6), z + Math.cos(yaw) * ry);
  ctx.colliders.box(x, z, w / 2, d / 2, yaw, y + H + (o.gable ? d * 0.24 : 0.7));
}

function church(ctx: WorldContext, g: Geo, gl: Geo, x: number, y: number, z: number, yaw: number) {
  const W = 0xf6eedb, D = 0x2f73a8;
  g.at(x, y, z, yaw); gl.at(x, y, z, yaw);
  g.box(0, -4, 0, 13, 14, 22, W).box(-4.6, -4, 9.5, 5, 23, 5, 0xefe3c8).box(-4.6, 19, 9.5, 5.6, 0.4, 5.6, 0xd8c8a6).box(-4.6, 19.4, 9.5, 3.6, 3.6, 3.6, W);
  g.quad([-7, 9.9, 11.4], [0, 13.5, 11.4], [0, 13.5, -11.4], [-7, 9.9, -11.4], 0xbd6a42).quad([0, 13.5, 11.4], [7, 9.9, 11.4], [7, 9.9, -11.4], [0, 13.5, -11.4], 0xbd6a42).tri([-6.5, 10, 11], [6.5, 10, 11], [0, 13.4, 11], W);
  // Modrá kachlová kupole
  g.cyl(1.5, 10, -4, 4.2, 4.2, 4, W, 12);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * 1.57, b = ((i + 1) / 5) * 1.57; g.cyl(1.5, 14 + Math.sin(a) * 4.2, -4, Math.cos(a) * 4.4, Math.max(0.02, Math.cos(b) * 4.4), (Math.sin(b) - Math.sin(a)) * 4.2, D, 14, D, 0x3f8cc0); }
  g.cyl(1.5, 18.1, -4, 0.35, 0.02, 1.6, 0xe5d7b0, 6);
  g.cyl(-4.6, 23, 9.5, 2.3, 0.05, 2.6, D, 8, D, 0x3f8cc0);
  gl.quad([-5.5, 15, 12.1], [-3.7, 15, 12.1], [-3.7, 18, 12.1], [-5.5, 18, 12.1], GLASS).quad([0, 6, 11.1], [3, 6, 11.1], [3, 9, 11.1], [0, 9, 11.1], GLASS);
  g.quad([0.2, 0, 11.08], [2.8, 0, 11.08], [2.8, 4, 11.08], [0.2, 4, 11.08], 0x6a4630);
  const c = Math.cos(yaw), s = Math.sin(yaw), wx = (a: number, b: number) => x + a * c + b * s, wz = (a: number, b: number) => z - a * s + b * c;
  ctx.colliders.box(x, z, 6.5, 11, yaw, y + 13);
  ctx.colliders.box(wx(-4.6, 9.5), wz(-4.6, 9.5), 2, 2, yaw, y + 24);
  ctx.colliders.perch(wx(-4.6, 9.5), y + 25.6, wz(-4.6, 9.5));
}

export function buildPueblo(ctx: WorldContext) {
  const { r } = ctx;
  const chunk = new Map<number, { g: Geo; gl: Geo }>();
  const at = (x: number) => {
    const k = Math.floor(x / 130);
    let c = chunk.get(k);
    if (!c) chunk.set(k, (c = { g: ctx.geo(), gl: ctx.geo(0) }));
    return c;
  };
  const facing = (x: number) => -Math.atan(coastSlope(x)); // průčelí k moři
  const rows = [
    { d: 60, front: true, f: [3, 5] }, { d: 82, f: [2, 4] }, { d: 106, f: [2, 4] }, { d: 132, f: [2, 3] }, { d: 160, f: [1, 3] }, { d: 190, f: [1, 2] },
  ] as { d: number; front?: boolean; f: [number, number] }[];
  let last = -1;
  rows.forEach((row, ri) => {
    for (let x = -335 + ri * 9; x < 198 - ri * 12; ) {
      const w = r.range(6.5, 11);
      // Dům se nesmí dotknout ulice, jinak přeskočí na její druhou stranu
      const st = STREETS.find((s) => x < s + 3.6 && x + w > s - 3.6);
      if (st !== undefined) { x = st + 3.6; continue; }
      const cx = x + w / 2, p = inlandPoint(cx, row.d + r.range(-1.2, 1.2)), yaw = facing(cx);
      // náměstí s kostelem a ulice k moři
      const square = Math.abs(cx + 70) < (ri === 1 || ri === 2 ? 17 : ri === 0 ? 10 : 0);
      if (!square && coastRoadDist(p.x, p.z) > 10.5 && (ri < 4 || r.chance(0.72))) {
        let c = Math.floor(r.next() * FACADE.length);
        if (c === last) c = (c + 1) % FACADE.length;
        last = c;
        const { g, gl } = at(cx);
        house(ctx, g, gl, p.x, terrainHeight(p.x, p.z), p.z, yaw, {
          w, d: r.range(9, 12), floors: r.int(row.f[0], row.f[1]), color: r.chance(ri > 2 ? 0.55 : 0.1) ? r.pick(WHITE) : FACADE[c]!, gable: r.chance(0.4), front: row.front,
        });
      }
      x += w + (r.chance(0.12) ? 2.5 : 0.05);
    }
  });
  const c = inlandPoint(-70, 95);
  church(ctx, at(-70).g, at(-70).gl, c.x, terrainHeight(c.x, c.z) + 0.2, c.z, facing(-70));

  // Auta zaparkovaná podél zadních uliček
  for (const [d, a, b] of [[94, -318, -100], [94, -44, 168], [146, -290, 150], [214, -310, -200]] as const)
    for (let x = a; x < b; x += r.range(5.5, 30)) {
      if (STREETS.some((s) => Math.abs(x - s) < 7)) continue;
      const p = inlandPoint(x, d + 1.45);
      if (ctx.colliders.solid(p.x, p.z) - terrainHeight(p.x, p.z) < 0.1) ctx.park(p.x, p.z, facing(x) + (r.chance(0.5) ? 1 : -1) * Math.PI / 2);
    }

  // Barevné věžáky na konci zálivu (viz fotka pláže)
  [0xe9b44c, 0x3f7fc0, 0x5da06a, 0xd9564a, 0xe58a3f].forEach((color, i) => {
    const x = -310 + i * 25, p = inlandPoint(x, 232 + (i % 2) * 16), { g, gl } = at(x);
    house(ctx, g, gl, p.x, terrainHeight(p.x, p.z), p.z, -0.3, { w: 15, d: 13, floors: 9 + ((i * 5) % 4), color, gable: false });
  });
  // Samostatné vily
  for (const [x, d] of [[-420, 95], [-455, 120], [560, 60], [600, 90], [645, 75], [735, 90], [790, 105], [850, 95], [905, 110], [270, 130], [330, 150], [400, 135], [450, 160], [-520, 90], [-640, 130], [960, 85]] as const) {
    const p = inlandPoint(x, d), { g, gl } = at(p.x), y = terrainHeight(p.x, p.z);
    house(ctx, g, gl, p.x, y, p.z, facing(x) + r.range(-0.3, 0.3), { w: r.range(9, 13), d: 9, floors: r.int(1, 2), color: r.pick(WHITE), gable: r.chance(0.65) });
  }
  for (const { g, gl } of chunk.values()) { ctx.add(g); ctx.add(gl, ctx.glass, false); }
}
