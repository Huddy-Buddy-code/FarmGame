/**
 * A cow on her feet, or off them. Her hooves are planted on the ground and stay
 * there until it's their turn to step; the legs bend however they have to in
 * between. Only the lying down is set out by hand.
 */
import * as THREE from "three";
import type { Breed, Cow } from "../../game/cattle/herd";
import { BONES, EAR, EYE, HEAD_REST, NECK_REST, POLL, SWITCH, TAG, boneAt, cowShape } from "./cowshape";
import type { BoneName, P3 } from "./cowshape";
import { NOISE } from "../kit";
import { shade } from "../sky/looks";
import { stand, stiffen } from "../land/relief";
import { soften } from "../plants/treeshade";

const smooth = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;

// ---- Coat --------------------------------------------------------------------

/** Main color, how much of her is white (0 none, 1 just the face, 2 a proper Hereford), and her nose. */
const COATS: Record<Breed, { hide: string; white: number; nose: string }> = {
  angus: { hide: "#1b1715", white: 0, nose: "#161413" }, red: { hide: "#46291c", white: 0, nose: "#4a2a22" },
  hereford: { hide: "#4b2e20", white: 2, nose: "#a8776a" }, baldy: { hide: "#1c1816", white: 1, nose: "#2b2523" },
};

function coat(cow: Cow): THREE.MeshStandardMaterial {
  const c = COATS[cow.breed], m = new THREE.MeshStandardMaterial({ roughness: 0.7 });
  const own = { uHide: { value: new THREE.Color(c.hide) }, uNose: { value: new THREE.Color(c.nose) }, uWhite: { value: c.white }, uOwn: { value: cow.id * 7.31 }, uCalf: { value: cow.calf ? 1 : 0 }, uBreath: { value: 0 } };
  m.userData.breath = own.uBreath;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own, { uWet: shade.uWet, uSnow: shade.uSnow });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aKind; varying float vKind; varying vec3 vRest; uniform float uBreath;")
      .replace("#include <begin_vertex>", `vKind = aKind; vRest = position;
        vec3 transformed = position + objectNormal * uBreath * 0.011 * smoothstep(0.62, 0.2, length((position - vec3(-0.12, 0.88, 0.0)) * vec3(1.0, 1.3, 0.6)));`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", /* glsl */ `#include <common>
        varying float vKind; varying vec3 vRest; uniform vec3 uHide, uNose; uniform float uWhite, uOwn, uCalf, uWet, uSnow; float shine; vec3 lean = vec3(0.0); ${NOISE}
        vec2 onFace(vec3 p){ vec2 d = p.xy - vec2(${POLL[0].toFixed(3)}, ${POLL[1].toFixed(3)}); const vec2 a = vec2(${Math.cos(HEAD_REST).toFixed(4)}, ${Math.sin(HEAD_REST).toFixed(4)}); return vec2(dot(d, a), dot(d, vec2(-a.y, a.x))); }`)
      .replace("#include <color_fragment>", /* glsl */ `{
        vec3 p = vRest, q = p + uOwn; vec2 f = onFace(p); float px = length(fwidth(p));
        float big = vnoise3(q * vec3(3.0, 3.5, 3.5)), mid = vnoise3(q * vec3(9.0, 13.0, 13.0)), near = 1.0 - smoothstep(0.004, 0.014, px), hairs = 1.0 - smoothstep(0.0012, 0.005, px);
        // Hair lies back and down, in tufts.
        vec3 lie = vec3(p.x * 0.8 + p.y * 0.55, p.y * 0.8 - p.x * 0.45, p.z);
        float tuft = vnoise3(lie * vec3(34.0, 90.0, 90.0) + uOwn), hair = vnoise3(lie * vec3(120.0, 520.0, 520.0));
        vec3 hide = uHide;
        // Sun bleaches the back and flanks toward brown; legs and face stay dark.
        hide = mix(hide, hide * mix(vec3(1.7, 1.45, 1.25), vec3(1.35, 1.4, 1.4), step(0.05, uHide.r)) + vec3(0.004, 0.0025, 0.001), smoothstep(0.45, 0.85, big) * smoothstep(0.55, 0.95, p.y) * 0.5);
        hide *= 0.86 + 0.28 * mid;
        // White: the face, and on a Hereford the crest, the underline, the socks and the brush of the tail as well.
        float rag = (vnoise3(q * 16.0) - 0.5) * 0.07 + (tuft - 0.5) * 0.03, w = 0.0;
        if (uWhite > 0.5) {
          w = smoothstep(-0.012, 0.012, f.x - 0.0 + rag + 0.03 * sin(uOwn)) * step(1.0, p.x) * smoothstep(0.30, 0.27, -f.y);
          if (uWhite > 1.5) {
            float sock = smoothstep(0.012, -0.012, p.y - 0.40 + rag * 1.4 + 0.05 * sin(uOwn + p.x * 4.0)), belly = smoothstep(0.02, -0.02, p.y - 0.665 - 0.05 * smoothstep(0.3, 0.7, p.x) + rag * 1.5) * step(abs(p.z), 0.19) * step(-0.55, p.x);
            float throat = smoothstep(0.02, -0.02, p.y - (1.06 - 0.86 * (1.25 - p.x)) + rag * 1.5 + 0.055) * step(0.55, p.x) * smoothstep(0.17, 0.12, abs(p.z)), crest = smoothstep(0.035, 0.02, abs(p.z) + rag * 0.5) * smoothstep(1.13, 1.17, p.y + 0.21 * (p.x - 0.62) * step(0.62, p.x)) * smoothstep(0.42, 0.55, p.x);
            w = max(w, max(max(sock, belly), max(throat, crest)));
          }
        }
        if (vKind > ${EAR - 0.5} && vKind < ${EAR + 0.5}) w = 0.0;
        if (vKind > ${SWITCH - 0.5} && vKind < ${SWITCH + 0.5}) w = step(1.5, uWhite);
        vec3 white = mix(vec3(0.50, 0.43, 0.34), vec3(0.62, 0.58, 0.51), mid);
        vec3 c = mix(hide, white, w);
        c *= 1.0 + near * (0.55 * (tuft - 0.5)) + hairs * 0.5 * (hair - 0.5);
        shine = 0.7 + 0.16 * mid + 0.08 * w - 0.22 * uWet; float bare = 0.0;
        // Bare skin at the muzzle, wet and finely pebbled, with the nostrils in it.
        float naked = smoothstep(0.445, 0.462, f.x + 0.35 * max(0.0, -f.y - 0.05) + 0.12 * (f.y + 0.02) + (mid - 0.5) * 0.01) * smoothstep(-0.115, -0.1, f.y);
        naked = max(naked, smoothstep(0.012, 0.004, abs(f.y + 0.078 + 0.1 * (f.x - 0.4))) * smoothstep(0.36, 0.40, f.x) * 0.8); // the lips
        vec2 hole = vec2((f.x - 0.483) * 0.8 + (abs(p.z) - 0.045) * 0.5, (abs(p.z) - 0.045) * 0.8 - (f.x - 0.483) * 0.35) / vec2(0.017, 0.011);
        float nostril = smoothstep(1.25, 0.7, length(hole)) * step(0.4, f.x) * step(-0.06, f.y);
        c = mix(c, uNose * (0.8 + 0.4 * mid), naked); c = mix(c, vec3(0.006, 0.004, 0.004), nostril); bare = naked;
        // Skin shows round the eye, and lashes shade it.
        float eye = length((vec3(f - vec2(0.158, -0.012), abs(p.z) - 0.086)) * vec3(1.0, 1.35, 1.0)); c = mix(c, vec3(0.018, 0.014, 0.012), smoothstep(0.034, 0.025, eye) * step(1.0, p.x) * 0.9);
        // Udder: bare and pink, or dark on a dark cow.
        float bag = (1.0 - uCalf) * smoothstep(1.06, 0.94, length((p - vec3(-0.5, 0.58, 0.0)) / vec3(0.185, 0.125, 0.135)));
        c = mix(c, mix(vec3(0.30, 0.15, 0.115), vec3(0.075, 0.05, 0.043), step(uWhite, 1.5) * step(uHide.r, 0.05)) * (0.85 + 0.3 * mid), bag * 0.92); bare = max(bare, bag * 0.6);
        // Hooves, and the mud above them.
        float fx = p.x > 0.0 ? p.x - 0.5 : p.x + 0.7, hoof = smoothstep(0.004, -0.004, p.y - 0.078 + 0.32 * fx) * step(abs(p.z), 0.4);
        float mud = smoothstep(0.45, 0.02, p.y + 0.22 * (mid - 0.5) + 0.16 * (big - 0.5)) * (0.5 + 0.35 * uWet);
        c = mix(c, vec3(0.040, 0.032, 0.026) * (0.7 + 0.6 * vnoise3(p * vec3(20.0, 160.0, 20.0))), hoof); bare = max(bare, hoof);
        c = mix(c, vec3(0.115, 0.080, 0.052) * (0.7 + 0.5 * tuft) * (1.0 - 0.5 * uWet), mud * 0.75);
        shine = mix(shine, 0.34, bare); shine = mix(shine, 0.9, mud * 0.7 * (1.0 - uWet));
        if (vKind > ${EAR - 0.5} && vKind < ${EAR + 0.5}) { float in_ = gl_FrontFacing ? 0.0 : 1.0; c = mix(c, c * 0.8 + vec3(0.05, 0.03, 0.022), 0.4 * smoothstep(0.35, 0.7, tuft)); }
        if (vKind > ${SWITCH - 0.5} && vKind < ${SWITCH + 0.5}) { c *= 0.75 + 0.5 * tuft; }
        if (vKind > ${EYE - 0.5} && vKind < ${EYE + 0.5}) { c = vec3(0.010, 0.006, 0.004); shine = 0.07; }
        if (vKind > ${TAG - 0.5}) { c = vec3(0.72, 0.44, 0.03); shine = 0.45; }
        // Lit from behind, the ends of the hairs catch the sun.
        lean = (vec3(tuft, vnoise3(lie * vec3(34.0, 90.0, 90.0) + 40.0 + uOwn), mid) - 0.5) * near * 0.24 * (1.0 - bare);
        diffuseColor.rgb = c * (1.0 - 0.25 * uWet);
      }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = shine;")
      .replace("#include <normal_fragment_maps>", "normal = normalize(normal + lean);")
      .replace("#include <opaque_fragment>", `{ float edge = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.0); outgoingLight += edge * (diffuseColor.rgb * 0.9 + 0.012) * (reflectedLight.indirectDiffuse + reflectedLight.directDiffuse) * step(vKind, 0.5) * 2.0; }
        #include <opaque_fragment>`);
    soften(s);
  };
  return m;
}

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
  private readonly breath: { value: number };
  /** Calves are another shape, so growing up takes a new model. */
  readonly calf: boolean;
  private readonly inner: THREE.Group;
  private beat = Math.random();
  /** Height her nose is held at, and which way she's looking. */
  private nose = 1; private look = 0; private wantLook = 0; private glance = 0;
  private time = Math.random() * 100; private flick = 3; private swish = 0; private ear = 2; private twitch = 0; private earSide = 0;

  constructor(readonly cow: Cow) {
    const list = BONES.map((b) => { const o = new THREE.Bone(); o.name = b.name; this.bones.set(b.name, o); return o; });
    BONES.forEach((b, i) => { const p = b.parent ? boneAt(b.parent) : [0, 0, 0]; list[i]!.position.set(b.at[0] - p[0]!, b.at[1] - p[1]!, b.at[2] - p[2]!); if (b.parent) this.bones.get(b.parent)!.add(list[i]!); });
    const body = this.bones.get("body")!, m = coat(cow), inner = this.inner = new THREE.Group();
    this.calf = cow.calf;
    this.breath = m.userData.breath as { value: number };
    inner.scale.setScalar(cow.size); inner.add(body); inner.updateMatrixWorld(true);
    // Inverses are worked out with the cow at the origin, unscaled.
    const skeleton = new THREE.Skeleton(list, BONES.map((b) => new THREE.Matrix4().makeTranslation(-b.at[0], -b.at[1], -b.at[2])));
    const mesh = (fine: boolean): THREE.SkinnedMesh => {
      const q = new THREE.SkinnedMesh(cowShape(cow.calf, fine), m);
      q.bind(skeleton, new THREE.Matrix4()); q.castShadow = q.receiveShadow = true; q.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.2, 0.7, 0), 1.75);
      inner.add(q); return q;
    };
    this.fine = mesh(true); this.plain = mesh(false);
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
  gone(): void { (this.fine.material as THREE.Material).dispose(); this.fine.skeleton.dispose(); }
  /** Stand square, all four hooves where they belong. */
  plant(): void { for (const l of this.legs) { const p = this.under(l); l.x = p.x; l.z = p.z; l.step = -1; } }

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
        if (l.step >= 1) l.step = -1;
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
    this.fine.visible = close; this.plain.visible = !close;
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
