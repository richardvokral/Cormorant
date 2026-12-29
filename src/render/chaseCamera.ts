import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp } from '../sim/math';
import type { Bird } from '../sim/bird';
import type { Colliders } from '../sim/colliders';

/** Kamera za ptákem. Horizont se naklání jen málo, aby se nikomu neudělalo špatně. */
export class ChaseCamera {
  readonly cam = new THREE.PerspectiveCamera(60, 1, 0.35, 14000);
  private yaw = 0;
  private pitch = 0;
  private roll = 0;
  private rest = 1;
  private orbit = 0;
  private fov = 60;
  private pos = new THREE.Vector3();
  private look = new THREE.Vector3();
  private shift = new THREE.Vector3();

  constructor(private world: Colliders) {}

  resize(w: number, h: number) {
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }
  snap(b: Bird) {
    this.yaw = b.yaw; this.pitch = 0; this.orbit = 0;
    this.update(1, b, 0);
  }

  /** `drag` = vodorovné tažení prstem vsedě, kterým se rozhlíží kolem. */
  update(dt: number, b: Bird, drag: number) {
    const portrait = this.cam.aspect < 1, resting = b.resting;
    this.rest = damp(this.rest, resting ? 1 : 0, resting ? 1.1 : 1.8, dt);
    this.orbit = resting ? this.orbit + dt * (b.modeTime > 3 && !drag ? 0.045 : 0) - drag * dt * 1.6 : dampAngle(this.orbit, 0, 2.2, dt);
    this.yaw = dampAngle(this.yaw, b.yaw, b.mode === 'landing' ? 1.6 : 2.7, dt);
    this.pitch = damp(this.pitch, resting ? 0 : b.pitch * (b.mode === 'diving' ? 0.75 : 0.62), 2.6, dt);
    this.roll = damp(this.roll, resting ? 0 : b.bank * 0.2, 3, dt);

    const dist = lerp(portrait ? 5.9 : 4.9, portrait ? 4.8 : 4.1, this.rest) + clamp((b.speed - 13) * 0.07, 0, 1.2) * (1 - this.rest);
    const height = lerp(portrait ? 1.75 : 1.25, 0.85, this.rest);
    const yaw = this.yaw + this.orbit, cp = Math.cos(this.pitch), dx = -Math.sin(yaw) * cp, dy = Math.sin(this.pitch), dz = -Math.cos(yaw) * cp;
    const lift = this.rest * 0.6; // vsedě míří na vztyčené tělo
    this.pos.set(b.pos.x - dx * dist, b.pos.y - dy * dist + height + lift, b.pos.z - dz * dist);

    if (b.mode === 'underwater') this.pos.y = Math.min(this.pos.y, -0.55);
    else {
      const ground = Math.max(this.world.solid(this.pos.x, this.pos.z), 0) + 0.7;
      // Bez skoků, když kamera přejíždí hranu střechy
      const push = Math.max(0, ground - this.pos.y);
      this.shift.y = damp(this.shift.y, push, push > this.shift.y ? 12 : 3, dt);
      this.pos.y += this.shift.y;
      if (b.mode !== 'diving' || b.pos.y > 1.5) this.pos.y = Math.max(this.pos.y, 0.55);
    }
    const ahead = lerp(13, 1.2, this.rest);
    this.look.set(b.pos.x + dx * ahead, b.pos.y + dy * ahead + lerp(portrait ? 0.35 : 0.5, portrait ? 1.25 : 0.95, this.rest), b.pos.z + dz * ahead);
    this.cam.position.copy(this.pos);
    this.cam.up.set(0, 1, 0);
    this.cam.lookAt(this.look);
    this.cam.rotateZ(-this.roll);

    const fov = (portrait ? 66 : 52) + clamp((b.speed - 13) * 0.9, 0, 11) - this.rest * 6;
    this.fov = damp(this.fov, fov, 2.5, dt);
    if (Math.abs(this.cam.fov - this.fov) > 0.02) { this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); }
  }
}
