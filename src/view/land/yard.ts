/**
 * What years of use have done to the farmyard. Two pictures of it are painted
 * from where things stand, and painted again when something moves:
 * wear (gravel at the doors, oil, wheel-packed lanes) and growth (trampled
 * grass, bare shade under trees, mown lawn). The ground and the grass read them.
 * Weeds stand wherever nothing drives and nothing mows.
 */
import * as THREE from "three";
import { KINDS } from "../../game/buildings";
import type { Building } from "../../game/buildings";
import { YARD_TREES } from "../../game/config";
import { footprint } from "../../game/farm";
import type { Farm } from "../../game/farm";
import { GRASS } from "./grass";
import { NOISE, seeded } from "../kit";
import { shade, SNOW } from "../sky/looks";
import { scatter, wind } from "../plants/scatter";
import { soften } from "../plants/treeshade";
import { Crowd, crowds } from "../seen";

/** The ground the pictures cover, and their dots per meter. */
const X0 = -100, Z0 = -72, W = 128, D = 136, DOT = 8;
/** The middle of the yard, where all the lanes meet. */
const HUB = { x: -42, z: -25 };

function picture(): { g: CanvasRenderingContext2D } {
  const c = document.createElement("canvas"); c.width = W * DOT; c.height = D * DOT;
  return { g: c.getContext("2d")! };
}
const wear = picture(), growth = picture();
/** Both, one above the other, since the ground has no room for two. */
const both = document.createElement("canvas"); both.width = W * DOT; both.height = D * DOT * 2;
const bothT = new THREE.CanvasTexture(both); bothT.flipY = false; bothT.generateMipmaps = false; bothT.minFilter = bothT.magFilter = THREE.LinearFilter;

export const yarded = { tYard: { value: bothT } };
/** wear: r = crushed stone, g = oil, b = packed by wheels. growth: r = trampled, g = leaf litter, b = lawn. */
export const YARD_GL = /* glsl */ `uniform sampler2D tYard;
  vec2 yardUv(vec2 w){ return (w - vec2(${X0.toFixed(1)}, ${Z0.toFixed(1)})) / vec2(${W.toFixed(1)}, ${D.toFixed(1)}); }
  float yardIn(vec2 u){ return step(0.0, min(min(u.x, u.y), min(1.0 - u.x, 1.0 - u.y))); }
  vec3 yardAt(vec2 w, float half_){ vec2 u = yardUv(w); return textureLod(tYard, vec2(u.x, (clamp(u.y, 0.0005, 0.9995) + half_) * 0.5), 0.0).rgb * yardIn(u); }
  vec3 wearAt(vec2 w){ return yardAt(w, 0.0); }
  vec3 growthAt(vec2 w){ return yardAt(w, 1.0); }`;

const near = (b: Building): boolean => b.x > X0 && b.x < X0 + W && b.z > Z0 && b.z < Z0 + D;

/** Repaint, if anything has moved since last time. */
let painted = "";
export function paintYard(farm: Farm): void {
  const parked = farm.units.filter((m) => !farm.shedAt(m.home)), key = farm.built + parked.map((m) => `${m.home.x.toFixed(1)},${m.home.z.toFixed(1)},${m.home.h.toFixed(2)}`).join(";");
  if (key === painted) return;
  painted = key;
  const rnd = seeded(12);
  for (const { g } of [wear, growth]) {
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "source-over"; g.filter = "none";
    g.fillStyle = "#000"; g.fillRect(0, 0, W * DOT, D * DOT);
    g.setTransform(DOT, 0, 0, DOT, -X0 * DOT, -Z0 * DOT); g.globalCompositeOperation = "lighten"; g.lineCap = "round"; g.lineJoin = "round";
  }
  const w = wear.g, soft = (g: CanvasRenderingContext2D, m: number): void => { g.filter = `blur(${m * DOT}px)`; };
  const blob = (g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, r, r * (0.6 + rnd() * 0.5), rnd() * 3, 0, 6.3); g.fill(); };
  /** Work in a building's own frame: x out of the front, y to its right. */
  const at = (g: CanvasRenderingContext2D, p: { x: number; z: number; h: number }, draw: () => void): void => { g.save(); g.translate(p.x, p.z); g.rotate(p.h); draw(); g.restore(); };

  // Lanes from the middle of the yard to every door, and out of its gates.
  soft(w, 0.7); w.strokeStyle = "#0000ff"; w.lineWidth = 2.6;
  const lane = (x: number, z: number, h: number): void => {
    const d = Math.hypot(x - HUB.x, z - HUB.z) * 0.45;
    w.beginPath(); w.moveTo(HUB.x, HUB.z); w.quadraticCurveTo(x + Math.cos(h) * d, z + Math.sin(h) * d, x, z); w.stroke();
  };
  for (const [x, z, h] of [[-34, -22, -0.3], [-40, -13, -1.6], [-47, -30, 0.8], [-62, -14, 0]] as const) lane(x, z, h);
  for (const b of farm.buildings) {
    if (!near(b)) continue;
    const k = KINDS[b.kind], c = Math.cos(b.h), s = Math.sin(b.h), spots = k.bays ? Array.from({ length: k.bays }, (_, i) => [k.d / 2 + 1, (i - (k.bays - 1) / 2) * 5.6] as const) : [[k.spot!.f, k.spot!.s] as const];
    for (const [f, q] of spots) lane(b.x + c * f - s * q, b.z + s * f + c * q, b.h + (k.bays ? 0 : k.spot!.h));
  }

  for (const b of farm.buildings) if (near(b)) at(w, b, () => {
    const k = KINDS[b.kind];
    // Stone hauled in where it would otherwise be a mudhole.
    soft(w, 1); w.fillStyle = "#ff0000";
    if (k.bays || b.kind === "shop") w.fillRect(k.d / 2 - 1, -k.w / 2, 5.4, k.w);
    else if (b.kind === "fuel") { w.fillRect(-2.2, -3.2, 5, 6.4); w.fillRect(2, -4.6, 5.6, 9.2); }
    else if (b.kind === "wash") { w.fillRect(1.6, -6.9, 8.2, 13.8); w.fillRect(-1.7, -3.3, 4, 6.6); }
    else w.fillRect(-4.6, -7.2, 14, 13.4);
    // Drips and spills, worst where machines stand to be worked on.
    soft(w, 0.12);
    const drip = (f: number, q: number, n: number, spread: number, big: number): void => { for (let i = 0; i < n; i++) blob(w, f + (rnd() - 0.5) * spread, q + (rnd() - 0.5) * spread, 0.1 + big * rnd() ** 2.5, `rgb(0,${Math.round(90 + rnd() * 165)},0)`); };
    if (k.bays) for (let i = 0; i < k.bays; i++) drip(k.d / 2 + 2, (i - (k.bays - 1) / 2) * 5.6, 5, 2.4, 0.4);
    if (b.kind === "shop") { drip(8.4, 1.5, 26, 5.5, 0.9); drip(5.8, -3, 8, 3, 0.5); }
    if (b.kind === "fuel") { drip(2.6, -0.8, 16, 2.6, 0.6); drip(5.6, -0.4, 10, 3, 0.4); }
  });

  const g = growth.g;
  // Lawn round the house, inside the garden fence.
  soft(g, 0.5); g.fillStyle = "#0000ff"; g.beginPath(); g.roundRect(-79, 8, 26, 25.4, 5); g.fill();
  // Bare, leaf-strewn ground in the shade of every tree.
  for (const [x, z, h, kind] of YARD_TREES) { soft(g, h * 0.05); blob(g, x, z, h * (kind === "fir" ? 0.2 : 0.26), "#00ff00"); }
  // Grass gives up under whatever stands on it, tires first.
  for (const m of parked) at(g, m.home, () => {
    const [f0, s0, f1, s1] = footprint(m);
    soft(g, 0.35); g.fillStyle = "#8c0000"; g.fillRect(f0 - 0.2, s0 - 0.2, f1 - f0 + 0.4, s1 - s0 + 0.4);
    soft(g, 0.2); g.fillStyle = "#ff0000"; for (let i = 0; i < 5; i++) blob(g, f0 + rnd() * (f1 - f0), s0 + rnd() * (s1 - s0), 0.25 + rnd() * 0.35, "#ff0000");
  });
  // A worn step at the house, the woodpile, the stock tank and the mailbox.
  soft(g, 0.4); for (const [x, z, r] of [[-66.5, 29.6, 1.5], [-59, 18.4, 1.3], [-76, -8.4, 2.6], [-45.6, -52, 1], [-75, -13, 1.2]] as const) blob(g, x, z, r, "#ff0000");
  const b = both.getContext("2d")!; b.drawImage(wear.g.canvas, 0, 0); b.drawImage(growth.g.canvas, 0, D * DOT);
  bothT.needsUpdate = true;
}

// ---- Weeds -------------------------------------------------------------------

export interface Weed { x: number; z: number; size: number }

/** Weeds along a line, thick in some spots and missing in others. (nx, nz) is the open side. */
export function weedLine(out: Weed[], x0: number, z0: number, x1: number, z1: number, nx: number, nz: number, rnd: () => number, thick = 1): void {
  const len = Math.hypot(x1 - x0, z1 - z0), phase = rnd() * 50;
  for (let i = 0; i < len * 7 * thick; i++) {
    const t = rnd(), here = 0.5 + 0.3 * Math.sin(t * len * 0.9 + phase) + 0.2 * Math.sin(t * len * 2.3 + phase * 2);
    if (rnd() > here * 1.15) continue;
    const off = 0.06 + 0.75 * rnd() ** 2;
    out.push({ x: x0 + (x1 - x0) * t + nx * off, z: z0 + (z1 - z0) * t + nz * off, size: (0.45 + 0.75 * rnd() * here) * (1.15 - 0.5 * off) });
  }
}
/** Weeds in a ring, for tanks, posts and tree trunks. `gap` leaves out the side facing +z. */
export function weedRing(out: Weed[], x: number, z: number, r: number, rnd: () => number, thick = 1, gap = false): void {
  for (let i = 0; i < Math.ceil(r * 40 * thick); i++) {
    const a = rnd() * 6.283, d = r + 0.05 + 0.5 * Math.min(1, r) * rnd() ** 2;
    if (gap && Math.sin(a) > 0.45) continue;
    out.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, size: 0.4 + 0.7 * rnd() });
  }
}

let clump: THREE.BufferGeometry | null = null, leafy: THREE.MeshStandardMaterial | null = null;
/** One clump: long bent blades, a few seed stalks, and broad leaves at the bottom. aPart: 0, 1 and 2. */
function weedShape(blades: number, stalks: number, leaves: number): THREE.BufferGeometry {
  const rnd = seeded(31), pos: number[] = [], part: number[] = [], idx: number[] = [];
  const blade = (h: number, reach: number, wide: number, kind: number, full: number): void => {
    const a = rnd() * 6.283, c = Math.cos(a), s = Math.sin(a), ox = (rnd() - 0.5) * 0.24, oz = (rnd() - 0.5) * 0.24, base = pos.length / 3;
    for (const [t, side] of [[0, -1], [0, 1], [0.35, -1], [0.35, 1], [0.7, -1], [0.7, 1], [1, 0]] as const) {
      const w = wide * side * (kind === 2 ? Math.sin(0.35 + t * 2.6) : kind === 1 ? (t > 0.6 ? full : 0.45) : 1 - t * t);
      pos.push(ox + c * reach * t * t - s * w, h * (1.5 * t - 0.5 * t * t), oz + s * reach * t * t + c * w); part.push(kind, t);
    }
    for (const q of [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6]) idx.push(base + q);
  };
  for (let i = 0; i < blades; i++) { const h = 0.2 + rnd() * 0.36; blade(h, h * (0.2 + rnd() * 0.75), 0.008 + rnd() * 0.005, 0, 1); }
  for (let i = 0; i < stalks; i++) blade(0.55 + rnd() * 0.3, 0.12 + rnd() * 0.12, 0.007, 1, 2.6);
  for (let i = 0; i < leaves; i++) blade(0.09 + rnd() * 0.1, 0.16 + rnd() * 0.12, 0.035, 2, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 2)); g.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3)); g.setIndex(idx);
  return g;
}

/** Only some clumps go to seed, and broad leaves wilt away over winter. */
const WEED_PARTS = "if (aPart.x > 0.5 && aPart.x < 1.5) p *= step(0.45, luck); if (aPart.x > 1.5) p *= step(luck, 0.6) * (0.35 + 0.65 * uGreen);";
const WEED_GL = /* glsl */ `vec3 weedColor(vec2 part, float luck, float x, vec2 root){ float up = part.y;
    vec3 blade = grassColor(up * 0.8, fract(luck * 7.0 + x * 5.0), meadow(root)) * vec3(0.88, 0.94, 0.86);
    vec3 seed = mix(blade, mix(vec3(0.27, 0.20, 0.105), vec3(0.20, 0.17, 0.075), uGreen), smoothstep(0.45, 0.65, up));
    vec3 leaf = mix(vec3(0.13, 0.085, 0.04), mix(vec3(0.030, 0.052, 0.015), vec3(0.060, 0.096, 0.026), up), uGreen);
    return part.x > 1.5 ? leaf : part.x > 0.5 ? seed : blade; }`;

/** Tall, unmown grass near the camera: down in the ditches, along the edges of fields, and in patches out in the pasture. */
export function roughGrass(plan: THREE.IUniform, home: string): THREE.Mesh {
  const rnd = seeded(61), across = 64;
  return scatter({
    across, count: 17000, where: "off", tall: 2, shape: weedShape(7, 1, 1), upright: true, fine: true, uniforms: { tPlan: plan, uGreen: shade.uGreen, ...yarded }, head: `attribute vec2 aPart; uniform sampler2D tPlan; uniform float uGreen; ${GRASS} ${YARD_GL} ${WEED_GL}`,
    place: () => ({ x: rnd() * across, z: rnd() * across, turn: rnd() * 6.28, size: 0.7 + rnd() * 0.7, tall: 0.8 + rnd() * 0.5, leanX: (rnd() - 0.5) * 0.3, leanZ: (rnd() - 0.5) * 0.3, tone: rnd() }),
    vertex: /* glsl */ `vec4 land = landAt(root); vec4 plan = homePlan(root); vec3 grown = growthAt(root), wear = wearAt(root); float luck = hash21(aSpot.xy * 3.7);
      float edge = smoothstep(-1.7, -0.8, land.r) * step(land.r, 0.3), ditch = smoothstep(-5.6, -4.2, land.g) * smoothstep(-1.2, -2.2, land.g), wild_ = smoothstep(0.6, 0.72, vnoise(root * 0.13 + 80.0) * 0.7 + vnoise(root * 0.5) * 0.3) * smoothstep(-1.4, -2.2, land.g) * step(land.r, -0.5);
      float want = max(edge * 0.9, max(ditch * 0.85, wild_ * 0.6)) * (1.0 - grown.b) * (1.0 - smoothstep(0.05, 0.2, max(max(plan.r, plan.b), max(wear.r, grown.r)))) * step(plan.g, 0.5) * step(land.a, 0.05);
      keep *= step(1.0 - want, luck) * (0.55 + 0.45 * want); p.y *= 1.0 - 0.8 * smoothstep(0.2, 0.6, min(1.0, trace(root, 0.0).b));
      ${WEED_PARTS}
      p.x += (sin(uWind * 1.6 + root.x * 0.16 + root.y * 0.11) * 0.6 + sin(uWind * 3.7 + root.x * 0.7) * 0.25) * 0.14 * p.y;
      p.y *= 1.0 - 0.3 * uSnow; lift -= uDeep; tint = mix(weedColor(aPart, luck, position.x, root), ${SNOW}, 0.3 * uSnow * luck);`.replace("homePlan(root)", home),
  });
}

function weedMaterial(): THREE.MeshStandardMaterial {
  if (leafy) return leafy;
  const m = leafy = new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide });
  m.depthWrite = false; // too fine for contact shading, like the grass
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uGreen: shade.uGreen, uWind: wind, uSnow: shade.uSnow });
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nattribute vec4 aSpot; attribute vec2 aPart; varying vec3 vTint; uniform float uGreen, uWind, uSnow; ${NOISE} ${GRASS} ${WEED_GL}`)
      .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3(0.0, 1.0, 0.0);")
      .replace("#include <begin_vertex>", /* glsl */ `vec2 root = (modelMatrix * vec4(aSpot.x, 0.0, aSpot.y, 1.0)).xz; float luck = hash21(aSpot.xy * 3.7), up = aPart.y, far_ = smoothstep(160.0, 420.0, length(cameraPosition.xz - root));
        vec3 p = position * aSpot.w * (1.0 - far_); p.xz *= 1.0 + 0.4 * luck;
        ${WEED_PARTS}
        p = vec3(cos(aSpot.z) * p.x + sin(aSpot.z) * p.z, p.y, cos(aSpot.z) * p.z - sin(aSpot.z) * p.x);
        p.x += (sin(uWind * 1.6 + root.x * 0.16 + root.y * 0.11) * 0.6 + sin(uWind * 3.7 + root.x * 0.7) * 0.25) * 0.1 * p.y;
        vTint = mix(weedColor(aPart, luck, position.x, root), ${SNOW}, 0.5 * uSnow);
        vec3 transformed = vec3(aSpot.x, 0.0, aSpot.y) + p;`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vTint;").replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = vTint;")
      .replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;");
    soften(s);
  };
  return m;
}

const weedy: THREE.Mesh[] = [];
/** From this far up every one of them has shrunk away to nothing (`far_`, above). */
export function hideWeeds(zoom: number): void { for (const m of weedy) m.visible = zoom < 480; }

/** `still`: it's laid out on the land itself and never moves, so only the clumps in view need drawing. */
export function weedMesh(all: Weed[], rnd: () => number, still = false): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(), shape = clump ??= weedShape(17, 4, 5), spot = new Float32Array(all.length * 4);
  all.forEach((w, i) => spot.set([w.x, w.z, rnd() * 6.283, w.size], i * 4));
  g.setAttribute("position", shape.attributes.position!); g.setAttribute("normal", shape.attributes.normal!); g.setAttribute("aPart", shape.attributes.aPart!); g.setIndex(shape.index);
  if (still) { const crowd = new Crowd(spot, 4, 0, 1, 2, (n) => { g.instanceCount = n; }, 12); g.setAttribute("aSpot", crowd.to); g.instanceCount = 0; crowds.push(crowd); }
  else { g.setAttribute("aSpot", new THREE.InstancedBufferAttribute(spot, 4)); g.instanceCount = all.length; }
  const mesh = new THREE.Mesh(g, weedMaterial());
  mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = 1;
  weedy.push(mesh);
  return mesh;
}

/** The weeds that come up around a building, in its own frame. Never across the way in. */
export function weedsAround(b: Building): Weed[] {
  const out: Weed[] = [], rnd = seeded(300 + b.id), k = KINDS[b.kind];
  if (b.kind === "bin") { weedRing(out, 0, 0, 3.55, rnd, 0.9); return out.filter((w) => w.x < 2); }
  for (const [f0, s0, f1, s1] of k.solid) {
    weedLine(out, f0, s0, f0, s1, -1, 0, rnd); weedLine(out, f0, s0, f1, s0, 0, -1, rnd); weedLine(out, f0, s1, f1, s1, 0, 1, rnd);
  }
  return out;
}
