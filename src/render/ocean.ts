import * as THREE from 'three';
import { WAVES } from '../sim/waves';
import { WORLD_HALF } from '../sim/terrain';
import { rng } from '../sim/math';
import { ATMOS_GLSL, atmos } from './atmosphere';

/** Bezešvá normálová textura vlnek složená ze sinusovek s celočíselnou frekvencí. */
function rippleTexture(size = 256) {
  const r = rng(7), waves: number[][] = [];
  for (let i = 0; i < 34; i++) {
    const f = 2 + Math.pow(r.next(), 1.6) * 22, a = r.range(-1.35, 1.35);
    const kx = Math.round(Math.sin(a) * f), ky = Math.round(Math.cos(a) * f) || 1;
    waves.push([kx, ky, r.range(0, 6.28), 1 / Math.pow(Math.hypot(kx, ky), 0.95)]);
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0, o = 0; y < size; y++)
    for (let x = 0; x < size; x++, o += 4) {
      let sx = 0, sy = 0;
      for (const [kx, ky, p, amp] of waves as [number, number, number, number][]) {
        const co = Math.cos(((x * kx + y * ky) / size) * Math.PI * 2 + p) * amp;
        sx += co * kx; sy += co * ky;
      }
      data[o] = 128 + Math.max(-1, Math.min(1, sx * 0.085)) * 127;
      data[o + 1] = 128 + Math.max(-1, Math.min(1, sy * 0.085)) * 127;
      data[o + 2] = data[o + 3] = 255;
    }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Kruhová síť hustá u kamery, řídká u horizontu. */
function polarGrid(rings: number, segs: number, max: number) {
  const pos: number[] = [0, 0, 0], idx: number[] = [];
  for (let i = 1; i <= rings; i++) {
    const r = 1.5 * (Math.pow(max / 1.5 + 1, i / rings) - 1);
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
    }
  }
  const v = (i: number, j: number) => 1 + (i - 1) * segs + (j % segs);
  for (let j = 0; j < segs; j++) idx.push(0, v(1, j + 1), v(1, j));
  for (let i = 1; i < rings; i++)
    for (let j = 0; j < segs; j++) idx.push(v(i, j), v(i, j + 1), v(i + 1, j), v(i, j + 1), v(i + 1, j + 1), v(i + 1, j));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export class Ocean {
  readonly mesh: THREE.Mesh;
  readonly uniforms;

  constructor(heightTex: THREE.Texture, texSize: number) {
    this.uniforms = {
      ...atmos,
      uRipple: { value: rippleTexture() },
      uHeight: { value: heightTex },
      uBird: { value: new THREE.Vector4(0, 5, 0, 1) },
    };
    const f = (n: number) => n.toFixed(4);
    const mat = new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide, uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        uniform float uTime; uniform sampler2D uHeight; varying vec3 vP;
        ${bedGLSL(texSize)}
        void main(){
          vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
          float k = clamp(-bed(p.xz) / 5.0, 0.0, 1.0) * exp(-length(position) * 0.0035);
          ${WAVES.map(([dx, dz, l, a, s]) => `p.y += sin((dot(p.xz, vec2(${f(dx)}, ${f(dz)})) - ${f(s)} * uTime) * ${f((Math.PI * 2) / l)}) * ${f(a)} * k;`).join('\n')}
          vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${ATMOS_GLSL}
        uniform sampler2D uRipple; uniform sampler2D uHeight; uniform vec4 uBird; varying vec3 vP;
        ${bedGLSL(texSize)}
        vec2 rip(vec2 p){ return texture2D(uRipple, p).xy * 2.0 - 1.0; }
        void main(){
          vec3 rel = vP - cameraPosition; float dist = length(rel); vec3 dir = rel / dist;
          float b = bed(vP.xz), depth = max(-b, 0.0), t = uTime;
          vec2 s1 = rip(vP.xz * 0.021 + vec2(-0.006, 0.013) * t);
          vec2 s2 = rip(vP.zx * 0.057 + vec2(0.017, 0.011) * t);
          vec2 s3 = rip(vP.xz * 0.17 + vec2(0.03, -0.045) * t);
          vec2 s4 = rip(vP.xz * 0.0045 + vec2(0.0012, 0.002) * t);
          float gust = 0.65 + 0.55 * smoothstep(-0.35, 0.45, s4.x + s4.y);
          vec2 slope = (s1 * 0.16 + s2 * 0.15 + s3 * 0.12 + s4 * 0.05) * gust;
          vec3 V = -dir;

          if (uUnder > 0.5) {
            vec3 N = normalize(vec3(-slope.x * 2.0, 1.0, -slope.y * 2.0));
            float w = smoothstep(0.35, 0.95, dir.y + slope.x * 0.5);
            vec3 c = mix(vec3(0.02, 0.24, 0.30), vec3(0.45, 0.95, 0.95), w);
            c += uSunColor * pow(max(dot(normalize(dir + N * 0.25), normalize(uSunDir + vec3(0, 0.8, 0))), 0.0), 24.0) * 1.2;
            gl_FragColor = vec4(applyAtmos(c, rel), 1.0);
          } else {
            vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
            float grazing = pow(1.0 - max(dot(N, V), 0.0), 5.0);
            float fres = 0.02 + 0.72 * grazing;
            vec3 R = reflect(dir, N); R.y = abs(R.y) + 0.02; R = normalize(R);
            vec3 sky = skyBase(R) * 0.92;

            // Barva vody podle hloubky: tyrkys -> azur -> tmavě modrá
            float lum = 0.30 + 0.70 * clamp(uSunDir.y * 2.6 + 0.18, 0.0, 1.0);
            vec3 body = mix(vec3(0.10, 0.62, 0.60), vec3(0.015, 0.30, 0.42), smoothstep(0.6, 6.0, depth));
            body = mix(body, vec3(0.006, 0.085, 0.21), smoothstep(4.0, 22.0, depth));
            body *= lum * (0.92 + 0.25 * (s1.x + s4.y) * 0.6);
            body += vec3(0.02, 0.22, 0.20) * pow(max(dot(dir, uSunDir), 0.0), 3.0) * max(slope.y + slope.x, 0.0) * 1.2;

            // Odlesky slunce: blízko ostré jiskry, v dálce souvislá stříbrná cesta
            vec3 Ns = normalize(vec3(-slope.x * 1.9, 1.0, -slope.y * 1.9));
            float rs = max(dot(reflect(dir, Ns), uSunDir), 0.0);
            float far = smoothstep(60.0, 1400.0, dist);
            float spec = pow(rs, mix(420.0, 90.0, far)) * mix(5.5, 1.5, far) + pow(rs, 24.0) * 0.16;
            float tw = rip(vP.xz * 0.31 + vec2(0.05, 0.07) * t).x;
            spec *= 0.55 + 1.3 * smoothstep(0.0, 0.5, tw) * (1.0 - far * 0.6);

            // Pěna: vlny přicházející ke břehu a lem u skal
            float n = s2.x * 0.6 + s3.y * 0.5 + s1.y * 0.5;
            float wob = depth + n * 0.35;
            float band = sin(wob * 5.2 + t * 1.15 + s4.x * 7.0);
            float foam = smoothstep(0.80, 0.98, band) * smoothstep(1.9, 0.3, depth) * smoothstep(-0.25, 0.5, n + 0.25);
            foam = max(foam, smoothstep(0.34 + 0.12 * sin(t * 0.9 + s4.y * 9.0), 0.05, wob) * 0.95);
            foam = max(foam, smoothstep(0.62, 0.95, n * gust) * 0.35 * step(4.0, depth) * exp(-dist * 0.004));

            // Stín ptáka pomáhá odhadnout výšku nad hladinou
            vec2 sp = uBird.xz - uSunDir.xz / max(uSunDir.y, 0.22) * uBird.y;
            float sh = exp(-dot(vP.xz - sp, vP.xz - sp) / (0.9 + uBird.y * 0.12)) * uBird.w * exp(-uBird.y * 0.055) * 0.6;

            vec3 col = mix(body, sky, fres);
            col *= 1.0 - sh;
            col += uSunColor * spec * (0.4 + 0.6 * smoothstep(0.0, 0.12, uSunDir.y + 0.05));
            col = mix(col, (uSunColor * 0.55 + uHorizon * 0.5) * (0.35 + 0.65 * lum), clamp(foam, 0.0, 1.0));
            float alpha = max(max(1.0 - exp(-depth * 0.42), fres), max(foam, max(sh, min(spec, 1.0))));
            alpha *= smoothstep(0.0, 0.07, depth + foam * 0.05);
            gl_FragColor = vec4(applyAtmos(col, rel), clamp(alpha, 0.0, 1.0));
          }
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(polarGrid(90, 128, 12000), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  update(cam: THREE.Vector3) {
    this.mesh.position.set(Math.round(cam.x), 0, Math.round(cam.z));
  }
}

const bedGLSL = (n: number) => `float bed(vec2 p){
  vec2 uv = (p + ${WORLD_HALF.toFixed(1)}) / ${(WORLD_HALF * 2).toFixed(1)} * ${((n - 1) / n).toFixed(6)} + ${(0.5 / n).toFixed(6)};
  return texture2D(uHeight, uv).r; }`;
