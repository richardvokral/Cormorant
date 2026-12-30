import * as THREE from 'three';
import { AmbientAudio } from '../audio/ambient';
import { Boats } from '../entities/boats';
import type { Cormorant } from '../entities/cormorant';
import type { Props, Victim } from '../entities/people';
import { Fish, Gulls, fishGeo } from '../entities/wildlife';
import { Gestures } from '../input/gestures';
import { Atmosphere, TIMES, atmos } from '../render/atmosphere';
import { ChaseCamera } from '../render/chaseCamera';
import { worldMaterial } from '../render/materials';
import { Ocean } from '../render/ocean';
import { Particles } from '../render/particles';
import { Peek } from '../render/peek';
import { Quality } from '../render/quality';
import { createSky } from '../render/sky';
import { Splats } from '../render/splats';
import { buildTerrain } from '../render/terrainMesh';
import { Autopilot } from '../sim/autopilot';
import { Bird, type BirdEvent, type Steer } from '../sim/bird';
import { Droppings, type Landing } from '../sim/droppings';
import { clamp01, damp } from '../sim/math';
import { PLACES, placeAt } from '../sim/places';
import { terrainHeight } from '../sim/terrain';
import { Hud } from '../ui/hud';
import { Journal } from '../ui/journal';
import { phrase } from '../ui/phrases';
import { buildCoast } from '../world/coast';
import { WorldContext } from '../world/context';
import { START, buildMarina } from '../world/marina';
import { buildPueblo } from '../world/pueblo';

const STEP = 1 / 120;
const IDLE_AUTOPILOT = 25;

/** Hotové části světa, které `Game.create` postavil po etapách. */
interface Parts { ctx: WorldContext; renderer: THREE.WebGLRenderer; scene: THREE.Scene; atmosphere: Atmosphere; terrain: ReturnType<typeof buildTerrain>; beam: Game['beam']; boats: Boats }

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly bird: Bird;
  readonly camera: ChaseCamera;
  readonly atmosphere: Atmosphere;
  private ctx: WorldContext;
  private ocean: Ocean;
  private sky = createSky();
  private boats: Boats;
  private fish = new Fish();
  private gulls = new Gulls();
  private particles = new Particles();
  private beam: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private caught: THREE.Mesh;
  private audio = new AmbientAudio();
  private journal = new Journal();
  private gestures: Gestures;
  private hud: Hud;
  private quality: Quality;
  private autopilot = new Autopilot();
  private prey: { school: Fish['schools'][number]; done: boolean } | null = null;
  private terrainLod: (cam: THREE.Vector3) => void;
  private acc = 0;
  private time = 0;
  private idle = 0;
  private last = 0;
  private lastBeat = 0;
  private place = '';
  private caughtTime = 0;
  private droppings: Droppings;
  private splats = new Splats();
  private peek: Peek;
  private peekTime = 0;
  private teaseTime = 0;
  private marker = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));

  /** Postaví svět po etapách; `stage` mezi nimi nechá prohlížeč překreslit ukazatel načítání. */
  static async create(el: HTMLElement, model: Cormorant, props: Props, stage: (text: string) => Promise<void>) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }), scene = new THREE.Scene();
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const atmosphere = new Atmosphere(scene, renderer), ctx = new WorldContext(model, props);
    await stage('Vlny omílají pobřeží');
    const terrain = buildTerrain(scene);
    await stage('Lodě kotví v přístavu');
    const berths = buildMarina(ctx);
    await stage('Městečko otevírá okenice');
    buildPueblo(ctx);
    await stage('Rostou palmy a borovice');
    const { beam } = buildCoast(ctx);
    await stage('Lidé se scházejí na pláži');
    ctx.people.finish(ctx.parked);
    const game = new Game(el, model, { ctx, renderer, scene, atmosphere, terrain, beam, boats: new Boats(ctx.colliders, berths) });
    await stage('Vychází slunce');
    await game.warmUp();
    return game;
  }
  /** Přeloží shadery předem, aby první vteřiny letu necukaly. */
  private async warmUp() {
    this.tick(1 / 60);
    await Promise.race([this.renderer.compileAsync(this.scene, this.camera.cam), new Promise((ok) => setTimeout(ok, 8000))]);
    this.render();
  }

  private constructor(private el: HTMLElement, private model: Cormorant, parts: Parts) {
    this.ctx = parts.ctx;
    this.scene = parts.scene;
    const R = (this.renderer = parts.renderer);
    el.append(R.domElement);
    this.atmosphere = parts.atmosphere;
    this.atmosphere.sun.castShadow = true;
    const { heightTex, size, update } = parts.terrain;
    this.terrainLod = update;
    this.ocean = new Ocean(heightTex, size);
    this.beam = parts.beam;
    this.boats = parts.boats;
    this.droppings = new Droppings(this.ctx.colliders, (x, z, r) => this.ctx.people.target(x, z, r));
    this.peek = new Peek(this.ctx.colliders, this.ctx.people);
    this.scene.add(this.sky, this.ctx.group, this.ctx.people.group, this.ocean.mesh, this.boats.group, this.fish.mesh, this.gulls.group, this.particles.points, this.splats.group, this.model.root, this.marker);
    this.marker.renderOrder = 9;

    this.caught = new THREE.Mesh(fishGeo(), worldMaterial({ params: { side: THREE.DoubleSide } }));
    this.caught.scale.setScalar(0.17);
    this.caught.rotation.y = Math.PI / 2;
    this.caught.visible = false;
    this.model.bill.add(this.caught);

    this.bird = new Bird(this.ctx.colliders);
    this.bird.perchAt(START, START.yaw);
    this.bird.onEvent = (e) => this.onBird(e);
    this.camera = new ChaseCamera(this.ctx.colliders);

    this.gestures = new Gestures(R.domElement, {
      any: () => { this.idle = 0; this.autopilot.reset(); this.audio.start(); },
      tap: () => this.bird.tap(),
      doubleTap: () => this.act(),
      hold: () => this.bird.startLanding(),
      twoFingers: () => { if (this.droppings.release(this.bird)) this.audio.plop(); },
    });
    this.audio.muted = this.journal.data.muted;
    this.hud = new Hud(el, this.journal, {
      mute: () => { this.audio.start(); this.audio.setMuted(!this.audio.muted); this.journal.data.muted = this.audio.muted; this.journal.save(); return this.audio.muted; },
      time: () => this.atmosphere.next().name,
      photo: () => void this.photo(),
    });
    this.quality = new Quality(R, this.atmosphere.sun, () => this.resize());
    R.setPixelRatio(this.quality.scale);
    this.resize();
    addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => { this.audio.suspend(document.hidden); this.last = 0; });
    this.camera.snap(this.bird);
  }

  private resize() {
    const w = this.el.clientWidth || innerWidth, h = this.el.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.resize(w, h);
  }

  start() {
    this.renderer.setAnimationLoop((now: number) => {
      const raw = this.last ? (now - this.last) / 1000 : 1 / 60;
      this.last = now;
      if (!this.peek.target) this.quality.sample(raw); // pár vteřin dvojího kreslení nemá trvale ubrat na ostrosti
      this.tick(Math.min(raw, 0.1));
      this.render();
    });
  }

  /** Jeden snímek logiky; fyzika běží pevným krokem, takže let je stejný na 30 i 120 Hz. */
  tick(dt: number) {
    const b = this.bird;
    this.gestures.update();
    if (this.gestures.active) this.idle = 0; else this.idle += dt;
    let steer: Steer = this.gestures.steer;
    if (steer.x || steer.y) { this.idle = 0; this.autopilot.reset(); }
    // Tažení nahoru vsedě = vzlet
    if (b.resting && steer.y > 0.45) b.takeOff();
    const auto = this.idle > IDLE_AUTOPILOT && b.mode === 'flying';
    if (auto) steer = this.autopilot.steer(b);

    // Lodě před ptákem: kdo na nich sedí, veze se bez zpoždění
    this.time += dt;
    this.boats.update(this.time, this.camera.cam.position);
    this.acc += dt;
    while (this.acc >= STEP) {
      if (b.mode === 'underwater' && this.prey) b.lure = this.prey.done ? null : this.prey.school;
      b.update(STEP, steer);
      this.acc -= STEP;
    }
    atmos.uTime.value = this.time;
    b.time = this.time;

    this.hunt();
    this.effects(dt);
    this.gifts(dt);
    this.discover();
    this.model.update(dt, b);
    this.camera.update(dt, b, b.resting ? this.gestures.steer.x : 0);
    const cam = this.camera.cam;
    atmos.uUnder.value = cam.position.y < 0 ? 1 : 0;
    this.atmosphere.update(dt, this.model.root.position);
    this.ctx.cull(cam.position);
    this.ctx.people.update(this.time, cam.position, b.pos);
    this.terrainLod(cam.position);
    this.ocean.update(cam.position);
    this.ocean.uniforms.uBird.value.set(b.pos.x, Math.max(b.pos.y, 0), b.pos.z, b.pos.y > 0 ? 1 : 0);
    this.sky.position.copy(cam.position);
    this.markTarget(dt);
    this.fish.update(dt, this.time, b.pos);
    this.gulls.update(this.time);
    this.beam.rotation.y = this.time * 0.5;
    this.beam.material.uniforms.uA!.value = atmos.uNight.value;
    this.hud.stick(this.gestures, this.gestures.active && !b.resting);
    this.sound(dt);
  }

  /** Tichý kroužek na místě, kam by pták po dvojkliku dosedl. */
  private markTarget(dt: number) {
    const p = this.idle > IDLE_AUTOPILOT ? null : this.bird.aim(), m = this.marker, mat = m.material as THREE.MeshBasicMaterial;
    if (p) {
      m.position.set(p.x, p.y + 0.12, p.z);
      m.scale.setScalar(0.75 + Math.sin(this.time * 3.5) * 0.08 + m.position.distanceTo(this.camera.cam.position) * 0.012);
    }
    mat.opacity = damp(mat.opacity, p ? 0.8 : 0, p ? 5 : 9, dt);
    m.visible = mat.opacity > 0.02;
  }

  render() {
    this.renderer.render(this.scene, this.camera.cam);
    const at = this.hud.peekRect();
    if (at && this.peek.target) this.peek.render(this.renderer, this.scene, at, this.el.clientWidth || innerWidth, this.el.clientHeight || innerHeight);
  }

  /** Nadílka na hlavy lidí: pád, dopad a pohlednice s reakcí. */
  private gifts(dt: number) {
    const b = this.bird, { drops } = this.droppings;
    this.droppings.update(dt, (l) => this.landed(l));
    this.splats.update(dt, drops);
    // Pohled na oběť se otevře těsně před dopadem
    for (const d of drops) if (d.target?.kind === 'person' && d.target !== this.peek.target && this.droppings.left(d) < 0.7) this.look(d.target as Victim);
    if (this.peek.target && (this.peekTime -= dt) < 0) { this.peek.close(); this.hud.closePeek(); }

    // Jemné popíchnutí, když letí nízko nad lidmi a ještě to nezkusil
    const j = this.journal.data;
    if (j.gifts || j.psst >= 2 || b.mode !== 'flying' || b.pos.y > 28 || (this.teaseTime += dt) < 25) return;
    if (this.droppings.aim(b)?.kind !== 'person' || !this.hud.psst()) return;
    this.teaseTime = -60;
    j.psst++;
    this.journal.save();
  }
  private look(v: Victim) {
    this.peek.show(v, this.bird.yaw);
    this.peekTime = 6;
    this.hud.openPeek(!this.quality.weak);
  }
  private landed(l: Landing) {
    const { x, y, z } = l.at, P = this.particles;
    if (l.on === 'water') { P.splash(x, z, 8, 1.4); return; }
    for (let i = 0; i < 9; i++) P.emit(x, y + 0.05, z, (Math.random() - 0.5) * 2, 0.6 + Math.random() * 1.3, (Math.random() - 0.5) * 2, 0.4, 0.035 + Math.random() * 0.04);
    this.audio.splat();
    if (l.on === 'ground') this.splats.add(x, y, z);
    if (l.on !== 'target') return;
    if (l.target.kind === 'car') { this.splats.add(x, y, z, l.target); this.audio.honk(); return; }
    const v = l.target as Victim;
    this.ctx.people.react(v, this.bird.pos);
    if (this.peek.target !== v) this.look(v);
    this.peekTime = 5.2;
    this.hud.sayPeek(...phrase(v, this.journal.data.gifts === 0));
    this.audio.grumble(v.kid ? 380 : v.who === 'swimmer' || v.who === 'tourist' ? 135 : 230, v.kid);
    this.journal.gift();
  }

  private onBird(e: BirdEvent) {
    const { pos } = this.bird;
    if (e === 'takeoff') { this.hud.started(); this.audio.wing(1.6); }
    if (e === 'flap') this.audio.wing(1.4);
    if (e === 'splash-in') { this.particles.splash(pos.x, pos.z, 90, 6.5); this.audio.splash(true); }
    if (e === 'splash-out') { this.particles.splash(pos.x, pos.z, 70, 5); this.audio.splash(true); }
    if (e === 'land-water') { this.particles.splash(pos.x, pos.z, 26, 2.4); this.audio.splash(false); }
  }

  /** Dvojklik: přistání, nebo lov – rozhoduje pták podle výšky a toho, kam míří. */
  private act() {
    const b = this.bird, did = b.act();
    if (did === 'shallow') this.hud.hint(b.mode === 'landing' ? 'Na potápění je tu mělko, jen dosedne. Ryby loví dál od břehu, kde voda tmavne.' : 'Tady je mělko. Potopí se dál od břehu, kde voda tmavne.');
    if (did === 'high') this.hud.hint('Na střemhlavý lov je moc vysoko. Klesni a zkus to znovu.');
    if (did !== 'dive') return;
    const f = b.forward, k = 4 + b.pos.y * 0.7 + 9;
    this.prey = { school: this.fish.summon(b.pos.x + f.x * k, b.pos.z + f.z * k), done: false };
  }

  private hunt() {
    const b = this.bird, p = this.prey;
    if (!p || p.done || b.mode !== 'underwater') return;
    const s = p.school;
    if (Math.hypot(s.x - b.pos.x, s.y - b.pos.y, s.z - b.pos.z) > 2.6) return;
    p.done = true;
    s.scare = 1;
    const first = this.journal.catch(s.species.id);
    this.hud.toast(s.species.name, first ? 'Nový druh v deníku' : `Už ${this.journal.data.fish[s.species.id]}×`);
    this.audio.chime();
    this.caught.visible = true;
    this.caughtTime = 9;
  }

  private effects(dt: number) {
    const b = this.bird, P = this.particles, { pos } = b;
    if ((this.caughtTime -= dt) < 0) this.caught.visible = false;
    if (b.mode === 'underwater' && Math.random() < dt * 32) P.emit(pos.x + Math.random() * 0.4 - 0.2, pos.y + 0.1, pos.z + Math.random() * 0.4 - 0.2, 0, 0.6, 0, 1.3, 0.05 + Math.random() * 0.06, 0.8);
    // Konečky křídel brázdí hladinu
    if (b.mode === 'flying' && pos.y < 1.5 && terrainHeight(pos.x, pos.z) < -0.4 && Math.random() < dt * 45 * (1.6 - pos.y)) {
      const s = Math.random() < 0.5 ? -1 : 1, cx = Math.cos(b.yaw) * s * 0.9, cz = -Math.sin(b.yaw) * s * 0.9;
      P.emit(pos.x + cx, 0.06, pos.z + cz, cx * 0.7, 0.9 + Math.random() * 1.1, cz * 0.7, 0.5, 0.05 + Math.random() * 0.05);
    }
    const w = atmos.uSunColor.value.clone().multiplyScalar(0.5).add(atmos.uHorizon.value.clone().multiplyScalar(0.6));
    P.update(dt, this.renderer.domElement.height * 0.8, w);
    // Zvuk křídel při každém záběru
    const beat = Math.floor((b.flapPhase + 1.2) / (Math.PI * 2));
    if (beat !== this.lastBeat) { this.lastBeat = beat; if (b.airborne && b.flap > 0.25) this.audio.wing(b.flap * 0.7); }
  }

  private discover() {
    const { pos, resting } = this.bird, p = placeAt(pos.x, pos.z);
    if (this.time < 2 || (resting && !this.journal.data.places.length)) return;
    if (!p) { this.place = ''; return; }
    if (p.id === this.place) return;
    this.place = p.id;
    if (this.journal.visit(p.id)) { this.hud.toast(p.name, p.note); this.audio.chime(); }
  }

  private sound(dt: number) {
    const b = this.bird, { x, y, z } = b.pos, h = terrainHeight(x, z), near = (id: string) => { const p = PLACES.find((q) => q.id === id)!; return clamp01(1.25 - Math.hypot(x - p.x, z - p.z) / p.r); };
    this.audio.update(dt, {
      speed: b.speed, altitude: Math.max(0, y - Math.max(h, 0)), shore: clamp01(1 - Math.abs(h + 1) / 7), pines: Math.max(near('pinar'), near('isla') * 0.4, near('cala') * 0.5),
      marina: near('marina'), underwater: this.camera.cam.position.y < 0, resting: b.resting, night: atmos.uNight.value,
    });
  }

  private async photo() {
    this.renderer.render(this.scene, this.camera.cam); // buffer je platný jen hned po vykreslení
    const blob = await new Promise<Blob | null>((ok) => this.renderer.domElement.toBlob(ok, 'image/jpeg', 0.93));
    this.hud.flash();
    if (!blob) return;
    const file = new File([blob], 'cormorant.jpg', { type: 'image/jpeg' });
    try {
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  /** Jen pro ladění a snímky (viz scripts/shots.mjs). */
  debugSet(o: { x: number; y: number; z: number; yaw: number; time?: string; fly?: boolean }) {
    if (o.time) this.atmosphere.index = TIMES.findIndex((t) => t.id === o.time);
    this.peekTime = 0;
    this.bird.perchAt(o, o.yaw);
    if (o.fly !== false) this.bird.tap();
    this.camera.snap(this.bird);
    this.atmosphere.update(100, this.model.root.position);
  }
}
