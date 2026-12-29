import { rng } from '../sim/math';
import { Geo } from '../render/geo';

/** Washingtonie: vysoký štíhlý kmen, vějířové listy, suchá „sukně“ (viz fotky z přístavu). */
export function fanPalm(seed: number, h = 10) {
  const r = rng(seed), g = new Geo(r);
  g.jitter = 0.1;
  g.cyl(0, -0.6, 0, 0.42, 0.24, 1.6, 0x7a5f48, 8, 0x7a5f48, 0x6a513d);
  g.cyl(0, 1, 0, 0.24, 0.17, h - 1, 0x856a52, 7, 0x856a52, 0x735a45);
  g.cyl(0, h - 1.1, 0, 0.17, 0.38, 0.9, 0x6b4c33, 8, 0x6b4c33, 0x553a27);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * 6.28 + r.range(-0.2, 0.2);
    g.at(0, h - 0.45, 0, a, 0, -r.range(1.05, 1.4)).quad([0.12, 0, -0.1], [0.12, 0, 0.1], [1.0, 0, 0.32], [1.0, 0, -0.32], r.pick([0x9a7a49, 0x84643b, 0xa78a55]), 0.01, 0.05);
  }
  for (let i = 0; i < 25; i++) {
    const a = i * 2.39996, up = 1.2 - (i / 25) * 1.75 + r.range(-0.1, 0.1), L = r.range(1.0, 1.35);
    g.at(0, h - 0.1, 0, a, 0, up);
    const col = up > 0.4 ? r.pick([0x6f8f3a, 0x7d9c43]) : up > -0.15 ? r.pick([0x587a33, 0x4d6d30]) : r.pick([0x5c6e33, 0x76763c]);
    g.quad([0, 0, -0.025], [0, 0, 0.025], [L, 0.05, 0.025], [L, 0.05, -0.025], 0x8a9a4c, 0, 0.05);
    // vějíř: rozevřené segmenty s převislými špičkami
    for (let k = -4; k <= 4; k++) {
      const b = k * 0.27, R = 1.15 - Math.abs(k) * 0.05;
      const mx = L + Math.cos(b) * R * 0.62, mz = Math.sin(b) * R * 0.62, w = 0.1;
      g.tri([L, 0.05, 0], [mx - Math.sin(b) * w, 0.03, mz + Math.cos(b) * w], [mx + Math.sin(b) * w, 0.07, mz - Math.cos(b) * w], col, 0.05, 0.09);
      g.tri([mx + Math.sin(b) * w, 0.07, mz - Math.cos(b) * w], [mx - Math.sin(b) * w, 0.03, mz + Math.cos(b) * w], [L + Math.cos(b) * R, -0.24 - Math.abs(k) * 0.03, Math.sin(b) * R], col, 0.09, 0.16);
    }
  }
  return g.build(30);
}

/** Datlová palma s dlouhými zpeřenými listy. */
export function datePalm(seed: number, h = 6.5) {
  const r = rng(seed), g = new Geo(r);
  g.jitter = 0.12;
  for (let y = 0; y < h; y += 1.1) g.cyl(0, y - 0.3, 0, 0.27, 0.36, 1.12, 0x7b5f45, 6, 0x6a4f38, 0x664d38);
  g.blob(0, h, 0, 0.5, 0.5, 0.5, 0xa5763a, 0.15);
  for (let i = 0; i < 22; i++) {
    const a = i * 2.39996, up = 1.15 - (i / 22) * 1.35, L = 3.1;
    g.at(0, h + 0.2, 0, a);
    let x = 0, y = 0, ang = up;
    const col = r.pick([0x5d7a35, 0x6c8a3e, 0x4e6a30]), S = 6;
    for (let k = 0; k < S; k++) {
      const nx = x + Math.cos(ang) * (L / S), ny = y + Math.sin(ang) * (L / S), w0 = k === 0 ? 0.06 : 0.42 * Math.sin((k / S) * 2.6 + 0.35), w1 = k === S - 1 ? 0.03 : 0.42 * Math.sin(((k + 1) / S) * 2.6 + 0.35);
      const s0 = (k / S) ** 2 * 0.16, s1 = ((k + 1) / S) ** 2 * 0.16;
      g.quad([x, y, 0], [nx, ny, 0], [nx - 0.1, ny - w1 * 0.5, w1], [x - 0.1, y - w0 * 0.5, w0], col, s0, s1);
      g.quad([nx, ny, 0], [x, y, 0], [x - 0.1, y - w0 * 0.5, -w0], [nx - 0.1, ny - w1 * 0.5, -w1], col, s1, s0);
      x = nx; y = ny; ang -= 0.36;
    }
  }
  return g.build();
}

/** Středomořská pinie: deštníková koruna. */
export function pine(seed: number) {
  const r = rng(seed), g = new Geo(r);
  g.jitter = 0.13;
  const h = 6.5, lean = r.range(-0.5, 0.5);
  g.rod([0, -0.6, 0], [lean * 0.5, h * 0.55, 0], 0.26, 0x86705c, 6).rod([lean * 0.5, h * 0.55, 0], [lean * 1.4, h, 0.2], 0.18, 0x8d755f, 5);
  g.rod([lean * 0.5, h * 0.55, 0], [lean + 1.5, h - 0.2, -0.7], 0.11, 0x8d755f).rod([lean * 0.5, h * 0.6, 0], [lean - 1.4, h - 0.1, 0.8], 0.11, 0x8d755f);
  const cols = [0x55733a, 0x638443, 0x4a6733, 0x728f4a];
  g.crown(lean * 1.4, h + 0.75, 0.2, 2.3, 1.0, 2.2, cols, 20, 1.75, 0.05);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257 + r.range(-0.3, 0.3);
    g.crown(lean * 1.2 + Math.cos(a) * 1.8, h + r.range(0, 0.6), Math.sin(a) * 1.8, 1.4, 0.75, 1.35, cols, 11, 1.5, 0.05);
  }
  return g.build();
}

export function bush(seed: number) {
  const r = rng(seed), g = new Geo(r);
  g.jitter = 0.16;
  const cols = seed % 2 ? [0x6d7c42, 0x82904f, 0x5c6c3a, 0x969356] : [0x52703a, 0x64843f, 0x456033, 0x76914c];
  for (let i = 0; i < 3; i++) g.crown(r.range(-0.6, 0.6), r.range(0.2, 0.45), r.range(-0.6, 0.6), r.range(0.6, 0.95), r.range(0.5, 0.75), r.range(0.6, 0.95), cols, 9, 0.95, 0.012);
  return g.build();
}

export function grassTuft(seed: number) {
  const r = rng(seed), g = new Geo(r);
  g.jitter = 0.2;
  for (let i = 0; i < 16; i++) {
    const a = r.range(0, 6.28), d = r.range(0, 0.5), h = r.range(0.35, 0.8), x = Math.cos(a) * d, z = Math.sin(a) * d;
    g.tri([x - 0.035, 0, z], [x + 0.035, 0, z + 0.02], [x + r.range(-0.3, 0.3), h, z + r.range(-0.3, 0.3)], r.pick([0xa9a35c, 0x8f9a52, 0xc0b072]), 0, 0.07);
  }
  return g.build();
}

/** `detail` 4 zblízka, 1 do dálky – stejné semínko dává stejný tvar. */
export function rock(seed: number, detail = 4, crease = 30) {
  const g = new Geo(rng(seed));
  return g.boulder(detail, [0xd0a877, 0xc39a6c, 0xd6b78c][seed % 3]!).build(crease);
}

/** Starý olivovník na trávníku v přístavu. */
export function oliveTree(g: Geo, leaves: Geo, x: number, y: number, z: number) {
  const r = rng(77);
  leaves.at(x, y, z);
  g.at(x, y, z);
  g.rod([0, -0.3, 0], [0.4, 1.7, 0.1], 0.55, 0x6d5c4b, 7).rod([0.3, 1.4, 0], [-1.5, 3.2, 0.4], 0.3, 0x6d5c4b, 6).rod([0.4, 1.5, 0], [1.8, 3.4, -0.5], 0.3, 0x64533f, 6);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4, d = Math.sqrt(i / 11) * 2.5;
    leaves.crown(Math.cos(a) * d, 4.4 + r.range(-0.7, 0.9), Math.sin(a) * d, r.range(1.3, 1.8), r.range(1.1, 1.5), r.range(1.3, 1.8), [0x66774c, 0x7a8b5e, 0x566640], 16, 1.5, 0.03);
  }
}
