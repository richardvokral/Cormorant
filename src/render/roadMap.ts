import * as THREE from 'three';
import { HALF, ROADS } from '../sim/roads';

/** Výřez mapy, který textura cest pokrývá. */
const X0 = -900, Z0 = -720, W = 1960, D = 1160, TW = 2048, TH = 1216, RANGE = 8;

/**
 * Cesty jako vzdálenostní textura: R = boční poloha od osy, G = vzdálenost od osy, B = poloha podél (pro čárkování),
 * A = druh povrchu. Kreslí je shader terénu, takže přesně kopírují svah a nic neprobleskuje.
 */
export function roadTexture() {
  const data = new Uint8Array(TW * TH * 4), best = new Float32Array(TW * TH).fill(99);
  for (let i = 0; i < data.length; i += 4) { data[i] = 255; data[i + 1] = 255; }
  const kinds = { asphalt: 0, dirt: 128, cobble: 255 };
  // Hlavní silnice má na křižovatkách přednost, proto se kreslí jako poslední
  for (const r of [...ROADS].reverse()) {
    let run = 0;
    const main = r.kind === 'asphalt', extra = r.extra ?? 0, reach = RANGE + extra;
    for (let k = 1; k < r.pts.length; k++) {
      const [ax, az] = r.pts[k - 1]!, [bx, bz] = r.pts[k]!, dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
      const i0 = Math.max(0, Math.floor(((Math.min(ax, bx) - reach - X0) / W) * TW)), i1 = Math.min(TW - 1, Math.ceil(((Math.max(ax, bx) + reach - X0) / W) * TW));
      const j0 = Math.max(0, Math.floor(((Math.min(az, bz) - reach - Z0) / D) * TH)), j1 = Math.min(TH - 1, Math.ceil(((Math.max(az, bz) + reach - Z0) / D) * TH));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = X0 + ((i + 0.5) / TW) * W, z = Z0 + ((j + 0.5) / TH) * D, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (L * L)));
        const dist = Math.max(0, Math.hypot(x - ax - dx * t, z - az - dz * t) - extra), sd = dist - HALF[r.kind], rank = main && sd < 1.6 ? sd - 20 : sd, o = j * TW + i;
        if (rank > best[o]! || dist > RANGE) continue;
        best[o] = rank;
        const side = (x - ax) * dz - (z - az) * dx > 0 ? 1 : -1, s = ((run + t * L) / 7) % 1;
        data[o * 4] = 127.5 + ((side * dist) / RANGE) * 127.5;
        data[o * 4 + 1] = (dist / RANGE) * 255;
        data[o * 4 + 2] = Math.abs(s * 2 - 1) * 255;
        data[o * 4 + 3] = kinds[r.kind];
      }
      run += L;
    }
  }
  const t = new THREE.DataTexture(data, TW, TH);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

const f = (n: number) => n.toFixed(3);
/** Přebarví `diffuseColor` tam, kde vede cesta. Počítá s proměnnými shaderu terénu (`fine`, `ty`, `near`). */
export const ROAD_GLSL = /* glsl */ `
  vec2 ruv = (vWPos.xz - vec2(${f(X0)}, ${f(Z0)})) / vec2(${f(W)}, ${f(D)});
  float road = 0.0;
  if (ruv.x > 0.0 && ruv.y > 0.0 && ruv.x < 1.0 && ruv.y < 1.0 && vWPos.y > 0.3) {
    vec4 rd = texture2D(uRoads, ruv);
    float ax = rd.g * ${f(RANGE)}, lat = (rd.r - 0.5) * ${f(RANGE * 2)}, aa = clamp(length(vRel) * 0.004, 0.05, 0.8);
    float asphalt = 1.0 - smoothstep(0.2, 0.35, rd.a), cobble = smoothstep(0.65, 0.8, rd.a), dirt = 1.0 - asphalt - cobble;
    float grain = (fine.a - 0.5) * near, blot = ty.b;
    float town = smoothstep(-352.0, -338.0, vWPos.x) * (1.0 - smoothstep(478.0, 492.0, vWPos.x));
    // Chodník s obrubníkem jen ve městě
    float walk = asphalt * town * (1.0 - smoothstep(4.15 - aa, 4.15 + aa, ax));
    vec3 slab = vec3(0.60, 0.50, 0.37) * (0.9 + 0.35 * grain);
    slab *= 1.0 - 0.35 * near * smoothstep(0.42, 0.49, abs(fract(rd.b * 5.0) - 0.5));
    diffuseColor.rgb = mix(diffuseColor.rgb, slab, walk);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66, 0.61, 0.53), walk * (1.0 - smoothstep(0.12, 0.12 + aa, abs(ax - 2.85))));
    // Mimo město štěrková krajnice
    float verge = asphalt * (1.0 - town) * (1.0 - smoothstep(3.0, 4.1, ax + (tx.b - 0.5) * 1.1));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.45, 0.31) * (0.8 + 0.35 * blot + 0.5 * grain), verge * 0.85);
    float edge = ${f(HALF.asphalt)} * asphalt + ${f(HALF.cobble)} * cobble + (${f(HALF.dirt)} + tx.b * 0.7 - 0.3) * dirt;
    road = 1.0 - smoothstep(edge - aa, edge + aa, ax);
    vec3 tar = vec3(0.155, 0.150, 0.146) * (0.82 + 0.4 * blot + 0.5 * grain);
    tar *= 1.0 + 0.16 * smoothstep(0.55, 0.0, abs(abs(lat) - 1.35)); // vyježděné koleje
    float dash = smoothstep(0.5, 0.56, rd.b) * (1.0 - smoothstep(0.07, 0.07 + aa * 0.7, abs(lat)));
    float side = (1.0 - town) * (1.0 - smoothstep(0.06, 0.06 + aa * 0.7, abs(ax - 2.4)));
    tar = mix(tar, vec3(0.74, 0.71, 0.64), clamp(dash + side, 0.0, 1.0) * (0.55 + 0.35 * blot));
    // Dlažba: řady kamenů, spáry zblízka
    vec2 q = vWPos.xz * 2.3; q.x += 0.5 * mod(floor(q.y), 2.0);
    vec2 e = abs(fract(q) - 0.5); vec2 id = floor(q);
    float joint = smoothstep(0.36, 0.48, max(e.x, e.y)) * smoothstep(45.0, 12.0, length(vRel));
    vec3 stone = vec3(0.50, 0.41, 0.30) * (0.8 + 0.3 * blot + 0.28 * (h21(id) - 0.5) * near) * (1.0 - 0.42 * joint);
    stone = mix(stone, vec3(0.30, 0.25, 0.19), 0.55 * (1.0 - smoothstep(0.1, 0.5, abs(ax - 2.2)))); // okapový kámen
    vec3 mud = vec3(0.50, 0.36, 0.21) * (0.75 + 0.5 * blot + 0.4 * grain) * (1.0 - 0.14 * smoothstep(0.5, 0.0, abs(ax - 0.8)));
    diffuseColor.rgb = mix(diffuseColor.rgb, tar * asphalt + stone * cobble + mud * dirt, road * (1.0 - 0.25 * dirt));
    road = max(road, walk);
  }`;
