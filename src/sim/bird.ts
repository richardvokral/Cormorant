/**
 * Kormorán: letový model + stavy (sedí, letí, přistává, střemhlav, pod vodou).
 * Čistá logika bez Three.js, aby šla ladit a testovat samostatně.
 * Yaw odpovídá Three.js: dopředu = (-sin yaw, 0, -cos yaw), kladný yaw = doleva. Bank kladný = doprava.
 */
import { clamp, damp, dampAngle, lerp, smoothstep, wrapAngle, type V3 } from './math';
import type { Colliders, Perch } from './colliders';
import { terrainHeight } from './terrain';
import { waveHeight } from './waves';

/** Všechny konstanty pocitu z letu na jednom místě – tady se ladí. */
export const TUNING = {
  cruise: 13.5,
  minSpeed: 7.5,
  maxSpeed: 30,
  maxBank: 1.02,
  bankStiffness: 20,
  bankDamping: 7.6,
  turnBoost: 1.2,
  climbPitch: 0.6,
  divePitch: 0.78,
  pitchStiffness: 15,
  pitchDamping: 7,
  gravityEffect: 0.62,
  waterClearance: 0.75,
  landClearance: 2.4,
  ceiling: 280,
  worldRadius: 1080,
  burstSpeed: 7,
  burstLift: 3.2,
  minDiveDepth: 2.2,
  /** Dvojklik nad vodou: níž než tohle = dosednutí na hladinu, výš = lov. */
  diveHeight: 4.5,
  underwaterTime: 4.5,
};

export type Mode = 'perched' | 'floating' | 'flying' | 'landing' | 'diving' | 'underwater';
export type BirdEvent = 'flap' | 'splash-in' | 'splash-out' | 'land' | 'land-water' | 'takeoff';
export interface Steer { x: number; y: number; brake: boolean }

export class Bird {
  mode: Mode = 'perched';
  pos: V3 = { x: 0, y: 5, z: 0 };
  yaw = 0;
  pitch = 0;
  bank = 0;
  speed = 0;
  /** Síla mávání 0..1 a fáze křídel – čte je animace. */
  flap = 0;
  flapPhase = 0;
  burst = 0;
  modeTime = 0;
  time = 0;
  /** Volitelný cíl pod vodou (ryba), ke kterému pták jemně zatáčí. */
  lure: V3 | null = null;
  onEvent: (e: BirdEvent) => void = () => {};

  private bankVel = 0;
  private pitchVel = 0;
  private land?: { p0: V3; v0: V3; p1: V3; v1: V3; t: number; T: number; water: boolean; yaw1: number };
  /** Místo, na kterém pták sedí nebo na něj míří. Loď pod ním se může hýbat. */
  private seat: Perch | null = null;
  private seatHeading = 0;
  private tapHeight = 0;
  private airTime = 0;
  private tookOffFrom: Mode = 'perched';

  constructor(private world: Colliders) {}

  private set(mode: Mode) {
    this.mode = mode;
    this.modeTime = 0;
  }
  get forward(): V3 {
    const c = Math.cos(this.pitch);
    return { x: -Math.sin(this.yaw) * c, y: Math.sin(this.pitch), z: -Math.cos(this.yaw) * c };
  }
  get resting() {
    return this.mode === 'perched' || this.mode === 'floating';
  }
  get airborne() {
    return this.mode === 'flying' || this.mode === 'landing' || this.mode === 'diving';
  }

  perchAt(p: V3, yaw: number) {
    Object.assign(this.pos, p);
    this.yaw = yaw;
    this.seat = null;
    this.pitch = this.bank = this.speed = this.bankVel = this.pitchVel = 0;
    this.set('perched');
  }

  tap() {
    this.tapHeight = this.pos.y;
    if (this.resting) this.takeOff();
    else if (this.mode === 'flying' || this.mode === 'landing') {
      this.set('flying');
      this.burst = 1;
      this.onEvent('flap');
    }
  }

  takeOff() {
    this.tookOffFrom = this.mode;
    this.airTime = 0;
    this.seat = null;
    this.set('flying');
    this.pos.y += 0.3;
    this.speed = 8;
    this.pitch = 0.3;
    this.pitchVel = 0.6;
    this.burst = 1;
    this.onEvent('takeoff');
  }

  /**
   * Dvojklik: jedna akce podle situace. Míří-li pták na loď, kůl nebo skálu, dosedne tam. Nad vodou
   * rozhoduje výška (nízko = na hladinu, výš = lov), nad pevninou přistane na zem.
   * Vrací, co udělal, nebo proč se nepotopil, i když to hráč chtěl (`shallow`, `high`).
   */
  act(): 'dive' | 'land' | 'shallow' | 'high' | null {
    if (this.mode !== 'flying' && this.mode !== 'floating') return null;
    const block = this.diveBlock(), why = block === 'land' ? null : block;
    // První klepnutí dvojkliku ho právě zvedlo: z hladiny se potápí, z bidýlka prostě letí
    if (this.mode === 'floating' || this.airTime < 0.45) {
      if (this.mode !== 'floating' && this.tookOffFrom !== 'floating') return null;
      return this.dive() ? 'dive' : why;
    }
    this.burst = 0;
    const height = Math.min(this.pos.y, this.tapHeight), hunt = !this.aim() && height > TUNING.diveHeight;
    if (hunt && this.dive()) return 'dive';
    this.startLanding();
    return (hunt && why) || 'land';
  }

  /** Místo k přistání, na které pták právě míří. */
  aim(): Perch | null {
    if (this.mode !== 'flying') return null;
    const { pos } = this, fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    let best: Perch | null = null, score = 1e9;
    for (const p of this.world.perches) {
      const dx = p.x - pos.x, dz = p.z - pos.z, ahead = dx * fx + dz * fz;
      if (ahead < 7 || ahead > 58 || p.y > pos.y + 7 || pos.y - p.y > ahead * 1.1) continue;
      const side = Math.abs(dx * -fz + dz * fx);
      if (side > 1.8 + ahead * 0.13) continue;
      const s = ahead + side * 5 + Math.abs(p.y - pos.y) * 1.5;
      if (s < score) { score = s; best = p; }
    }
    return best;
  }

  /** Proč se tu nejde potopit: pevnina, mělčina, nebo moc velká výška. `null` = jde to. */
  diveBlock(): 'land' | 'shallow' | 'high' | null {
    const f = this.forward, reach = 4 + Math.min(this.pos.y, 60) * 0.7;
    const depth = (d: number) => -this.world.solid(this.pos.x + f.x * d, this.pos.z + f.z * d), here = depth(reach);
    if (here < 0.25) return 'land';
    if (here < TUNING.minDiveDepth || depth(reach + 8) < TUNING.minDiveDepth) return 'shallow';
    return this.pos.y > 60 ? 'high' : null;
  }
  /** Vrací false, když tu potopení nejde. */
  dive() {
    if ((this.mode !== 'flying' && this.mode !== 'floating') || this.diveBlock()) return false;
    if (this.mode === 'floating') this.speed = 6;
    this.burst = 0;
    this.set('diving');
    return true;
  }

  /** Volné, co nejrovnější místo před ptákem: zem, nebo hladina. Na střechu míří na hřeben. */
  private groundAhead(): { p: V3; perch?: Perch } {
    const { pos } = this, d0 = 20 + Math.min(Math.max(pos.y - Math.max(terrainHeight(pos.x, pos.z), 0), 0), 60) * 1.3;
    let best: V3 = { x: pos.x, y: 0, z: pos.z }, score = 1e9;
    for (const a of [0, 0.22, -0.22, 0.5, -0.5]) for (const k of [1, 1.35, 0.75]) {
      const yaw = this.yaw + a, d = d0 * k, x = pos.x - Math.sin(yaw) * d, z = pos.z - Math.cos(yaw) * d;
      const h = this.world.solid(x, z), t = terrainHeight(x, z);
      let s = Math.abs(a) * 9 + Math.abs(k - 1) * 6;
      if (h > -0.25) s += Math.hypot(terrainHeight(x + 1.5, z) - t, terrainHeight(x, z + 1.5) - t) * 12;
      if (h > t + 0.3) s += 60;
      this.world.eachPoleNear(x, z, (p) => { if (Math.hypot(p.x - x, p.z - z) < p.r + 1.2) s += 40; });
      if (s < score) { score = s; best = { x, y: h < -0.25 ? 0 : Math.max(h, 0.05), z }; }
    }
    if (score >= 60) {
      let near: Perch | undefined, nd = 40;
      for (const p of this.world.perches) { const d = Math.hypot(p.x - best.x, p.z - best.z); if (d < nd) { nd = d; near = p; } }
      if (near) return { p: near, perch: near };
    }
    return { p: best };
  }

  startLanding() {
    if (this.mode !== 'flying') return;
    const { pos } = this, aimed = this.aim();
    const { p, perch } = aimed ? { p: aimed, perch: aimed } : this.groundAhead();
    this.seat = perch ?? null;
    this.seatHeading = perch?.heading ?? 0;
    const p1: V3 = { x: p.x, y: p.y, z: p.z }, water = !perch && this.world.solid(p.x, p.z) < -0.25;
    const dx = p1.x - pos.x, dz = p1.z - pos.z, dist = Math.hypot(dx, dz) || 1;
    const T = clamp(Math.hypot(dist, p1.y - pos.y) / 9, 1.3, 9);
    const f = this.forward;
    this.land = {
      p0: { ...pos }, p1, t: 0, T, water, yaw1: perch?.yaw ?? Math.atan2(-dx, -dz),
      v0: { x: f.x * this.speed * T, y: f.y * this.speed * T, z: f.z * this.speed * T },
      v1: { x: (dx / dist) * 4 * T, y: (water ? -0.8 : -1.8) * T, z: (dz / dist) * 4 * T },
    };
    this.set('landing');
  }

  update(dt: number, steer: Steer) {
    this.time += dt;
    this.modeTime += dt;
    this.airTime += dt;
    this.burst = Math.max(0, this.burst - dt * 0.85);
    switch (this.mode) {
      case 'perched':
        this.rest(dt);
        if (this.seat) {
          const h = this.seat.heading ?? 0;
          this.yaw = wrapAngle(this.yaw + h - this.seatHeading);
          this.seatHeading = h;
          this.pos.x = this.seat.x; this.pos.y = this.seat.y; this.pos.z = this.seat.z;
        }
        break;
      case 'floating':
        this.rest(dt);
        this.pos.y = waveHeight(this.pos.x, this.pos.z, this.time, this.world.solid(this.pos.x, this.pos.z));
        break;
      case 'flying': this.fly(dt, steer); break;
      case 'landing': this.updateLanding(dt); break;
      case 'diving': this.updateDive(dt, steer); break;
      case 'underwater': this.swim(dt, steer); break;
    }
    this.flapPhase += dt * Math.PI * 2 * (1.9 + this.flap * 1.0 + this.burst * 1.3);
  }

  private rest(dt: number) {
    this.speed = 0;
    this.flap = damp(this.flap, 0, 6, dt);
    this.pitch = damp(this.pitch, 0, 6, dt);
    this.bank = damp(this.bank, 0, 6, dt);
  }

  private spring(dt: number, bankTarget: number, pitchTarget: number) {
    const T = TUNING;
    this.bankVel += ((bankTarget - this.bank) * T.bankStiffness - this.bankVel * T.bankDamping) * dt;
    this.bank += this.bankVel * dt;
    this.pitchVel += ((pitchTarget - this.pitch) * T.pitchStiffness - this.pitchVel * T.pitchDamping) * dt;
    this.pitch += this.pitchVel * dt;
  }

  private surface = (x: number, z: number) => {
    const h = this.world.solid(x, z);
    return h > 0.2 ? h + TUNING.landClearance * smoothstep(0.2, 3, h) + TUNING.waterClearance * (1 - smoothstep(0.2, 3, h))
      : TUNING.waterClearance;
  };

  private fly(dt: number, steer: Steer) {
    const T = TUNING, { pos } = this;
    const shape = (v: number) => Math.sign(v) * Math.pow(Math.abs(clamp(v, -1, 1)), 1.35);
    let bankT = shape(steer.x) * T.maxBank;
    let pitchT = steer.y > 0 ? shape(steer.y) * T.climbPitch : shape(steer.y) * T.divePitch;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const user = Math.min(1, Math.abs(steer.x) * 1.5);

    // Strop světa a měkký návrat od okraje mapy
    if (pos.y > T.ceiling - 40) pitchT = Math.min(pitchT, lerp(T.climbPitch, -0.1, smoothstep(T.ceiling - 40, T.ceiling, pos.y)));
    const r = Math.hypot(pos.x, pos.z), out = smoothstep(T.worldRadius - 130, T.worldRadius + 60, r);
    if (out > 0) {
      const home = wrapAngle(Math.atan2(pos.x, pos.z) - this.yaw);
      bankT = lerp(bankT, clamp(-home * 1.6, -0.9, 0.9), out);
    }

    // Terén před ptákem: nejdřív nadzvednout, u strmé stěny i uhnout
    let need = -2;
    for (const s of [0.35, 0.7, 1.15, 1.8, 2.7]) {
      const d = s * this.speed + 1;
      const a = Math.atan2(this.surface(pos.x + fx * d, pos.z + fz * d) - pos.y, d);
      if (a > 0 || s < 0.8) need = Math.max(need, a); // vzdálený terén pod námi klesání nebrzdí
    }
    if (need > pitchT) pitchT = Math.min(need * 1.15, 1.05);
    if (need > 0.45) {
      const probe = (a: number) => {
        const y = this.yaw + a;
        return this.surface(pos.x - Math.sin(y) * 32, pos.z - Math.cos(y) * 32);
      };
      const side = probe(-0.75) < probe(0.75) ? 1 : -1;
      bankT = clamp(bankT + side * smoothstep(0.45, 1, need) * 0.9, -T.maxBank, T.maxBank);
    }

    // Stěžně a kmeny: jemná korekce, hráč má přednost
    this.world.eachPoleNear(pos.x, pos.z, (p) => {
      if (pos.y > p.top + 0.5) return;
      const dx = p.x - pos.x, dz = p.z - pos.z;
      const ahead = dx * fx + dz * fz, side = dx * -fz + dz * fx; // kladné = sloup vpravo
      const lim = p.r + 1.3;
      if (ahead > 0 && ahead < 17 && Math.abs(side) < lim) {
        const k = (1 - Math.abs(side) / lim) * (1 - ahead / 17) * 1.5 * (1 - user * 0.6);
        bankT = clamp(bankT - (side >= 0 ? 1 : -1) * k, -T.maxBank, T.maxBank);
      }
      const d = Math.hypot(dx, dz), min = p.r + 0.55;
      if (d < min && d > 1e-4) { pos.x -= (dx / d) * (min - d); pos.z -= (dz / d) * (min - d); }
    });

    this.spring(dt, bankT, pitchT);
    this.yaw = wrapAngle(this.yaw - ((9.81 * Math.tan(clamp(this.bank, -1.15, 1.15))) / Math.max(this.speed, 9)) * T.turnBoost * dt);

    // Rychlost: gravitace + návrat k cestovní rychlosti
    const cruise = steer.brake ? T.minSpeed + 0.5 : T.cruise + this.burst * T.burstSpeed;
    this.speed += (-9.81 * T.gravityEffect * Math.sin(this.pitch) + (cruise - this.speed) * (steer.brake ? 1.1 : 0.55)) * dt;
    this.speed = clamp(this.speed, T.minSpeed, T.maxSpeed);

    const f = this.forward;
    pos.x += f.x * this.speed * dt;
    pos.y += (f.y * this.speed + this.burst * this.burst * T.burstLift) * dt;
    pos.z += f.z * this.speed * dt;
    // Pojistka: nikdy pod povrch, žádný náraz
    const floor = this.surface(pos.x, pos.z) - 0.35;
    if (pos.y < floor) {
      pos.y = damp(pos.y, floor, 14, dt);
      if (this.pitch < 0) this.pitch = damp(this.pitch, 0, 8, dt);
      pos.y = Math.max(pos.y, this.world.solid(pos.x, pos.z) + 0.25, 0.25);
    }

    // Vodorovně střídá mávání a plachtění, ve stoupání mává naplno, v klesání plachtí
    const cycle = Math.sin(this.time * 0.75) + Math.sin(this.time * 0.31 + 1);
    const level = cycle > -0.35 ? 0.55 : 0.08;
    const want = clamp(level + this.pitch * 2.2 + this.burst + (steer.brake ? 0.5 : 0) - Math.max(0, this.speed - 17) * 0.08, 0, 1);
    this.flap = damp(this.flap, want, 3.2, dt);
  }

  private updateLanding(dt: number) {
    const l = this.land!;
    if (this.seat) { l.p1.x = this.seat.x; l.p1.y = this.seat.y; l.p1.z = this.seat.z; }
    l.t = Math.min(1, l.t + dt / l.T);
    // Zpomalení ke konci dráhy
    const u = l.t, u2 = u * u, u3 = u2 * u;
    const h = [2 * u3 - 3 * u2 + 1, u3 - 2 * u2 + u, -2 * u3 + 3 * u2, u3 - u2];
    const at = (k: 'x' | 'y' | 'z') => h[0]! * l.p0[k] + h[1]! * l.v0[k] + h[2]! * l.p1[k] + h[3]! * l.v1[k];
    const nx = at('x'), nz = at('z');
    let ny = at('y');
    if (u < 0.85) ny = Math.max(ny, this.world.solid(nx, nz) + 0.5, 0.4);
    const vx = nx - this.pos.x, vz = nz - this.pos.z, hv = Math.hypot(vx, vz);
    this.speed = dt > 0 ? hv / dt : 0;
    if (hv > 1e-3 && u < 0.92) {
      const target = Math.atan2(-vx, -vz);
      this.bank = damp(this.bank, clamp(-wrapAngle(target - this.yaw) * 1.5, -0.6, 0.6), 5, dt);
      this.yaw = dampAngle(this.yaw, target, 6, dt);
    } else {
      this.bank = damp(this.bank, 0, 6, dt);
      this.yaw = dampAngle(this.yaw, l.yaw1, 6, dt);
    }
    this.pitch = damp(this.pitch, l.water ? 0.35 * smoothstep(0.5, 0.95, u) : lerp(-0.12, 0.75, smoothstep(0.55, 0.95, u)), 6, dt);
    this.flap = damp(this.flap, smoothstep(0.5, 0.75, u), 5, dt);
    this.pos.x = nx; this.pos.y = ny; this.pos.z = nz;
    if (l.t >= 1) {
      this.bankVel = this.pitchVel = 0;
      this.seatHeading = this.seat?.heading ?? 0;
      this.set(l.water ? 'floating' : 'perched');
      this.onEvent(l.water ? 'land-water' : 'land');
    }
  }

  private move(dt: number) {
    const f = this.forward;
    this.pos.x += f.x * this.speed * dt;
    this.pos.y += f.y * this.speed * dt;
    this.pos.z += f.z * this.speed * dt;
  }

  private updateDive(dt: number, steer: Steer) {
    this.spring(dt, steer.x * 0.5, this.pos.y > 1 ? -0.98 : -0.8);
    this.yaw = wrapAngle(this.yaw - this.bank * 0.7 * dt);
    this.speed = Math.min(24, this.speed + 11 * dt);
    this.flap = damp(this.flap, 0, 8, dt);
    this.move(dt);
    if (this.pos.y < -0.2) {
      this.onEvent('splash-in');
      this.set('underwater');
    } else if (this.world.solid(this.pos.x, this.pos.z) > -1 || this.modeTime > 7) this.set('flying'); // vynesl ho vítr nad pevninu
  }

  private swim(dt: number, steer: Steer) {
    const { pos } = this;
    const bed = this.world.solid(pos.x, pos.z);
    const f = this.forward;
    const bedAhead = this.world.solid(pos.x + f.x * 6, pos.z + f.z * 6);
    const rising = this.modeTime > TUNING.underwaterTime || bedAhead > -1.4 || (steer.y > 0.75 && this.modeTime > 1);
    let bankT = steer.x * 0.8, pitchT: number;
    if (rising) {
      this.modeTime = Math.max(this.modeTime, TUNING.underwaterTime + 0.01);
      pitchT = 0.95;
      this.speed = damp(this.speed, 12, 2.5, dt);
    } else {
      this.speed = damp(this.speed, 5.5, 2.2, dt);
      let depth = Math.max(-3.4, bed + 0.9);
      if (this.lure) {
        const a = wrapAngle(Math.atan2(-(this.lure.x - pos.x), -(this.lure.z - pos.z)) - this.yaw);
        bankT = clamp(bankT - a * 1.4, -1, 1);
        depth = Math.max(this.lure.y, bed + 0.6);
      }
      pitchT = clamp((depth - pos.y) * 0.4, -0.7, 0.6) + steer.y * 0.25;
    }
    this.spring(dt, bankT, pitchT);
    this.yaw = wrapAngle(this.yaw - this.bank * 2 * dt);
    this.flap = damp(this.flap, 0.25, 3, dt);
    this.move(dt);
    if (pos.y < bed + 0.4) pos.y = damp(pos.y, bed + 0.4, 12, dt);
    if (rising && pos.y > 0.1) {
      this.onEvent('splash-out');
      this.set('flying');
      this.speed = Math.max(this.speed, 11);
      this.burst = 0.9;
    } else if (!rising) pos.y = Math.min(pos.y, -0.4);
  }
}
