import * as THREE from 'three';
import { ATMOS_GLSL, atmos } from './atmosphere';
import { ROAD_GLSL } from './roadMap';
import { detailTexture, leafTexture } from './textures';

interface Opts {
  /** Čte atribut `sway` a ohýbá vrcholy ve větru. */
  wind?: boolean;
  /** Terén: jemná struktura, mokrý písek a kaustiky pod vodou. */
  terrain?: boolean;
  /** Textura cest (jen povrch země). */
  roads?: THREE.Texture;
  /** Barva, kterou povrch svítí za soumraku. */
  glow?: number;
  gloss?: boolean;
  /** Listové karty s průhlednou texturou. */
  leafy?: boolean;
  /** Jemná struktura omítky a kamene na rovných plochách. */
  plaster?: boolean;
  /** Oblasti (kůže, oblečení, vlasy, lak) dostanou barvu podle instance. */
  palette?: boolean;
  /** Předpočítané snímky chůze: řádky střídavě polohy a normály. */
  walk?: THREE.DataTexture;
  params?: THREE.MeshStandardMaterialParameters;
}

const WALK_GLSL = /* glsl */ `
  attribute float gait; uniform sampler2D uWalk;
  vec3 walkAt(int row){
    float f = gait * float(textureSize(uWalk, 0).y / 2); int n = textureSize(uWalk, 0).y / 2, a = int(f) % n, b = (a + 1) % n;
    return mix(texelFetch(uWalk, ivec2(gl_VertexID, a * 2 + row), 0).xyz, texelFetch(uWalk, ivec2(gl_VertexID, b * 2 + row), 0).xyz, fract(f));
  }`;
/** Stín chodců musí kráčet s nimi. */
export function walkDepth(tex: THREE.DataTexture) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => {
    s.uniforms.uWalk = { value: tex };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${WALK_GLSL}`).replace('#include <begin_vertex>', 'vec3 transformed = walkAt(0);');
  };
  m.customProgramCacheKey = () => 'walk-depth';
  return m;
}

/** Stíny se počítají jen kolem ptáka. Na okraji oblasti je necháme zeslábnout, jinak tam končí rovnou čarou. */
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(
  /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\( directionalShadowMap[^;]*?\)) : 1\.0;/,
  `if (directLight.visible && receiveShadow) {
    vec2 se = abs(vDirectionalShadowCoord[ i ].xy / vDirectionalShadowCoord[ i ].w - 0.5) * 2.0;
    directLight.color *= mix($1, 1.0, smoothstep(0.62, 0.98, max(se.x, se.y)));
  }`);
if (LIGHTS === THREE.ShaderChunk.lights_fragment_begin) console.error('Three.js změnil shader stínů, okraj stínů nebude plynulý');

/** Jediné místo, kde vznikají materiály světa. Přidá atmosférický opar a sdílené uniformy. */
export function worldMaterial(o: Opts = {}): THREE.Material {
  const base = { vertexColors: true, ...(o.leafy ? { map: leafTexture(), alphaTest: 0.42, side: THREE.DoubleSide } : {}), ...o.params };
  const m = o.gloss ? new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.05, ...base })
    : new THREE.MeshLambertMaterial(base as THREE.MeshLambertMaterialParameters);
  const glow = { value: new THREE.Color(o.glow ?? 0) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, atmos, { uGlowCol: glow, uDetail: { value: detailTexture() }, ...(o.walk ? { uWalk: { value: o.walk } } : {}), ...(o.roads ? { uRoads: { value: o.roads } } : {}) });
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
    if (o.palette) s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float region; attribute vec3 cSkin; attribute vec3 cTop; attribute vec3 cBottom; attribute vec3 cHair;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= region < 0.5 ? cSkin : region < 1.5 ? cTop : region < 2.5 ? cBottom : region < 4.5 ? cHair : vec3(1.0);');
    if (o.walk) s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${WALK_GLSL}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(walkAt(1));')
      .replace('#include <begin_vertex>', 'vec3 transformed = walkAt(0);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <fog_pars_fragment>', `varying vec3 vRel; varying vec3 vWPos; uniform vec3 uGlowCol; uniform sampler2D uDetail; ${o.roads ? 'uniform sampler2D uRoads;' : ''} ${ATMOS_GLSL}
        float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${o.terrain ? `
        // Tři projekce téže textury podle natočení plochy, takže se na útesu nic neroztéká
        float near = exp(-length(vRel) * 0.008);
        vec3 wn = normalize((vec4(vNormal, 0.0) * viewMatrix).xyz);
        vec3 tw = pow(abs(wn), vec3(4.0)); tw /= tw.x + tw.y + tw.z;
        vec3 tp = vWPos * 0.13;
        vec4 tx = texture2D(uDetail, tp.zy), ty = texture2D(uDetail, tp.xz), tz = texture2D(uDetail, tp.xy);
        vec4 fine = texture2D(uDetail, vWPos.xz * 0.61 + vWPos.y * 0.37);
        vec4 macro = texture2D(uDetail, vWPos.xz * 0.011);
        float steep = smoothstep(0.9, 0.68, abs(wn.y));
        float hgt = tx.b * tw.x + ty.b * tw.y + tz.b * tw.z;
        float relief = mix(0.16, 1.05, steep);
        tx.xy = tx.xy * 2.0 - 1.0; ty.xy = ty.xy * 2.0 - 1.0; tz.xy = tz.xy * 2.0 - 1.0; fine.xy = fine.xy * 2.0 - 1.0;
        vec3 bump = (tw.x * vec3(0.0, tx.y, tx.x) + tw.y * vec3(ty.x, 0.0, ty.y) + tw.z * vec3(tz.x, tz.y, 0.0)) * relief
          + vec3(fine.x, 0.0, fine.y) * 0.35 * near;
        diffuseColor.rgb *= mix(1.0, 0.45 + 0.95 * hgt, mix(0.3, 0.85, steep));
        diffuseColor.rgb *= 0.86 + macro.b * 0.28 + (fine.a - 0.5) * 0.34 * near;
        // Vodorovné vrstvy horniny
        float strata = sin(vWPos.y * 1.5 + hgt * 3.0 + sin(vWPos.x * 0.05) * 2.0) * 0.6 + sin(vWPos.y * 4.1 + hgt * 5.0) * 0.4;
        diffuseColor.rgb *= 1.0 + strata * 0.1 * steep * (0.3 + 0.7 * near);
        ${o.roads ? ROAD_GLSL : ''}
        float wet = smoothstep(0.75, 0.05, vWPos.y);
        diffuseColor.rgb *= mix(1.0, 0.66, wet * step(0.0, vWPos.y));
        if (vWPos.y < 0.1) {
          vec2 q = vWPos.xz * 1.9; float t = uTime * 0.7;
          q += vec2(sin(q.y * 1.3 + t), cos(q.x * 1.1 - t)) * 0.55;
          float ca = abs(sin(q.x * 1.7 + t) + sin(q.y * 1.9 - t * 0.8) + sin((q.x + q.y) * 1.1 + t * 0.5));
          diffuseColor.rgb *= 1.0 + (0.32 * pow(max(0.0, 1.0 - ca * 0.6), 2.0) - 0.06) * exp(vWPos.y * 0.18) * (0.35 + 0.65 * near) * smoothstep(0.08, -0.45, vWPos.y);
        }` : ''}
        ${o.plaster ? `
        vec4 pl = texture2D(uDetail, vec2(vWPos.x + vWPos.z, vWPos.y) * 0.21);
        diffuseColor.rgb *= 0.86 + pl.b * 0.13 + pl.a * 0.13;` : ''}`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        ${o.terrain ? `normal = normalize((viewMatrix * vec4(normalize(wn + bump * (0.35 + 0.65 * near) ${o.roads ? '* (1.0 - 0.8 * road)' : ''}), 0.0)).xyz);` : ''}
        ${o.leafy ? 'normal = normalize(vNormal);' : ''}`)
      .replace('#include <lights_fragment_begin>', LIGHTS)
      .replace('#include <tonemapping_fragment>', `
        ${o.glow ? 'gl_FragColor.rgb += uGlowCol * uNight * (0.55 + 0.9 * step(0.45, h21(floor(vWPos.xz * 0.37) + floor(vWPos.y * 0.33))));' : ''}
        gl_FragColor.rgb = applyAtmos(gl_FragColor.rgb, vRel);
        #include <tonemapping_fragment>`)
      .replace('#include <fog_fragment>', '');
  };
  m.customProgramCacheKey = () => `world:${!!o.wind}:${!!o.terrain}:${!!o.glow}:${!!o.gloss}:${!!o.leafy}:${!!o.plaster}:${!!o.roads}:${!!o.palette}:${!!o.walk}`;
  return m;
}
