import * as THREE from 'three';
import { BREAKWATER, HARBOR, terrainHeight } from '../sim/terrain';
import { oliveTree, rock } from '../entities/plants';
import { mat4 } from '../render/geo';
import type { WorldContext } from './context';
import { house } from './pueblo';
import { lighthouse } from './props';

const Q = HARBOR.quayY;
export const PIERS = [{ x: 288, len: 82 }, { x: 345, len: 92 }, { x: 402, len: 88 }, { x: 452, len: 60 }] as const;
/** Startovní kůl na konci západního mola. */
export const START = { x: PIERS[0].x - 1.7, y: 3.6, z: PIERS[0].len + 1.2, yaw: Math.PI / 2 - 0.12 };

export function buildMarina(ctx: WorldContext) {
  const { r, colliders } = ctx, g = ctx.geo(0.05), gl = ctx.geo(0), bulbs = ctx.geo(0), wood = 0xa9825a, woodD = 0x7d5d40;
  const berths: { x: number; z: number; yaw: number }[] = [];

  // Nábřeží
  g.at().box((HARBOR.x0 + HARBOR.x1) / 2, -5, -3, HARBOR.x1 - HARBOR.x0 + 6, 5 + Q + 0.12, 9, 0xcdbd9f, 0xd9cbb2);
  for (let x = 222; x < 474; x += 9) g.cyl(x, Q + 0.1, 0.6, 0.16, 0.22, 0.45, 0x3a3d40, 7);

  // Plovoucí mola, kůly a stání
  for (const p of PIERS) {
    for (let z = 1; z < p.len; z += 0.62) g.box(p.x, 0.78 + r.range(-0.012, 0.012), z, 2.5, 0.12, 0.56, r.pick([wood, 0xb58e64, 0x9b7650]));
    g.box(p.x - 1.1, 0.5, p.len / 2, 0.16, 0.3, p.len, woodD).box(p.x + 1.1, 0.5, p.len / 2, 0.16, 0.3, p.len, woodD);
    colliders.box(p.x, p.len / 2, 1.3, p.len / 2, 0, 0.95);
    for (let z = 6; z <= p.len + 2; z += 12.6) for (const s of [-1, 1]) {
      const top = 2.6 + r.range(0, 0.5), px = p.x + s * 1.7;
      g.cyl(px, -5, z, 0.2, 0.18, 5 + top, woodD, 7, 0xb99a72).cyl(px, top - 0.45, z, 0.21, 0.21, 0.16, 0xe9e2d0, 7);
      colliders.perch(px, top, z);
    }
    for (let z = 11, i = 0; z < p.len - 4; z += 5.6, i++) for (const s of [-1, 1]) {
      if (r.chance(0.16) || (p === PIERS[0] && s < 0 && z > 52)) continue;
      berths.push({ x: p.x + s * 7.6, z, yaw: s * -Math.PI / 2 + (r.chance(0.3) ? Math.PI : 0) });
      g.rod([p.x + s * 1.2, 0.95, z - 1.4], [p.x + s * 2.6, 1.1, z - 0.9], 0.03, 0xe8dfc8, 3);
    }
  }
  // Startovní kůl s lanem
  g.cyl(START.x, -5, START.z, 0.24, 0.21, 5 + START.y, 0x8a694a, 8, 0xc2a57c);
  for (let i = 0; i < 4; i++) g.cyl(START.x, START.y - 0.75 + i * 0.09, START.z, 0.27, 0.27, 0.075, i % 2 ? 0xe6d9ba : 0xd3c4a0, 9);
  colliders.perch(START.x, START.y, START.z, START.yaw);

  // Bílé domky, trávník s olivovníkem a světelný řetěz
  for (let x = 236; x < 470; x += r.range(11, 16)) {
    if (x > 292 && x < 352) continue;
    house(ctx, g, gl, x, Q, -48, 0, { w: r.range(8, 11), d: 9, floors: r.int(1, 2), color: r.pick([0xf8f3e8, 0xf4eddf, 0xe8c27e, 0xdfe8ea]), gable: r.chance(0.5), front: true });
  }
  g.at().box(322, Q - 0.3, -34, 50, 0.45, 30, 0x7fa045);
  for (const [a, b, c, d] of [[297, -19, 347, -19], [297, -49, 347, -49], [297, -49, 297, -19], [347, -49, 347, -19]] as const) g.box((a + c) / 2, Q, (b + d) / 2, Math.abs(c - a) + 0.4, 0.5, Math.abs(d - b) + 0.4, 0xf1ece0);
  const olive = ctx.geo(0.12);
  oliveTree(g, olive, 333, Q + 0.1, -36);
  g.at();
  const posts = [[299, -21], [312, -47], [325, -21], [338, -47], [345, -21]] as const;
  posts.forEach(([x, z], i) => {
    g.cyl(x, Q, z, 0.07, 0.05, 6, 0x34383b, 5);
    if (!i) return;
    const [px, pz] = posts[i - 1]!;
    let prev: [number, number, number] | null = null;
    for (let k = 0; k <= 14; k++) {
      const t = k / 14, p: [number, number, number] = [px + (x - px) * t, Q + 5.9 - Math.sin(t * Math.PI) * 1.4, pz + (z - pz) * t];
      if (prev) g.rod(prev, p, 0.015, 0x2c2f31, 3);
      if (k % 2) bulbs.at().blob(p[0], p[1] - 0.14, p[2], 0.1, 0.13, 0.1, 0xfff0cc, 0, 0);
      prev = p;
    }
  });
  for (let x = 228; x < 474; x += 26) {
    g.at().cyl(x, Q, -8, 0.08, 0.06, 5, 0x2f3437, 6).box(x, Q + 5, -7.6, 0.3, 0.12, 1.1, 0x2f3437);
    bulbs.at().box(x, Q + 4.92, -7.3, 0.22, 0.08, 0.5, 0xfff0cc);
    colliders.perch(x, Q + 5.12, -7.6);
    colliders.pole(x, -8, 0.1, Q + 5);
  }
  for (let i = 0; i < 4; i++) {
    const x = r.range(230, 466), z = r.range(-11, -8), a = r.range(0, 6.28), y = terrainHeight(x, z);
    ctx.people.add('tourist', r.pick(['stand', 'hips']), x, y, z, a);
    ctx.people.add('lady', 'stand', x - Math.sin(a) * 1.2, y, z - Math.cos(a) * 1.2, a + Math.PI);
  }
  for (const p of PIERS) ctx.people.add(r.pick(['tourist', 'girl', 'lady']), r.pick(['stand', 'shade', 'hips']), p.x + r.range(-0.7, 0.7), 0.9, r.range(12, p.len - 8), r.range(0, 6.28));
  for (let x = 246; x < 462; x += r.range(5.4, 19)) ctx.park(x, -63.6, Math.PI / 2);

  // Vlnolam: balvany, zídka a červený maják (viz fotka s kormorány)
  const rocks: THREE.Matrix4[][] = [[], [], []], birds: THREE.Matrix4[][] = [[], []];
  for (let i = 1; i < BREAKWATER.length; i++) {
    const [ax, az] = BREAKWATER[i - 1]!, [bx, bz] = BREAKWATER[i]!, L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
    g.at((ax + bx) / 2, 0, (az + bz) / 2, Math.atan2(-uz, ux)).box(0, -1, 0, L + 3.6, 4.7, 3.8, 0xd3b983, 0xc7b795);
    for (let t = 0; t < L; t += 1.62) for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
      const o = s * (2.6 + k * 2.1 + r.range(-0.6, 0.6)), x = ax + ux * t - uz * o, z = az + uz * t + ux * o;
      const sz = r.range(1.15, 2.05), y = 2.6 - k * 1.2 + r.range(-0.4, 0.3);
      rocks[r.int(0, 2)]!.push(mat4(x, y, z, r.range(0, 6.28), [sz * r.range(0.9, 1.4), sz, sz], r.range(-0.4, 0.4), r.range(-0.4, 0.4)));
      if (k > 0 && i >= 3 && r.chance(0.07)) {
        const top = y + sz * 0.6;
        if (r.chance(0.55)) birds[r.chance(0.3) ? 1 : 0]!.push(mat4(x, top - 0.08, z, r.range(0, 6.28), 1.1));
        else colliders.perch(x, top, z);
      }
    }
  }
  rocks.forEach((l, i) => ctx.scatterLod(rock(400 + i, 2, 24), rock(400 + i, 1, 12), l, ctx.rock, 60, 50, 900));
  birds.forEach((l, i) => ctx.birds(l, i === 1));

  const [lx, lz] = BREAKWATER[4]!;
  const top = lighthouse(g, lx, 3.4, lz, 8, 1.5, 0xd23b35, 0xd23b35);
  g.at(lx, 3.4, lz).cyl(0, 0, 0, 1.6, 1.53, 2, 0xf2ede2, 12);
  colliders.pole(lx, lz, 1.7, top);
  colliders.perch(lx, top, lz);

  ctx.add(olive, ctx.leaves);
  ctx.add(g, ctx.twoSided);
  ctx.add(gl, ctx.glass, false);
  ctx.add(bulbs, ctx.bulbs, false);
  return berths;
}
