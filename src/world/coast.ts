/** Pláž, zátoka s lávkou, maják na útesu, ostrov a veškerá vegetace. */
import * as THREE from 'three';
import { fbm } from '../sim/noise';
import { FARO, ISLA, STACKS, beachiness, coastSlope, inlandPoint, terrainHeight } from '../sim/terrain';
import { roadDist } from '../sim/roads';
import { bush, datePalm, fanPalm, grassTuft, pine, rock } from '../entities/plants';
import { mat4 } from '../render/geo';
import type { WorldContext } from './context';
import { house } from './pueblo';
import { lighthouse, lounger, umbrella } from './props';

export function buildCoast(ctx: WorldContext) {
  playa(ctx);
  cala(ctx);
  const beam = faro(ctx);
  nature(ctx);
  return { beam };
}

function playa(ctx: WorldContext) {
  const { r, colliders } = ctx, g = ctx.geo(0.05);
  const put = (x: number, d: number) => { const p = inlandPoint(x, d); return { ...p, y: terrainHeight(p.x, p.z), yaw: -Math.atan(coastSlope(x)) }; };
  const sets = [[-300, 150, 0], [745, 925, 1]] as const;
  for (const [a, b, wild] of sets) {
    for (let x = a; x < b; x += wild ? 21 : 7.5) for (const d of wild ? [17] : [15, 21, 27]) {
      if (r.chance(wild ? 0.35 : 0.32) || Math.abs(((x + 400) % 84) - 42) < 6) continue;
      const p = put(x + r.range(-0.8, 0.8), d + r.range(-0.6, 0.6));
      umbrella(g, r, p.x, p.y, p.z);
      for (const s of [-1, 1]) {
        const lx = p.x + s * 1.05, ly = terrainHeight(lx, p.z);
        lounger(g, r, lx, ly, p.z + 0.4, p.yaw);
        if (r.chance(wild ? 0.3 : 0.17)) ctx.people.add(r.pick(['swimmer', 'bather', 'bather']), 'lounge', lx + Math.sin(p.yaw) * 0.02, ly, p.z + 0.02, p.yaw + Math.PI);
      }
      if (r.chance(0.12)) colliders.perch(p.x, p.y + 2.5, p.z);
    }
    // Skupinky: na ručnících, ve dvou u vody, rodič s dítětem u pískového hradu
    const { people } = ctx, sea = Math.PI;
    for (let i = 0; i < (wild ? 4 : 15); i++) {
      const x = r.range(a, b), kind = i % 3;
      if (kind === 0) {
        const p = put(x, r.range(7, 12));
        for (const s of [-0.75, 0.75].slice(0, r.int(1, 2))) {
          const q = { x: p.x + s, z: p.z }, y = terrainHeight(q.x, q.z), sit = r.chance(0.55);
          g.at(q.x, y + 0.01, q.z, p.yaw).box(0, 0, 0, 0.95, 0.035, 1.9, r.pick([0xc9604c, 0x3f7f9f, 0xe0b659, 0xeee6d6, 0x7fa39a]));
          // Leží nohama k vodě, sedí čelem k vodě
          people.add(r.pick(['swimmer', 'bather']), sit ? 'sit' : 'towel', q.x, y + (sit ? 0.03 : 0.04), q.z + (sit ? 0.1 : 0), p.yaw + sea);
        }
      } else if (kind === 1) {
        const p = put(x, r.range(1.5, 5)), a = r.range(0, 6.28);
        people.add('swimmer', r.pick(['stand', 'hips']), p.x, p.y, p.z, a);
        if (r.chance(0.8)) people.add('bather', r.pick(['stand', 'shade']), p.x - Math.sin(a) * 1.25, terrainHeight(p.x - Math.sin(a) * 1.25, p.z - Math.cos(a) * 1.25), p.z - Math.cos(a) * 1.25, a + Math.PI + r.range(-0.5, 0.5));
      } else {
        const p = put(x, r.range(3.5, 6));
        people.add('girl', 'crouch', p.x, p.y, p.z, p.yaw + sea, true);
        if (r.chance(0.6)) people.add('swimmer', 'crouch', p.x + 1.1, p.y, p.z + 0.6, p.yaw + 1.2, true);
        people.add(r.pick(['lady', 'tourist']), 'stand', p.x - 1.5, terrainHeight(p.x - 1.5, p.z - 0.8), p.z - 0.8, p.yaw + sea + 0.7);
        g.at(p.x + 0.1, p.y - 0.05, p.z + 0.75, 0.4).cyl(0, 0, 0, 0.42, 0.3, 0.2, 0xc9a26c, 9).cyl(0, 0.2, 0, 0.17, 0.1, 0.24, 0xc9a26c, 7).cyl(0.24, 0.17, 0.1, 0.09, 0.05, 0.17, 0xc9a26c, 6);
      }
    }
  }
  // Volejbal, dětské hřiště a dřevěné chodníky k vodě
  for (const x of [-250, -20]) {
    const p = put(x, 33);
    g.at(p.x, p.y, p.z, p.yaw).cyl(-4.5, 0, 0, 0.06, 0.06, 2.6, 0xf4f1ea, 5).cyl(4.5, 0, 0, 0.06, 0.06, 2.6, 0xf4f1ea, 5).box(0, 1.75, 0, 9, 0.06, 0.02, 0xf4f1ea).box(0, 2.4, 0, 9, 0.06, 0.02, 0xf4f1ea);
    for (let i = 0; i < 18; i++) g.box(-4.4 + i * 0.52, 1.75, 0, 0.02, 0.65, 0.02, 0xdedacf);
  }
  const k = put(95, 31);
  g.at(k.x, k.y, k.z, k.yaw).box(-0.7, 0, 0, 0.12, 2.6, 0.12, 0x8a5e38).box(0.7, 0, 0, 0.12, 2.6, 0.12, 0x8a5e38).box(0, 1.2, 0, 1.6, 0.1, 1.3, 0xc8862f)
    .quad([-1.1, 2.3, 0.8], [1.1, 2.3, 0.8], [1.1, 3, 0], [-1.1, 3, 0], 0x2f6fae).quad([1.1, 2.3, -0.8], [-1.1, 2.3, -0.8], [-1.1, 3, 0], [1.1, 3, 0], 0x2f6fae)
    .quad([-0.35, 0.05, 2.9], [0.35, 0.05, 2.9], [0.35, 1.25, 0.6], [-0.35, 1.25, 0.6], 0xf2cf2f);
  for (let x = -316; x < 180; x += 84) for (let d = 7; d < 42; d += 0.8) {
    const p = put(x, d);
    g.at(p.x, p.y + 0.02, p.z, p.yaw).box(0, 0, 0, 1.8, 0.07, 0.7, r.pick([0xb99468, 0xa98358, 0xc4a075]));
  }
  // Promenáda se zídkou a lampami
  const bulbs = ctx.geo(0);
  for (let x = -335; x < 212; x += 4) {
    const p = put(x, 41);
    if (Math.abs(((x + 400) % 84) - 42) > 3) g.at(p.x, p.y, p.z, p.yaw).box(0, -1, 0, 4.4, 1.75, 0.5, 0xd9b981, 0xefe2c6);
    if (Math.round(x + 335) % 28 === 0) {
      const l = put(x, 44.5);
      g.at(l.x, l.y, l.z, l.yaw).cyl(0, 0, 0, 0.09, 0.06, 5, 0x31383b, 6).box(0, 5, 0.5, 0.14, 0.1, 1.2, 0x31383b);
      bulbs.at(l.x, l.y, l.z, l.yaw).box(0, 4.9, 0.9, 0.22, 0.09, 0.45, 0xfff0cc);
    }
  }
  ctx.add(g, ctx.twoSided);
  ctx.add(bulbs, ctx.bulbs, false);
}

/** Cala Escondida: dřevěná lávka se zábradlím nad skalami. */
function cala(ctx: WorldContext) {
  const { r, colliders } = ctx, g = ctx.geo(0.08), W = [0xa98a68, 0x977857, 0xb5997a];
  const path: THREE.Vector3[] = [];
  for (let x = -545; x <= -405; x += 1) {
    const p = inlandPoint(x, 34 + Math.sin(x * 0.06) * 5);
    path.push(new THREE.Vector3(p.x, 0, p.z));
  }
  const curve = new THREE.CatmullRomCurve3(path.filter((_, i) => i % 9 === 0)), L = curve.getLength(), n = Math.floor(L / 0.7);
  let py: number | null = null;
  let prev: THREE.Vector3 | null = null;
  for (let i = 0; i <= n; i++) {
    const p = curve.getPointAt(i / n), t = curve.getTangentAt(i / n), yaw = Math.atan2(-t.z, t.x);
    const want = terrainHeight(p.x, p.z) + 0.7;
    py = py === null ? want : py + Math.max(-0.22, Math.min(0.22, want - py));
    g.at(p.x, py, p.z, yaw).box(0, 0, 0, 0.62, 0.1, 2, r.pick(W));
    const side = new THREE.Vector3(p.x + t.z * -1, py, p.z + t.x * 1);
    if (i % 3 === 0) {
      g.at(side.x, py, side.z, yaw).box(0, -2.5, 0, 0.13, 3.6, 0.13, 0x86674a);
      if (prev) for (const h of [1.08, 0.55]) g.at().rod([prev.x, prev.y + h, prev.z], [side.x, py + h, side.z], h > 1 ? 0.075 : 0.045, 0xa58563);
      if (i % 30 === 0) colliders.perch(side.x, py + 1.16, side.z);
      prev = side.clone();
    }
    if (i % 83 === 40) ctx.people.add(r.pick(['lady', 'tourist']), 'stand', p.x, py + 0.1, p.z, yaw + Math.PI);
  }
  ctx.add(g, ctx.twoSided);
}

function faro(ctx: WorldContext) {
  const g = ctx.geo(0.03), gl = ctx.geo(0), y = terrainHeight(FARO.x, FARO.z);
  const top = lighthouse(g, FARO.x, y - 0.5, FARO.z, 19, 3, 0xf8f4ea, 0xf8f4ea);
  ctx.colliders.pole(FARO.x, FARO.z, 3.2, top);
  ctx.colliders.perch(FARO.x, top, FARO.z);
  house(ctx, g, gl, FARO.x + 11, terrainHeight(FARO.x + 11, FARO.z - 6), FARO.z - 6, 0.2, { w: 12, d: 7, floors: 1, color: 0xf8f4ea, gable: true });
  ctx.add(g, ctx.twoSided);
  ctx.add(gl, ctx.glass, false);

  // Otáčivý světelný kužel, viditelný za soumraku
  const cone = new THREE.CylinderGeometry(0.5, 11, 150, 20, 1, true);
  cone.translate(0, -75, 0); cone.rotateX(Math.PI / 2);
  const beam = new THREE.Mesh(cone, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0 } },
    vertexShader: 'varying float d; void main(){ d = -position.z / 150.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float d; uniform float uA; void main(){ gl_FragColor = vec4(vec3(1.0, 0.86, 0.6), uA * pow(1.0 - clamp(abs(d), 0.0, 1.0), 2.0) * 0.32); }',
  }));
  beam.position.set(FARO.x, y - 0.5 + 19 + 1.5, FARO.z);
  beam.renderOrder = 7;
  ctx.group.add(beam);
  return beam;
}

function nature(ctx: WorldContext) {
  const { r, colliders } = ctx;
  const M = () => [[], []] as THREE.Matrix4[][];
  const fans = M(), dates = M(), pines = M(), bushes = M(), grass = M(), rocks = M(), birds = M();
  const palm = (x: number, z: number) => {
    const y = terrainHeight(x, z), s = r.range(0.75, 1.2), lean = r.range(-0.05, 0.05);
    if (r.chance(0.62)) { fans[r.int(0, 1)]!.push(mat4(x, y, z, r.range(0, 6.28), s, lean, lean)); colliders.pole(x, z, 0.3, y + 10 * s); }
    else { dates[r.int(0, 1)]!.push(mat4(x, y, z, r.range(0, 6.28), s, lean, lean)); colliders.pole(x, z, 0.4, y + 6.5 * s); }
  };
  for (let x = -335; x < 210; x += 8.5) {
    if (Math.abs(((x + 400) % 84) - 42) < 4) continue;
    const p = inlandPoint(x + r.range(-1, 1), 42.4);
    palm(p.x, p.z);
    if (r.chance(0.22)) { const q = inlandPoint(x, 36); palm(q.x, q.z); }
  }
  for (let x = 222; x < 474; x += 13) palm(x, -13);
  for (let i = 0; i < 46; i++) { const p = inlandPoint(r.range(560, 980), r.range(42, 105)); if (colliders.solid(p.x, p.z) - terrainHeight(p.x, p.z) < 0.1 && roadDist(p.x, p.z) > 1) palm(p.x, p.z); }

  const slope = (x: number, z: number) => Math.hypot(terrainHeight(x + 2, z) - terrainHeight(x - 2, z), terrainHeight(x, z + 2) - terrainHeight(x, z - 2)) / 4;
  const free = (x: number, z: number) => colliders.solid(x, z) - terrainHeight(x, z) < 0.1;
  const urban = (x: number, d: number) => x > -345 && x < 480 && d < 215;

  // Borovice: hustý háj v Pinaru, jinde po skupinkách
  for (let i = 0; i < 2600; i++) {
    const dense = i < 700, x = dense ? r.range(-515, -375) : r.range(-1150, 1150), d = dense ? r.range(9, 115) : r.range(12, 640), p = inlandPoint(x, d);
    if (Math.abs(p.z) > 1150 || Math.abs(p.x) > 1180) continue;
    if (!dense && (urban(p.x, d) || fbm(p.x * 0.009, p.z * 0.009, 2) < 0.12)) continue;
    if (beachiness(x) > 0.3 && d < 48) continue;
    if (roadDist(p.x, p.z) < 2.2 || slope(p.x, p.z) > 0.65 || !free(p.x, p.z) || (dense && r.chance(0.55))) continue;
    if (dense && Math.abs(d - (34 + Math.sin(x * 0.06) * 5)) < 3.2) continue;
    if (Math.hypot(p.x - FARO.x, p.z - FARO.z) < 24) continue;
    const y = terrainHeight(p.x, p.z), s = r.range(0.6, 1.25);
    if (y < 1.5) continue;
    pines[i % 2]!.push(mat4(p.x, y, p.z, r.range(0, 6.28), [s, s * r.range(0.85, 1.2), s]));
    colliders.pole(p.x, p.z, 1.5 * s, y + 8.3 * s);
  }
  // Keře, tráva a kameny podél celého pobřeží
  for (let i = 0; i < 9000; i++) {
    const x = r.range(-1120, 1120), near = r.chance(0.72), d = near ? r.range(3, 130) : r.range(80, 420), p = inlandPoint(x, d), y = terrainHeight(p.x, p.z);
    if (y < 0.9 || Math.abs(p.z) > 1150 || Math.abs(p.x) > 1180 || !free(p.x, p.z) || roadDist(p.x, p.z) < 0.9) continue;
    const sand = beachiness(x), town = urban(p.x, d);
    if (town && d < 46 + 150 * r.next()) continue;
    if (sand > 0.4 && d < 32) continue;
    const s = slope(p.x, p.z), k = r.next();
    if (s < 0.75 && k < 0.42) { const q = r.range(0.55, 1.5); bushes[i % 2]!.push(mat4(p.x, y, p.z, r.range(0, 6.28), [q, q * r.range(0.7, 1.1), q])); }
    else if (s < 0.6 && k < 0.85) grass[i % 2]!.push(mat4(p.x, y - 0.03, p.z, r.range(0, 6.28), r.range(0.8, 1.7)));
    else if (sand < 0.5) { const q = r.range(0.3, 1.6); rocks[i % 2]!.push(mat4(p.x, y, p.z, r.range(0, 6.28), [q * 1.3, q, q], r.range(-0.3, 0.3))); }
  }
  // Balvany v příboji pod útesy
  for (let i = 0; i < 1500; i++) {
    const x = r.range(-1120, 1120);
    if (beachiness(x) > 0.35 || (x > 195 && x < 520)) continue;
    const p = inlandPoint(x, r.range(-16, 10)), y = terrainHeight(p.x, p.z);
    if (y < -2.2 || y > 7) continue;
    const q = r.range(0.7, 3.2) * (r.chance(0.1) ? 1.7 : 1);
    rocks[i % 2]!.push(mat4(p.x, y + q * 0.12, p.z, r.range(0, 6.28), [q * r.range(1, 1.5), q * r.range(0.7, 1.2), q], r.range(-0.4, 0.4), r.range(-0.4, 0.4)));
    const top = y + q * 0.7;
    if (q > 1.6 && top > 0.7 && r.chance(0.3)) { if (r.chance(0.4)) birds[r.int(0, 1)]!.push(mat4(p.x, top - 0.12, p.z, r.range(0, 6.28), 1.1)); else colliders.perch(p.x, top, p.z); }
  }
  // Ostrov a skalní jehly
  for (let i = 0; i < 2400; i++) {
    const a = r.range(0, 6.28), d = Math.sqrt(r.next()) * 125, x = ISLA.x + Math.cos(a) * d, z = ISLA.z + Math.sin(a) * d, y = terrainHeight(x, z), s = slope(x, z);
    if (y < -1.8) continue;
    if (y > 4.5) {
      // Nahoře macchie a tráva, na strmých stěnách jen holá skála
      const thick = fbm(x * 0.035 + 9, z * 0.035, 2);
      if (s > 0.5 && r.chance(0.16)) {
        const q = r.range(0.8, 3); // skalní výchozy zapuštěné do svahu
        rocks[i % 2]!.push(mat4(x, y - q * 0.25, z, a * 5, [q * 1.4, q, q], r.range(-0.4, 0.4), r.range(-0.4, 0.4)));
        continue;
      }
      if (s > 0.95) continue;
      if (thick > -0.12 && r.chance(0.5)) bushes[i % 2]!.push(mat4(x, y - 0.1, z, a * 3, r.range(0.6, 1.9)));
      else if (r.chance(0.6)) grass[i % 2]!.push(mat4(x, y - 0.03, z, a * 3, r.range(0.8, 1.7)));
    } else if (r.chance(0.6)) {
      const q = r.range(0.4, 1) ** 2 * 3.4 + 0.3;
      rocks[i % 2]!.push(mat4(x, y - q * 0.12, z, a * 5, [q * r.range(1, 1.5), q * r.range(0.7, 1), q], r.range(-0.3, 0.3), r.range(-0.3, 0.3)));
      if (y > 0.4 && q > 1 && r.chance(0.09)) birds[r.int(0, 1)]!.push(mat4(x, y + q * 0.5, z, a * 7, 1.1));
      else if (y > 0.4 && q > 1.5 && r.chance(0.12)) colliders.perch(x, y + q * 0.5, z);
    }
  }
  for (let i = 0; i < 16; i++) {
    const a = r.range(0, 6.28), d = r.range(8, 55), x = ISLA.x + Math.cos(a) * d, z = ISLA.z + Math.sin(a) * d, s = r.range(0.45, 0.75);
    if (slope(x, z) < 0.7) { const y = terrainHeight(x, z); pines[i % 2]!.push(mat4(x, y, z, a * 4, s)); colliders.pole(x, z, 1.4 * s, y + 8.3 * s); }
  }
  const peak = { x: ISLA.x, z: ISLA.z, y: -1e9 };
  for (let x = -30; x <= 30; x += 3) for (let z = -30; z <= 30; z += 3) { const y = terrainHeight(ISLA.x + x, ISLA.z + z); if (y > peak.y) Object.assign(peak, { x: ISLA.x + x, z: ISLA.z + z, y }); }
  colliders.perch(peak.x, peak.y, peak.z);
  for (const [x, z] of STACKS) colliders.perch(x, terrainHeight(x, z), z);

  const C = 260, F = ctx.foliage;
  ctx.scatter(fanPalm(1), fans[0]!, F); ctx.scatter(fanPalm(2, 11.5), fans[1]!, F);
  ctx.scatter(datePalm(3), dates[0]!, F); ctx.scatter(datePalm(4, 5), dates[1]!, F);
  [0, 1].forEach((i) => {
    ctx.scatter(pine(10 + i), pines[i]!, ctx.leaves, true, C);
    ctx.scatter(bush(20 + i), bushes[i]!, ctx.leaves, true, 150, 400);
    ctx.scatter(grassTuft(30 + i), grass[i]!, F, false, 130, 190);
    ctx.scatterLod(rock(40 + i, 4), rock(40 + i, 1), rocks[i]!, ctx.rock, 130, 80, 560);
    ctx.birds(birds[i]!, i === 1);
  });
}
