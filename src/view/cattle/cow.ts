/**
 * A cow on her feet, or off them. Her hooves are planted on the ground and stay
 * there until it's their turn to step; the legs bend however they have to in
 * between. Only the lying down is set out by hand.
 */
import * as THREE from "three";
import { chance } from "../../game/cattle/stock";
import type { Breed, Cow } from "../../game/cattle/herd";
import { BONES, DRAWN_IN, EAR, EYE, EYE_AT, HEAD_REST, HORN, NECK_REST, POLL, SWITCH, TAG, boneAt, cowShape, fur, furShape } from "./cowshape";
import type { BoneName, P3 } from "./cowshape";
import { NOISE } from "../kit";
import { shade } from "../sky/looks";
import { stand, stiffen } from "../land/relief";
import { soften } from "../plants/treeshade";

const smooth = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;

// ---- Coat --------------------------------------------------------------------

/** What one looks like. The breed sets most of it, and her number the rest, so she always looks the same. */
interface Looks {
  hide: THREE.Color; nose: string; shag: number; horns: boolean;
  /** How far down her face the white starts (9 for none), how wide it is to each side, and whether there's color round her left and right eye. */
  face: [number, number, number, number];
  /** White, 0 to 1: on her underline, crest and socks as a Hereford has it; in patches on her body; and hair by hair, as on a roan. Then how curly she is. */
  marks: [number, number, number, number];
}
/** The colors a breed comes in, the skin of her nose, and how long her hair grows, where 1 is ordinary. */
const COATS: Record<Breed, { hides: [string, string]; nose: string; shag: number }> = {
  angus: { hides: ["#211a16", "#151211"], nose: "#161413", shag: 0.95 }, red: { hides: ["#4c2a1c", "#2f1b14"], nose: "#5a352a", shag: 0.95 },
  hereford: { hides: ["#57301f", "#38201a"], nose: "#a8776a", shag: 1.15 }, baldy: { hides: ["#241b16", "#161312"], nose: "#2b2523", shag: 1 },
  simmental: { hides: ["#765030", "#4b2c1b"], nose: "#a5766a", shag: 0.8 }, charolais: { hides: ["#a08a6c", "#735c42"], nose: "#b08474", shag: 0.65 }, shorthorn: { hides: ["#4e271c", "#331a15"], nose: "#9a6a5e", shag: 1.1 },
};
function looksOf(cow: Cow): Looks {
  const r = (n: number): number => chance(cow.id, 40 + n), c = COATS[cow.breed], b = cow.breed, none = 9, own = r(4), eyes = r(5);
  const face: Looks["face"] = b === "hereford" ? [-0.02 + 0.03 * r(6), 1, Number(eyes < 0.18), Number(eyes > 0.88)]
    : b === "baldy" ? (own < 0.62 ? [0.02 * r(6), 1, Number(eyes < 0.4), Number(eyes > 0.25 && eyes < 0.6)] : [0.03, 0.045 + 0.04 * r(6), 0, 0])
    : b === "simmental" ? (own < 0.7 ? [0.01, 1, Number(eyes < 0.7), Number(eyes > 0.3)] : [0.02, 0.05 + 0.03 * r(6), 0, 0])
    : b === "shorthorn" ? (own < 0.4 ? [0.05, 0.05, 0, 0] : [none, 0, 0, 0])
    : [none, 0, 0, 0];
  const marks: Looks["marks"] = [b === "hereford" ? 1 : 0, b === "simmental" ? 0.35 + 0.65 * r(7) : b === "shorthorn" ? 0.45 * r(7) : 0, b === "shorthorn" ? 0.25 + 0.75 * r(8) : 0, b === "hereford" || b === "shorthorn" ? 0.7 + 0.3 * r(9) : 0.55 * r(9)];
  return { hide: new THREE.Color(c.hides[0]).lerp(new THREE.Color(c.hides[1]), r(1)), nose: c.nose, shag: c.shag * (0.85 + 0.3 * r(3)) * (cow.calf ? 1.25 : 1), horns: !cow.calf && r(2) < (b === "hereford" ? 0.4 : b === "shorthorn" ? 0.5 : b === "charolais" ? 0.25 : 0), face, marks };
}
/** How round she is, 0 to 1 and a little past: some are built that way, and a cow short of hay gets thin. */
const girth = (cow: Cow): number => chance(cow.id, 50) * 0.7 + (cow.grown ? clamp((cow.weight / cow.full - 0.8) * 2, 0, 0.4) : 0.1);

const near3 = (n: number): string => n.toFixed(3), is = (kind: number): string => `(vKind > ${kind - 0.5} && vKind < ${kind + 0.5})`;
/** Shared by her skin and her hair, so the two always match. */
const PATTERN = /* glsl */ `
  varying float vKind, vHair, vLayer; varying vec3 vRest, vRough;
  uniform vec3 uHide, uNose; uniform vec4 uFace, uMarks; uniform float uOwn, uCalf, uWet, uSnow, uFur; float shine; vec3 lean = vec3(0.0); ${NOISE}
  vec2 onFace(vec3 p){ vec2 d = p.xy - vec2(${near3(POLL[0])}, ${near3(POLL[1])}); const vec2 a = vec2(${Math.cos(HEAD_REST).toFixed(4)}, ${Math.sin(HEAD_REST).toFixed(4)}); return vec2(dot(d, a), dot(d, vec2(-a.y, a.x))); }
  // Hair lies back and down.
  vec3 lying(vec3 p){ return vec3(p.x * 0.8 + p.y * 0.55, p.y * 0.8 - p.x * 0.45, p.z); }
  float under(float edge, float d){ return smoothstep(edge, -edge, d); }
  /** How white a spot is. Edges wander a hand's width, and break up tuft by tuft instead of in steps. */
  float whiteAt(vec3 p, vec2 f, float tuft){
    float rag = (vRough.y - 0.5) * 0.06 + (tuft - 0.5) * 0.035, side = abs(p.z), w = 0.0;
    if (uFace.x < 5.0) {
      float wide = uFace.y + 0.05 * smoothstep(0.25, 0.42, f.x);
      w = under(0.014, uFace.x - f.x - rag) * step(1.0, p.x) * under(0.016, -f.y - 0.26 + rag) * under(0.014, side - wide + rag * 0.6);
      float eye = length(vec3(f - vec2(${near3(EYE_AT[0])}, ${near3(EYE_AT[1])}), side - ${near3(EYE_AT[2])}) * vec3(0.8, 1.0, 0.7)) + rag * 0.7;
      w *= 1.0 - under(0.012, eye - 0.066) * (p.z > 0.0 ? uFace.w : uFace.z);
    }
    if (uMarks.x > 0.5) {
      float own = 0.04 * sin(uOwn + p.x * 4.0);
      float sock = under(0.02, p.y - (p.x > 0.0 ? 0.36 : 0.42) + rag * 1.4 + own), belly = under(0.025, p.y - 0.64 - 0.05 * smoothstep(0.3, 0.7, p.x) + rag * 1.5) * under(0.03, side - 0.2) * step(-0.5, p.x);
      float throat = under(0.025, p.y - (1.0 - 0.75 * (1.25 - p.x)) + rag * 1.5) * step(0.55, p.x) * under(0.03, side - 0.13 + rag);
      float crest = under(0.02, side - 0.045 - 0.05 * smoothstep(0.7, 1.05, p.x) + rag) * smoothstep(1.1, 1.15, p.y + 0.21 * max(0.0, p.x - 0.62)) * smoothstep(0.4, 0.5, p.x + rag * 2.0);
      w = max(w, max(max(sock, belly), max(throat, crest)));
    }
    // Patches: more of them low down than along the back.
    if (uMarks.y > 0.0) w = max(w, under(0.05, 0.86 - 0.42 * uMarks.y - 0.16 * smoothstep(1.0, 0.45, p.y) - vRough.z + rag + 0.5 * smoothstep(0.7, 1.05, p.x)));
    return w;
  }
  vec3 hideAt(vec3 p){
    // Sun bleaches the back and flanks toward brown; legs and face stay dark.
    vec3 c = mix(uHide, uHide * mix(vec3(1.7, 1.42, 1.2), vec3(1.25, 1.27, 1.25), smoothstep(0.02, 0.06, uHide.r)) + vec3(0.004, 0.0025, 0.001), smoothstep(0.4, 0.8, vRough.x) * smoothstep(0.55, 0.95, p.y) * 0.6);
    return c * (0.84 + 0.32 * vRough.y) * mix(0.72, 1.0, smoothstep(0.25, 0.8, p.y));
  }
  /** A roan is reddest on her head and legs. */
  float roanAt(vec3 p){ return smoothstep(0.35, 0.65, p.y) * (1.0 - 0.8 * smoothstep(0.65, 1.15, p.x)); }
  vec3 whiteHair(){ return mix(vec3(0.46, 0.40, 0.32), vec3(0.62, 0.58, 0.51), vRough.y); }
  float mudAt(vec3 p){ return smoothstep(0.45, 0.02, p.y + 0.22 * (vRough.y - 0.5) + 0.16 * (vRough.x - 0.5)) * (0.5 + 0.35 * uWet); }
`;

/** Her skin with short hair on it, and the longer hair that stands off it. */
function coat(cow: Cow, look: Looks): [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] {
  const build = new THREE.Vector3(0, chance(cow.id, 51), chance(cow.id, 52)), breath = { value: 0 };
  const own = { uHide: { value: look.hide }, uNose: { value: new THREE.Color(look.nose) }, uFace: { value: look.face }, uMarks: { value: look.marks }, uOwn: { value: (cow.id * 7.31) % 97 }, uCalf: { value: cow.calf ? 1 : 0 }, uBreath: breath, uBuild: { value: build }, uShag: { value: look.shag }, uWet: shade.uWet, uSnow: shade.uSnow, ...fur };
  const make = (hair: boolean): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.7, alphaToCoverage: hair });
    m.customProgramCacheKey = () => (hair ? "cow hair" : "cow skin");
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, own);
      s.vertexShader = s.vertexShader.replace("#include <common>", /* glsl */ `#include <common>
          attribute float aKind, aHair; varying float vKind, vHair, vLayer; varying vec3 vRest, vRough; uniform vec3 uBuild; uniform float uBreath, uOwn, uLayers, uLong, uShag; ${hair ? "attribute float aLayer;" : ""} ${NOISE}`)
        .replace("#include <begin_vertex>", /* glsl */ `vKind = aKind; vRest = position; vHair = aHair; vLayer = 0.0;
          vRough = vec3(vnoise3((position + uOwn) * vec3(3.0, 3.5, 3.5)), vnoise3((position + uOwn) * vec3(9.0, 13.0, 13.0)), 0.75 * vnoise3((position + uOwn) * 2.6 + 9.0) + 0.25 * vnoise3((position + uOwn) * 6.0));
          vec3 transformed = position + normal * uBreath * 0.011 * smoothstep(0.62, 0.2, length((position - vec3(-0.12, 0.88, 0.0)) * vec3(1.0, 1.3, 0.6)));
          // No two are built alike: rounder in the rib, lower in the belly, heavier in the neck.
          float trunk = smoothstep(0.5, 0.75, position.y), mid = smoothstep(0.75, 0.1, abs(position.x + 0.05));
          transformed.z *= 1.0 + trunk * (0.17 * uBuild.x * mid + 0.14 * uBuild.z * smoothstep(0.45, 0.8, position.x) * smoothstep(1.2, 0.95, position.x));
          transformed.y -= 0.055 * uBuild.y * mid * mid * smoothstep(0.95, 0.6, position.y) * smoothstep(0.3, 0.55, position.y);
          ${hair ? /* glsl */ `vLayer = (uLayers + 1.0 - aLayer) / uLayers; // the tips first, so the card skips the hair and skin they hide
          vec3 back = position.x > 1.02 ? vec3(0.45, -0.75, 0.0) : vec3(-0.6, -0.75, 0.0);
          back -= normal * dot(back, normal);
          transformed += (normal * vLayer + back * vLayer * vLayer * 0.8) * aHair * uLong * uShag + normal * 0.003 * uLong; // a rougher shape than the skin, so held clear of it` : ""}`);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${PATTERN}`)
        .replace("#include <color_fragment>", hair ? HAIR : SKIN)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = shine;")
        .replace("#include <normal_fragment_maps>", "normal = normalize(normal + lean);")
        // Lit from behind, the ends of the hairs catch the sun.
        .replace("#include <opaque_fragment>", `{ float edge = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.0); outgoingLight += edge * (diffuseColor.rgb * 0.9 + 0.012) * (reflectedLight.indirectDiffuse + reflectedLight.directDiffuse) * step(vKind, 0.5) * 2.0; }
          #include <opaque_fragment>`);
      soften(s);
    };
    return m;
  };
  const skin = make(false);
  skin.userData.breath = breath; skin.userData.build = build;
  return [skin, make(true)];
}

/** One layer of hair: only the hairs, and locks of hair, that reach this far out. */
const HAIR = /* glsl */ `{
  if (vHair < 0.002) discard;
  vec3 p = vRest, lie = lying(p); float px = length(fwidth(p)), fine = 1.0 - smoothstep(0.003, 0.011, px);
  // Curly coats part into round locks, and straight ones into long ones.
  vec3 lock = mix(lie * vec3(13.0, 62.0, 62.0), lie * vec3(38.0, 58.0, 58.0), uMarks.w) + uOwn;
  float tuft = vnoise3(lock), strand = mix(0.5, vnoise3(lie * vec3(110.0, 330.0, 330.0)), fine);
  float tall = (0.5 + 0.65 * smoothstep(0.15, 0.85, tuft)) * (0.5 + 0.85 * strand), over = tall - vLayer;
  float a = clamp(over / max(fwidth(over), 0.02) + 0.5, 0.0, 1.0);
  if (a < 0.1) discard;
  vec2 f = onFace(p);
  float w = ${is(EAR)} ? 0.0 : whiteAt(p, f, tuft);
  w = max(w, uMarks.z * 0.85 * smoothstep(0.3, 0.7, strand * 0.75 + tuft * 0.25 + 0.5 * (vRough.x - 0.5)) * roanAt(p));
  vec3 c = mix(hideAt(p), whiteHair(), w);
  // Dark between the locks, and paler toward the tips.
  c *= mix(0.62, 1.16, vLayer) * (0.8 + 0.4 * strand);
  float mud = mudAt(p);
  c = mix(c, vec3(0.115, 0.080, 0.052) * (0.7 + 0.5 * tuft) * (1.0 - 0.5 * uWet), mud * 0.7);
  shine = mix(0.8 + 0.08 * w, 0.9, mud * 0.7) - 0.2 * uWet;
  lean = (vec3(tuft, vnoise3(lock + 40.0), strand) - 0.5) * 0.55;
  diffuseColor = vec4(c * (1.0 - 0.25 * uWet), a);
}`;

const SKIN = /* glsl */ `{
  vec3 p = vRest, lie = lying(p); vec2 f = onFace(p); float px = length(fwidth(p)), big = vRough.x, mid = vRough.y;
  float near = 1.0 - smoothstep(0.004, 0.014, px), hairs = 1.0 - smoothstep(0.0012, 0.005, px), covered = uFur * smoothstep(0.004, 0.015, vHair);
  float tuft = vnoise3(lie * vec3(34.0, 90.0, 90.0) + uOwn), hair = vnoise3(lie * vec3(120.0, 520.0, 520.0));
  float w = whiteAt(p, f, tuft);
  w = max(w, uMarks.z * 0.85 * smoothstep(0.3, 0.7, mix(0.5, tuft * 0.6 + hair * 0.4, near) + 0.5 * (big - 0.5)) * roanAt(p));
  if ${is(EAR)} w = 0.0;
  if ${is(SWITCH)} w = max(uMarks.x, step(0.6, uMarks.y));
  vec3 c = mix(hideAt(p), whiteHair(), w);
  c *= (1.0 + near * (0.55 * (tuft - 0.5)) + hairs * 0.5 * (hair - 0.5)) * (1.0 - 0.45 * covered);
  shine = 0.7 + 0.16 * mid + 0.08 * w - 0.22 * uWet; float bare = 0.0;
  // Bare skin at the muzzle, wet and finely pebbled, with the nostrils in it.
  float naked = smoothstep(0.435, 0.452, f.x + 0.35 * max(0.0, -f.y - 0.05) + 0.12 * (f.y + 0.02) + (mid - 0.5) * 0.01) * smoothstep(-0.125, -0.11, f.y);
  naked = max(naked, smoothstep(0.007, 0.002, abs(f.y + 0.086 + 0.1 * (f.x - 0.4))) * smoothstep(0.35, 0.44, f.x) * 0.7); // the lips
  vec2 hole = vec2((f.x - 0.484) * 0.8 + (abs(p.z) - 0.058) * 0.5, (abs(p.z) - 0.058) * 0.8 - (f.x - 0.484) * 0.35) / vec2(0.019, 0.012);
  float nostril = smoothstep(1.25, 0.7, length(hole)) * step(0.4, f.x) * step(-0.06, f.y);
  c = mix(c, uNose * (0.8 + 0.4 * mid), naked); c = mix(c, vec3(0.006, 0.004, 0.004), nostril); bare = naked;
  // Skin shows round the eye, and lashes shade it.
  float eye = length((vec3(f - vec2(${near3(EYE_AT[0])}, ${near3(EYE_AT[1])}), abs(p.z) - ${near3(EYE_AT[2])})) * vec3(1.0, 1.35, 1.0)); c = mix(c, vec3(0.018, 0.014, 0.012), smoothstep(0.038, 0.028, eye) * step(1.0, p.x) * 0.9);
  // Udder: bare and pink, or dark on a dark cow.
  float bag = (1.0 - uCalf) * smoothstep(1.06, 0.94, length((p - vec3(${near3(-0.5 + DRAWN_IN)}, 0.58, 0.0)) / vec3(0.185, 0.125, 0.135)));
  c = mix(c, mix(vec3(0.075, 0.05, 0.043), vec3(0.30, 0.15, 0.115), smoothstep(0.02, 0.05, uHide.r)) * (0.85 + 0.3 * mid), bag * 0.92); bare = max(bare, bag * 0.6);
  // Hooves, and the mud above them.
  float fx = p.x > 0.0 ? p.x - 0.5 : p.x + ${near3(0.7 - DRAWN_IN)}, hoof = smoothstep(0.004, -0.004, p.y - 0.078 + 0.32 * fx) * step(abs(p.z), 0.4), mud = mudAt(p);
  c = mix(c, vec3(0.040, 0.032, 0.026) * (0.7 + 0.6 * vnoise3(p * vec3(20.0, 160.0, 20.0))), hoof); bare = max(bare, hoof);
  c = mix(c, vec3(0.115, 0.080, 0.052) * (0.7 + 0.5 * tuft) * (1.0 - 0.5 * uWet), mud * 0.75);
  shine = mix(shine, 0.34, bare); shine = mix(shine, 0.9, mud * 0.7 * (1.0 - uWet));
  if ${is(EAR)} { c = mix(c, c * 0.8 + vec3(0.05, 0.03, 0.022), 0.4 * smoothstep(0.35, 0.7, tuft)); }
  if ${is(SWITCH)} { c *= 0.75 + 0.5 * tuft; }
  if ${is(EYE)} { c = vec3(0.010, 0.006, 0.004); shine = 0.07; }
  if ${is(TAG)} { c = vec3(0.72, 0.44, 0.03); shine = 0.45; }
  if ${is(HORN)} { c = mix(vec3(0.42, 0.34, 0.23), vec3(0.06, 0.045, 0.035), smoothstep(0.17, 0.225, abs(p.z)) * 0.85) * (0.85 + 0.3 * tuft); shine = 0.42; }
  lean = (vec3(tuft, vnoise3(lie * vec3(34.0, 90.0, 90.0) + 40.0 + uOwn), mid) - 0.5) * near * 0.24 * (1.0 - bare);
  diffuseColor.rgb = c * (1.0 - 0.25 * uWet);
}`;

// ---- Legs --------------------------------------------------------------------

interface Leg {
  front: boolean; side: 1 | -1; bones: THREE.Bone[]; /** Joints at rest: four, from the top. */ rest: P3[];
  /** Turn in the walk: hind foot, then the fore on the same side. */ beat: number;
  /** Where the hoof is planted, on the farm. */ x: number; z: number;
  /** Stepping: how far along (or -1), how long it takes, and where from. */ step: number; takes: number; fx: number; fz: number;
}
const angle = (a: P3, b: P3): number => Math.atan2(b[1] - a[1], b[0] - a[0]), gap = (a: P3, b: P3): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** The share of each stride a hoof is on the ground. */
const DUTY = 0.64;
/** How each part of a folded leg points when she's lying down, from the top joint. */
const FOLDED = { front: [-2.06, -0.3, -3.14], hind: [-0.5, -2.72, -0.02] };
/** The same skeleton at rest for every cow. */
const HIP = boneAt("hipR"), SHOULDER = boneAt("shoulderR"), BODY = boneAt("body");

export class CowModel {
  readonly root = new THREE.Group();
  private readonly bones = new Map<BoneName, THREE.Bone>();
  private readonly fine: THREE.SkinnedMesh; private readonly plain: THREE.SkinnedMesh;
  private readonly legs: Leg[];
  private readonly hair: THREE.SkinnedMesh;
  private readonly breath: { value: number }; private readonly build: THREE.Vector3;
  /** Calves are another shape, so growing up takes a new model. */
  readonly calf: boolean;
  private readonly inner: THREE.Group;
  private beat = Math.random();
  /** Height her nose is held at, and which way she's looking. */
  private nose = 1; private look = 0; private wantLook = 0; private glance = 0;
  private time = Math.random() * 100; private flick = 3; private swish = 0; private ear = 2; private twitch = 0; private earSide = 0;

  /** Meters gone since the last hoof came down, while nobody's looking, and which is next. */
  private since = 0; private nth = 0;

  constructor(readonly cow: Cow, /** Told where each hoof comes down. */ private readonly trod: (x: number, z: number) => void = () => {}) {
    const list = BONES.map((b) => { const o = new THREE.Bone(); o.name = b.name; this.bones.set(b.name, o); return o; });
    BONES.forEach((b, i) => { const p = b.parent ? boneAt(b.parent) : [0, 0, 0]; list[i]!.position.set(b.at[0] - p[0]!, b.at[1] - p[1]!, b.at[2] - p[2]!); if (b.parent) this.bones.get(b.parent)!.add(list[i]!); });
    const body = this.bones.get("body")!, look = looksOf(cow), [m, hair] = coat(cow, look), inner = this.inner = new THREE.Group();
    this.calf = cow.calf;
    this.breath = m.userData.breath as { value: number }; this.build = m.userData.build as THREE.Vector3;
    inner.scale.setScalar(cow.size); inner.add(body); inner.updateMatrixWorld(true);
    // Inverses are worked out with the cow at the origin, unscaled.
    const skeleton = new THREE.Skeleton(list, BONES.map((b) => new THREE.Matrix4().makeTranslation(-b.at[0], -b.at[1], -b.at[2])));
    const mesh = (shape: THREE.BufferGeometry, m: THREE.Material): THREE.SkinnedMesh => {
      const q = new THREE.SkinnedMesh(shape, m);
      q.bind(skeleton, new THREE.Matrix4()); q.castShadow = q.receiveShadow = true; q.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.2, 0.7, 0), 1.75);
      inner.add(q); return q;
    };
    this.fine = mesh(cowShape(cow.calf, true, look.horns), m); this.plain = mesh(cowShape(cow.calf, false, look.horns), m);
    this.hair = mesh(furShape(cow.calf), hair); this.hair.castShadow = false; this.fine.renderOrder = 0.1;
    if (cow.calf) this.bones.get("head")!.scale.setScalar(1.12); // all head and ears
    this.root.add(inner); stiffen(this.root);
    const leg = (front: boolean, side: 1 | -1, beat: number): Leg => {
      const names = (front ? ["shoulder", "elbow", "knee", "fetlock"] : ["hip", "stifle", "hock", "hind"]).map((n) => (n + (side > 0 ? "R" : "L")) as BoneName);
      return { front, side, beat, bones: names.map((n) => this.bones.get(n)!), rest: names.map(boneAt), x: 0, z: 0, step: -1, takes: 0.5, fx: 0, fz: 0 };
    };
    this.legs = [leg(false, -1, 0), leg(true, -1, 0.25), leg(false, 1, 0.5), leg(true, 1, 0.75)];
    this.plant();
  }

  /** Where a hoof belongs, under the shoulder or hip, `ahead` meters on. */
  private under(l: Leg, ahead = 0): { x: number; z: number } {
    const { x, z, h } = this.cow.pose, s = this.cow.size, a = l.rest[3]![0] * s + ahead, b = l.rest[3]![2] * s, c = Math.cos(h), n = Math.sin(h);
    return { x: x + c * a - n * b, z: z + n * a + c * b };
  }
  /** Tidy up after one that has left. */
  gone(): void { for (const q of [this.fine, this.hair]) (q.material as THREE.Material).dispose(); this.fine.skeleton.dispose(); }
  /** Stand square, all four hooves where they belong. */
  plant(): void { for (const l of this.legs) { const p = this.under(l); l.x = p.x; l.z = p.z; l.step = -1; } }

  /** Out of sight she isn't posed, but still leaves tracks. */
  stroll(dt: number): void {
    this.since += this.cow.speed * dt;
    if (this.since < 0.33 * this.cow.size) return;
    this.since = 0;
    const p = this.under(this.legs[this.nth++ % 4]!); this.trod(p.x, p.z);
  }

  /** Pick hooves up and put them down. */
  private walk(dt: number): void {
    const { cow } = this, v = cow.speed, s = cow.size, long = lerp(0.62, 1.42, Math.min(1, v / (1.1 * Math.sqrt(s)))) * s;
    if (cow.low > 0.5) { this.plant(); return; }
    if (v > 0.03) this.beat = (this.beat + (v * dt) / long) % 1;
    const lift = (l: Leg, takes: number): void => { l.step = 0; l.takes = clamp(takes, 0.2, 0.75); l.fx = l.x; l.fz = l.z; };
    for (const l of this.legs) {
      if (l.step >= 0) {
        l.step = Math.min(1, l.step + dt / l.takes);
        const left = (1 - l.step) * l.takes, to = this.under(l, v * left + (v > 0.03 ? (DUTY * long) / 2 : 0)), t = l.step * l.step * (3 - 2 * l.step);
        l.x = lerp(l.fx, to.x, t); l.z = lerp(l.fz, to.z, t);
        if (l.step >= 1) { l.step = -1; this.trod(l.x, l.z); }
      } else if (v > 0.03 && (this.beat - l.beat + 1) % 1 < 1 - DUTY && (this.beat - l.beat + 1) % 1 > 0.0) { const p = this.under(l, -0.1 * long); if ((p.x - l.x) * Math.cos(cow.pose.h) + (p.z - l.z) * Math.sin(cow.pose.h) > 0) lift(l, ((1 - DUTY) * long) / v); }
    }
    // Standing about or turning on the spot, she shifts whichever hoof is furthest out of place.
    const off = (l: Leg): number => { const p = this.under(l); return Math.hypot(p.x - l.x, p.z - l.z); };
    if (this.legs.every((l) => l.step < 0)) { const l = [...this.legs].sort((a, b) => off(b) - off(a))[0]!; if (off(l) > (v > 0.03 ? 0.62 : 0.11) * s) lift(l, 0.42); }
    for (const l of this.legs) if (off(l) > 1.6) { const p = this.under(l); l.x = p.x; l.z = p.z; l.step = -1; }
  }

  /** How each part of a leg points, and how far out to the side, to put its hoof where it's planted. */
  private bend(l: Leg, top: { x: number; y: number; z: number }): { at: [number, number, number]; out: number; toe: number } {
    const { x, z, h } = this.cow.pose, s = this.cow.size, dx = l.x - x, dz = l.z - z, [j, e, k, f] = l.rest as [P3, P3, P3, P3];
    const swing = l.step >= 0 ? Math.sin(l.step * Math.PI) : 0, tx = (dx * Math.cos(h) + dz * Math.sin(h)) / s, tz = (dz * Math.cos(h) - dx * Math.sin(h)) / s, ty = f[1] + swing * (l.front ? 0.1 : 0.085);
    const sideways = tz - top.z, drop = -Math.hypot(ty - top.y, sideways), out = Math.atan2(sideways, top.y - ty), restOut = Math.atan2(f[2] * l.side - j[2] * l.side, j[1] - f[1]) * l.side;
    const ox = tx - top.x - (f[0] - j[0]), T: [number, number] = [tx - top.x, drop];
    const two = (E: [number, number], a: number, b: number, to: [number, number]): [number, number] => {
      const d = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-3, Math.hypot(to[0] - E[0], to[1] - E[1]))), base = Math.atan2(to[1] - E[1], to[0] - E[0]), first = base + Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
      return [first, Math.atan2(E[1] + d * Math.sin(base) - E[1] - a * Math.sin(first), d * Math.cos(base) - a * Math.cos(first))];
    };
    const spin = (a: number, r: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];
    if (l.front) {
      const up = angle(j, e) + clamp(ox * 0.95, -0.42, 0.42) + swing * 0.3, E = spin(up, gap(j, e)), [a, b] = two(E, gap(e, k), gap(k, f), T);
      return { at: [up, a, b], out: out - restOut, toe: -swing * 0.9 + clamp(ox, -0.3, 0.3) * 0.35 };
    }
    const low = angle(k, f) + clamp(ox * 1.05, -0.5, 0.4) - swing * 0.55, c = spin(low, gap(k, f)), [a, b] = two([0, 0], gap(j, e), gap(e, k), [T[0] - c[0], T[1] - c[1]]);
    return { at: [a, b, low], out: out - restOut, toe: -swing * 0.8 + clamp(ox, -0.3, 0.3) * 0.35 };
  }

  /** `dt` is the herd's own time, 0 when the game is paused. */
  update(dt: number, close: boolean): void {
    const { cow, legs } = this, b = (n: BoneName): THREE.Bone => this.bones.get(n)!;
    this.inner.scale.setScalar(cow.size);
    this.fine.visible = this.hair.visible = close; this.plain.visible = !close;
    this.build.x = girth(cow);
    stand(this.root, cow.pose, 0.6 * cow.size, 0.7 * cow.size, 0.25);
    this.time += dt; const t = this.time;
    this.walk(dt);

    // Down on her knees first, then her hindquarters; up the other way round.
    const low = cow.low, going = cow.mood === "lie", front = going ? smooth(low, 0.02, 0.5) : smooth(low, 0, 0.55), rear = going ? smooth(low, 0.38, 0.98) : smooth(low, 0.45, 1), lean = smooth(low, 0.5, 1) * (cow.id % 2 ? 1 : -1);
    const move = Math.min(1, cow.speed / 0.9), bob = Math.sin(this.beat * Math.PI * 4) * 0.012 * move, angles = legs.map((l) => {
      const rest = l.rest[0]!, w = this.bend(l, { x: rest[0], y: rest[1] + bob, z: rest[2] }), fold = l.front ? front : rear, to = l.front ? FOLDED.front : FOLDED.hind;
      const at = w.at.map((a, i) => { let q = a; if (q > 0.6) q -= Math.PI * 2; return lerp(q, to[i]!, fold); }), under = !l.front && l.side === lean;
      const last = angle(l.rest[2]!, l.rest[3]!);
      return { l, at, out: lerp(w.out, l.front ? 0.05 * l.side : (under ? 0.1 : 0.62) * l.side, fold), toe: lerp(w.toe, (at[2]! - last) * 0.96, fold), fold };
    });
    // Her weight rests on whatever part of a leg is lowest, until her chest is on the ground.
    const hang = (want: boolean): number => {
      let most = 0, fold = 0;
      for (const { l, at, fold: f } of angles) { if (l.front !== want) continue; let y = 0; fold = f; [0.07, 0.05, 0.15].forEach((r, i) => { y += Math.sin(at[i]!) * gap(l.rest[i]!, l.rest[i + 1]!); most = Math.max(most, -y + (i === 2 ? lerp(r, 0.05, f) : r)); }); }
      return lerp(0.98 + bob, Math.max(most, 0.44), fold);
    };
    const hf = hang(true), hr = hang(false), pitch = Math.atan2(hf - hr, SHOULDER[0] - HIP[0]), body = b("body");
    body.rotation.set(lean * 0.13 + Math.sin(this.beat * Math.PI * 2) * 0.014 * move, 0, pitch);
    const mid = lerp(hr, hf, -HIP[0] / (SHOULDER[0] - HIP[0]));
    body.position.set(0, mid + (BODY[1] - 0.98) * Math.cos(pitch), lean * 0.03);
    b("pelvis").rotation.set(lean * 0.1, -clamp(cow.turn, -0.6, 0.6) * 0.16 + Math.sin(this.beat * Math.PI * 2) * 0.03 * move, 0);
    b("chest").rotation.set(0, clamp(cow.turn, -0.6, 0.6) * -0.16, 0);
    for (const { l, at, out, toe } of angles) {
      const [r0, r1, r2, r3] = l.rest as [P3, P3, P3, P3], d = [at[0]! - angle(r0, r1), at[1]! - angle(r1, r2), at[2]! - angle(r2, r3), toe] as const;
      l.bones[0]!.rotation.set(-out, 0, d[0] - pitch); l.bones[1]!.rotation.z = d[1] - d[0]; l.bones[2]!.rotation.z = d[2] - d[1]; l.bones[3]!.rotation.z = d[3] - d[2];
    }
    this.head(dt, t, pitch, mid, low);
    this.fuss(dt, t, low);
    this.breath.value = Math.sin(t * (cow.calf ? 2.6 : 1.9)) * 0.5 + 0.5;
  }

  /** Head and neck: down to graze, over the tank to drink, up to look about. */
  private head(dt: number, t: number, pitch: number, mid: number, low: number): void {
    const { cow } = this, b = (n: BoneName): THREE.Bone => this.bones.get(n)!, eating = cow.mood === "graze" && low < 0.05, at = eating ? 0.045 : cow.mood === "drink" ? 0.56 : cow.mood === "feed" ? 0.62 + 0.2 * Math.sin(t * 0.13 + cow.id) : cow.mood === "walk" ? 0.92 : low > 0.5 ? 0.46 + 0.07 * Math.sin(t * 0.05 + cow.id) : 1.0 + 0.12 * Math.sin(t * 0.21 + cow.id);
    this.nose += (at - this.nose) * (1 - Math.exp(-dt * (at < this.nose ? 1.5 : 1.9)));
    if ((this.glance -= dt) < 0) { this.glance = eating ? 1.2 + Math.random() * 2.5 : 3 + Math.random() * 8; this.wantLook = (Math.random() - 0.5) * (eating ? 0.75 : cow.mood === "drink" ? 0.1 : cow.mood === "walk" ? 0.3 : 1.5); }
    this.look += (this.wantLook - cow.turn * 0.4 - this.look) * (1 - Math.exp(-dt * (eating ? 1.6 : 1.3)));
    // Tearing off grass is a tug and a swing; the rest is chewing.
    const down = smooth(0.7 - this.nose, 0, 0.6) * (eating ? 1 : 0), tug = down * Math.pow(Math.max(0, Math.sin(t * 5.1)), 3), chew = cow.mood === "walk" || cow.mood === "drink" ? 0 : eating ? 0.6 : Math.sin(t * 0.09 + cow.id * 2) > -0.4 ? 1 : 0;
    const nod = Math.sin(this.beat * Math.PI * 4 + 0.8) * 0.05 * Math.min(1, cow.speed), y = this.nose + tug * 0.035, tip = lerp(-1.3, -0.62, smooth(y, 0.05, 1.25)) + nod * 0.5 + tug * 0.13;
    const base = mid + (1.07 - 0.98) + Math.sin(pitch) * 0.62, neck = Math.min(Math.asin(clamp((y - Math.sin(tip) * 0.5 - base) / 0.6, -0.97, 0.85)), pitch + 0.42) + nod, // only so far back against her withers
      curve = 0.16 * (1 - smooth(neck, -0.6, 0.4)) + 0.1;
    // Spread out along the neck: a little more at the bottom than the top.
    const n1 = neck - curve - NECK_REST, n2 = neck + curve - NECK_REST, h = tip - HEAD_REST;
    b("neck").rotation.set(0, -this.look * 0.4, n1 - pitch); b("nape").rotation.set(0, -this.look * 0.35, n2 - n1); b("head").rotation.set(Math.sin(t * 0.4 + cow.id) * 0.04, -this.look * 0.3, h - n2);
    b("jaw").rotation.set(0, Math.sin(t * 6.2) * 0.05 * chew, -(0.035 + 0.045 * Math.cos(t * 6.2)) * chew);
  }

  /** Flies: a swish of the tail, a flick of an ear. */
  private fuss(dt: number, t: number, low: number): void {
    const b = (n: BoneName): THREE.Bone => this.bones.get(n)!;
    if ((this.flick -= dt) < 0) { this.flick = 2 + Math.random() * 9; this.swish = 1.7; }
    if ((this.ear -= dt) < 0) { this.ear = 1 + Math.random() * 6; this.twitch = 0.45; this.earSide = Math.random() < 0.5 ? 1 : -1; }
    this.swish = Math.max(0, this.swish - dt); this.twitch = Math.max(0, this.twitch - dt);
    const s = Math.sin(Math.min(1, (1.7 - this.swish) / 1.7) * Math.PI), a = Math.sin(this.swish * 7.4) * s, calm = Math.sin(t * 0.9 + this.cow.id) * 0.05 + Math.sin(this.beat * Math.PI * 2) * 0.09 * Math.min(1, this.cow.speed), bodyTip = b("body").rotation.z;
    b("tail0").rotation.set(a * 0.42 + calm, 0, -bodyTip); b("tail1").rotation.set(a * 0.5 + calm, 0, -0.2 * low); b("tail2").rotation.set(Math.sin(this.swish * 7.4 + 0.7) * s * 0.75 + calm, 0, -0.75 * low); b("tail3").rotation.set(Math.sin(this.swish * 7.4 + 1.4) * s * 0.8, 0, -0.65 * low);
    for (const side of [1, -1] as const) { const k = side === this.earSide ? Math.sin((this.twitch / 0.45) * Math.PI * 3) * (this.twitch > 0 ? 0.5 : 0) : 0; b(side > 0 ? "earR" : "earL").rotation.set(k * 0.6 * side, (Math.sin(t * 0.31 + side + this.cow.id) * 0.18 + k) * side, 0); }
  }
}
