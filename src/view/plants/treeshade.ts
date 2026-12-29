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

/** Triangles to draw in one frame. */
const BATCH = 400_000;

export class TreeShade {
  /** The one in use, and the one being drawn. */
  private readonly targets = [0, 1].map(() => new THREE.WebGLRenderTarget(4096, 4096, { format: THREE.RedFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }));
  /** The trees in batches, one a frame. All at once is millions of leaves, and the picture hitches. */
  private readonly batches: THREE.Object3D[][] = [[]];
  /** Which batch is next, or -1 between redraws. */
  private next = -1;
  /** The sun and the leaves as they were when this redraw began. */
  private readonly sun = { value: new THREE.Vector3() }; private readonly leaves = { value: 0 }; private readonly size = { value: 0 };
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.Camera();
  private readonly drawn = new THREE.Vector4(0, 0, 0, -1);

  constructor(trees: THREE.Mesh[]) {
    shade.tTrees.value = this.targets[0]!.texture;
    let load = 0;
    for (const mesh of trees) {
      const isLeaf = mesh.geometry.hasAttribute("aCard");
      const m = new THREE.ShaderMaterial({
        uniforms: { uSun: this.sun, uLeaves: this.leaves, uLeafSize: this.size }, side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true,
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
      // Its own list of leaves, so the shade stays whole when the view draws fewer.
      const g = new THREE.BufferGeometry().setIndex(mesh.geometry.index), each = (g.index ?? mesh.geometry.attributes.position!).count / 3, many = mesh instanceof THREE.InstancedMesh ? mesh.count : 1, step = Math.max(1, Math.floor(BATCH / each));
      for (const [name, a] of Object.entries(mesh.geometry.attributes)) g.setAttribute(name, a);
      for (let from = 0; from < many; from += step) {
        const n = Math.min(step, many - from);
        let copy: THREE.Mesh;
        if (mesh instanceof THREE.InstancedMesh) { const c = copy = new THREE.InstancedMesh(g, m, n); c.instanceMatrix.array.set(mesh.instanceMatrix.array.subarray(from * 16, (from + n) * 16)); }
        else copy = new THREE.Mesh(g, m);
        copy.frustumCulled = false; copy.visible = false;
        if (load && load + n * each > BATCH) { this.batches.push([]); load = 0; }
        load += n * each; this.batches.at(-1)!.push(copy); this.scene.add(copy);
      }
    }
  }

  /** Redraw, but only once the sun or the leaves have moved enough to notice. The old shade stays until the new is whole. */
  update(r: THREE.WebGLRenderer): void {
    if (this.next < 0) {
      const s = shade.uSun.value, key = shade.uLeaves.value + shade.uLeafSize.value * 10, moved = Math.hypot(s.x - this.drawn.x, s.y - this.drawn.y, s.z - this.drawn.z), first = this.drawn.w < 0, turned = Math.abs(shade.uLeaves.value - this.leaves.value);
      if (this.drawn.w === key && moved < 0.006) return;
      this.drawn.set(s.x, s.y, s.z, key); this.sun.value.copy(s); this.leaves.value = shade.uLeaves.value; this.size.value = shade.uLeafSize.value;
      this.next = 0;
      // After a jump in time the old shade would be plainly wrong, so catch up at once.
      if (first || moved > 0.1 || turned > 0.2) { while (this.next >= 0) this.draw(r); return; }
    }
    this.draw(r);
  }

  private draw(r: THREE.WebGLRenderer): void {
    const c = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(), auto = r.autoClear, now = this.batches[this.next]!, target = this.targets[1]!, last = this.next === this.batches.length - 1;
    target.texture.generateMipmaps = last;
    for (const o of now) o.visible = true;
    r.setRenderTarget(target); r.setClearColor(0x000000, 0); r.autoClear = false;
    if (this.next === 0) r.clear();
    r.render(this.scene, this.cam);
    r.setRenderTarget(null); r.setClearColor(c, a); r.autoClear = auto;
    for (const o of now) o.visible = false;
    if (!last) { this.next++; return; }
    this.next = -1; this.targets.reverse(); shade.tTrees.value = this.targets[0]!.texture;
  }
}
