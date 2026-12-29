import * as THREE from 'three';
import { rng } from '../sim/math';

let clouds: THREE.DataTexture | undefined, detail: THREE.DataTexture | undefined, leaves: THREE.CanvasTexture | undefined;

/** Bezešvá textura povrchu: RG = sklon, B = výška (praskliny), A = jemné zrno. Skály, písek i omítky čtou tutéž. */
export function detailTexture(size = 256) {
  if (detail) return detail;
  const r = rng(99), grid = (n: number) => Float32Array.from({ length: n * n }, () => r.next());
  const layers = [8, 16, 32, 64, 128].map((n) => ({ n, g: grid(n) }));
  const at = (l: { n: number; g: Float32Array }, x: number, y: number) => {
    const u = (x / size) * l.n, v = (y / size) * l.n, i = Math.floor(u), j = Math.floor(v), f = u - i, h = v - j;
    const s = f * f * (3 - 2 * f), t = h * h * (3 - 2 * h), q = (a: number, b: number) => l.g[(b % l.n) * l.n + (a % l.n)]!;
    return (q(i, j) * (1 - s) + q(i + 1, j) * s) * (1 - t) + (q(i, j + 1) * (1 - s) + q(i + 1, j + 1) * s) * t;
  };
  const H = new Float32Array(size * size), F = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let h = 0, a = 0.5;
    // Hřebenový šum dává praskliny a hrany lomu
    layers.forEach((l, k) => { const n = at(l, x, y); h += (k < 3 ? 1 - Math.abs(n * 2 - 1) : n) * a; a *= 0.55; });
    H[y * size + x] = h;
    F[y * size + x] = at(layers[3]!, x, y) * 0.5 + at(layers[4]!, x, y) * 0.5;
  }
  const data = new Uint8Array(size * size * 4), h = (x: number, y: number) => H[((y + size) % size) * size + ((x + size) % size)]!;
  for (let y = 0, o = 0; y < size; y++) for (let x = 0; x < size; x++, o += 4) {
    const c = (v: number) => 128 + Math.max(-1, Math.min(1, v)) * 127;
    data[o] = c((h(x - 1, y) - h(x + 1, y)) * 4);
    data[o + 1] = c((h(x, y - 1) - h(x, y + 1)) * 4);
    data[o + 2] = Math.min(255, h(x, y) * 235);
    data[o + 3] = F[y * size + x]! * 255;
  }
  const t = (detail = new THREE.DataTexture(data, size, size));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Trs listů s průhledností. Levý dolní roh je plný, používají ho kmeny a jádra korun. */
export function leafTexture(size = 256) {
  if (leaves) return leaves;
  const r = rng(12), cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const c = cv.getContext('2d')!;
  for (let i = 0; i < 190; i++) {
    const a = r.range(0, 6.283), d = Math.sqrt(r.next()) * size * 0.36, L = size * r.range(0.07, 0.12);
    c.save();
    c.translate(size * 0.54 + Math.cos(a) * d, size * 0.46 + Math.sin(a) * d);
    c.rotate(a + r.range(-0.9, 0.9));
    const v = Math.round(150 + 105 * (i / 190) * r.range(0.7, 1)); // horní listy světlejší
    c.fillStyle = `rgb(${v},${v},${Math.round(v * 0.9)})`;
    c.beginPath();
    c.moveTo(-L * 0.2, 0);
    c.quadraticCurveTo(L * 0.4, -L * 0.36, L, 0);
    c.quadraticCurveTo(L * 0.4, L * 0.36, -L * 0.2, 0);
    c.fill();
    c.restore();
  }
  c.fillStyle = '#fff';
  c.fillRect(0, size * 0.93, size * 0.07, size * 0.07);
  const t = (leaves = new THREE.CanvasTexture(cv));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Bezešvý měkký šum pro mraky, předpočítaný na CPU. Šum počítaný ve shaderu z `fract()` zaokrouhluje
 * každý mobil trochu jinak a na hranici buňky pak vznikne ostrá čára přes oblohu.
 * R a G jsou dva nezávislé šumy s 16 buňkami na opakování.
 */
export function cloudTexture(size = 512, cells = 16) {
  if (clouds) return clouds;
  const r = rng(41), data = new Uint8Array(size * size * 4), n = cells;
  for (let ch = 0; ch < 2; ch++) {
    // Gradientní šum: na rozdíl od hodnotového nemá viditelnou čtvercovou mřížku
    const g = Array.from({ length: n * n }, () => { const a = r.range(0, Math.PI * 2); return [Math.cos(a), Math.sin(a)] as const; });
    const dot = (i: number, j: number, x: number, y: number) => { const v = g[(j % n) * n + (i % n)]!; return v[0] * (x - i) + v[1] * (y - j); };
    const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = (x / size) * n, v = (y / size) * n, i = Math.floor(u), j = Math.floor(v), a = fade(u - i), b = fade(v - j);
      const s = (dot(i, j, u, v) * (1 - a) + dot(i + 1, j, u, v) * a) * (1 - b) + (dot(i, j + 1, u, v) * (1 - a) + dot(i + 1, j + 1, u, v) * a) * b;
      data[(y * size + x) * 4 + ch] = Math.max(0, Math.min(255, (0.5 + s * 0.72) * 255));
    }
  }
  const t = (clouds = new THREE.DataTexture(data, size, size));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
