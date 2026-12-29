import * as THREE from 'three';
import { clamp01, lerp, smoothstep } from '../sim/math';
import { fbm, noise } from '../sim/noise';
import { WORLD_HALF, beachiness, coastZ, distToBreakwater, terrainHeight } from '../sim/terrain';
import { worldMaterial } from './materials';
import { roadTexture } from './roadMap';

const N = 400; // buněk na stranu, 6 m
const STEP = (WORLD_HALF * 2) / N;
const CHUNK = 25;

const PAL = Object.fromEntries(Object.entries({
  sand: 0xdcb988, sandDry: 0xe8cda0, sandOchre: 0xc99a5f, rock: 0xc99c69, rockDark: 0x94704f, rockGrey: 0x9b9186,
  grass: 0x8c9a4a, scrub: 0x5d7a38, dry: 0xbfa55c, pave: 0xd8c5a4, bed: 0xd8cfa8, posidonia: 0x3f5a45, bedRock: 0x7d7a62,
}).map(([k, v]) => [k, new THREE.Color(v)])) as Record<string, THREE.Color>;

const out = new THREE.Color();
function colorAt(x: number, z: number, h: number, slope: number) {
  const n = fbm(x * 0.028, z * 0.028, 3);
  // Ostrov a jehly leží v moři před pláží: jejich „vzdálenost od břehu“ odvodíme z výšky
  const inland = coastZ(x) - z, isle = inland < -60, beach = isle && h > -4 ? 0 : beachiness(x), d = isle ? h * 1.7 : inland;
  if (h < 0) {
    out.copy(PAL.bed!);
    const weed = smoothstep(0.02, 0.3, fbm(x * 0.021 + 40, z * 0.021, 3)) * smoothstep(-1.6, -3.4, h);
    out.lerp(PAL.posidonia!, weed * 0.85);
    out.lerp(PAL.bedRock!, (1 - beach) * smoothstep(-6, -0.5, h) * 0.7 * clamp01(0.7 + n));
    return out;
  }
  out.copy(PAL.grass!).lerp(PAL.dry!, clamp01(0.5 + n * 1.3)).lerp(PAL.scrub!, smoothstep(0.05, 0.4, noise(x * 0.045, z * 0.045)) * 0.8);
  out.lerp(PAL.scrub!, smoothstep(60, 200, h) * 0.45);
  const sand = beach * (1 - smoothstep(38, 58, d + n * 12));
  out.lerp(PAL.sandDry!, sand);
  if (sand > 0.2) out.lerp(PAL.sand!, clamp01(0.4 + n));
  if (x > 660 || x < -480) out.lerp(PAL.sandOchre!, sand * 0.55);
  const rocky = Math.max(smoothstep(0.42, 0.85, slope), (1 - beach) * (1 - smoothstep(2, 20, d + n * 16)) * 0.9);
  if (rocky > 0) {
    const strata = 0.5 + 0.5 * Math.sin(h * 1.1 + n * 5);
    const rock = PAL.rock!.clone().lerp(PAL.rockDark!, strata * 0.55).lerp(PAL.rockGrey!, smoothstep(50, 220, h) * 0.75);
    out.lerp(rock, rocky * (1 - sand * 0.8));
  }
  // Městečko a přístav: vydlážděno
  const town = smoothstep(-345, -320, x) * (1 - smoothstep(205, 225, x)) * smoothstep(36, 44, d) * (1 - smoothstep(180, 235, d + n * 30));
  const quay = smoothstep(205, 222, x) * (1 - smoothstep(470, 500, x)) * smoothstep(-105, -85, z) * (h < 4 ? 1 : 0);
  out.lerp(PAL.pave!, Math.max(town * 0.85, quay));
  if (x > 200 && x < 540 && z > 5 && distToBreakwater(x, z) < 12) out.copy(PAL.rockDark!).lerp(PAL.rock!, 0.3);
  return out;
}

/** Vzdálenost od čáry pobřeží v metrech, kladná v moři. Podle ní běží vlny ke břehu. */
function shoreField(H: Float32Array, S: number) {
  const out = new Float32Array(S * S).fill(99), R = 16, pts: [number, number][] = [];
  for (let j = 0; j < S - 1; j++) for (let i = 0; i < S - 1; i++) {
    const a = H[j * S + i]!, b = H[j * S + i + 1]!, c = H[(j + 1) * S + i]!;
    if (a > 0 !== b > 0) pts.push([i + a / (a - b), j]);
    if (a > 0 !== c > 0) pts.push([i, j + a / (a - c)]);
  }
  for (const [u, v] of pts)
    for (let j = Math.max(0, Math.ceil(v - R)); j <= Math.min(S - 1, v + R); j++) for (let i = Math.max(0, Math.ceil(u - R)); i <= Math.min(S - 1, u + R); i++)
      out[j * S + i] = Math.min(out[j * S + i]!, Math.hypot(i - u, j - v) * STEP);
  for (let i = 0; i < out.length; i++) if (H[i]! > 0) out[i] = -out[i]!;
  return out;
}
/** 1 uvnitř přístavu za vlnolamem, kde je klid. */
function harborCalm(x: number, z: number) {
  if (x < 215 || x > 506) return 0;
  const zs = x < 330 ? lerp(162, 174, (x - 228) / 102) : x < 445 ? lerp(174, 163, (x - 330) / 115) : lerp(163, 125, (x - 445) / 63);
  return z < zs ? 1 : 0;
}

export function buildTerrain(scene: THREE.Scene) {
  const S = N + 1, H = new Float32Array(S * S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) H[j * S + i] = terrainHeight(i * STEP - WORLD_HALF, j * STEP - WORLD_HALF);

  // Výšková textura pro shader moře
  const half = new Uint16Array(S * S * 4), shore = shoreField(H, S);
  for (let i = 0; i < S * S; i++) {
    const x = (i % S) * STEP - WORLD_HALF, z = Math.floor(i / S) * STEP - WORLD_HALF, calm = harborCalm(x, z);
    half[i * 4] = THREE.DataUtils.toHalfFloat(H[i]!);
    half[i * 4 + 1] = THREE.DataUtils.toHalfFloat(shore[i]!);
    // Příboj se láme jen u mělkých písečných pláží otevřených do moře
    half[i * 4 + 2] = THREE.DataUtils.toHalfFloat(x > 200 && x < 520 ? 0 : beachiness(x) * (1 - smoothstep(110, 150, z - coastZ(x))));
    half[i * 4 + 3] = THREE.DataUtils.toHalfFloat(1 - calm);
  }
  const heightTex = new THREE.DataTexture(half, S, S, THREE.RGBAFormat, THREE.HalfFloatType);
  heightTex.magFilter = heightTex.minFilter = THREE.LinearFilter;
  heightTex.needsUpdate = true;

  const at = (i: number, j: number) => H[Math.min(N, Math.max(0, j)) * S + Math.min(N, Math.max(0, i))]!;

  const mat = worldMaterial({ terrain: true, roads: roadTexture() });
  const group = new THREE.Group();
  const lods: { fine: THREE.Mesh; coarse: THREE.Mesh; x: number; z: number }[] = [];
  const size = CHUNK * STEP;
  for (let cj = 0; cj < N; cj += CHUNK) for (let ci = 0; ci < N; ci += CHUNK) {
    let max = -1e9, rugged = false;
    for (let j = 0; j <= CHUNK; j++) for (let i = 0; i <= CHUNK; i++) {
      const h = at(ci + i, cj + j);
      max = Math.max(max, h);
      if (h > -2 && h < 70 && Math.hypot(at(ci + i + 1, cj + j) - h, at(ci + i, cj + j + 1) - h) > STEP * 0.5) rugged = true;
    }
    if (max < -17) continue; // dno v hloubce stejně není vidět
    const x = ci * STEP - WORLD_HALF, z = cj * STEP - WORLD_HALF, cx = x + size / 2, cz = z + size / 2;
    const coarse = patch(x, z, CHUNK, STEP, (i, j) => at(ci + i, cj + j), mat, max > 0.5);
    group.add(coarse);
    // Skalnaté pobřeží má zblízka dvojnásobnou hustotu
    if (rugged && cz > coastZ(cx) - 190) {
      const n = CHUNK * 2, s = STEP / 2, W = n + 3, fineH = new Float32Array(W * W);
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) fineH[j * W + i] = terrainHeight(x + (i - 1) * s, z + (j - 1) * s);
      const fine = patch(x, z, n, s, (i, j) => fineH[(j + 1) * W + i + 1]!, mat, true);
      group.add(fine);
      lods.push({ fine, coarse, x: cx, z: cz });
    }
  }
  group.add(farMountains(worldMaterial({ terrain: true })));
  scene.add(group);
  const update = (cam: THREE.Vector3) => {
    for (const l of lods) {
      l.fine.visible = Math.hypot(l.x - cam.x, l.z - cam.z) < 270;
      l.coarse.visible = !l.fine.visible;
    }
  };
  return { heightTex, size: S, update };
}

/** Čtverec terénu n×n buněk. Sukně po obvodu schová spáru mezi sousedy s různou hustotou. */
function patch(x0: number, z0: number, n: number, step: number, h: (i: number, j: number) => number, mat: THREE.Material, cast: boolean) {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], W = n + 1, v = new THREE.Vector3();
  const put = (i: number, j: number, drop: number) => {
    const y = h(i, j), x = x0 + i * step, z = z0 + j * step, nx = (h(i - 1, j) - h(i + 1, j)) / (2 * step), nz = (h(i, j - 1) - h(i, j + 1)) / (2 * step);
    pos.push(x, y - drop, z);
    v.set(nx, 1, nz).normalize();
    nor.push(v.x, v.y, v.z);
    const c = colorAt(x, z, y, Math.hypot(nx, nz));
    col.push(c.r, c.g, c.b);
  };
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) put(i, j, 0);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
    if (Math.abs(pos[a * 3 + 1]! - pos[d * 3 + 1]!) < Math.abs(pos[b * 3 + 1]! - pos[c * 3 + 1]!)) idx.push(a, c, d, a, d, b);
    else idx.push(a, c, b, b, c, d);
  }
  const edges: [number, number][][] = [[], [], [], []];
  for (let k = 0; k <= n; k++) { edges[0]!.push([n - k, 0]); edges[1]!.push([k, n]); edges[2]!.push([0, k]); edges[3]!.push([n, n - k]); }
  for (const e of edges) {
    const base = pos.length / 3;
    e.forEach(([i, j]) => put(i, j, 3));
    for (let k = 0; k < n; k++) {
      const [i0, j0] = e[k]!, [i1, j1] = e[k + 1]!, a = j0 * W + i0, b = j1 * W + i1;
      idx.push(a, base + k, b, b, base + k, base + k + 1);
    }
  }
  return mesh(pos, nor, col, idx, mat, cast);
}

/** Hrubé hory za hranicí mapy – jen kulisa. */
function farMountains(mat: THREE.Material) {
  const R = 4200, s = 50, n = (R * 2) / s, pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = i * s - R, z = j * s - R, inside = Math.max(Math.abs(x), Math.abs(z)) < WORLD_HALF - 1;
    const h = terrainHeight(x, z), slope = Math.hypot(terrainHeight(x + 40, z) - h, terrainHeight(x, z + 40) - h) / 40;
    pos.push(x, inside ? lerp(h, -40, 0.4) - 12 : h, z);
    const c = colorAt(x, z, h, slope);
    col.push(c.r, c.g, c.b);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const cx = (i + 0.5) * s - R, cz = (j + 0.5) * s - R;
    if (Math.max(Math.abs(cx), Math.abs(cz)) < WORLD_HALF - 100) continue;
    const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
    if (Math.max(pos[a * 3 + 1]!, pos[b * 3 + 1]!, pos[c * 3 + 1]!, pos[d * 3 + 1]!) < -10) continue;
    idx.push(a, c, b, b, c, d);
  }
  const m = mesh(pos, null, col, idx, mat, false);
  m.receiveShadow = false;
  return m;
}

function mesh(pos: number[], nor: number[] | null, col: number[], idx: number[], mat: THREE.Material, cast: boolean) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  if (!nor) g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  m.castShadow = cast;
  return m;
}
