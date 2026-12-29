import * as THREE from 'three';
import { clamp01, lerp, smoothstep } from '../sim/math';
import { fbm, noise } from '../sim/noise';
import { WORLD_HALF, beachiness, coastZ, distToBreakwater, terrainHeight } from '../sim/terrain';
import { worldMaterial } from './materials';

const N = 400; // buněk na stranu, 6 m
const STEP = (WORLD_HALF * 2) / N;
const CHUNK = 25;

const PAL = Object.fromEntries(Object.entries({
  sand: 0xdcb988, sandDry: 0xe8cda0, sandOchre: 0xc99a5f, rock: 0xc99c69, rockDark: 0x94704f, rockGrey: 0x9b9186,
  grass: 0x8c9a4a, scrub: 0x5d7a38, dry: 0xbfa55c, pave: 0xd8c5a4, bed: 0xd8cfa8, posidonia: 0x3f5a45, bedRock: 0x7d7a62,
}).map(([k, v]) => [k, new THREE.Color(v)])) as Record<string, THREE.Color>;

const out = new THREE.Color();
function colorAt(x: number, z: number, h: number, slope: number) {
  const beach = beachiness(x), n = fbm(x * 0.028, z * 0.028, 3), d = coastZ(x) - z;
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
  const rocky = Math.max(smoothstep(0.42, 0.85, slope), (1 - beach) * (1 - smoothstep(0, 22, d + n * 18)) * 0.9);
  if (rocky > 0) {
    const strata = 0.5 + 0.5 * Math.sin(h * 1.1 + n * 5);
    const rock = PAL.rock!.clone().lerp(PAL.rockDark!, strata * 0.55).lerp(PAL.rockGrey!, smoothstep(50, 220, h) * 0.75);
    out.lerp(rock, rocky * (1 - sand * 0.8));
  }
  // Městečko a přístav: vydlážděno
  const town = smoothstep(-345, -320, x) * (1 - smoothstep(205, 225, x)) * smoothstep(36, 44, d) * (1 - smoothstep(180, 235, d + n * 30));
  const quay = smoothstep(205, 222, x) * (1 - smoothstep(470, 500, x)) * smoothstep(-105, -85, z) * (h < 4 ? 1 : 0);
  out.lerp(PAL.pave!, Math.max(town * 0.85, quay));
  if (x > 200 && x < 540 && z > 5 && distToBreakwater(x, z) < 12) out.copy(PAL.rock!).lerp(PAL.pave!, 0.4);
  return out;
}

export function buildTerrain(scene: THREE.Scene) {
  const S = N + 1, H = new Float32Array(S * S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) H[j * S + i] = terrainHeight(i * STEP - WORLD_HALF, j * STEP - WORLD_HALF);

  // Výšková textura pro shader moře
  const half = new Uint16Array(S * S);
  for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(H[i]!);
  const heightTex = new THREE.DataTexture(half, S, S, THREE.RedFormat, THREE.HalfFloatType);
  heightTex.magFilter = heightTex.minFilter = THREE.LinearFilter;
  heightTex.needsUpdate = true;

  const nx = new Float32Array(S * S), nz = new Float32Array(S * S);
  const at = (i: number, j: number) => H[Math.min(N, Math.max(0, j)) * S + Math.min(N, Math.max(0, i))]!;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    nx[j * S + i] = (at(i - 1, j) - at(i + 1, j)) / (2 * STEP);
    nz[j * S + i] = (at(i, j - 1) - at(i, j + 1)) / (2 * STEP);
  }

  const mat = worldMaterial({ terrain: true });
  const group = new THREE.Group();
  const v = new THREE.Vector3();
  for (let cj = 0; cj < N; cj += CHUNK) for (let ci = 0; ci < N; ci += CHUNK) {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], W = CHUNK + 1;
    let max = -1e9;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const k = (cj + j) * S + ci + i, h = H[k]!, x = (ci + i) * STEP - WORLD_HALF, z = (cj + j) * STEP - WORLD_HALF;
      max = Math.max(max, h);
      pos.push(x, h, z);
      v.set(nx[k]!, 1, nz[k]!).normalize();
      nor.push(v.x, v.y, v.z);
      const c = colorAt(x, z, h, Math.hypot(nx[k]!, nz[k]!));
      col.push(c.r, c.g, c.b);
    }
    if (max < -17) continue; // dno v hloubce stejně není vidět
    for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      if (Math.abs(pos[a * 3 + 1]! - pos[d * 3 + 1]!) < Math.abs(pos[b * 3 + 1]! - pos[c * 3 + 1]!)) idx.push(a, c, d, a, d, b);
      else idx.push(a, c, b, b, c, d);
    }
    group.add(mesh(pos, nor, col, idx, mat, max > 0.5));
  }
  group.add(farMountains(mat));
  scene.add(group);
  return { heightTex, size: S };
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
