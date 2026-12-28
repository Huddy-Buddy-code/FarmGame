/**
 * Weeds coming up through a crop, thickest just before it closes over them.
 * Where the sprayer has been they yellow, shrivel and are gone in a week or two.
 * Close up each is a little plant; from higher the ground is tinted with them.
 */
import * as THREE from "three";
import type { Farm } from "../../game/farm";
import { FIELDS } from "../../game/land/land";
import type { SoilGrid } from "../../game/land/soil";
import { CORN_GL, cornIs } from "./corn";
import { scatter } from "./scatter";

const N = FIELDS.length, DOTS = 512, NEAR = 44;
const c3 = (hex: string): string => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
const done = new THREE.DataArrayTexture(new Uint8Array(DOTS * DOTS * N), DOTS, DOTS, N);
done.format = THREE.RedFormat; done.minFilter = done.magFilter = THREE.LinearFilter; done.unpackAlignment = 1; done.needsUpdate = true;
/** For each field, how far up its weeds are where nobody has sprayed, and how much is left of them where somebody has. And a picture of where that is. */
export const weedsAre = { uWeed: { value: FIELDS.map(() => new THREE.Vector2()) }, tDone: { value: done } };
/** `weedAt(w)` gives how thick the living and the dying ones are at a spot. Needs the boxes that come with CORN_GL. */
export const WEED_GL = /* glsl */ `uniform vec2 uWeed[${N}]; uniform highp sampler2DArray tDone;
  vec2 weedAt(vec2 w){ for (int i = 0; i < ${N}; i++) { vec4 b = uBox[i]; if (w.x > b.x && w.x < b.y && w.y > b.z && w.y < b.w) { if (uWeed[i].x + uWeed[i].y < 0.004) return vec2(0.0);
    float d = smoothstep(0.3, 0.7, textureLod(tDone, vec3((w.x - b.x) / (b.y - b.x), (w.y - b.z) / (b.w - b.z), float(i)), 0.0).r); return uWeed[i] * vec2(1.0 - d, d); } } return vec2(0.0); }
  vec3 weedColor(float tone, float dying){ return mix(mix(${c3("#3f5a26")}, ${c3("#7a9248")}, tone), mix(${c3("#8c7a3c")}, ${c3("#b39a5a")}, tone), dying); }`;

/** One weed at full height: low leaves lying every which way, and a branching stem. `aPart` holds a shade and how high it is. */
function weed(): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], part: number[] = [], idx: number[] = [];
  const put = (x: number, y: number, z: number, tone: number): number => { pos.push(x, y, z); nor.push(0, 1, 0); part.push(tone, y, 0, 0); return pos.length / 3 - 1; };
  const leaf = (x: number, y: number, z: number, a: number, long: number, wide: number, rise: number, tone: number): void => {
    const c = Math.cos(a), s = Math.sin(a), b = put(x, y, z, tone * 0.6), l = put(x + c * long * 0.55 - s * wide, y + rise, z + s * long * 0.55 + c * wide, tone), r = put(x + c * long * 0.55 + s * wide, y + rise * 0.8, z + s * long * 0.55 - c * wide, tone), t = put(x + c * long, y + rise * 0.45, z + s * long, tone);
    idx.push(b, l, r, l, t, r);
  };
  for (let i = 0; i < 6; i++) leaf(0, 0.02, 0, i * 1.05 + (i % 2) * 0.2, 0.17 + (i % 3) * 0.03, 0.035, 0.06, 0.25 + 0.12 * (i % 4));
  for (let i = 0; i < 9; i++) { const y = 0.09 + i * 0.045; leaf(0, y, 0, i * 2.4, 0.16 - i * 0.01, 0.026, 0.07, 0.45 + 0.06 * (i % 5)); }
  const a = put(-0.008, 0, 0, 0.3), b = put(0.008, 0, 0, 0.3), t = put(0, 0.52, 0, 0.8); idx.push(a, b, t);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 4)); g.setIndex(idx);
  return g;
}

export class Weeds {
  readonly mesh: THREE.Mesh;
  private readonly weedy = FIELDS.map(() => false);
  private readonly seen: { soil: SoilGrid; version: number; row: number }[] = [];

  constructor(rnd: () => number) {
    const GAP = 0.42, across = Math.round(NEAR / GAP);
    this.mesh = scatter({
      across: NEAR, count: across * across, where: this.weedy, shape: weed(), upright: true, fade: "", uniforms: { ...cornIs, ...weedsAre }, head: `attribute vec4 aPart; ${CORN_GL} ${WEED_GL}`,
      place: (i) => ({ x: ((i % across) + rnd()) * GAP, z: (Math.floor(i / across) + rnd()) * GAP, turn: rnd() * 6.283, size: 0.7 + rnd() * 0.7, tall: 0.7 + rnd() * 0.8, leanX: 0, leanZ: 0, tone: rnd() }),
      // They come up in patches, a few at first.
      vertex: /* glsl */ `vec2 weed = weedAt(root); vec4 under = trace(root, 0.0), corn = cornAt(root); float much = weed.x + weed.y, dying = step(weed.x, weed.y), patch_ = 0.45 * vnoise(root * 0.13) + 0.55 * vnoise(root * 0.6 + 4.0);
        keep *= step(0.004, much) * step(0.5, landAt(root).r) * step(2.3, under.g) * step(hash21(aSpot.xy + 5.0), 0.15 + 1.25 * much * smoothstep(0.2, 0.62, patch_)) * (1.0 - smoothstep(30.0, 46.0, length(cameraPosition - vec3(root.x, 0.0, root.y)) + 8.0 * tone));
        p *= (0.25 + 0.95 * much) * vec3(1.0, 1.0 - 0.6 * dying, 1.0) * (1.0 - 0.5 * under.b);
        p.xz += sin(uWind * 1.7 + root.x + tone * 6.0) * 0.05 * p.y;
        lift = max(0.0, under.r) * 0.5;
        tint = weedColor(fract(aPart.x + tone * 0.35), max(dying, corn.y * 0.9)) * (0.5 + 1.1 * min(aPart.y * 2.2, 0.75));`,
    });
    this.mesh.receiveShadow = false;
  }

  update(farm: Farm, zoom: number): void {
    let any = false;
    farm.soils.forEach((s, i) => {
      const w = s.growths(farm.moment); weedsAre.uWeed.value[i]!.set(w.green, w.dying); this.weedy[i] = w.green + w.dying > 0.004; any ||= this.weedy[i]!;
      let was = this.seen[i];
      // All at once the first time. After that a slice each frame, since doing the lot would hold up the picture.
      const first = was?.soil !== s, rows = first ? DOTS : DOTS / 16;
      if (first) was = this.seen[i] = { soil: s, version: s.treated, row: 0 };
      else if (was!.row === DOTS && was!.version !== s.treated) { was!.version = s.treated; was!.row = 0; }
      if (was!.row === DOTS) return;
      const b = cornIs.uBox.value[i]!; s.picture((done.image.data as Uint8Array).subarray(i * DOTS * DOTS, (i + 1) * DOTS * DOTS), DOTS, b.x, b.z, (b.y - b.x) / DOTS, (b.w - b.z) / DOTS, was!.row, was!.row += rows);
      if (was!.row === DOTS) { done.addLayerUpdate(i); done.needsUpdate = true; }
    });
    this.mesh.visible = any && zoom < 40;
  }
}
