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
        ${bedGLSL(texSize)} ${SURF_GLSL}
        void main(){
          vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
          float k = clamp(-bed(p.xz) / 5.0, 0.0, 1.0) * exp(-length(position) * 0.0035);
          ${WAVES.map(([dx, dz, l, a, s]) => `p.y += sin((dot(p.xz, vec2(${f(dx)}, ${f(dz)})) - ${f(s)} * uTime) * ${f((Math.PI * 2) / l)}) * ${f(a)} * k;`).join('\n')}
          vec4 sh = shoreAt(p.xz); vec4 w = surf(p.xz, sh);
          p.y += w.x * exp(-length(position) * 0.012) + swash(p.xz, sh);
          vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${ATMOS_GLSL}
        uniform sampler2D uRipple; uniform sampler2D uHeight; uniform vec4 uBird; varying vec3 vP;
        ${bedGLSL(texSize)} ${SURF_GLSL}
        vec2 rip(vec2 p){ return texture2D(uRipple, p).xy * 2.0 - 1.0; }
        void main(){
          vec3 rel = vP - cameraPosition; float dist = length(rel); vec3 dir = rel / dist;
          vec4 sh = shoreAt(vP.xz); float depth = max(vP.y - sh.r, 0.0), t = uTime;
          vec4 w = surf(vP.xz, sh);
          vec2 s1 = rip(vP.xz * 0.021 + vec2(-0.006, 0.013) * t);
          vec2 s2 = rip(vP.zx * 0.057 + vec2(0.017, 0.011) * t);
          vec2 s3 = rip(vP.xz * 0.17 + vec2(0.03, -0.045) * t);
          vec2 s4 = rip(vP.xz * 0.0045 + vec2(0.0012, 0.002) * t);
          float gust = 0.65 + 0.55 * smoothstep(-0.35, 0.45, s4.x + s4.y);
          vec2 slope = (s1 * 0.16 + s2 * 0.15 + s3 * 0.12 + s4 * 0.05) * gust;
          // Sklon lámající se vlny míří kolmo ke břehu
          vec2 gs = vec2(shoreAt(vP.xz + vec2(7.0, 0.0)).g - shoreAt(vP.xz - vec2(7.0, 0.0)).g, shoreAt(vP.xz + vec2(0.0, 7.0)).g - shoreAt(vP.xz - vec2(0.0, 7.0)).g);
          slope += gs / max(length(gs), 0.5) * w.y * exp(-dist * 0.006);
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
            // Prosvícený hřbet vlny těsně před zlomením
            body = mix(body, vec3(0.16, 0.66, 0.58), clamp(w.x * 1.6, 0.0, 0.5));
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
            float wob = depth + n * 0.35, beach = sh.b;
            float band = sin(wob * 5.2 + t * 1.15 + s4.x * 7.0);
            float foam = smoothstep(0.80, 0.98, band) * smoothstep(1.9, 0.3, depth) * smoothstep(-0.25, 0.5, n + 0.25) * (1.0 - beach) * sh.a;
            foam = max(foam, smoothstep(0.34 + 0.12 * sin(t * 0.9 + s4.y * 9.0), 0.05, wob) * 0.95 * (1.0 - beach) * (0.35 + 0.65 * sh.a));
            foam = max(foam, smoothstep(0.62, 0.95, n * gust) * 0.35 * step(4.0, depth) * exp(-dist * 0.004));

            // Krajka pěny: tenká síť tam, kde se dva šumy vyruší
            float web = abs(s3.x * 0.8 + s2.y * 0.7 + s1.x * 0.4), lace = 1.0 - smoothstep(0.04, 0.34, web);
            vec2 s5 = rip(vP.xz * 0.075 + vec2(0.004, -0.012) * t), s6 = rip(vP.zx * 0.21 - vec2(0.01, 0.02) * t);
            float froth = s5.x * 1.3 + s5.y * 0.9 + (s6.x + s6.y) * 0.9;
            float crest = smoothstep(0.28, 0.85, w.z * (0.85 + froth)), trail = w.w * max(lace * 0.8, smoothstep(0.35, 1.0, w.w * (0.8 + froth)));
            // Zpěněný jazyk na písku: ostrý okraj a krajka, která s ním ustupuje
            float tongue = beach * smoothstep(3.0, -1.0, sh.g) * step(0.001, depth);
            float lip = smoothstep(0.055, 0.012, depth + n * 0.018) * tongue;
            foam = max(foam, max(crest, trail * 0.8));
            foam = max(foam, max(lip * 0.9, lace * tongue * 0.75 * smoothstep(0.32, 0.05, depth)));
            // U skal voda oddychuje: pás pěny se rozlévá a stahuje
            float surge = 0.5 + 0.5 * sin(t * 0.85 + vP.x * 0.05 + vP.z * 0.04);
            foam = max(foam, lace * smoothstep(3.0 + surge * 5.0, 0.5, sh.g) * (1.0 - beach) * sh.a * 0.85);

            // Stín ptáka pomáhá odhadnout výšku nad hladinou
            vec2 bp = uBird.xz - uSunDir.xz / max(uSunDir.y, 0.22) * uBird.y;
            float shade = exp(-dot(vP.xz - bp, vP.xz - bp) / (0.55 + uBird.y * 0.12)) * uBird.w * exp(-uBird.y * 0.055) * 0.6;

            vec3 col = mix(body, sky, fres);
            col *= 1.0 - shade;
            col += uSunColor * spec * (0.4 + 0.6 * smoothstep(0.0, 0.12, uSunDir.y + 0.05));
            col = mix(col, mix(uSunColor * 0.55 + uHorizon * 0.5, vec3(dot(uSunColor * 0.55 + uHorizon * 0.5, vec3(0.34))) * vec3(1.2, 1.24, 1.24), 0.6 * (1.0 - uNight)) * (0.35 + 0.65 * lum), clamp(foam, 0.0, 1.0));
            float alpha = max(max(1.0 - exp(-depth * 0.42), fres), max(foam, max(shade, min(spec, 1.0))));
            alpha *= smoothstep(0.0, mix(0.07, 0.025, beach), depth + foam * 0.02);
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

/** Pole ke břehu: r = dno, g = vzdálenost od břehu, b = síla příboje na písku, a = otevřené moře. */
const bedGLSL = (n: number) => `vec4 shoreAt(vec2 p){
  vec2 uv = (p + ${WORLD_HALF.toFixed(1)}) / ${(WORLD_HALF * 2).toFixed(1)} * ${((n - 1) / n).toFixed(6)} + ${(0.5 / n).toFixed(6)};
  return texture2D(uHeight, uv); }
float bed(vec2 p){ return shoreAt(p).r; }`;

/** Vlnky, které dobíhají na pláž. Vrchol jede ke břehu, má strmé čelo, zlomí se a nechá za sebou pěnu. */
const SURF_GLSL = /* glsl */ `
const float SURF_L = 15.0, SURF_T = 6.0;
float surfPhase(vec2 p, float d){ return (d + sin(p.x * 0.031 + p.y * 0.012) * 2.6 + sin(p.x * 0.0113 - 1.0) * 5.0) / SURF_L + uTime / SURF_T + sin(p.x * 0.37 + p.y * 0.21) * 0.035 + sin(p.x * 0.17 - p.y * 0.3) * 0.045; }
// x = výška, y = sklon směrem od břehu, z = pěna na hřebeni, w = pěna za vlnou
vec4 surf(vec2 p, vec4 s){
  float d = s.g;
  if (s.b < 0.02 || d > 70.0) return vec4(0.0);
  float u = surfPhase(p, d), q = fract(u) * SURF_L, front = SURF_L - q;
  float id = floor(u + 0.35);
  // Hřeben není rovná čára: po délce slábne a každá vlna jinak
  float str = 0.55 + 0.45 * sin(p.x * 0.052 + id * 2.4 + sin(p.x * 0.021 + id) * 1.6);
  float env = smoothstep(62.0, 24.0, d) * smoothstep(-1.0, 8.0, d) * s.b * str;
  float back = exp(-q / 2.6), face = exp(-front / 0.75);
  float broken = smoothstep(27.0, 17.0, d - str * 6.0) * smoothstep(-2.0, 3.0, d) * s.b * smoothstep(0.12, 0.5, str);
  return vec4(0.42 * env * (back + face), env * (face * 0.5 - back * 0.16),
    broken * max(exp(-q / 1.5), exp(-front / 0.4)), broken * exp(-q / 5.0));
}
// Jazyk vody vyběhne po písku a pomalu se vrací
float swash(vec2 p, vec4 s){
  float q = fract(surfPhase(p, 0.0));
  return s.b * smoothstep(16.0, 0.0, s.g) * (0.015 + 0.17 * sin(3.14159 * pow(q, 0.5)));
}`;
