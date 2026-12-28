/**
 * Soft shade under trees. Buildings and machines keep crisp shadows, but
 * thousands of leaves in the same crisp map turn to black speckle. So trees
 * are flattened onto the ground along the sunlight, blurred, and used to dim
 * the sun there.
 */
import * as THREE from "three";
import { LAND } from "../../game/land/land";
import { LEAF_CARD, shade } from "../sky/looks";

const X0 = LAND.x0, Z0 = LAND.z0, W = LAND.size, D = LAND.size;

/** Make a material sit in the trees' shade. */
export function soften(s: { uniforms: Record<string, THREE.IUniform>; fragmentShader: string }): void {
  s.uniforms.tTrees = shade.tTrees; s.uniforms.uSunT = shade.uSun;
  s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D tTrees; uniform vec3 uSunT; varying float vRaise;")
    .replace("#include <lights_fragment_end>", /* glsl */ `#include <lights_fragment_end>
      vec3 spotT = cameraPosition - vViewPosition * mat3(viewMatrix);
      vec2 uvT = (spotT.xz - uSunT.xz / max(uSunT.y, 0.12) * (spotT.y - vRaise) - vec2(${X0.toFixed(1)}, ${Z0.toFixed(1)})) / vec2(${W.toFixed(1)}, ${D.toFixed(1)});
      float leafT = 0.0; for (int i = 0; i < 6; i++) { float a = float(i) * 1.047; leafT += textureLod(tTrees, uvT + vec2(cos(a), sin(a)) * ${(0.7 / W).toFixed(6)}, 1.0).r; }
      // Past the edge of the map there are no trees to speak of.
      leafT *= step(max(abs(uvT.x - 0.5), abs(uvT.y - 0.5)), 0.497);
      float coverT = 1.0 - exp(-leafT * 0.75), underT = 1.0 - 0.86 * coverT;
      reflectedLight.indirectDiffuse *= 1.0 - 0.4 * coverT;
      reflectedLight.directDiffuse *= underT; reflectedLight.directSpecular *= underT;`);
}

export class TreeShade {
  private readonly target = new THREE.WebGLRenderTarget(4096, 4096, { format: THREE.RedFormat, depthBuffer: false, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.Camera();
  private readonly drawn = new THREE.Vector4(0, 0, 0, -1);

  constructor(trees: THREE.Mesh[]) {
    shade.tTrees.value = this.target.texture;
    for (const mesh of trees) {
      const isLeaf = mesh.geometry.hasAttribute("aCard");
      const m = new THREE.ShaderMaterial({
        uniforms: { uSun: shade.uSun, uLeaves: shade.uLeaves, uLeafSize: shade.uLeafSize }, side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
        vertexShader: /* glsl */ `uniform vec3 uSun; uniform float uLeaves, uLeafSize; ${isLeaf ? "attribute vec4 aCard;" : ""}
          void main(){ vec3 p = position;
            ${isLeaf ? LEAF_CARD : ""}
            #ifdef USE_INSTANCING
            p = (instanceMatrix * vec4(p, 1.0)).xyz;
            #endif
            vec2 g = p.xz - uSun.xz / max(uSun.y, 0.12) * p.y;
            gl_Position = vec4((g - vec2(${X0.toFixed(1)}, ${Z0.toFixed(1)})) / vec2(${W.toFixed(1)}, ${D.toFixed(1)}) * 2.0 - 1.0, 0.0, 1.0); }`,
        fragmentShader: `void main(){ gl_FragColor = vec4(${isLeaf ? "0.13" : "1.0"}, 0.0, 0.0, 1.0); }`,
      });
      const copy = mesh.clone();
      copy.material = m;
      // Its own list of leaves, so the shade stays whole when the view draws fewer.
      copy.geometry = new THREE.BufferGeometry().setIndex(mesh.geometry.index);
      for (const [name, a] of Object.entries(mesh.geometry.attributes)) copy.geometry.setAttribute(name, a);
      copy.frustumCulled = false;
      this.scene.add(copy);
    }
  }

  /** Redraw, but only once the sun or the leaves have moved enough to notice. */
  update(r: THREE.WebGLRenderer): void {
    const s = shade.uSun.value, key = shade.uLeaves.value + shade.uLeafSize.value * 10;
    if (this.drawn.w === key && Math.hypot(s.x - this.drawn.x, s.y - this.drawn.y, s.z - this.drawn.z) < 0.006) return;
    this.drawn.set(s.x, s.y, s.z, key);
    const c = r.getClearColor(new THREE.Color()), a = r.getClearAlpha();
    r.setRenderTarget(this.target); r.setClearColor(0x000000, 0); r.clear(); r.render(this.scene, this.cam);
    r.setRenderTarget(null); r.setClearColor(c, a);
  }
}
