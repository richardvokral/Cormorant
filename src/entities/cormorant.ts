import * as THREE from 'three';
import { damp, lerp, rng, smoothstep } from '../sim/math';
import type { Bird } from '../sim/bird';
import { Geo } from '../render/geo';
import { worldMaterial } from '../render/materials';

const BLACK = 0x1f282c, SHEEN = 0x2a464c, BRONZE = 0x6b5a43, BRONZE2 = 0x4d4032, EDGE = 0x14191b, WHITE = 0xe9e4d6, YELLOW = 0xe6b13c, BILL = 0x8b8672;

/** Díl křídla podél +x; zadní hrana je +z. Každé pero je zvlášť, takže se křídlo umí skládat. */
function wingPart(len: number, c0: number, c1: number, feathers: number, hand: boolean) {
  const g = new Geo(rng(5));
  g.jitter = 0.1;
  // náběžná kost
  g.quad([0, 0.022, 0.03], [len, 0.012, 0.02], [len, 0, -0.035], [0, 0, -0.06], SHEEN);
  g.quad([0, -0.02, 0.04], [0, 0, -0.06], [len, 0, -0.035], [len, -0.012, 0.03], BLACK);
  for (let i = 0; i < feathers; i++) {
    const t = i / (feathers - 1), w = (len / feathers) * 0.78;
    const x = hand ? lerp(0.02, len, t) : lerp(w * 0.5, len - w * 0.3, t);
    const L = lerp(c0, c1, t);
    const fan = hand ? lerp(0.12, 1.32, t * t * 0.5 + t * 0.5) : 0.04; // ruční letky se rozevírají do prstů
    const dx = Math.sin(fan), dz = Math.cos(fan), y = 0.004 - i * 0.0016;
    const ln = hand ? L * lerp(1, 1.12, Math.sin(t * 2.6)) : L;
    const P = (along: number, side: number, yy: number): [number, number, number] =>
      [x + dx * along + dz * side, yy, 0.01 + dz * along - dx * side];
    const col = i % 2 ? BLACK : 0x2b3539;
    g.quad(P(0, w * 0.75, y), P(0, -w * 0.75, y), P(ln * 0.86, -w * (hand ? 0.55 : 0.85), y - 0.012), P(ln * 0.86, w * (hand ? 0.55 : 0.85), y - 0.012), col);
    g.tri(P(ln * 0.86, w * (hand ? 0.55 : 0.85), y - 0.012), P(ln * 0.86, -w * (hand ? 0.55 : 0.85), y - 0.012), P(ln, 0, y - 0.02), EDGE);
    // krovky s bronzovým leskem
    if (!hand || t < 0.75) {
      const cl = L * (hand ? 0.3 : 0.52);
      g.quad(P(0, w * 0.8, y + 0.016), P(0, -w * 0.8, y + 0.016), P(cl, -w * 0.62, y + 0.006), P(cl, w * 0.62, y + 0.006), i % 2 ? BRONZE : BRONZE2);
      g.tri(P(cl, w * 0.62, y + 0.006), P(cl, -w * 0.62, y + 0.006), P(cl * 1.14, 0, y + 0.004), EDGE);
    }
  }
  return g.build();
}

function bodyGeo() {
  const g = new Geo(rng(3));
  g.jitter = 0.08;
  g.loft([
    [0.34, 0.0, 0.012, 0.01, BLACK], [0.27, 0.0, 0.05, 0.035, BLACK], [0.14, -0.002, 0.092, 0.075, SHEEN],
    [0.0, -0.006, 0.118, 0.1, BRONZE2], [-0.14, -0.004, 0.11, 0.098, SHEEN], [-0.24, 0.006, 0.078, 0.078, BLACK], [-0.31, 0.016, 0.05, 0.053, BLACK],
  ], 16);
  // šupinatý hřbet
  for (let r = 0; r < 6; r++) for (let i = -2; i <= 2; i++) {
    const z = -0.17 + r * 0.062, x = (i + (r % 2) * 0.5) * 0.034, y = 0.1 - Math.abs(x) * 0.42 - Math.abs(z) * 0.09;
    g.tri([x - 0.02, y + 0.004, z], [x, y - 0.002, z + 0.064], [x + 0.02, y + 0.004, z], (r + i) % 2 ? BRONZE : BRONZE2);
  }
  // klínový ocas
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.115, L = 0.27 - Math.abs(i) * 0.016;
    const s = Math.sin(a), k = Math.cos(a), w = 0.017;
    g.quad([-w + s * 0.02, 0.006 - Math.abs(i) * 0.003, 0.24], [s * L - w, -0.004, 0.24 + k * L], [s * L + w, -0.004, 0.24 + k * L], [w + s * 0.02, 0.006 - Math.abs(i) * 0.003, 0.24], i % 2 ? BLACK : 0x22282b);
  }
  return g.build(50);
}

function neckGeo(r0: number, r1: number, len: number) {
  const g = new Geo(rng(9));
  g.jitter = 0.06;
  g.loft([[0.03, 0, r0 * 0.8, r0 * 0.8, BLACK], [0, 0, r0, r0, BLACK], [-len * 0.5, 0, (r0 + r1) / 2, (r0 + r1) / 2, SHEEN], [-len, 0, r1, r1, BLACK], [-len - 0.02, 0, r1 * 0.7, r1 * 0.7, BLACK]], 12);
  return g.build(70);
}

function headGeo() {
  const g = new Geo(rng(11));
  g.loft([[0.03, 0, 0.026, 0.026, BLACK], [0, 0.004, 0.037, 0.036, BLACK], [-0.045, 0.006, 0.036, 0.035, BLACK], [-0.08, 0.002, 0.023, 0.023, SHEEN], [-0.092, 0, 0.012, 0.013, YELLOW]], 14);
  // bílá tvář a žlutá kůže u zobáku
  for (const s of [-1, 1]) {
    g.blob(s * 0.022, -0.016, -0.036, 0.02, 0.017, 0.026, WHITE, 0);
    g.blob(s * 0.016, -0.012, -0.072, 0.014, 0.014, 0.022, YELLOW, 0);
    g.blob(s * 0.031, 0.014, -0.052, 0.0085, 0.0085, 0.0085, 0x27c2a2, 0);
    g.blob(s * 0.0365, 0.0145, -0.054, 0.0045, 0.0045, 0.0045, 0x050505, 0);
  }
  g.loft([[-0.08, 0.002, 0.014, 0.013, BILL], [-0.14, 0, 0.009, 0.008, BILL], [-0.176, -0.001, 0.007, 0.007, 0x5b584c], [-0.19, -0.012, 0.004, 0.006, 0x3b392f]], 6);
  return g.build(60);
}

function footGeo() {
  const g = new Geo();
  g.rod([0, 0, 0], [0, -0.1, 0.015], 0.011, 0x24262a);
  g.tri([0, -0.098, 0.03], [-0.045, -0.1, -0.07], [0, -0.1, -0.09], 0x2d3034).tri([0, -0.098, 0.03], [0, -0.1, -0.09], [0.045, -0.1, -0.07], 0x24262a);
  return g.build();
}

/** Složené křídlo přiložené k tělu – ukáže se, až když se rozložené zasune. */
function foldedWingGeo() {
  const g = new Geo(rng(13));
  g.jitter = 0.12;
  g.loft([[0.33, 0.0, 0.008, 0.01, BLACK], [0.2, 0.004, 0.022, 0.05, BLACK], [0.02, 0.006, 0.034, 0.078, BRONZE2], [-0.14, 0.006, 0.034, 0.074, BRONZE], [-0.24, 0, 0.014, 0.03, SHEEN]], 8);
  for (let r = 0; r < 5; r++) for (let i = 0; i < 4; i++) {
    const z = -0.17 + r * 0.075, y = 0.055 - i * 0.034 - (r % 2) * 0.012, x = 0.036 - Math.abs(y) * 0.12 - Math.abs(z) * 0.03;
    g.tri([x, y + 0.02, z], [x - 0.002, y - 0.004, z + 0.08], [x, y - 0.02, z], (r + i) % 2 ? BRONZE : BRONZE2);
  }
  return g.build(50);
}

interface Wing { folded: THREE.Object3D; shoulder: THREE.Group; elbow: THREE.Group; wrist: THREE.Group }

export class Cormorant {
  readonly root = new THREE.Group();
  readonly bill = new THREE.Group();
  private body = new THREE.Group();
  private neck1 = new THREE.Group();
  private neck2 = new THREE.Group();
  private head = new THREE.Group();
  private feet = new THREE.Group();
  private wings: Wing[] = [];
  private fold = 1;
  private dry = 0;
  private upright = 1;
  private look = 0;

  constructor() {
    const mat = worldMaterial({ gloss: true, params: { side: THREE.DoubleSide, roughness: 0.42, metalness: 0.12 } });
    const mesh = (g: THREE.BufferGeometry, parent: THREE.Object3D) => {
      const m = new THREE.Mesh(g, mat);
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      parent.add(m);
      return m;
    };
    this.root.rotation.order = 'YXZ';
    this.root.add(this.body, this.feet);
    mesh(bodyGeo(), this.body);
    mesh(neckGeo(0.05, 0.036, 0.15), this.neck1);
    mesh(neckGeo(0.036, 0.028, 0.14), this.neck2);
    mesh(headGeo(), this.head);
    this.body.add(this.neck1);
    this.neck1.position.set(0, 0.016, -0.3);
    this.neck1.add(this.neck2);
    this.neck2.position.z = -0.15;
    this.neck2.add(this.head);
    this.head.position.z = -0.14;
    this.head.add(this.bill);
    this.bill.position.set(0, -0.012, -0.17);

    const inner = wingPart(0.26, 0.29, 0.28, 7, false), outer = wingPart(0.27, 0.28, 0.25, 7, false), hand = wingPart(0.13, 0.26, 0.32, 8, true);
    const foldedG = foldedWingGeo();
    for (const s of [1, -1]) {
      const side = new THREE.Group();
      side.scale.x = s;
      const w: Wing = { folded: mesh(foldedG, side), shoulder: new THREE.Group(), elbow: new THREE.Group(), wrist: new THREE.Group() };
      w.shoulder.position.set(0.075, 0.045, -0.14);
      w.elbow.position.set(0.25, 0, 0);
      w.wrist.position.set(0.26, 0, 0);
      w.folded.position.set(0.088, 0.022, 0.02);
      for (const o of [w.shoulder, w.elbow, w.wrist]) o.rotation.order = 'YZX';
      mesh(inner, w.shoulder); mesh(outer, w.elbow); mesh(hand, w.wrist);
      w.shoulder.add(w.elbow); w.elbow.add(w.wrist);
      side.add(w.shoulder);
      this.body.add(side);
      this.wings.push(w);
      const f = mesh(footGeo(), this.feet);
      f.position.set(s * 0.045, 0, 0);
    }
    this.root.scale.setScalar(1.55);
  }

  update(dt: number, b: Bird) {
    const rest = b.resting, t = b.time;
    const tuck = b.mode === 'diving' ? 0.72 : b.mode === 'underwater' ? 0.86 : 0;
    this.fold = damp(this.fold, rest ? 1 : tuck, rest ? 3 : 7, dt);
    // Po chvíli sezení roztáhne křídla a suší je
    const drying = b.mode === 'perched' && b.modeTime > 1.6 && b.modeTime % 34 < 26 ? 1 : 0;
    this.dry = damp(this.dry, drying, 1.6, dt);
    this.upright = damp(this.upright, b.mode === 'perched' ? 1 : 0, 4, dt);
    const swim = b.mode === 'floating' ? 1 : 0;

    this.root.position.set(b.pos.x, b.pos.y, b.pos.z);
    this.root.rotation.set(b.pitch, b.yaw, -b.bank);
    this.body.rotation.x = this.upright * 1.02;
    this.body.position.y = this.upright * 0.36 + swim * 0.03;
    this.feet.position.set(0, lerp(-0.02, 0.1, this.upright), lerp(0.2, 0.02, this.upright));
    this.feet.rotation.x = (1 - this.upright) * 1.45;
    this.feet.visible = !swim;

    const amp = b.flap * 0.62, ph = b.flapPhase, fold = this.fold * (1 - this.dry * 0.94);
    const glide = 1 - b.flap;
    // Pták se při každém máchnutí nepatrně zhoupne
    if (!rest) this.body.position.y += -Math.sin(ph - 0.5) * amp * 0.05;
    this.wings.forEach((w, i) => {
      const side = i === 0 ? 1 : -1;
      const beat = Math.sin(ph), open = 1 - fold;
      const flutter = Math.sin(t * 9 + i) * 0.02 * glide + this.dry * Math.sin(t * 5.5 + i * 0.6) * 0.035;
      const away = smoothstep(0.86, 0.99, fold);
      w.shoulder.visible = away < 0.99;
      w.shoulder.scale.setScalar(Math.max(0.01, 1 - away));
      w.folded.visible = away > 0.01;
      w.folded.scale.setScalar(Math.max(0.01, away));
      w.shoulder.rotation.y = -fold * 0.95 + open * (-0.05 - Math.max(0, -b.pitch) * 0.35) + this.dry * 0.1;
      w.shoulder.rotation.z = open * (0.1 + 0.07 * glide + beat * amp + side * b.bank * 0.06) - fold * 0.1 + flutter;
      w.elbow.rotation.y = fold * 0.45 + open * 0.1 + this.dry * 0.12;
      w.elbow.rotation.z = open * (-0.05 + Math.sin(ph - 0.75) * amp * 0.5) + flutter;
      w.wrist.rotation.y = -fold * 1.1 - open * (0.14 + Math.max(0, -b.pitch) * 0.5) - this.dry * 0.3;
      w.wrist.rotation.z = open * (-0.06 + Math.sin(ph - 1.35) * amp * 0.72) + flutter * 1.6;
    });

    // Krk: v letu natažený, vsedě esíčko; hlava drží horizont
    const up = Math.max(this.upright, swim * 0.95);
    this.neck1.rotation.x = lerp(0.1, swim ? 1.0 : 0.5, up);
    this.neck2.rotation.x = lerp(0.02, swim ? 0.15 : -0.35, up);
    this.head.rotation.x = -(this.neck1.rotation.x + this.neck2.rotation.x + this.body.rotation.x) - b.pitch * 0.45 * (1 - up) + up * 0.08;
    const wander = Math.sin(t * 0.7) + Math.sin(t * 0.37 + 2);
    this.look = damp(this.look, rest ? Math.round(wander) * 0.55 : -b.bank * 0.4, 5, dt);
    this.head.rotation.y = this.look;
    this.root.visible = true;
  }
}

/** Statická sedící kolonie na skalách – jedna geometrie, mnoho instancí. */
export function perchedGeo(drying: boolean) {
  const g = new Geo(rng(drying ? 21 : 20));
  g.jitter = 0.1;
  g.at(0, 0.36, 0, 0, 1.05, 0).loft([
    [0.5, -0.01, 0.03, 0.01, BLACK], [0.3, 0, 0.045, 0.03, BLACK], [0.1, 0, 0.1, 0.085, BRONZE2], [-0.12, 0, 0.11, 0.095, BRONZE2], [-0.3, 0.01, 0.045, 0.045, BLACK],
  ], 7);
  g.at(0, 0.62, -0.17, 0, 1.45, 0).loft([[0.02, 0, 0.042, 0.042, BLACK], [-0.24, 0, 0.028, 0.028, BLACK]], 6);
  g.at(0, 0.88, -0.2).loft([[0.04, 0, 0.02, 0.02, BLACK], [0, 0, 0.036, 0.034, BLACK], [-0.06, 0, 0.028, 0.026, WHITE], [-0.085, 0, 0.012, 0.012, YELLOW], [-0.19, -0.005, 0.004, 0.005, BILL]], 6);
  if (drying) for (const s of [-1, 1]) {
    g.at(0, 0, 0).quad([s * 0.07, 0.62, -0.12], [s * 0.42, 0.7, -0.16], [s * 0.4, 0.4, -0.06], [s * 0.07, 0.32, -0.02], BRONZE2);
    g.quad([s * 0.42, 0.7, -0.16], [s * 0.74, 0.5, -0.12], [s * 0.6, 0.22, -0.02], [s * 0.4, 0.4, -0.06], BLACK);
  }
  g.at(0, 0, 0).box(-0.04, 0, 0, 0.02, 0.12, 0.02, BLACK).box(0.04, 0, 0, 0.02, 0.12, 0.02, BLACK);
  return g.build(50);
}

