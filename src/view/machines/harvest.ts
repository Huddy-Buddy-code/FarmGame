/** The machines that plant and harvest: planter, grain wagon and combine. */
import * as THREE from "three";
import { stand } from "../land/relief";
import { DUSK, Lamps } from "./lights";
import type { LampPlan } from "./lights";
import { AUGER, RIGS } from "../../game/config";
import type { Auger } from "../../game/config";
import type { Crop } from "../../game/crops/crop";
import { smallGrain } from "./grainhead";
import type { Tool, Tractor } from "../../game/machines/tractor";
import { Kit, MachineSkin, NOISE } from "../kit";
import { BLACK, CAST, CREAM, IRON, NameDecal, PAINT, RUBBER, SCALE, STEEL, dishGeo, farmer, tireGeo } from "./machines";
import type { Machine } from "./machines";
import { DARK, PLASTIC, SILVER, combineShape, radial, slab } from "./shapes";
import { wrapPi } from "../../game/driving/dubins";

const lerp = THREE.MathUtils.lerp, ease = (t: number): number => t * t * (3 - 2 * t);

/** Loose grain: shelled corn is gold, wheat a paler brown. Grainy up close. */
export const LOOSE = { corn: new THREE.MeshStandardMaterial({ color: "#c98f2e", roughness: 0.8 }), wheat: new THREE.MeshStandardMaterial({ color: "#bd9460", roughness: 0.85 }) };
// Marked as part of a machine up front, as only one of them is on it when it's built.
for (const m of [LOOSE.corn, LOOSE.wheat]) m.defines = { ...m.defines, STIFF: 1 };
for (const m of [LOOSE.corn, LOOSE.wheat]) m.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vP;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvP = (modelMatrix * vec4(position, 1.0)).xyz;");
  s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vP; ${NOISE}`).replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= 0.62 + 0.5 * vnoise(vP.xz * 34.0) + 0.25 * vnoise(vP.xz * 6.0);");
};
/** A heap filling a box `w` by `d`, highest at (px, pz). */
export function heap(w: number, d: number, px: number, pz: number): THREE.Mesh {
  const g = new THREE.PlaneGeometry(w, d, 14, 10).rotateX(-Math.PI / 2), p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) p.setY(i, 0.42 * Math.exp(-(((p.getX(i) - px) / (w * 0.36)) ** 2 + ((p.getZ(i) - pz) / (d * 0.4)) ** 2)) + 0.015 * Math.sin(i * 7.7));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, LOOSE.corn);
  m.receiveShadow = true;
  return m;
}

export class PlanterModel {
  readonly root = new THREE.Group();
  private readonly lifter = new THREE.Group();
  private readonly discs: THREE.Mesh[] = [];
  readonly skin: MachineSkin;

  constructor(readonly unit: Tool) {
    this.root.scale.setScalar(SCALE);
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, k = new Kit(21);
    // A heavy square toolbar on a three-point tower.
    k.round(0.17, 0.17, 2.62, 0.02, "#ffffff", { at: [-1.75, 0.62, 0] }, PAINT);
    for (const s of [1, -1]) {
      k.box(0.03, 0.16, 0.16, BLACK, { at: [-1.75, 0.62, s * 1.32], rot: [0, Math.PI / 2, 0] });
      k.bar([-1.75, 0.62, s * 0.38], [-1.06, 0.48, s * 0.38], 0.055, "#ffffff", PAINT).bar([-1.72, 0.7, s * 0.34], [-1.12, 1.2, s * 0.05], 0.04, "#ffffff", PAINT).bar([-1.06, 0.48, s * 0.38], [-1.12, 1.2, s * 0.05], 0.034, "#ffffff", PAINT).tube(0.028, 0.028, 0.16, "#b4b7b9", { at: [-1.02, 0.47, s * 0.42], rot: [Math.PI / 2, 0, 0] }, STEEL);
      k.bar([-0.5, 1.0, s * 0.06], [-0.9, 1.05, s * 0.08], 0.014, BLACK, RUBBER).bar([-0.9, 1.05, s * 0.08], [-1.68, 0.76, s * 0.2], 0.014, BLACK, RUBBER);
      // Gauge wheels, which also turn the seed meters, by chain.
      k.add(tireGeo(0.36, 0.19, 0.19), "#222223", { at: [-1.66, 0.36, s * 0.615] }, RUBBER).add(dishGeo(0.2, 0.08), CREAM, { at: [-1.66, 0.36, s * 0.615] }, { rough: 0.4 }).add(dishGeo(0.2, 0.08), CREAM, { at: [-1.66, 0.36, s * 0.615], rot: [0, Math.PI, 0] }, { rough: 0.4 });
      k.bar([-1.66, 0.36, s * 0.76], [-1.75, 0.62, s * 0.76], 0.035, CAST, IRON).box(0.24, 0.42, 0.05, "#2b2e30", { at: [-1.76, 0.56, s * 0.8] }, IRON).tube(0.06, 0.06, 0.03, "#b4b7b9", { at: [-1.7, 0.7, s * 0.84], rot: [Math.PI / 2, 0, 0] }, STEEL);
      // Marker arm: up from the end of the bar, then folded back in over the top, with its disc hanging off the tip.
      k.box(0.14, 0.24, 0.12, CAST, { at: [-1.75, 0.76, s * 1.24] }, IRON).bar([-1.75, 0.8, s * 1.25], [-1.72, 1.92, s * 1.18], 0.034, "#ffffff", PAINT).bar([-1.72, 1.92, s * 1.18], [-1.68, 1.46, s * 0.62], 0.026, "#ffffff", PAINT).bar([-1.75, 1.0, s * 1.14], [-1.74, 1.42, s * 1.2], 0.02, "#b4b7b9", STEEL).tube(0.15, 0.15, 0.012, "#a7aaac", { at: [-1.66, 1.42, s * 0.56], rot: [1.2, 0, 0] }, STEEL, 22);
      k.box(0.03, 0.1, 0.12, "#b3261a", { at: [-1.86, 0.8, s * 1.18] }, { rough: 0.2 });
    }
    k.bar([-0.45, 1.08, 0], [-1.12, 1.2, 0], 0.03, "#77797a", STEEL).tube(0.022, 0.022, 2.1, "#b4b7b9", { at: [-1.9, 0.74, 0], rot: [Math.PI / 2, 0, 0] }, STEEL);
    // Starter fertilizer in one long trough across the front, with a tube down to each row.
    k.add(slab((q) => { q.moveTo(-0.1, 0); q.lineTo(0.1, 0); q.lineTo(0.27, 0.3); q.lineTo(0.27, 0.42); q.lineTo(-0.27, 0.42); q.lineTo(-0.27, 0.3); }, 2.1, 0.02), "#e3e1d6", { at: [-1.66, 0.88, 0] }, { rough: 0.45 }).add(slab((q) => { q.moveTo(-0.29, 0); q.lineTo(0.29, 0); q.lineTo(0.22, 0.07); q.lineTo(-0.22, 0.07); }, 2.14, 0.01), "#ffffff", { at: [-1.66, 1.3, 0] }, PAINT);
    for (const s of [1, -1]) k.box(0.3, 0.03, 0.05, BLACK, { at: [-1.66, 1.385, s * 0.55] }).box(0.06, 0.26, 0.08, CAST, { at: [-1.7, 0.8, s * 0.3] }, IRON);
    for (let i = 0; i < 4; i++) {
      const z = (i - 1.5) * (0.8 / SCALE);
      k.bar([-1.7, 0.9, z + 0.12], [-1.98, 0.3, z + 0.12], 0.026, "#2a2b2c", RUBBER).tube(0.17, 0.17, 0.01, "#a7aaac", { at: [-1.98, 0.17, z + 0.12], rot: [Math.PI / 2, 0.08, 0] }, STEEL, 20).bar([-1.98, 0.17, z + 0.14], [-1.8, 0.56, z + 0.14], 0.022, CAST, IRON);
      // Four-bar link, so each row rides the ground by itself, with its spring.
      for (const y of [0.54, 0.7]) for (const s of [1, -1]) k.box(0.36, 0.028, 0.025, CAST, { at: [-1.98, y - 0.03, z + s * 0.075], rot: [0, 0, 0.12] }, IRON);
      k.bar([-1.86, 0.68, z], [-2.1, 0.5, z], 0.028, "#2b2e30", STEEL);
      k.box(0.07, 0.42, 0.18, "#ffffff", { at: [-2.18, 0.52, z] }, PAINT).box(0.62, 0.09, 0.08, "#ffffff", { at: [-2.48, 0.46, z] }, PAINT);
      // The seed box, wide at the shoulders and narrow at the meter, with a lid in the machine's color and a latch.
      k.add(slab((q) => { q.moveTo(-0.1, 0); q.lineTo(0.1, 0); q.lineTo(0.19, 0.2); q.lineTo(0.19, 0.46); q.lineTo(-0.19, 0.46); q.lineTo(-0.19, 0.2); }, 0.36, 0.025), "#e3e1d6", { at: [-2.4, 0.72, z] }, { rough: 0.42 });
      k.round(0.42, 0.06, 0.4, 0.02, "#ffffff", { at: [-2.4, 1.2, z] }, PAINT).box(0.02, 0.1, 0.05, BLACK, { at: [-2.6, 1.15, z] }).tube(0.13, 0.13, 0.1, "#2b2e30", { at: [-2.42, 0.66, z + 0.06], rot: [Math.PI / 2, 0, 0] }, PLASTIC, 20);
      k.tube(0.05, 0.03, 0.4, BLACK, { at: [-2.44, 0.42, z] }, IRON).bar([-2.76, 0.46, z], [-2.9, 0.2, z], 0.03, CAST, IRON).bar([-2.6, 0.54, z], [-2.8, 0.36, z], 0.018, "#b4b7b9", STEEL);
      for (const s of [1, -1]) {
        const d = new Kit().tube(0.2, 0.2, 0.012, "#b4b7b9", { rot: [Math.PI / 2, 0, 0] }, STEEL, 24).tube(0.05, 0.05, 0.04, CAST, { at: [0, 0, s * 0.015], rot: [Math.PI / 2, 0, 0] }, IRON, 10).box(0.02, 0.32, 0.016, "#77797a", {}, STEEL).add(tireGeo(0.18, 0.075, 0.12), "#262627", { at: [-0.05, 0.02, s * 0.075] }, RUBBER).add(dishGeo(0.12, 0.03), "#c9c4b4", { at: [-0.05, 0.02, s * 0.075], rot: [0, s > 0 ? 0 : Math.PI, 0] }, STEEL).build(mat);
        d.position.set(-2.42, 0.18, z + s * 0.022); d.rotation.y = s * 0.07; this.discs.push(d);
        const w = new Kit().add(tireGeo(0.16, 0.045, 0.1), "#262627", {}, RUBBER).add(dishGeo(0.105, 0.03), "#c9c4b4", {}, STEEL).build(mat);
        w.position.set(-2.92, 0.16, z + s * 0.06); w.rotation.x = s * 0.28; this.discs.push(w);
      }
    }
    this.lifter.add(k.build(mat), ...this.discs);
    this.root.add(this.lifter);
  }

  update(dt: number): void {
    const p = this.unit, pose = p.by?.pose ?? p.pose;
    stand(this.root, pose, 0.4, 3, 1.2);
    this.lifter.position.y = p.by ? lerp(-0.03, 0.36, ease(p.lift)) : 0;
    if (p.by && p.lift < 0.4) for (const d of this.discs) d.rotation.z -= (p.by.speed * dt) / (0.18 * SCALE);
    this.skin.update("#b8472a", p.fade);
  }
}

/** From the middle of a wagon to each of its axles. */
const AXLE = 1.35;
/** Panels between a rim and a smaller floor: the sloped lower half of a hopper. */
export function funnel(top: [number, number, number, number], y1: number, bottom: [number, number, number, number], y0: number): THREE.BufferGeometry {
  const ring = ([x0, z0, x1, z1]: [number, number, number, number], y: number): number[][] => [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], a = ring(top, y1), b = ring(bottom, y0), v: number[] = [];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; for (const q of [a[i]!, b[j]!, b[i]!, a[i]!, a[j]!, b[j]!]) v.push(...q); }
  for (const q of [b[0]!, b[1]!, b[2]!, b[0]!, b[2]!, b[3]!]) v.push(...q);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
  return g;
}

/** A gravity wagon. Built at world size, middle at the origin, with the chute on the left. */
export class WagonModel {
  readonly root = new THREE.Group();
  private readonly wheels: THREE.Mesh[] = [];
  private readonly front = new THREE.Group();
  private readonly load = heap(4.3, 2.3, 0, 0);
  readonly skin: MachineSkin;
  private last: { x: number; z: number } | null = null;

  private readonly paint: string;
  constructor(readonly unit: Tool) {
    this.paint = unit.id % 2 ? "#8f989b" : "#a8321f";
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, k = new Kit(23), L = 2.2, W = 1.2, DECK = 1.74, LIP = 2.86;
    // The box: straight sides over a floor that slopes from both ends and one side to a door low on the left.
    k.add(funnel([-L, -W, L, W], DECK, [-0.46, -W + 0.02, 0.46, -0.3], 0.92), "#e8e8e8", {}, PAINT);
    for (const s of [1, -1]) {
      k.box(L * 2, LIP - DECK, 0.05, "#ffffff", { at: [0, (LIP + DECK) / 2, s * W] }, PAINT, 0.03).box(0.05, LIP - DECK, W * 2, "#ffffff", { at: [s * L, (LIP + DECK) / 2, 0] }, PAINT, 0.03);
      k.round(L * 2 + 0.16, 0.11, 0.13, 0.03, "#f0f0f0", { at: [0, LIP, s * W] }, PAINT).round(0.13, 0.11, W * 2 + 0.14, 0.03, "#f0f0f0", { at: [s * L, LIP, 0] }, PAINT);
      // Pressed ribs down the sides and ends, and a stripe low along each side.
      for (const x of [-L + 0.05, -1.32, -0.44, 0.44, 1.32, L - 0.05]) k.box(0.09, LIP - DECK, 0.05, "#e9e9e9", { at: [x, (LIP + DECK) / 2, s * (W + 0.045)] }, PAINT);
      for (const z of [-0.6, 0, 0.6]) k.box(0.05, LIP - DECK, 0.09, "#e9e9e9", { at: [s * (L + 0.045), (LIP + DECK) / 2, z] }, PAINT);
      k.box(L * 2 - 0.1, 0.05, 0.02, "#f1c33a", { at: [0, DECK + 0.2, s * (W + 0.075)] }, { rough: 0.4 }).box(L * 2 + 0.02, 0.1, 0.06, DARK, { at: [0, DECK, s * (W + 0.03)] }, IRON);
      // Legs from the box down to the bolsters, crossed for strength.
      for (const t of [1, -1]) k.bar([t * 1.95, DECK, s * 1.05], [t * AXLE, 0.86, s * 0.52], 0.045, "#ffffff", PAINT).bar([t * 0.95, 1.2, s * 0.5], [t * AXLE, 0.86, s * 0.52], 0.035, "#ffffff", PAINT);
      k.box(AXLE * 2 + 0.3, 0.13, 0.09, CAST, { at: [0, 0.82, s * 0.5] }, IRON);
      k.box(0.03, 0.11, 0.18, "#b3261a", { at: [-L - 0.08, DECK + 0.1, s * 0.98] }, { rough: 0.25 });
    }
    // Running gear: a reach pole, with an axle and bolster at each end.
    k.tube(0.06, 0.06, AXLE * 2, CAST, { at: [0, 0.56, 0], rot: [0, 0, Math.PI / 2] }, IRON).box(0.15, 0.15, 1.62, CAST, { at: [-AXLE, 0.5, 0] }, IRON).add(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 3), "#ee5a1c", { at: [-L - 0.09, 2.2, 0], rot: [0, 0, Math.PI / 2] }, { rough: 0.5 });
    for (const t of [1, -1]) k.box(0.16, 0.14, 1.2, CAST, { at: [t * AXLE, 0.74, 0] }, IRON).box(0.12, 0.24, 0.16, CAST, { at: [t * AXLE, 0.6, 0] }, IRON);
    // Chute and its door, and the wheel that opens it. A ladder on the front, and a window to see how full it is.
    k.box(0.92, 0.05, 0.8, "#c8ccca", { at: [0, 0.94, -1.46], rot: [-0.55, 0, 0] }, STEEL).box(0.96, 0.5, 0.05, "#ffffff", { at: [0, 1.24, -W - 0.05] }, PAINT);
    for (const s of [1, -1]) k.box(0.04, 0.26, 0.8, "#ffffff", { at: [s * 0.46, 1.04, -1.46], rot: [-0.55, 0, 0] }, PAINT).bar([L + 0.12, 1.3, 0.62 + s * 0.17], [L + 0.12, LIP, 0.62 + s * 0.17], 0.018, DARK, IRON);
    for (let i = 0; i < 5; i++) k.bar([L + 0.12, 1.42 + i * 0.32, 0.45], [L + 0.12, 1.42 + i * 0.32, 0.79], 0.016, DARK, IRON);
    k.add(new THREE.TorusGeometry(0.22, 0.018, 6, 22), BLACK, { at: [0.72, 1.5, -1.33] }, IRON).bar([0.5, 1.5, -1.33], [0.94, 1.5, -1.33], 0.012, BLACK, IRON).bar([0.72, 1.28, -1.33], [0.72, 1.72, -1.33], 0.012, BLACK, IRON).bar([0.72, 1.5, -1.33], [0.4, 1.36, -1.2], 0.02, CAST, IRON).box(0.02, 0.3, 0.3, "#23343a", { at: [L + 0.04, 2.45, -0.4] }, { rough: 0.1 });
    // The cover, rolled up along one side, and its bows.
    k.tube(0.09, 0.09, L * 2 + 0.1, "#2c3033", { at: [0, LIP + 0.1, W], rot: [0, 0, Math.PI / 2] }, PLASTIC); for (const x of [-1.32, 0, 1.32]) k.bar([x, LIP + 0.04, -W], [x, LIP + 0.04, W], 0.018, "#b4b7b9", STEEL);
    this.root.add(k.build(mat));
    // The front axle steers after the tongue.
    const f = new Kit(24), reach = RIGS.wagon.tongue! - AXLE;
    f.box(0.15, 0.15, 1.62, CAST, { at: [0, 0.5, 0] }, IRON).box(0.5, 0.1, 0.16, CAST, { at: [reach - 0.12, 0.58, 0] }, IRON).tube(0.05, 0.05, 0.05, CAST, { at: [reach, 0.6, 0] }, IRON);
    for (const s of [1, -1]) f.bar([0.05, 0.5, s * 0.5], [1.15, 0.54, 0], 0.045, CAST, IRON);
    f.box(reach - 1, 0.12, 0.12, CAST, { at: [(reach + 0.8) / 2, 0.56, 0] }, IRON);
    this.front.position.x = AXLE; this.front.add(f.build(mat)); this.root.add(this.front);
    for (const s of [1, -1] as const) for (const t of [1, -1]) {
      const w = radial(mat, s, 0.5, 0.36, SILVER, 16, 0.7);
      w.position.set(t > 0 ? 0 : -AXLE, 0.5, s * 0.98); this.wheels.push(w); (t > 0 ? this.front : this.root).add(w);
    }
    this.root.add(this.load);
  }

  update(): void {
    const t = this.unit, p = t.pose, full = t.grain / t.room;
    if (this.last) { const d = (p.x - this.last.x) * Math.cos(p.h) + (p.z - this.last.z) * Math.sin(p.h); if (Math.abs(d) < 20) for (const w of this.wheels) w.rotation.z -= d / 0.5; }
    const t_ = t.by?.pose, tip = t_ && Math.atan2(t_.z - Math.sin(t_.h) * RIGS.wagon.pin! - p.z - Math.sin(p.h) * AXLE, t_.x - Math.cos(t_.h) * RIGS.wagon.pin! - p.x - Math.cos(p.h) * AXLE);
    if (tip !== undefined) this.front.rotation.y = -THREE.MathUtils.clamp(wrapPi(tip - p.h), -1.1, 1.1);
    this.last = { x: p.x, z: p.z };
    stand(this.root, p, 1.8, 1.8, 0.9);
    this.load.visible = full > 0.004; this.load.material = LOOSE[t.crop];
    // The bottom is a funnel, so the first bushels rise fast in a small spot.
    const low = Math.min(1, full / 0.32) ** 0.45;
    this.load.position.set(0, full < 0.32 ? lerp(1.0, 1.76, low) : lerp(1.76, 2.62, (full - 0.32) / 0.68), lerp(-0.68, 0, low));
    this.load.scale.set(lerp(0.2, 1, low), lerp(0.35, 1, low), lerp(0.36, 1, low));
    this.skin.update(this.paint, t.fade);
  }
}

/** A header for corn or for wheat: what's drawn, the parts that turn, the reel if it has one, and how it folds, if it does. */
export interface Head { group: THREE.Object3D; spin: THREE.Object3D[]; reel?: THREE.Object3D[]; fold?: (open: number) => void }
type V3 = [number, number, number];
/** What sets one combine apart from another. Built at world size, with the axle at the origin the big one, up front. */
export interface CombinePlan {
  shape: (k: Kit) => THREE.Mesh;
  /** Name: along, up, out and size. Corn in the tank: length, width, along, and its height empty and full. */
  decal: [number, number, number, number]; load: [number, number, number, number, number]; driver: [number, number];
  /** Work lights on the cab, and one on the right at the back. */
  front: [number, number][]; frontZ: number[]; rear: V3; lamps: LampPlan;
  auger: Auger; /** How high it's hinged, and how far left. */ augerAt: [number, number];
  heads: Record<Crop, (mat: THREE.Material) => Head>; headAt: [number, number];
  big: { r: number; w: number; z: number[] }; small: { x: number; z: number; r: number; w: number }; rim: string; exhaust: V3;
}

/** A stretch of corn head from `z0` to `z1`: trough, screw, and rows of chains between long snouts. `ends` says which sides are the head's own. */
export function headPart(mat: THREE.Material, z0: number, z1: number, rows: number, ends: number[], snout = "#ffffff"): { group: THREE.Group; screw: THREE.Mesh } {
  const h = new Kit(27), long = z1 - z0, mid = (z0 + z1) / 2, wide = ends.length === 2 ? long + 0.3 : long;
  h.box(0.1, 0.8, wide, "#ffffff", { at: [1.62, -0.68, mid] }, PAINT).box(0.75, 0.06, wide, "#aeb2b3", { at: [1.95, -1.05, mid] }, STEEL).box(0.14, 0.12, wide, "#ffffff", { at: [1.62, -0.24, mid] }, PAINT);
  for (const s of ends) h.box(0.95, 0.75, 0.06, "#ffffff", { at: [2.0, -0.72, (s > 0 ? z1 : z0) + (ends.length === 2 ? s * 0.15 : 0)] }, PAINT);
  for (let i = 0; i <= rows; i++) {
    const z = z0 + i * 0.8, out = i === 0 ? -1 : i === rows ? 1 : 0, end = ends.includes(out);
    // A wing brings no snout of its own to the seam.
    if (out && !end && ends.length === 1) continue;
    h.add(new THREE.CylinderGeometry(0.03, 0.31, 1.75, 14).rotateZ(-Math.PI / 2), end || snout !== "#ffffff" ? snout : "#f2f2f2", { at: [3.2, -1.02, z], rot: [0, 0, -0.13], scale: [1, 0.85, end ? 0.75 : 0.95] }, snout === "#ffffff" ? PAINT : PLASTIC);
    h.round(0.75, 0.42, end ? 0.44 : 0.56, 0.12, "#ffffff", { at: [2.2, -0.86, z], rot: [0, 0, -0.16] }, PAINT);
  }
  for (let i = 0; i < rows; i++) {
    const z = z0 + (i + 0.5) * 0.8;
    for (const s of [1, -1]) { h.box(1.2, 0.05, 0.07, CAST, { at: [2.75, -0.98, z + s * 0.09], rot: [0, 0, -0.16] }, IRON); for (let j = 0; j < 7; j++) h.box(0.03, 0.05, 0.1, "#9b8a5e", { at: [2.25 + j * 0.17, -0.89 - j * 0.028, z + s * 0.06] }, IRON); }
  }
  const len = long + (ends.length === 2 ? 0.1 : 0), screw = new Kit(28).tube(0.13, 0.13, len, "#9da1a2", { at: [0, 0, mid], rot: [Math.PI / 2, 0, 0] }, STEEL);
  for (let z = z0 + 0.03; z < z1; z += 0.097) { const a = Math.abs(z) * 7; screw.box(0.3, 0.02, 0.09, "#b4b7b8", { at: [Math.cos(a) * 0.14, Math.sin(a) * 0.14, z], rot: [z > 0 ? 0.5 : -0.5, 0, a] }, STEEL); }
  const group = new THREE.Group(), turning = screw.build(mat);
  turning.position.set(1.98, -0.78, 0);
  group.add(h.build(mat), turning);
  return { group, screw: turning };
}

const fourRow = (mat: THREE.Material): Head => {
  const { group, screw } = headPart(mat, -1.6, 1.6, 4, [-1, 1]);
  group.add(new Kit(29).box(1.75, 0.62, 1.05, "#ffffff", { at: [0.8, -0.35, 0], rot: [0, 0, -0.42] }, PAINT).build(mat)); // feeder throat
  return { group, spin: [screw] };
};
const FOUR_ROW: CombinePlan = {
  shape: combineShape, decal: [-2.45, 2.72, 1.262, 2.3], load: [2.1, 2.1, -1.15, 3.24, 3.72], driver: [0.66, 2.3], front: [[2.265, 3.53]], frontZ: [0.35, 0.62, 0.88], rear: [-5.3, 2.98, 0.85],
  lamps: { ahead: [0.35, 0.88].flatMap((z) => [[2.32, 3.53, z], [2.32, 3.53, -z]] as V3[]), far: [[2.3, 3.53, 0], [18, 0, 0]], near: [[2.3, 3.5, 0], [7, 0, 0]], back: [[-5.36, 2.98, 0.85], [-9.5, 0, 3]], tail: [-5.74, 2.15, 1.02], beacons: [[0.5, 4.12, 0.86], [0.5, 4.12, -0.86]] },
  auger: AUGER, augerAt: [3.45, -1.05], heads: { corn: fourRow, wheat: smallGrain }, headAt: [1.0, 1.42], big: { r: 1, w: 0.74, z: [1.33] }, small: { x: -4.2, z: 1.05, r: 0.54, w: 0.36 }, rim: SILVER, exhaust: [-3.5, 4.05, -0.5],
};

export class CombineModel implements Machine {
  readonly root = new THREE.Group();
  readonly exhaust = new THREE.Vector3();
  private readonly body = new THREE.Group();
  private readonly carrier = new THREE.Group();
  private readonly heads: Record<Crop, Head>;
  private readonly auger = new THREE.Group();
  private readonly big: THREE.Object3D[] = [];
  private readonly small: { pivot: THREE.Group; wheel: THREE.Object3D }[] = [];
  private readonly load: THREE.Mesh;
  readonly skin: MachineSkin;
  private readonly decal = new NameDecal();
  private readonly lamps: Lamps;
  private readonly lens = new THREE.MeshStandardMaterial({ color: "#fff3d0", emissive: "#ffdf9a", emissiveIntensity: 0, roughness: 0.2 });
  private out = 0;
  private shake = 0;
  private readonly driver = farmer();

  constructor(readonly unit: Tractor, private readonly plan: CombinePlan = FOUR_ROW) {
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, k = new Kit(25), windows = plan.shape(k), [dx, dy, dz, size] = plan.decal, [lw, ld, lx] = plan.load;
    this.decal.mesh.children.forEach((m, i) => { m.position.set(dx, dy, (i ? -1 : 1) * dz); m.scale.setScalar(size); });
    this.load = heap(lw, ld, 0, 0); this.load.position.x = lx;
    this.driver.scale.setScalar(SCALE); this.driver.position.set(...plan.driver, 0);
    this.body.add(k.build(mat), this.decal.mesh, this.load, windows, this.driver);
    for (const s of [1, -1]) {
      for (const [x, y] of plan.front) for (const z of plan.frontZ) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.07), this.lens); m.position.set(x, y, s * z); m.rotation.y = Math.PI / 2; this.body.add(m); }
      const [x, y, z] = plan.rear, m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.24), this.lens); m.position.set(x, y, s * z); this.body.add(m);
    }
    this.lamps = new Lamps(this.body, this.lens, plan.lamps, true);

    // The unloading auger swings out to the left, and folds back along the side.
    const [ay, az] = plan.augerAt, reach = plan.auger.side + az;
    this.auger.add(new Kit(26).tube(0.17, 0.17, reach, "#ffffff", { at: [0, 0, -reach / 2], rot: [Math.PI / 2, 0, 0] }, PAINT, 18).tube(0.2, 0.2, 0.1, CAST, { at: [0, 0, -0.1], rot: [Math.PI / 2, 0, 0] }, IRON).tube(0.18, 0.15, 0.42, BLACK, { at: [0, -0.24, -reach + 0.05] }, RUBBER).tube(0.19, 0.19, 0.9, "#ffffff", { at: [0, -0.4, 0] }, PAINT).build(mat));
    this.auger.position.set(plan.auger.ahead, ay, az);
    this.body.add(this.auger);

    this.heads = { corn: plan.heads.corn(mat), wheat: plan.heads.wheat(mat) };
    this.carrier.add(this.heads.corn.group, this.heads.wheat.group);
    this.carrier.position.set(...plan.headAt, 0);
    this.root.add(this.body, this.carrier);

    for (const s of [1, -1] as const) {
      const { big, small } = plan;
      for (const z of big.z) { const w = radial(mat, s, big.r, big.w, plan.rim, 22); w.position.set(0, big.r, s * z); this.big.push(w); this.root.add(w); }
      const pivot = new THREE.Group(), f = radial(mat, s, small.r, small.w, plan.rim, 16);
      pivot.position.set(small.x, small.r, s * small.z); pivot.add(f); this.small.push({ pivot, wheel: f }); this.root.add(pivot);
    }
  }

  update(dt: number, real: number, time: number, night: number): void {
    const t = this.unit, plan = this.plan, { big, small, load, exhaust } = plan, tank = t.tool!, full = tank.grain / tank.room;
    stand(this.root, t.pose, 1, t.spec.wheelbase, 1.2);
    for (const w of this.big) w.rotation.z -= (t.speed * dt) / big.r;
    for (const f of this.small) { f.wheel.rotation.z -= (t.speed * dt) / small.r; f.pivot.rotation.y = t.steer; } // steers from the back
    this.shake += ((t.engineOn ? 1 : 0) - this.shake) * Math.min(1, dt * 4);
    this.body.position.y = Math.sin(time * 39) * 0.005 * this.shake;
    this.body.rotation.x = Math.sin(t.pose.x * 0.9 - t.pose.z * 1.7) * 0.006 * Math.min(1, Math.abs(t.speed) / 3);
    this.carrier.rotation.z = lerp(0, 0.14, ease(tank.lift));
    // In the shop the old header is set down out in front, and the new one comes in from there.
    const swap = t.work?.label.startsWith("Fitting") ? 1 - Math.abs(2 * t.work.done - 1) : 0;
    this.carrier.position.set(plan.headAt[0] + 3.4 * ease(Math.max(0, swap * 1.5 - 0.5)), plan.headAt[1] - 0.18 * ease(Math.min(1, swap * 3)), 0);
    const head = this.heads[tank.cuts];
    for (const h of [this.heads.corn, this.heads.wheat]) h.group.visible = h === head;
    head.fold?.(tank.open);
    if (t.cutting) for (const s of head.spin) s.rotation.z -= Math.min(dt * 9, 0.8);
    // The reel turns a little faster than the ground goes by.
    if (tank.lift < 0.5 && t.engineOn) for (const r of head.reel ?? []) r.rotation.z -= Math.min((Math.max(0.6, t.speed) * dt * 1.25) / 0.5, 0.5);
    this.out += ((t.calling || t.pouring ? 1 : 0) - this.out) * Math.min(1, dt * 1.6);
    this.auger.rotation.y = (1 - this.out) * (Math.PI / 2 - 0.03);
    this.load.visible = full > 0.01; this.load.material = LOOSE[tank.crop];
    this.load.position.y = lerp(load[3], load[4], full); this.load.scale.y = lerp(0.3, 1, full);
    this.driver.visible = t.engineOn || t.driving || (t.order !== null && t.manned && !t.resting);
    this.lamps.update(real, t.engineOn && night > DUSK, t.signaling);
    this.decal.set(t.name, t.fade); this.skin.update(t.paint, t.fade);
    this.exhaust.set(...exhaust).applyMatrix4(this.root.matrixWorld);
  }
}
