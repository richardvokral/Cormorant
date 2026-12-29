import * as THREE from 'three';
import { ATMOS_GLSL, atmos } from './atmosphere';

export function createSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false,
    uniforms: { ...atmos },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `${ATMOS_GLSL}
      varying vec3 vDir;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += vn(p) * a; p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(vDir);
        if (uUnder > 0.5) { gl_FragColor = vec4(applyAtmos(vec3(0.0), d * 400.0), 1.0);
        } else {
          vec3 col = skyBase(d);
          if (d.y > 0.01) {
            // Řasy (cirry): silně protažený šum na rovině vysoko nad námi
            vec2 p = d.xz / (d.y + 0.12) * 1.15 + vec2(uTime * 0.004, 0.0);
            p = mat2(0.86, 0.5, -0.5, 0.86) * p;
            float warp = fbm(p * 0.7);
            float streak = fbm(vec2(p.x * 0.55 + warp * 0.9, p.y * 3.4 + warp * 2.2));
            float cover = smoothstep(0.42, 0.72, fbm(p * 0.42 + 11.0));
            float cl = smoothstep(0.42, 0.95, streak) * cover * smoothstep(0.015, 0.2, d.y);
            float s = max(dot(d, uSunDir), 0.0);
            col = mix(col, uCloud * (0.85 + 0.6 * pow(s, 6.0)), cl * 0.75);
          }
          float disc = smoothstep(0.99975, 0.9999, dot(d, uSunDir));
          col += uSunColor * disc * 14.0;
          gl_FragColor = vec4(col, 1.0);
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}
