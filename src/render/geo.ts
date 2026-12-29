import * as THREE from 'three';
import type { Rng } from '../sim/math';

type P = readonly [number, number, number];
const _c = new THREE.Color(), _v = new THREE.Vector3();

/** Skládá low-poly geometrii z primitiv do jednoho meshe (barva ve vrcholech = jeden draw call). */
export class Geo {
  private pos: number[] = [];
  private col: number[] = [];
  private sw: number[] = [];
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
    });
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
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('sway', new THREE.Float32BufferAttribute(this.sw, 1));
    g.computeVertexNormals(); // neindexované = ploché stínování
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
    im.castShadow = shadow;
    im.receiveShadow = true;
    parent.add(im);
    out.push(im);
  }
  return out;
}
