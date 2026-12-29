const hash = (x: number, y: number) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

/** Hodnotový šum v rozsahu -1..1. */
export function noise(x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

export function fbm(x: number, y: number, octaves = 4) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x, y) * amp;
    norm += amp;
    amp *= 0.5;
    const nx = x * 1.62 - y * 1.18 + 13.7;
    y = x * 1.18 + y * 1.62 + 7.3;
    x = nx;
  }
  return sum / norm;
}

/** Hřebenový šum 0..1 – ostré vrcholy hor. */
export function ridged(x: number, y: number, octaves = 4) {
  let sum = 0, amp = 0.55, norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise(x, y));
    sum += n * n * amp;
    norm += amp;
    amp *= 0.45;
    const nx = x * 1.62 - y * 1.18 + 3.1;
    y = x * 1.18 + y * 1.62 + 9.2;
    x = nx;
  }
  return sum / norm;
}
