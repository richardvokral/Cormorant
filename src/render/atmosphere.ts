/**
 * Sdílená atmosféra: stejná barva oblohy se použije pro oblohu, odraz v moři i opar.
 * Díky tomu všechno barevně sedí v každé denní době.
 */
import * as THREE from 'three';
import { damp } from '../sim/math';

export interface TimeOfDay {
  id: string; name: string;
  elevation: number; azimuth: number; // stupně; azimut 0 = sever, 90 = východ
  zenith: number; horizon: number; glow: number; sun: number; sunI: number;
  sky: number; ground: number; hemiI: number; night: number; cloud: number; exposure: number;
}

export const TIMES: readonly TimeOfDay[] = [
  { id: 'zlata', name: 'Zlatá hodinka', elevation: 15, azimuth: 236, zenith: 0x1a5fc0, horizon: 0x9fcbe8, glow: 0xffb866, sun: 0xffc47e, sunI: 4.2, sky: 0xa3c6ee, ground: 0xc09560, hemiI: 1.75, night: 0.05, cloud: 0xfff1df, exposure: 1.0 },
  { id: 'soumrak', name: 'Soumrak', elevation: 3.2, azimuth: 248, zenith: 0x23407f, horizon: 0xf2ad86, glow: 0xff7f3c, sun: 0xff8d55, sunI: 2.7, sky: 0x9a9ad0, ground: 0x8a6468, hemiI: 1.35, night: 1, cloud: 0xffb39a, exposure: 1.05 },
  { id: 'rano', name: 'Ráno', elevation: 20, azimuth: 122, zenith: 0x2a78d2, horizon: 0xbfdcec, glow: 0xffe0b0, sun: 0xffe2bd, sunI: 3.8, sky: 0xa6c8ea, ground: 0xb09a78, hemiI: 1.5, night: 0, cloud: 0xffffff, exposure: 1.0 },
  { id: 'poledne', name: 'Poledne', elevation: 52, azimuth: 190, zenith: 0x1158c4, horizon: 0x93c6ec, glow: 0xfff0d0, sun: 0xfff3df, sunI: 4.6, sky: 0x9cc6f2, ground: 0xc0a478, hemiI: 1.6, night: 0, cloud: 0xffffff, exposure: 0.95 },
];

const c = (hex: number) => new THREE.Color(hex);

export const atmos = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uZenith: { value: c(TIMES[0]!.zenith) },
  uHorizon: { value: c(TIMES[0]!.horizon) },
  uGlow: { value: c(TIMES[0]!.glow) },
  uSunColor: { value: c(TIMES[0]!.sun) },
  uCloud: { value: c(TIMES[0]!.cloud) },
  uNight: { value: 0 },
  uUnder: { value: 0 },
};

export const ATMOS_GLSL = /* glsl */ `
uniform float uTime; uniform vec3 uSunDir; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGlow;
uniform vec3 uSunColor; uniform vec3 uCloud; uniform float uNight; uniform float uUnder;
vec3 skyBase(vec3 d){
  float h = max(d.y, 0.0);
  vec3 col = mix(uHorizon, uZenith, 1.0 - exp(-h * 3.6));
  col = mix(col, uZenith * 0.72, smoothstep(0.35, 1.0, h));
  float s = max(dot(d, uSunDir), 0.0);
  float low = exp(-h * 3.0);
  col += uGlow * (pow(s, 5.0) * 0.30 * low + pow(s, 28.0) * 0.38 + pow(s, 300.0) * 0.7);
  return col;
}
vec3 applyAtmos(vec3 col, vec3 rel){
  float dist = length(rel); vec3 dir = rel / max(dist, 1e-3);
  if (uUnder > 0.5) {
    vec3 w = mix(vec3(0.0, 0.10, 0.17), vec3(0.03, 0.36, 0.42), smoothstep(-0.7, 0.6, dir.y));
    return mix(col * vec3(0.55, 0.9, 0.95), w, 1.0 - exp(-dist * 0.045));
  }
  float f = 1.0 - exp(-pow(dist * 0.00034, 1.25));
  return mix(col, skyBase(normalize(vec3(dir.x, max(dir.y, 0.015), dir.z))), f * 0.97);
}`;

export class Atmosphere {
  readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  exposure = 1;
  index = 0;
  private el: number;
  private az: number;

  constructor(scene: THREE.Scene, private renderer: THREE.WebGLRenderer) {
    const t = TIMES[0]!;
    this.el = t.elevation;
    this.az = t.azimuth;
    scene.add(this.sun, this.sun.target, this.hemi);
    const s = this.sun.shadow;
    s.mapSize.set(2048, 2048);
    Object.assign(s.camera, { near: 1, far: 700, left: -95, right: 95, top: 95, bottom: -95 });
    s.bias = -0.0006;
    s.normalBias = 0.12;
    this.update(100, new THREE.Vector3());
  }

  get current() { return TIMES[this.index]!; }
  next() { this.index = (this.index + 1) % TIMES.length; return this.current; }

  update(dt: number, focus: THREE.Vector3) {
    const t = this.current, r = 1.1, k = 1 - Math.exp(-r * dt), u = atmos;
    this.el = damp(this.el, t.elevation, r, dt);
    this.az = damp(this.az, t.azimuth, r, dt);
    const el = (this.el * Math.PI) / 180, az = (this.az * Math.PI) / 180;
    u.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    u.uZenith.value.lerp(c(t.zenith), k);
    u.uHorizon.value.lerp(c(t.horizon), k);
    u.uGlow.value.lerp(c(t.glow), k);
    u.uSunColor.value.lerp(c(t.sun), k);
    u.uCloud.value.lerp(c(t.cloud), k);
    u.uNight.value = damp(u.uNight.value, t.night, r, dt);
    this.sun.color.copy(u.uSunColor.value);
    this.sun.intensity = damp(this.sun.intensity, t.sunI, r, dt);
    this.hemi.color.lerp(c(t.sky), k);
    this.hemi.groundColor.lerp(c(t.ground), k);
    this.hemi.intensity = damp(this.hemi.intensity, t.hemiI, r, dt);
    this.exposure = damp(this.exposure, t.exposure, r, dt);
    this.renderer.toneMappingExposure = this.exposure;

    // Stín sleduje ptáka po krocích texelů, aby hrany neplavaly
    const step = 190 / this.sun.shadow.mapSize.x * 8;
    const tx = Math.round(focus.x / step) * step, ty = Math.round(focus.y / step) * step, tz = Math.round(focus.z / step) * step;
    this.sun.target.position.set(tx, ty, tz);
    this.sun.position.set(tx, ty, tz).addScaledVector(u.uSunDir.value, 350);
  }
}
