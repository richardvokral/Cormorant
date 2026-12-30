import { clamp } from '../sim/math';
import type { Steer } from '../sim/bird';

export interface GestureEvents {
  tap(): void;
  doubleTap(): void;
  /** Držení bez pohybu tak dlouho, že chce hráč přistát. */
  hold(): void;
  /** Krátké klepnutí druhým prstem (i když první zatáčí), pravé tlačítko myši nebo P. */
  twoFingers(): void;
  any(): void;
}

const DEAD = 9, TAP_MS = 260, DOUBLE_MS = 330, BRAKE_MS = 380, LAND_MS = 900, SECOND_MS = 500; // druhý prst nic jiného neumí, může být línější

/** Plovoucí joystick: vznikne tam, kde se dotkneš. Funguje i myší a klávesnicí. */
export class Gestures {
  readonly steer: Steer = { x: 0, y: 0, brake: false };
  active = false;
  /** Pro HUD: střed a poloha prstu v pixelech. */
  origin = { x: 0, y: 0 };
  point = { x: 0, y: 0 };
  invertY = false;
  private id = -1;
  private second = { id: -1, t: 0 };
  private t0 = 0;
  private lastTap = -1e9;
  private moved = false;
  private landed = false;
  private keys = new Set<string>();

  constructor(el: HTMLElement, private ev: GestureEvents) {
    el.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return; // řeší mousedown, ten přijde i při drženém levém tlačítku
      if (this.id !== -1) {
        this.second = { id: e.pointerId, t: e.timeStamp };
        this.moved = true; // první prst už není klepnutí ani držení na místě
        return;
      }
      this.id = e.pointerId;
      try { el.setPointerCapture(e.pointerId); } catch { /* syntetické události */ }
      this.active = true;
      this.moved = this.landed = false;
      this.t0 = e.timeStamp; // čas dotyku, ne zpracování: trhnutí obrazu z klepnutí neudělá držení
      this.origin = { x: e.clientX, y: e.clientY };
      this.point = { x: e.clientX, y: e.clientY };
      this.ev.any();
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.id) return;
      this.point = { x: e.clientX, y: e.clientY };
      if (Math.hypot(this.point.x - this.origin.x, this.point.y - this.origin.y) > DEAD) this.moved = true;
    });
    const end = (e: PointerEvent, cancelled: boolean) => {
      if (e.pointerId === this.second.id) {
        this.second.id = -1;
        if (!cancelled && e.timeStamp - this.second.t < SECOND_MS) this.ev.twoFingers();
        return;
      }
      if (e.pointerId !== this.id) return;
      this.id = -1;
      this.active = false;
      const now = e.timeStamp;
      if (cancelled || this.moved || now - this.t0 > TAP_MS) return;
      if (now - this.lastTap < DOUBLE_MS) { this.lastTap = -1e9; this.ev.doubleTap(); }
      else { this.lastTap = now; this.ev.tap(); }
    };
    el.addEventListener('pointerup', (e) => end(e, false));
    el.addEventListener('pointercancel', (e) => end(e, true));
    el.addEventListener('mousedown', (e) => { if (e.button === 2) { this.ev.any(); this.ev.twoFingers(); } });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('blur', () => { this.keys.clear(); this.id = this.second.id = -1; this.active = false; });
    addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      this.keys.add(e.code);
      if (e.target instanceof HTMLButtonElement) return;
      this.ev.any();
      if (e.code === 'Space') { e.preventDefault(); this.ev.tap(); }
      if (e.code === 'KeyE') this.ev.doubleTap();
      if (e.code === 'KeyQ') this.ev.hold();
      if (e.code === 'KeyP') this.ev.twoFingers();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
  }

  update() {
    const k = (...c: string[]) => (c.some((x) => this.keys.has(x)) ? 1 : 0);
    let x = k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA'), y = k('ArrowUp', 'KeyW') - k('ArrowDown', 'KeyS');
    this.steer.brake = false;
    if (this.active) {
      // Plný výkyv = zhruba šířka palce, nezávisle na velikosti displeje
      const R = clamp(Math.min(innerWidth, innerHeight) * 0.24, 70, 130);
      const dx = this.point.x - this.origin.x, dy = this.point.y - this.origin.y;
      const f = (v: number) => Math.sign(v) * Math.max(0, Math.abs(v) - DEAD) / (R - DEAD);
      x = clamp(f(dx), -1, 1);
      y = clamp(-f(dy), -1, 1);
      // Střed se jemně vleče za prstem, takže návrat reaguje hned
      const d = Math.hypot(dx, dy);
      if (d > R * 1.15) { this.origin.x += dx * (1 - (R * 1.15) / d); this.origin.y += dy * (1 - (R * 1.15) / d); }
      if (!this.moved) {
        const held = performance.now() - this.t0;
        this.steer.brake = held > BRAKE_MS;
        if (held > LAND_MS && !this.landed) { this.landed = true; this.ev.hold(); }
      }
    }
    this.steer.x = x;
    this.steer.y = this.invertY ? -y : y;
  }
}
