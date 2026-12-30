/** Člověk, na kterého dopadla nadílka: lekne se, podívá se za ptákem, zahrozí pěstí a otře se. */
import * as THREE from 'three';
import { clamp, dampAngle, lerp, rng, smoothstep, wrapAngle } from '../sim/math';
import { Geo } from '../render/geo';
import { worldMaterial } from '../render/materials';
import type { Props, Shape, Victim } from './people';

/** Co při tom dělají nohy: kdo ležel na ručníku, posadí se; kdo klečel, vstane. */
export type Lower = 'stand' | 'sit' | 'lounge';
export const KID_HEAD = 1.32;
const LENGTH = 5.8;
const LOWER: Record<Lower, Shape> = {
  stand: { drop: 0, j: { legUR: [0.03, 0, 0.08], legUL: [-0.03, 0, -0.08] } },
  sit: { drop: 0.82, j: { hips: [0.08, 0, 0], legUR: [1.58, 0, 0.08], legLR: [-1.36, 0, 0], legUL: [1.38, 0, -0.1], legLL: [-0.85, 0, 0] } },
  lounge: { drop: 0.47, j: { hips: [0.45, 0, 0], legUR: [1.17, 0, 0.05], legUL: [1.62, 0, -0.05], legLL: [-0.85, 0, 0] } },
};
type A = [number, number, number];
/** Vážený součet úhlů. */
const mix = (...p: [number, A][]): A => p.reduce<A>((s, [w, a]) => [s[0] + w * a[0], s[1] + w * a[1], s[2] + w * a[2]], [0, 0, 0]);
/** 1 mezi `b` a `c`, s náběhem od `a` a doběhem do `d`. */
const span = (t: number, a: number, b: number, c: number, d: number) => smoothstep(a, b, t) * (1 - smoothstep(c, d, t));

export class Reaction {
  readonly group = new THREE.Group();
  active = false;
  time = 0;
  private rig: ReturnType<Props['actor']>;
  private skin: THREE.SkinnedMesh | null = null;
  private splat: THREE.Mesh;
  private who: Victim | null = null;
  private base!: Shape;
  private pos = new THREE.Vector3();
  private size = new THREE.Vector3();
  private yaw = 0;
  private turn = 0;
  private e = new THREE.Euler();
  private q = new THREE.Quaternion();
  private p = new THREE.Quaternion();

  constructor(private props: Props) {
    this.rig = props.actor();
    const mat = worldMaterial();
    for (const s of this.rig.skins.values()) {
      const g = new THREE.BufferGeometry(), src = s.geometry.attributes;
      for (const n of ['position', 'skinIndex', 'skinWeight']) g.setAttribute(n, src[n]!);
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(src.position!.count * 3), 3));
      g.setIndex(s.geometry.index);
      g.computeVertexNormals(); // v souboru z Blenderu nejsou
      s.geometry = g;
      s.material = mat;
      s.castShadow = s.receiveShadow = true;
      s.frustumCulled = s.visible = false;
    }
    // Kaňka na temeni, čůrek přes čelo a jedna na rameni
    const g = new Geo(rng(9)), white = 0xf7f6ee;
    g.blob(0, 0.262, -0.02, 0.105, 0.035, 0.12, white, 0.16, 2).blob(0.03, 0.235, -0.105, 0.035, 0.06, 0.022, white, 0.1, 1).blob(-0.05, 0.255, -0.08, 0.03, 0.028, 0.03, white, 0.1, 1).blob(0.02, 0.292, 0, 0.026, 0.014, 0.03, 0x77785c, 0.2, 1);
    this.splat = new THREE.Mesh(g.build(60), mat);
    this.rig.joints.get('head')!.bone.add(this.splat);
    this.group.add(this.rig.root);
    this.group.visible = false;
  }

  start(v: Victim, bird: { x: number; z: number }) {
    if (this.who) this.end();
    const { base, m } = v.freeze(true), q = new THREE.Quaternion();
    m.decompose(this.pos, q, this.size);
    this.yaw = new THREE.Euler().setFromQuaternion(q, 'YXZ').y;
    this.turn = 0;
    this.base = base;
    this.who = v;
    v.busy = true;
    const s = (this.skin = this.rig.skins.get(v.who)!), col = s.geometry.attributes.color as THREE.BufferAttribute;
    col.copyArray(this.props.paint(v.who, v.colors));
    col.needsUpdate = true;
    s.visible = true;
    this.rig.joints.get('head')!.bone.scale.setScalar(v.kid ? KID_HEAD : 1);
    this.time = 0;
    this.active = this.group.visible = true;
    this.update(0, { ...bird, y: 0 });
  }
  private end() {
    this.who!.freeze(false);
    this.who!.busy = false;
    this.who = null;
    this.skin!.visible = false;
    this.active = this.group.visible = false;
  }

  update(dt: number, bird: { x: number; y: number; z: number }) {
    const v = this.who;
    if (!v) return;
    const t = (this.time += dt);
    if (t > LENGTH) return this.end();

    // Natočí se za ptákem; sedící jen hlavou
    const back = 1 - smoothstep(LENGTH - 1.2, LENGTH - 0.2, t), dx = bird.x - this.pos.x, dz = bird.z - this.pos.z, face = Math.atan2(-dx, -dz);
    if (v.lower === 'stand') this.turn = dampAngle(this.turn, t < LENGTH - 1.2 && t > 0.5 ? wrapAngle(face - this.yaw) : 0, t < LENGTH - 1.2 ? 2.6 : 5, dt);
    const lower = LOWER[v.lower], lean = lower.j.hips?.[0] ?? 0;
    const aside = clamp(wrapAngle(face - this.yaw - this.turn), -1.1, 1.1), up = clamp(Math.atan2(bird.y - this.pos.y - 1.4, Math.hypot(dx, dz)), -0.1, 0.8) - lean * 0.6;

    const duck = span(t, 0, 0.12, 0.3, 0.75), mad = span(t, 0.6, 1.05, 3.3, 3.7), wipe = span(t, 3.3, 3.7, 4.6, 5), look = span(t, 0.45, 0.9, 3.3, 3.8), beat = Math.sin(t * (v.kid ? 11 : 16));
    const hold: A = [-0.35, 0, -0.8], bend: A = [0.5, 0, 1.65]; // ruka v bok
    const arms: Record<string, A> = v.kid ? {
      armUR: mix([duck, [2.2, 0, 0.5]], [mad, [2.75 + 0.2 * beat, 0, -0.45]], [wipe, [2.45, 0, 0.5]]), armLR: mix([duck, [1.5, 0, -0.6]], [mad, [0.25 - 0.2 * beat, 0, 0]], [wipe, [1.7, 0, -0.6 + 0.25 * beat]]),
      armUL: mix([duck, [2.2, 0, -0.5]], [mad, [2.75 - 0.2 * beat, 0, 0.45]]), armLL: mix([duck, [1.5, 0, 0.6]], [mad, [0.25 + 0.2 * beat, 0, 0]]),
    } : {
      armUR: mix([duck, [2.2, 0, 0.5]], [mad, [2.1 + 0.1 * beat, 0, -0.2]], [wipe, [2.45, 0, 0.5]]), armLR: mix([duck, [1.5, 0, -0.6]], [mad, [0.75 + 0.45 * beat, 0, 0]], [wipe, [1.7, 0, -0.6 + 0.25 * beat]]),
      armUL: mix([duck, [2.2, 0, -0.5]], [mad + wipe, hold]), armLL: mix([duck, [1.5, 0, 0.6]], [mad + wipe, bend]),
    };
    const pose: Record<string, A> = {
      ...(lower.j as Record<string, A>), ...arms,
      chest: [-0.32 * duck + 0.08 * mad, aside * 0.35 * look, 0], head: [-0.45 * duck + up * look - 0.2 * wipe, aside * 0.6 * look, 0.05 * beat * mad],
    };
    const w = smoothstep(0, 0.22, t) * back;
    for (const [id, j] of this.rig.joints) {
      const a = this.base.j[id], b = pose[id];
      if (a) this.q.setFromEuler(this.e.set(a[0], a[1], a[2], 'ZYX')); else this.q.identity();
      if (b) this.p.setFromEuler(this.e.set(b[0], b[1], b[2], 'ZYX')); else this.p.identity();
      j.set(this.q.slerp(this.p, w));
    }
    const hop = v.kid && v.lower === 'stand' ? Math.abs(Math.sin(t * 5.5)) * 0.2 * mad : 0.03 * Math.max(0, beat) * mad * (v.lower === 'stand' ? 1 : 0);
    this.rig.root.position.y = -lerp(this.base.drop, lower.drop, w) + hop;
    this.splat.scale.setScalar(smoothstep(0, 0.1, t) * (1 - smoothstep(3.9, 4.6, t)) + 1e-4);
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw + this.turn * (t < LENGTH - 0.2 ? 1 : 0);
    this.group.scale.copy(this.size);
  }
}
