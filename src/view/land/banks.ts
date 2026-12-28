/** Snow blown up against walls and fences. It comes and goes with what's lying on the ground, in the very same color. */
import * as THREE from "three";
import { NOISE } from "../kit";
import { SNOW_GL, lying } from "./snow";
import { TRACE, traced } from "./trace";
import { soften } from "../plants/treeshade";

/** Which way the wind lays the drifts: out of the northwest, like the swells above. */
const WIND = { x: 0.88, z: 0.47 };
const ACROSS = [0, 0.1, 0.24, 0.42, 0.64, 0.85, 1], RISE = [1, 0.9, 0.66, 0.38, 0.15, 0.04, 0];
interface Banks { pos: number[]; nor: number[]; idx: number[] }
export const banks = (): Banks => ({ pos: [], nor: [], idx: [] });

/** Snow blown up along a line, deepest on the side away from the wind. (nx, nz) is the open side; `turn` is how far the thing it's part of is turned. */
export function bank(out: Banks, x0: number, z0: number, x1: number, z1: number, nx: number, nz: number, rnd: () => number, tall = 1, turn = 0): void {
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(3, Math.ceil(len / 0.6)), c = Math.cos(turn), s = Math.sin(turn), lee = (nx * c - nz * s) * WIND.x + (nx * s + nz * c) * WIND.z;
  const phase = rnd() * 40, base = out.pos.length / 3, m = ACROSS.length;
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = t * len, end = Math.min(1, Math.min(a, len - a) / 1.4), swell = 0.62 + 0.24 * Math.sin(a * 0.8 + phase) + 0.14 * Math.sin(a * 2.1 + phase * 3);
    const up = tall * (0.3 + 0.7 * Math.max(0, lee)) * swell * end ** 0.7, wide = (0.7 + 2 * up) * (0.55 + 0.45 * end);
    ACROSS.forEach((d, k) => {
      out.pos.push(x0 + (x1 - x0) * t + nx * d * wide, RISE[k]! * up, z0 + (z1 - z0) * t + nz * d * wide);
      const slope = ((RISE[Math.max(0, k - 1)]! - RISE[Math.min(m - 1, k + 1)]!) * up) / ((ACROSS[Math.min(m - 1, k + 1)]! - ACROSS[Math.max(0, k - 1)]!) * wide), l = Math.hypot(slope, 1);
      out.nor.push((nx * slope) / l, 1 / l, (nz * slope) / l);
    });
  }
  // Wind the faces so they look up, whichever side the open one is.
  const flip = (x1 - x0) * nz - (z1 - z0) * nx > 0;
  for (let i = 0; i < n; i++) for (let k = 0; k < m - 1; k++) { const a = base + i * m + k, b = a + m; if (flip) out.idx.push(a, a + 1, b, b, a + 1, b + 1); else out.idx.push(a, b, a + 1, b, b + 1, a + 1); }
}

let white: THREE.MeshStandardMaterial | null = null;
/** All the banks in one piece. They rise and sink with the depth of the snow. */
export function bankMesh(b: Banks): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(b.nor, 3)); g.setIndex(b.idx);
  if (!white) {
    white = new THREE.MeshStandardMaterial({ roughness: 0.92 });
    white.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, traced, lying);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uDeep; varying vec2 vOn; varying float vThin;")
        .replace("#include <beginnormal_vertex>", "float rise_ = min(1.0, uDeep * 6.0); vec3 objectNormal = normalize(vec3(normal.x * rise_, normal.y, normal.z * rise_));")
        .replace("#include <begin_vertex>", "vOn = (modelMatrix * vec4(position, 1.0)).xz; vThin = position.y - 0.45 * (1.0 - min(1.0, uDeep * 12.0)); vec3 transformed = vec3(position.x, position.y * rise_ + 0.012 - 0.4 * step(uDeep, 0.02), position.z);");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec2 vOn; varying float vThin; ${NOISE} ${TRACE} ${SNOW_GL}`)
        .replace("#include <color_fragment>", "#include <color_fragment>\nif (vThin < 0.35 * vnoise(vOn * 3.0) - 0.35) discard; // thin snow melts back from the edge in patches\nfloat px_ = length(fwidth(vOn)), swept_ = drifted(vOn, px_); diffuseColor.rgb = snowColor(swept_, 0.0) * (0.95 + 0.1 * vnoise(vOn * 9.0)) + glint(vOn, px_) * 0.9;")
        .replace("#include <normal_fragment_maps>", "vec2 tip_ = 0.9 * driftTip(vOn, px_, swept_); normal = normalize(normal + (viewMatrix * vec4(-tip_.x, 0.0, -tip_.y, 0.0)).xyz);");
      soften(s);
    };
  }
  const mesh = new THREE.Mesh(g, white);
  mesh.receiveShadow = true;
  return mesh;
}
