import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import modelUrl from '../assets/cormorant.glb?url';
import type { Bird } from '../sim/bird';
import { damp, lerp, rng, smoothstep } from '../sim/math';
import { Geo } from '../render/geo';
import { worldMaterial } from '../render/materials';

const BLACK = 0x1f282c, BRONZE2 = 0x4d4032, WHITE = 0xe9e4d6, YELLOW = 0xe6b13c, BILL = 0x8b8672;
const ID = new THREE.Quaternion();

/**
 * Kost, kterou otáčíme v osách ptáka (x vpravo, y nahoru, -z dopředu) bez ohledu na to,
 * jak je natočená v Blenderu. Díky tomu se model dá předělat a kód animace zůstane.
 */
class Joint {
  private pre: THREE.Quaternion;
  private post: THREE.Quaternion;
  private rest: THREE.Vector3;
  /** Pózy z Blenderu převedené do os ptáka. */
  fold = ID;
  dry = ID;

  constructor(readonly bone: THREE.Object3D) {
    const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
    this.pre = parent.clone().invert();
    this.post = parent.clone().multiply(bone.quaternion);
    this.rest = bone.position.clone();
  }
  fromClip(q: THREE.Quaternion) {
    return this.pre.clone().invert().multiply(q).multiply(this.post.clone().invert());
  }
  set(d: THREE.Quaternion) {
    this.bone.quaternion.copy(this.pre).multiply(d).multiply(this.post);
  }
  move(v: THREE.Vector3) {
    this.bone.position.copy(v).applyQuaternion(this.pre).add(this.rest);
  }
}

interface Wing { side: number; hum: Joint; uln: Joint; hand: Joint; feathers: Joint[]; primaries: Joint[] }

/** Vše, co určuje postoj v jednom okamžiku. */
interface Stance {
  fold: number; dry: number; upright: number; legs: number; swim: number;
  amp: number; phase: number; pitch: number; bank: number; look: number; flare: number; t: number;
}

export class Cormorant {
  readonly root = new THREE.Group();
  /** Bod ve špičce zobáku, kam se věší ulovená ryba. */
  readonly bill = new THREE.Group();
  readonly material: THREE.Material;
  private skin: THREE.SkinnedMesh;
  private j: Record<'body' | 'neckA' | 'neckB' | 'neckC' | 'head' | 'tail' | 'legR' | 'legL' | 'footR' | 'footL', Joint>;
  private wings: Wing[];
  private fold = 1;
  private dry = 0;
  private upright = 1;
  private legs = 1;
  private look = 0;
  private flare = 0;
  private e = new THREE.Euler();
  private q = new THREE.Quaternion();
  private p = new THREE.Quaternion();
  private v = new THREE.Vector3();

  static async load() {
    const gltf = await new GLTFLoader().loadAsync(modelUrl);
    return new Cormorant(gltf.scene, gltf.animations);
  }

  private constructor(scene: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.root.rotation.order = 'YXZ';
    this.root.add(scene);
    this.root.updateMatrixWorld(true);
    let skin: THREE.SkinnedMesh | undefined;
    scene.traverse((o) => { if (o instanceof THREE.SkinnedMesh) skin = o; });
    if (!skin) throw new Error('V modelu kormorána chybí síť s kostrou');
    this.skin = skin;
    const src = skin.material as THREE.MeshStandardMaterial;
    this.material = worldMaterial({
      gloss: true,
      params: { map: src.map, normalMap: src.normalMap, normalScale: new THREE.Vector2(0.8, 0.8), roughnessMap: src.roughnessMap, roughness: 1, metalness: 0, side: THREE.DoubleSide, vertexColors: false },
    });
    if (src.map) src.map.anisotropy = 8;
    skin.material = this.material;
    skin.castShadow = skin.receiveShadow = true;
    skin.frustumCulled = false;

    const joint = (n: string) => {
      const b = scene.getObjectByName(n);
      if (!b) throw new Error(`V modelu kormorána chybí kost ${n}`);
      const j = new Joint(b);
      for (const pose of ['fold', 'dry'] as const) {
        const tr = clips.find((c) => c.name === pose)?.tracks.find((k) => k.name === `${n}.quaternion`);
        if (tr) j[pose] = j.fromClip(new THREE.Quaternion().fromArray(tr.values));
      }
      return j;
    };
    this.j = Object.fromEntries(['body', 'neckA', 'neckB', 'neckC', 'head', 'tail', 'legR', 'legL', 'footR', 'footL'].map((n) => [n, joint(n)])) as Cormorant['j'];
    this.wings = [1, -1].map((side) => {
      const S = side > 0 ? 'R' : 'L', set = (c: string) => {
        const out: Joint[] = [];
        for (let i = 0; scene.getObjectByName(`${c}${i}${S}`); i++) out.push(joint(`${c}${i}${S}`));
        return out;
      };
      return { side, hum: joint('hum' + S), uln: joint('uln' + S), hand: joint('hand' + S), feathers: [...set('T'), ...set('S')], primaries: set('P') };
    });
    const head = this.j.head.bone;
    this.bill.position.copy(head.worldToLocal(new THREE.Vector3(0, -0.006, -0.79)));
    this.bill.quaternion.copy(head.getWorldQuaternion(new THREE.Quaternion()).invert());
    head.add(this.bill);
    this.root.scale.setScalar(1.55);
  }

  update(dt: number, b: Bird) {
    const rest = b.resting, t = b.time;
    const tuck = b.mode === 'diving' ? 0.62 : b.mode === 'underwater' ? 0.8 : 0;
    this.fold = damp(this.fold, rest ? 1 : tuck, rest ? 3 : 7, dt);
    // Po chvíli sezení roztáhne křídla a suší je
    const drying = b.mode === 'perched' && b.modeTime > 1.6 && b.modeTime % 34 < 26 ? 1 : 0;
    this.dry = damp(this.dry, drying, 1.6, dt);
    this.upright = damp(this.upright, b.mode === 'perched' ? 1 : 0, 4, dt);
    const flare = b.mode === 'landing' ? smoothstep(0.15, 0.6, b.pitch) : 0;
    this.flare = damp(this.flare, flare, 6, dt);
    this.legs = damp(this.legs, b.mode === 'perched' ? 1 : flare * 0.8, 6, dt);
    const wander = Math.sin(t * 0.7) + Math.sin(t * 0.37 + 2);
    this.look = damp(this.look, rest ? Math.round(wander) * 0.55 : -b.bank * 0.4, 5, dt);

    this.root.position.set(b.pos.x, b.pos.y, b.pos.z);
    this.root.rotation.set(b.pitch, b.yaw, -b.bank);
    this.pose({
      fold: this.fold * (1 - this.dry), dry: this.dry, upright: this.upright, legs: this.legs, swim: b.mode === 'floating' ? 1 : 0,
      amp: b.flap * 0.62, phase: b.flapPhase, pitch: b.pitch, bank: b.bank, look: this.look, flare: this.flare, t,
    });
  }

  private turn(j: Joint, x: number, y = 0, z = 0, order: THREE.EulerOrder = 'XYZ') {
    j.set(this.q.setFromEuler(this.e.set(x, y, z, order)));
  }
  /** Póza z Blenderu (rozložené → složené → sušení) a přes ni pohyb z letu. */
  private blend(j: Joint, s: Stance, y = 0, z = 0) {
    this.p.copy(ID).slerp(j.fold, s.fold).slerp(j.dry, s.dry);
    j.set(this.q.setFromEuler(this.e.set(0, y, z, 'ZYX')).multiply(this.p));
  }

  private pose(s: Stance) {
    const { j } = this, up = s.upright, open = 1 - Math.min(1, s.fold + s.dry), beat = Math.sin(s.phase), glide = 1 - s.amp / 0.62;
    // Tělo se při každém máchnutí nepatrně zhoupne
    this.v.set(0, up * 0.36 + s.swim * 0.03 - Math.sin(s.phase - 0.5) * s.amp * 0.05 * open, 0);
    j.body.move(this.v);
    const bx = up * 1.01;
    this.turn(j.body, bx);

    // Krk: v letu natažený, vsedě a na vodě esíčko; hlava drží horizont
    const k = Math.max(up, s.swim), a = lerp(0.07, lerp(0.49, 1.0, s.swim), k), b = lerp(0.03, lerp(0.04, 0.42, s.swim), k), c = lerp(-0.05, lerp(-0.6, -0.55, s.swim), k);
    this.turn(j.neckA, a);
    this.turn(j.neckB, b, s.look * 0.15);
    this.turn(j.neckC, c, s.look * 0.25);
    this.turn(j.head, -(bx + a + b + c) - s.pitch * 0.45 * (1 - k) + k * 0.06, s.look * 0.7);
    this.turn(j.tail, -s.flare * 0.5 - up * 0.12, 0, -s.bank * 0.35);

    const dive = Math.max(0, -s.pitch);
    for (const w of this.wings) {
      const m = w.side, ph = s.phase, flutter = Math.sin(s.t * 9 + m) * 0.015 * glide * open + s.dry * Math.sin(s.t * 5.5 + m * 0.6) * 0.035;
      this.blend(w.hum, s, m * open * (-0.03 - dive * 0.35), m * (open * (0.1 + 0.05 * glide + beat * s.amp + m * s.bank * 0.06) + flutter));
      this.blend(w.uln, s, m * open * 0.04, m * (open * (-0.05 + Math.sin(ph - 0.75) * s.amp * 0.5) + flutter));
      this.blend(w.hand, s, m * open * (-0.05 - dive * 0.5), m * (open * (-0.05 + Math.sin(ph - 1.35) * s.amp * 0.62) + flutter * 1.6));
      for (const f of w.feathers) this.blend(f, s);
      // Ruční letky se při záběru dolů prohnou nahoru, krajní nejvíc
      const flex = open * (0.05 * glide - Math.cos(ph - 0.9) * s.amp * 0.34);
      w.primaries.forEach((f, i) => { const n = i / (w.primaries.length - 1); this.blend(f, s, 0, m * flex * n * n); });
    }

    // Nohy: vsedě pod tělem, v letu natažené dozadu pod ocas, na vodě pádlují
    this.v.set(0, lerp(-0.172, -0.2, s.swim) * (1 - up), 0.1 * (1 - up));
    for (const [leg, foot, m] of [[j.legR, j.footR, 1], [j.legL, j.footL, -1]] as const) {
      const paddle = s.swim * Math.sin(s.t * 3.2 + m * 1.57) * 0.45;
      leg.move(this.v);
      this.turn(leg, lerp(lerp(-1.5, -0.5, s.swim), s.flare * 0.5, s.legs) + paddle);
      this.turn(foot, lerp(lerp(-1.6, -0.2, s.swim), 0, s.legs));
    }
  }

  /** Zmrazí sedící pózu do obyčejné geometrie pro kolonii na skalách. */
  bake(drying: boolean) {
    const { root, skin } = this, at = root.matrix.clone();
    root.matrixAutoUpdate = false;
    root.matrix.identity();
    this.pose({ fold: drying ? 0 : 1, dry: drying ? 1 : 0, upright: 1, legs: 1, swim: 0, amp: 0, phase: 0, pitch: 0, bank: 0, look: 0.4, flare: 0, t: 0 });
    root.updateMatrixWorld(true);
    skin.skeleton.update();
    const src = skin.geometry, g = new THREE.BufferGeometry(), n = src.attributes.position!.count, pos = new Float32Array(n * 3), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) skin.getVertexPosition(i, v).applyMatrix4(skin.matrixWorld).toArray(pos, i * 3);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', src.attributes.uv!);
    g.setIndex(src.index);
    g.computeVertexNormals();
    root.matrix.copy(at);
    root.matrixAutoUpdate = true;
    return g;
  }
}

/** Zjednodušená silueta pro kolonii v dálce; zblízka se kreslí model z Blenderu (`bake`). */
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

