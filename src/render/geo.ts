import * as THREE from 'three';
import type { Rng } from '../sim/math';

type P = readonly [number, number, number];
const _c = new THREE.Color(), _v = new THREE.Vector3();

/** Skládá low-poly geometrii z primitiv do jednoho meshe (barva ve vrcholech = jeden draw call). */
export class Geo {
  private pos: number[] = [];
  private col: number[] = [];
  private sw: number[] = [];
  private uv: number[] = [];
  private rg: number[] = [];
  /** Oblast pro barvu podle instance (`palette` ve `worldMaterial`): 0–4 měnitelné, 5 = pevná barva z vrcholů. */
  region = 5;
  /** Vnucené normály (listové karty se stínují jako koule, ne jako papír). */
  private nor = new Map<number, THREE.Vector3>();
  private m = new THREE.Matrix4();
  /** Náhodné kolísání jasu plošek, ať to nepůsobí plasticky. */
  jitter = 0;
  constructor(private r?: Rng) {}

  at(x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0, s: number | P = 1) {
    const sc = typeof s === 'number' ? [s, s, s] : s;
    this.m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')), new THREE.Vector3(sc[0], sc[1], sc[2]));
    return this;
  }
  matrix(m: THREE.Matrix4) { this.m.copy(m); return this; }

  tri(a: P, b: P, c: P, color: number, sway = 0, swayC = sway) {
    _c.set(color);
    if (this.jitter && this.r) _c.multiplyScalar(1 + this.r.range(-this.jitter, this.jitter));
    [a, b, c].forEach((p, i) => {
      _v.set(p[0], p[1], p[2]).applyMatrix4(this.m);
      this.pos.push(_v.x, _v.y, _v.z);
      this.col.push(_c.r, _c.g, _c.b);
      this.sw.push(i === 2 ? swayC : sway);
      this.uv.push(0.03, 0.03);
      this.rg.push(this.region);
    });
    return this;
  }
  quad(a: P, b: P, c: P, d: P, color: number, s0 = 0, s1 = s0) {
    this.tri(a, b, c, color, s0, s1);
    // druhý trojúhelník: d je u stejné hrany jako c
    _c.set(color);
    if (this.jitter && this.r) _c.multiplyScalar(1 + this.r.range(-this.jitter, this.jitter));
    [a, c, d].forEach((p, i) => {
      _v.set(p[0], p[1], p[2]).applyMatrix4(this.m);
      this.pos.push(_v.x, _v.y, _v.z);
      this.col.push(_c.r, _c.g, _c.b);
      this.sw.push(i === 0 ? s0 : s1);
      this.uv.push(0.03, 0.03);
      this.rg.push(this.region);
    });
    return this;
  }
  /** Potáhne síť bodů po řádcích. `color(i, j)` = barva pole, null = díra. */
  skin(rows: readonly (readonly P[])[], color: number | ((i: number, j: number) => number | null)) {
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < rows[i]!.length; j++) {
      const c = typeof color === 'number' ? color : color(i, j), a = rows[i]!, b = rows[i + 1]!;
      if (c !== null) this.quad(a[j]!, a[j + 1]!, b[j + 1]!, b[j]!, c);
    }
    return this;
  }
  /** Kvádr se středem v (x,z) a spodkem v y. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, top = color) {
    const X0 = x - w / 2, X1 = x + w / 2, Z0 = z - d / 2, Z1 = z + d / 2, Y1 = y + h;
    this.quad([X0, y, Z1], [X1, y, Z1], [X1, Y1, Z1], [X0, Y1, Z1], color);
    this.quad([X1, y, Z0], [X0, y, Z0], [X0, Y1, Z0], [X1, Y1, Z0], color);
    this.quad([X1, y, Z1], [X1, y, Z0], [X1, Y1, Z0], [X1, Y1, Z1], color);
    this.quad([X0, y, Z0], [X0, y, Z1], [X0, Y1, Z1], [X0, Y1, Z0], color);
    this.quad([X0, Y1, Z1], [X1, Y1, Z1], [X1, Y1, Z0], [X0, Y1, Z0], top);
    return this;
  }
  /** Komolý kužel/válec podél y. */
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, color: number, n = 8, cap = color, color2 = color) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28319, b = ((i + 1) / n) * 6.28319;
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      const c = i % 2 ? color2 : color;
      const p0: P = [x + ca * r0, y, z + sa * r0], p1: P = [x + cb * r0, y, z + sb * r0];
      const q0: P = [x + ca * r1, y + h, z + sa * r1], q1: P = [x + cb * r1, y + h, z + sb * r1];
      if (r0 > 0.001) this.tri(p1, p0, q0, c);
      if (r1 > 0.001) { this.tri(p1, q0, q1, c); this.tri(q1, q0, [x, y + h, z], cap); }
    }
    return this;
  }
  /** Protáhne eliptické prstence podél -z. Prstenec: [z, y, rx, ry, barva]. */
  loft(rings: readonly (readonly [number, number, number, number, number])[], n = 8) {
    const p = (r: (typeof rings)[number], i: number): P => {
      const a = (i / n) * 6.28319;
      return [Math.sin(a) * r[2], r[1] + Math.cos(a) * r[3], r[0]];
    };
    for (let k = 1; k < rings.length; k++) {
      const a = rings[k - 1]!, b = rings[k]!;
      for (let i = 0; i < n; i++) this.quad(p(a, i), p(a, i + 1), p(b, i + 1), p(b, i), b[4]);
    }
    return this;
  }
  /** Nepravidelný kámen / koruna z ikosaedru. */
  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, color: number, rough = 0.2, detail = 1, sway = 0) {
    const g = new THREE.IcosahedronGeometry(1, detail), a = g.getAttribute('position');
    const seen = new Map<string, number>();
    const v = (i: number): P => {
      const k = `${a.getX(i).toFixed(3)},${a.getY(i).toFixed(3)},${a.getZ(i).toFixed(3)}`;
      let s = seen.get(k);
      if (s === undefined) seen.set(k, (s = 1 + (this.r ? this.r.range(-rough, rough) : 0)));
      return [x + a.getX(i) * rx * s, y + a.getY(i) * ry * s, z + a.getZ(i) * rz * s];
    };
    for (let i = 0; i < a.count; i += 3) this.tri(v(i), v(i + 1), v(i + 2), color, sway);
    g.dispose();
    return this;
  }
  /** Karta s trsem listů (textura `leafTexture`) natočená podle `out`, směru ven z koruny. */
  card(c: P, out: THREE.Vector3, size: number, spin: number, color: number, sway = 0) {
    const n = out.clone().normalize(), t = new THREE.Vector3(Math.cos(spin), Math.sin(spin), Math.sin(spin * 1.7)).cross(n).normalize(), b = n.clone().cross(t);
    const start = this.pos.length / 3, h = size / 2;
    const v = (a: number, d: number): P => [c[0] + t.x * a * h + b.x * d * h, c[1] + t.y * a * h + b.y * d * h, c[2] + t.z * a * h + b.z * d * h];
    this.quad(v(-1, -1), v(1, -1), v(1, 1), v(-1, 1), color, sway);
    this.uv.splice(start * 2, 12, 0.08, 0.08, 1, 0.08, 1, 1, 0.08, 0.08, 1, 1, 0.08, 1);
    for (let i = 0; i < 6; i++) this.nor.set(start + i, n);
    return this;
  }
  /** Koruna keře či stromu: tmavé jádro a kolem něj karty s listím. */
  crown(x: number, y: number, z: number, rx: number, ry: number, rz: number, colors: readonly number[], cards: number, size: number, sway: number) {
    const r = this.r!;
    this.blob(x, y, z, rx * 0.72, ry * 0.72, rz * 0.72, _c.set(colors[0]!).multiplyScalar(0.7).getHex(), 0.15, 0, sway);
    for (let i = 0; i < cards; i++) {
      const u = 1 - (2 * (i + 0.5)) / cards * 0.86, a = i * 2.39996 + r.range(-0.3, 0.3), q = Math.sqrt(1 - u * u);
      const o = new THREE.Vector3(Math.cos(a) * q, u, Math.sin(a) * q);
      // Ne přesně tečně ke kouli, ať je obrys roztřepený; normála pro světlo zůstává ven a trochu nahoru
      const c: P = [x + o.x * rx * 0.85, y + o.y * ry * 0.85, z + o.z * rz * 0.85], first = this.pos.length / 3;
      this.card(c, new THREE.Vector3(o.x + r.range(-0.7, 0.7), o.y + r.range(-0.7, 0.7), o.z + r.range(-0.7, 0.7)), size * r.range(0.8, 1.2), r.range(0, 6.28), r.pick(colors), sway);
      const n = new THREE.Vector3(o.x / rx, o.y / ry + 0.35 / ry, o.z / rz).normalize();
      for (let k = 0; k < 6; k++) this.nor.set(first + k, n);
    }
    return this;
  }
  /** Balvan: koule oříznutá náhodnými rovinami – ploché lomy, oblé hrany. */
  boulder(detail: number, color: number, seedPlanes = 11) {
    const r = this.r!, planes: { n: THREE.Vector3; d: number }[] = [];
    for (let i = 0; i < seedPlanes; i++) {
      const u = 1 - (2 * (i + 0.5)) / seedPlanes, a = i * 2.39996 + r.range(-0.5, 0.5), q = Math.sqrt(1 - u * u);
      planes.push({ n: new THREE.Vector3(Math.cos(a) * q, u, Math.sin(a) * q).normalize(), d: r.range(0.58, 0.86) });
    }
    const g = new THREE.IcosahedronGeometry(1, detail), a = g.getAttribute('position'), p = new THREE.Vector3();
    const v = (i: number): P => {
      p.fromBufferAttribute(a, i).normalize();
      let k = 1;
      for (const { n, d } of planes) { const c = p.dot(n); if (c > 0.05) k = Math.min(k, d / c); }
      return [p.x * k, p.y * k * 0.85, p.z * k];
    };
    for (let i = 0; i < a.count; i += 3) this.tri(v(i), v(i + 1), v(i + 2), color);
    g.dispose();
    return this;
  }
  /** Tyč mezi dvěma body (lana, zábradlí, ráhna). */
  rod(a: P, b: P, r: number, color: number, n = 4) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
    const save = this.m.clone();
    this.m.multiply(new THREE.Matrix4().compose(A, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)));
    this.cyl(0, 0, 0, r, r, len, color, n);
    this.m.copy(save);
    return this;
  }

  get empty() { return this.pos.length === 0; }
  /** `crease` = úhel ve stupních, do kterého se hrany vyhladí (0 = ploché plošky). */
  build(crease = 0) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('sway', new THREE.Float32BufferAttribute(this.sw, 1));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.rg.some((r) => r < 5)) g.setAttribute('region', new THREE.Float32BufferAttribute(this.rg, 1));
    g.computeVertexNormals(); // neindexované = ploché stínování
    const n = g.getAttribute('normal') as THREE.BufferAttribute;
    if (crease) {
      const flat = (n.array as Float32Array).slice(), cos = Math.cos((crease * Math.PI) / 180), at = new Map<string, number[]>();
      const key = (i: number) => `${Math.round(this.pos[i * 3]! * 2e3)},${Math.round(this.pos[i * 3 + 1]! * 2e3)},${Math.round(this.pos[i * 3 + 2]! * 2e3)}`;
      for (let i = 0; i < n.count; i++) { const k = key(i), l = at.get(k); if (l) l.push(i); else at.set(k, [i]); }
      for (const l of at.values()) for (const i of l) {
        let x = 0, y = 0, z = 0;
        const ax = flat[i * 3]!, ay = flat[i * 3 + 1]!, az = flat[i * 3 + 2]!;
        for (const j of l) {
          const bx = flat[j * 3]!, by = flat[j * 3 + 1]!, bz = flat[j * 3 + 2]!;
          if (ax * bx + ay * by + az * bz >= cos) { x += bx; y += by; z += bz; }
        }
        const L = Math.hypot(x, y, z) || 1;
        n.setXYZ(i, x / L, y / L, z / L);
      }
    }
    for (const [i, v] of this.nor) n.setXYZ(i, v.x, v.y, v.z);
    return g;
  }
}

export const mat4 = (x: number, y: number, z: number, yaw = 0, s: number | P = 1, pitch = 0, roll = 0) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')),
    typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(s[0], s[1], s[2]),
  );

/** Instance rozdělené do buněk, aby fungovalo ořezání mimo záběr. */
export function scatter(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, items: THREE.Matrix4[], cell = 260, shadow = true): THREE.InstancedMesh[] {
  const out: THREE.InstancedMesh[] = [];
  const cells = new Map<string, THREE.Matrix4[]>();
  for (const m of items) {
    const k = `${Math.floor(m.elements[12]! / cell)},${Math.floor(m.elements[14]! / cell)}`;
    const l = cells.get(k);
    if (l) l.push(m);
    else cells.set(k, [m]);
  }
  for (const list of cells.values()) {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((m, i) => im.setMatrixAt(i, m));
    im.computeBoundingSphere();
    im.userData.reach = cell * 0.5;
    im.castShadow = shadow;
    im.receiveShadow = true;
    parent.add(im);
    out.push(im);
  }
  return out;
}
