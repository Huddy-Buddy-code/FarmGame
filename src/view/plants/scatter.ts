/**
 * Small things lying about in their thousands: stalks, grass, clods. Only a
 * patch around the camera exists. As the camera moves, each piece that drops
 * off one side reappears on the other, always in the same spot in the world,
 * so there's no end to them and the count never grows.
 */
import * as THREE from "three";
import { NOISE } from "../kit";
import { Patch } from "../seen";
import type { Where } from "../seen";
import { shade } from "../sky/looks";
import { lying } from "../land/snow";
import { TRACE, traced } from "../land/trace";
import { soften } from "./treeshade";

/** Shared: the middle of the patch and how far out the view is, and the clock for things that move in the wind. */
export const scatterAt = { value: new THREE.Vector3() };
export const wind = { value: 0 };
/** Everything that thins out with distance, and how far up the camera can be before all of it is gone. */
const thinning: { mesh: THREE.Mesh; gone: number }[] = [];
/** Skip what's too small to see from here. The camera sits just under `zoom` above the ground. */
export function thin(zoom: number): void { for (const t of thinning) t.mesh.visible = zoom * 0.95 - 8 < t.gone; }

export const patches: Patch[] = [];
/** Hand over only the pieces in view. */
export function sift(zoom: number): void { for (const p of patches) p.update(scatterAt.value.x, scatterAt.value.y, 1 + zoom * 0.05); }

export interface Bit { x: number; z: number; turn: number; size: number; tall: number; leanX: number; leanZ: number; tone: number }

interface Options {
  /** Width of the patch in meters. Bits repeat at this spacing, so make it big. */
  across: number; count: number; shape: THREE.BufferGeometry;
  /** Where any of it can be. */
  where: Where;
  /** How far a piece reaches from its foot, its shadow included. */
  tall?: number;
  place: (i: number) => Bit | null;
  /** GLSL. Given `root`, `tone`, `keep`, `lift` and the local `p`, change them and `tint`. */
  vertex: string;
  /** Extra GLSL for the fragment color, after `tint` has been applied. */
  fragment?: string; head?: string; fragmentHead?: string; uniforms?: Record<string, THREE.IUniform>;
  /** Light it like the ground it stands on instead of by its own faces. */
  upright?: boolean;
  /** Too fine for contact shading, which would only smudge it: drawn last, and left out of the depth picture. */
  fine?: boolean;
  /** GLSL that shrinks bits away with distance. By default they thin out one by one, and are gone before the patch's edge. */
  fade?: string;
  /** GLSL for the fragment that throws away what isn't there. Its shadow has the same holes. */
  cutout?: string; shadow?: boolean;
  /** GLSL for which pieces cast none. */
  noShadow?: string;
}

export function scatter(o: Options): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(), spot: number[] = [], more: number[] = [];
  g.setAttribute("position", o.shape.attributes.position!); g.setAttribute("normal", o.shape.attributes.normal!); g.setIndex(o.shape.index);
  for (let i = 0; i < o.count; i++) { const b = o.place(i); if (b) { spot.push(b.x, b.z, b.turn, b.size); more.push(b.tall, b.leanX, b.leanZ, b.tone); } }
  if (o.shape.attributes.aPart) g.setAttribute("aPart", o.shape.attributes.aPart);
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, side: o.upright ? THREE.DoubleSide : THREE.FrontSide });
  const shape = (s: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }): void => {
    Object.assign(s.uniforms, traced, { uAt: scatterAt, uWind: wind, uSnow: shade.uSnow, uDeep: lying.uDeep }, o.uniforms);
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>
        attribute vec4 aSpot, aMore; uniform vec3 uAt; uniform float uWind, uSnow, uDeep; varying vec3 vTint; varying vec4 vMore; ${NOISE} ${TRACE} ${o.head ?? ""}`)
      .replace("#include <beginnormal_vertex>", o.upright ? "vec3 objectNormal = vec3(0.0, 1.0, 0.0);" : "vec3 objectNormal = vec3(cos(aSpot.z) * normal.x + sin(aSpot.z) * normal.z, normal.y, cos(aSpot.z) * normal.z - sin(aSpot.z) * normal.x);")
      .replace("#include <begin_vertex>", /* glsl */ `
        vec2 root = aSpot.xy + ${o.across.toFixed(1)} * floor((uAt.xy - aSpot.xy) / ${o.across.toFixed(1)} + 0.5), off = abs(root - uAt.xy);
        float keep = 1.0 - smoothstep(${(o.across * 0.42).toFixed(2)}, ${(o.across * 0.495).toFixed(2)}, max(off.x, off.y) + hash21(aSpot.xy) * ${(o.across * 0.05).toFixed(2)}), tone = aMore.w, lift = 0.0;
        ${o.fade ?? `keep *= smoothstep(0.0, 0.3, 1.0 - smoothstep(${(o.across * 0.36).toFixed(1)}, ${(o.across * 0.72).toFixed(1)}, length(cameraPosition - vec3(root.x, 0.0, root.y))) - 0.7 * hash21(aSpot.yx));`}
        vec3 p = position * vec3(aSpot.w, aSpot.w * aMore.x, aSpot.w); vec3 tint = vec3(1.0); vMore = vec4(0.0);
        p = vec3(cos(aSpot.z) * p.x + sin(aSpot.z) * p.z, p.y, cos(aSpot.z) * p.z - sin(aSpot.z) * p.x); p.xz += aMore.yz * p.y;
        aim(root);
        if (keep >= 0.02) { // no work for the ones too far out to show
        ${o.vertex}
        }
        vTint = tint;
        vec3 transformed = vec3(root.x, lift, root.y) + p * keep;
        if (keep < 0.02) transformed = vec3(root.x, -50.0, root.y);
        ${o.upright ? "#ifdef STANDARD\n vec2 tip = tipAt(root); vNormal = normalize((viewMatrix * vec4(-tip.x, 1.0, -tip.y, 0.0)).xyz);\n#endif" : ""}`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vTint; varying vec4 vMore; ${o.cutout ? TRACE : ""} ${o.fragmentHead ?? ""}`);
  };
  m.onBeforeCompile = (s) => {
    shape(s);
    s.fragmentShader = s.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>\ndiffuseColor.rgb = vTint; ${o.cutout ?? ""} ${o.fragment ?? ""}`);
    if (o.upright) s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;");
    soften(s);
  };
  // Without its own key, three.js would reuse one kind's shader for another.
  m.customProgramCacheKey = () => o.vertex + (o.fragment ?? "") + o.across;
  const mesh = new THREE.Mesh(g, m);
  patches.push(new Patch(mesh, o.across, spot, more, o.tall ?? 1.5, o.where));
  if (o.fine) { m.depthWrite = false; mesh.renderOrder = 1; }
  mesh.frustumCulled = false;
  if (o.fade === undefined) thinning.push({ mesh, gone: o.across * 0.72 });
  mesh.receiveShadow = !o.shadow;
  if (o.shadow) {
    const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    d.onBeforeCompile = (s) => { shape(s); if (o.noShadow) s.vertexShader = s.vertexShader.replace("if (keep < 0.02)", `if (keep < 0.02 || ${o.noShadow})`); s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", o.cutout ?? ""); };
    d.customProgramCacheKey = () => `shadow${o.vertex}${o.across}`;
    mesh.castShadow = true;
    mesh.customDepthMaterial = d;
  }
  return mesh;
}
