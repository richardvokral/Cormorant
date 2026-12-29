import * as THREE from 'three';
import { ATMOS_GLSL, atmos } from './atmosphere';

interface Opts {
  /** Čte atribut `sway` a ohýbá vrcholy ve větru. */
  wind?: boolean;
  /** Terén: jemná struktura, mokrý písek a kaustiky pod vodou. */
  terrain?: boolean;
  /** Barva, kterou povrch svítí za soumraku. */
  glow?: number;
  gloss?: boolean;
  params?: THREE.MeshStandardMaterialParameters;
}

/** Jediné místo, kde vznikají materiály světa. Přidá atmosférický opar a sdílené uniformy. */
export function worldMaterial(o: Opts = {}): THREE.Material {
  const base = { vertexColors: true, ...o.params };
  const m = o.gloss ? new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.05, ...base })
    : new THREE.MeshLambertMaterial(base as THREE.MeshLambertMaterialParameters);
  const glow = { value: new THREE.Color(o.glow ?? 0) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, atmos, { uGlowCol: glow });
    s.vertexShader = s.vertexShader
      .replace('#include <fog_pars_vertex>', `varying vec3 vRel; varying vec3 vWPos; ${o.wind ? 'attribute float sway; uniform float uTime;' : ''}`)
      .replace('#include <fog_vertex>', 'vRel = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz; vWPos = vRel + cameraPosition;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${o.wind ? `
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.17;
        #else
          float ph = 0.0;
        #endif
        transformed += vec3(sin(uTime * 1.25 + ph) + 0.4 * sin(uTime * 3.1 + ph * 2.0 + position.x), 0.35 * sin(uTime * 2.3 + position.z * 1.7 + ph), cos(uTime * 0.95 + ph)) * sway;` : ''}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <fog_pars_fragment>', `varying vec3 vRel; varying vec3 vWPos; uniform vec3 uGlowCol; ${ATMOS_GLSL}
        float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float h31(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
        float vn3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); vec2 e = vec2(0, 1);
          return mix(mix(mix(h31(i), h31(i+e.yxx), f.x), mix(h31(i+e.xyx), h31(i+e.yyx), f.x), f.y),
            mix(mix(h31(i+e.xxy), h31(i+e.yxy), f.x), mix(h31(i+e.xyy), h31(i+e.yyy), f.x), f.y), f.z); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${o.terrain ? `
        float near = exp(-length(vRel) * 0.012);
        float n1 = vn3(vWPos * 0.75), n2 = vn3(vWPos * 3.6);
        vec3 gn = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
        float steep = smoothstep(0.88, 0.7, abs(gn.y));
        // Vodorovné vrstvy horniny
        float strata = sin(vWPos.y * 1.5 + n1 * 2.2 + sin(vWPos.x * 0.05) * 2.0) * 0.6 + sin(vWPos.y * 4.1 + n1 * 3.0) * 0.4;
        diffuseColor.rgb *= 1.0 + strata * 0.13 * steep * (0.3 + 0.7 * near);
        diffuseColor.rgb *= 1.0 + (n1 - 0.5) * 0.22 + (n2 - 0.5) * 0.3 * near;
        float wet = smoothstep(0.75, 0.05, vWPos.y);
        diffuseColor.rgb *= mix(1.0, 0.66, wet * step(0.0, vWPos.y));
        if (vWPos.y < 0.1) {
          vec2 q = vWPos.xz * 1.15; float t = uTime * 0.7;
          q += vec2(sin(q.y * 1.3 + t), cos(q.x * 1.1 - t)) * 0.55;
          float ca = abs(sin(q.x * 1.7 + t) + sin(q.y * 1.9 - t * 0.8) + sin((q.x + q.y) * 1.1 + t * 0.5));
          diffuseColor.rgb *= 0.92 + 0.6 * pow(max(0.0, 1.0 - ca * 0.6), 2.0) * exp(vWPos.y * 0.18) * (0.35 + 0.65 * near);
        }` : ''}`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        ${o.terrain ? 'vec3 facet = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); normal = normalize(mix(normal, facet, steep * 0.85)); // skály fasetované, písek hladký' : ''}`)
      .replace('#include <tonemapping_fragment>', `
        ${o.glow ? 'gl_FragColor.rgb += uGlowCol * uNight * (0.55 + 0.9 * step(0.45, h21(floor(vWPos.xz * 0.37) + floor(vWPos.y * 0.33))));' : ''}
        gl_FragColor.rgb = applyAtmos(gl_FragColor.rgb, vRel);
        #include <tonemapping_fragment>`)
      .replace('#include <fog_fragment>', '');
  };
  m.customProgramCacheKey = () => `world:${!!o.wind}:${!!o.terrain}:${!!o.glow}:${!!o.gloss}`;
  return m;
}
