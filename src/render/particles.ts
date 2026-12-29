import * as THREE from 'three';

const MAX = 420;

/** Kapky, bubliny a tříšť v jediném Points objektu. */
export class Particles {
  readonly points: THREE.Points;
  private p = new Float32Array(MAX * 3);
  private a = new Float32Array(MAX * 2); // průhlednost, velikost
  private v = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private dur = new Float32Array(MAX).fill(1);
  private grav = new Float32Array(MAX);
  private size = new Float32Array(MAX);
  private i = 0;
  private mat: THREE.ShaderMaterial;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3));
    g.setAttribute('a', new THREE.BufferAttribute(this.a, 2));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uH: { value: 800 }, uC: { value: new THREE.Color(0xffffff) } },
      vertexShader: 'attribute vec2 a; varying float o; uniform float uH; void main(){ o = a.x; vec4 m = modelViewMatrix * vec4(position, 1.0); gl_PointSize = min(a.y * uH / max(-m.z, 0.1), 90.0); gl_Position = projectionMatrix * m; }',
      fragmentShader: 'varying float o; uniform vec3 uC; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5 || o <= 0.0) discard; gl_FragColor = vec4(uC, o * smoothstep(0.5, 0.15, d));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, grav = -9.8) {
    const i = this.i = (this.i + 1) % MAX;
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3);
    this.life[i] = this.dur[i] = life; this.size[i] = size; this.grav[i] = grav;
  }
  splash(x: number, z: number, n: number, power: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, r = Math.random();
      this.emit(x + Math.cos(a) * r * 0.4, 0.05, z + Math.sin(a) * r * 0.4, Math.cos(a) * r * power * 0.55, (1.2 - r * 0.6) * power * (0.5 + Math.random() * 0.6), Math.sin(a) * r * power * 0.55, 0.7 + Math.random() * 0.7, 0.06 + Math.random() * 0.12);
    }
  }
  update(dt: number, pxHeight: number, color: THREE.Color) {
    this.mat.uniforms.uH!.value = pxHeight;
    (this.mat.uniforms.uC!.value as THREE.Color).copy(color);
    for (let i = 0; i < MAX; i++) {
      if (this.life[i]! <= 0) { this.a[i * 2] = 0; continue; }
      this.life[i]! -= dt;
      this.v[i * 3 + 1]! += this.grav[i]! * dt;
      for (let k = 0; k < 3; k++) this.p[i * 3 + k]! += this.v[i * 3 + k]! * dt;
      const t = Math.max(0, this.life[i]! / this.dur[i]!);
      this.a[i * 2] = Math.min(1, t * 2) * 0.85;
      this.a[i * 2 + 1] = this.size[i]! * (1.6 - t * 0.6);
    }
    this.points.geometry.attributes.position!.needsUpdate = this.points.geometry.attributes.a!.needsUpdate = true;
  }
}
