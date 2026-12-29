/** The machines that plant and harvest: planter, grain wagon and combine. */
import * as THREE from "three";
import { stand } from "../land/relief";
import { DUSK, Lamps } from "./lights";
import type { LampPlan } from "./lights";
import { AUGER, RIGS } from "../../game/config";
import type { Auger } from "../../game/config";
import type { Crop } from "../../game/crops/crop";
import { feeder, headPart } from "./cornhead";
import { smallGrain } from "./grainhead";
import type { Tool, Tractor } from "../../game/machines/tractor";
import { Kit, MachineSkin, NOISE } from "../kit";
import { band, blade, hull, inset, ribbed, within } from "./parts";
import type { Ring } from "./parts";
import { BLACK, CAST, CREAM, IRON, NameDecal, PAINT, RUBBER, SCALE, STEEL, dishGeo, farmer, tireGeo } from "./machines";
import type { Machine } from "./machines";
import { DARK, PLASTIC, SILVER, combineShape, radial, slab } from "./shapes";
import { slowSign } from "./sign";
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
/** A heap filling a box `w` by `d`, highest at (px, pz). `round` takes the corners off, to sit in a box that has none. */
export function heap(w: number, d: number, px: number, pz: number, round = 0): THREE.Mesh {
  const g = new THREE.PlaneGeometry(w, d, 14, 10).rotateX(-Math.PI / 2), p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const ox = Math.abs(p.getX(i)) - (w / 2 - round), oz = Math.abs(p.getZ(i)) - (d / 2 - round), k = ox > 0 && oz > 0 ? Math.min(1, round / Math.hypot(ox, oz)) : 1;
    if (k < 1) p.setXYZ(i, Math.sign(p.getX(i)) * (w / 2 - round + ox * k), 0, Math.sign(p.getZ(i)) * (d / 2 - round + oz * k));
    p.setY(i, 0.42 * Math.exp(-(((p.getX(i) - px) / (w * 0.36)) ** 2 + ((p.getZ(i) - pz) / (d * 0.4)) ** 2)) + 0.015 * Math.sin(i * 7.7));
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, LOOSE.corn);
  m.receiveShadow = true;
  return m;
}

export class PlanterModel {
  readonly root = new THREE.Group();
  private readonly lifter = new THREE.Group();
  private readonly discs: THREE.Mesh[] = [];
  private readonly wheels: THREE.Mesh;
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
      k.bar([-1.66, 0.36, s * 0.76], [-1.75, 0.62, s * 0.76], 0.035, CAST, IRON).box(0.24, 0.42, 0.05, "#2b2e30", { at: [-1.76, 0.56, s * 0.8] }, IRON).tube(0.06, 0.06, 0.03, "#b4b7b9", { at: [-1.7, 0.7, s * 0.84], rot: [Math.PI / 2, 0, 0] }, STEEL);
      // Marker arm: up from the end of the bar, then folded back in over the top, with its disc hanging off the tip.
      k.box(0.14, 0.24, 0.12, CAST, { at: [-1.75, 0.76, s * 1.24] }, IRON).bar([-1.75, 0.8, s * 1.25], [-1.72, 1.92, s * 1.18], 0.034, "#ffffff", PAINT).bar([-1.72, 1.92, s * 1.18], [-1.68, 1.46, s * 0.62], 0.026, "#ffffff", PAINT).bar([-1.75, 1.0, s * 1.14], [-1.74, 1.42, s * 1.2], 0.02, "#b4b7b9", STEEL).tube(0.15, 0.15, 0.012, "#a7aaac", { at: [-1.66, 1.42, s * 0.56], rot: [1.2, 0, 0] }, STEEL, 22);
      k.box(0.03, 0.1, 0.12, "#b3261a", { at: [-1.86, 0.8, s * 1.18] }, { rough: 0.2 });
    }
    k.bar([-0.45, 1.08, 0], [-1.12, 1.2, 0], 0.03, "#77797a", STEEL).tube(0.022, 0.022, 2.1, "#b4b7b9", { at: [-1.9, 0.74, 0], rot: [Math.PI / 2, 0, 0] }, STEEL);
    k.bar([-1.9, 1.34, 0], [-1.94, 1.52, 0], 0.018, DARK, IRON); slowSign(k, -1.95, 1.56, 0, 0.17);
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
      const box = ([[0.72, 0.09, 0.13, 0.05], [0.93, 0.19, 0.18, 0.08], [1.14, 0.2, 0.19, 0.09], [1.18, 0.18, 0.17, 0.09]] as const).map(([y, hx, hz, r]): Ring => ({ y, x0: -2.4 - hx, x1: -2.4 + hx, z0: z - hz, z1: z + hz, r }));
      k.add(hull(box), "#e3e1d6", {}, { rough: 0.38 });
      // Two star wheels kick the trash off the row ahead of the opener.
      for (const s of [1, -1]) k.add(blade(0.12, 9, 0.02 * s), "#8b8e90", { at: [-2.1, 0.14, z + s * 0.055], rot: [0, s * 0.45, 0] }, STEEL);
      k.bar([-2.2, 0.42, z], [-2.1, 0.14, z], 0.022, CAST, IRON);
      k.round(0.42, 0.06, 0.4, 0.02, "#ffffff", { at: [-2.4, 1.2, z] }, PAINT).box(0.02, 0.1, 0.05, BLACK, { at: [-2.6, 1.15, z] }).tube(0.13, 0.13, 0.1, "#2b2e30", { at: [-2.42, 0.66, z + 0.06], rot: [Math.PI / 2, 0, 0] }, PLASTIC, 20);
      k.tube(0.05, 0.03, 0.4, BLACK, { at: [-2.44, 0.42, z] }, IRON).bar([-2.76, 0.46, z], [-2.9, 0.2, z], 0.03, CAST, IRON).bar([-2.6, 0.54, z], [-2.8, 0.36, z], 0.018, "#b4b7b9", STEEL);
      for (const s of [1, -1]) {
        const d = new Kit().tube(0.2, 0.2, 0.012, "#b4b7b9", { rot: [Math.PI / 2, 0, 0] }, STEEL, 20).tube(0.05, 0.05, 0.04, CAST, { at: [0, 0, s * 0.015], rot: [Math.PI / 2, 0, 0] }, IRON, 10).box(0.02, 0.32, 0.016, "#77797a", {}, STEEL).add(tireGeo(0.18, 0.075, 0.12, 20), "#262627", { at: [-0.05, 0.02, s * 0.075] }, RUBBER).add(dishGeo(0.12, 0.03, 18), "#c9c4b4", { at: [-0.05, 0.02, s * 0.075], rot: [0, s > 0 ? 0 : Math.PI, 0] }, STEEL).build(mat);
        d.position.set(-2.42, 0.18, z + s * 0.022); d.rotation.y = s * 0.07; this.discs.push(d);
        const w = new Kit().add(tireGeo(0.16, 0.045, 0.1, 20), "#262627", {}, RUBBER).add(dishGeo(0.105, 0.03, 18), "#c9c4b4", {}, STEEL).build(mat);
        w.position.set(-2.92, 0.16, z + s * 0.06); w.rotation.x = s * 0.28; this.discs.push(w);
      }
    }
    // The gauge wheels, which also turn the seed meters by chain.
    const tires = new Kit(22);
    for (const s of [1, -1] as const) ribbed(tires, s, 0.36, 0.19, CREAM, [0, 0, s * 0.615], 28);
    this.wheels = tires.build(mat); this.wheels.position.set(-1.66, 0.36, 0);
    this.lifter.add(k.build(mat), this.wheels, ...this.discs);
    this.root.add(this.lifter);
  }

  update(dt: number): void {
    const p = this.unit, pose = p.by?.pose ?? p.pose;
    stand(this.root, pose, 0.4, 3, 1.2);
    this.lifter.position.y = p.by ? lerp(-0.03, 0.36, ease(p.lift)) : 0;
    if (p.by && p.lift < 0.4) for (const d of this.discs) d.rotation.z -= (p.by.speed * dt) / (0.18 * SCALE);
    if (p.by && p.lift < 0.4) this.wheels.rotation.z -= (p.by.speed * dt) / (0.36 * SCALE);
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

/** The wagon's box, bottom first: steep sides down to a door low on the left, and both ends sloping in. */
const BOX: Ring[] = [
  { y: 1.0, x0: -0.5, x1: 0.5, z0: -0.98, z1: -0.22, r: 0.1 },
  { y: 2.34, x0: -2.2, x1: 2.2, z0: -1.2, z1: 1.2, r: 0.26 },
  { y: 2.86, x0: -2.2, x1: 2.2, z0: -1.2, z1: 1.2, r: 0.26 },
];
/** How high the grain lies when it's brim full, and how much of a load sits below the fold, in the sloped part. */
const LEVEL = 2.6, SLOPED = 0.55;

/** A gravity wagon. Built at world size, middle at the origin, with the chute on the left. */
export class WagonModel {
  readonly root = new THREE.Group();
  private readonly wheels: THREE.Mesh[] = [];
  private readonly front = new THREE.Group();
  private readonly load = heap(4.3, 2.3, 0, 0, 0.3);
  readonly skin: MachineSkin;
  private last: { x: number; z: number } | null = null;

  private readonly paint: string;
  constructor(readonly unit: Tool) {
    this.paint = unit.id % 2 ? "#8f989b" : "#a8321f";
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, k = new Kit(23), L = 2.2, W = 1.2, FOLD = BOX[1]!.y, LIP = BOX[2]!.y;
    // The box, lined in graphite, with a rolled rim and a pressed fold where the slopes begin.
    k.add(hull(BOX), "#ffffff", {}, PAINT).add(hull(BOX.map((g, i) => inset(g, 0.035, i ? g.y - 0.02 : g.y + 0.035))), "#5b5f62", {}, { metal: 0.25, rough: 0.55 })
      .add(band(BOX[2]!, 0.065, 0.07, 0.03), "#e2e2e2", {}, PAINT).add(band(BOX[1]!, 0.03, 0.035, 0.03), "#cfcfcf", {}, PAINT);
    for (const s of [1, -1]) {
      // Stiffeners pressed into the upright part, a stripe, and an amber marker at each end.
      for (const x of [-1.86, -0.93, 0, 0.93, 1.86]) k.box(0.08, LIP - FOLD - 0.1, 0.035, "#e6e6e6", { at: [x, (LIP + FOLD) / 2 - 0.02, s * (W + 0.014)] }, PAINT);
      k.box(L * 2 - 0.55, 0.05, 0.01, "#f1c33a", { at: [0, 2.49, s * (W + 0.034)] }, { rough: 0.4 });
      for (const x of [-1.9, 1.9]) k.box(0.1, 0.05, 0.02, "#e58a1c", { at: [x, 2.71, s * (W + 0.036)] }, { rough: 0.2 });
      // Legs from the corners down to the bolsters, with posts and braces up under the slopes.
      for (const t of [1, -1]) k.bar([t * 2.04, FOLD + 0.02, s * 1.07], [t * AXLE, 0.86, s * 0.52], 0.048, "#ffffff", PAINT).bar([t * AXLE, 0.84, s * 0.52], [t * AXLE, s > 0 ? 1.7 : 1.67, s * 0.52], 0.04, "#ffffff", PAINT).bar([t * 0.7, s > 0 ? 1.7 : 1.17, s * 0.52], [t * AXLE, 0.86, s * 0.52], 0.032, "#ffffff", PAINT);
      k.box(AXLE * 2 + 0.3, 0.13, 0.09, CAST, { at: [0, 0.82, s * 0.5] }, IRON);
      // Ribs pressed into the slopes, above the door and handwheel on that side.
      const foot = s > 0 ? 1.3 : 1.84, side = (f: number, y: number): [number, number, number] => { const [x0, x1, z0, z1] = within(BOX, y); return [lerp(x0, x1, f), y, s > 0 ? z1 + 0.01 : z0 - 0.01]; };
      for (const f of [0.22, 0.5, 0.78]) k.bar(side(f, foot), side(f, FOLD - 0.05), 0.032, "#ffffff", PAINT, 8);
      for (const g of [0.34, 0.66]) { const end = (y: number): [number, number, number] => { const [x0, x1, z0, z1] = within(BOX, y); return [s > 0 ? x1 + 0.01 : x0 - 0.01, y, lerp(z0, z1, g)]; }; k.bar(end(1.3), end(FOLD - 0.05), 0.032, "#ffffff", PAINT, 8); }
      // Corner posts on the boards, bolts along both seams, and stake pockets on the bolsters.
      for (const t of [1, -1]) k.bar([t * 2.13, FOLD, s * 1.13], [t * 2.13, LIP - 0.05, s * 1.13], 0.032, "#ffffff", PAINT).box(0.14, 0.12, 0.09, CAST, { at: [t * AXLE, 0.84, s * 0.63] }, IRON);
      for (let x = -1.85; x < 1.9; x += 0.185) for (const y of [FOLD + 0.06, LIP - 0.13]) k.box(0.024, 0.024, 0.012, "#b9bcbd", { at: [x, y, s * (W + 0.006)] }, STEEL);
      // Crossed braces between the posts at each end.
      k.bar([s * AXLE, 0.9, -0.52], [s * AXLE, 1.55, 0.52], 0.018, "#ffffff", PAINT, 6).bar([s * AXLE, 0.9, 0.52], [s * AXLE, 1.55, -0.52], 0.018, "#ffffff", PAINT, 6);
      k.tube(0.05, 0.05, 0.22, CAST, { at: [-AXLE, 0.5, s * 0.9], rot: [Math.PI / 2, 0, 0] }, IRON);
    }
    // Where the top boards bolt on, and a lamp on a stalk at each corner of the rim: amber ahead, red behind.
    k.add(band({ ...BOX[2]!, y: 2.63 }, 0.016, 0.014, 0.014), "#d8d8d8", {}, PAINT);
    for (const s of [1, -1]) for (const t of [1, -1]) k.bar([t * 2.04, LIP, s * 1.12], [t * 2.16, LIP + 0.17, s * 1.2], 0.014, DARK, IRON).tube(0.045, 0.055, 0.08, t > 0 ? "#e58a1c" : "#b3261a", { at: [t * 2.16, LIP + 0.21, s * 1.2] }, { rough: 0.15 }, 10);
    // Running gear: a reach pole, an axle and bolster at each end, and a hitch behind for a second wagon.
    k.tube(0.07, 0.07, AXLE * 2, CAST, { at: [0, 0.56, 0], rot: [0, 0, Math.PI / 2] }, IRON).box(0.15, 0.15, 1.62, CAST, { at: [-AXLE, 0.5, 0] }, IRON)
      .box(0.42, 0.07, 0.12, CAST, { at: [-AXLE - 0.27, 0.5, 0] }, IRON).tube(0.022, 0.022, 0.17, "#8b8b86", { at: [-AXLE - 0.45, 0.52, 0] }, STEEL);
    for (const t of [1, -1]) k.box(0.16, 0.14, 1.2, CAST, { at: [t * AXLE, 0.74, 0] }, IRON).box(0.12, 0.24, 0.16, CAST, { at: [t * AXLE, 0.6, 0] }, IRON);
    // The door, its slides, and the tray that throws the grain clear. A handwheel works it, by rack and pinion.
    const lean: [number, number, number] = [-0.163, 0, 0], tip: [number, number, number] = [-0.359, 0, 0];
    k.box(0.86, 0.5, 0.045, "#e2e2e2", { at: [0, 1.27, -1.035], rot: lean }, PAINT).box(0.62, 0.34, 0.03, "#8f9496", { at: [0, 1.22, -1.062], rot: lean }, STEEL);
    k.box(0.74, 0.024, 0.78, "#c8ccca", { at: [0, 0.895, -1.42], rot: tip }, STEEL);
    for (const s of [1, -1]) k.box(0.035, 0.6, 0.04, DARK, { at: [s * 0.33, 1.3, -1.07], rot: lean }, IRON).box(0.03, 0.14, 0.78, "#ffffff", { at: [s * 0.37, 0.955, -1.4], rot: tip }, PAINT).bar([s * 0.36, 0.86, -1.62], [s * 0.42, 0.84, -0.55], 0.016, CAST, IRON);
    for (const s of [1, -1]) k.bar([s * 0.45, 1.56, -1.12], [s * 0.37, 0.84, -1.7], 0.008, "#9a9d9f", STEEL, 4);
    k.add(new THREE.TorusGeometry(0.23, 0.02, 6, 24), BLACK, { at: [0.68, 1.52, -1.19] }, IRON);
    for (let i = 0; i < 3; i++) { const a = (i * Math.PI) / 3, c = Math.cos(a) * 0.22, q = Math.sin(a) * 0.22; k.bar([0.68 - c, 1.52 - q, -1.19], [0.68 + c, 1.52 + q, -1.19], 0.012, BLACK, IRON); }
    k.tube(0.045, 0.045, 0.09, CAST, { at: [0.68, 1.52, -1.17], rot: [Math.PI / 2, 0, 0] }, IRON).bar([0.68, 1.52, -1.17], [0.4, 1.3, -1.05], 0.022, CAST, IRON);
    // A ladder up the front, with grab rails over the rim, and a window to watch it fill by.
    const out = L + 0.1;
    for (const z of [0.37, 0.73]) k.bar([out, 1.55, z], [out, LIP + 0.08, z], 0.019, DARK, IRON).bar([out, LIP + 0.08, z], [L - 0.04, LIP + 0.09, z], 0.019, DARK, IRON).bar([out, 1.7, z], [1.75, 2.0, z], 0.014, DARK, IRON);
    for (let y = 1.66; y < LIP; y += 0.27) k.bar([out, y, 0.37], [out, y, 0.73], 0.015, DARK, IRON);
    k.box(0.03, 0.32, 0.46, DARK, { at: [L + 0.006, 2.6, -0.45] }, PLASTIC).box(0.03, 0.25, 0.39, "#31505c", { at: [L + 0.014, 2.6, -0.45] }, { metal: 0.4, rough: 0.08 });
    // Behind: the slow-vehicle sign and the lamps.
    slowSign(k, -L - 0.01, 2.56);
    for (let i = 0; i < 8; i++) k.box(0.006, 0.055, 0.235, i % 2 ? "#eef0f0" : "#c0241c", { at: [-L - 0.008, 2.405, -0.822 + i * 0.235] }, { rough: 0.18 });
    for (const s of [1, -1]) k.box(0.03, 0.1, 0.2, "#b3261a", { at: [-L - 0.012, 2.5, s * 0.66] }, { rough: 0.2 }).box(0.03, 0.06, 0.1, "#e58a1c", { at: [-L - 0.012, 2.5, s * 0.85] }, { rough: 0.2 });
    // The cover, rolled up along the right with its crank at the front, and the bows it rides on.
    k.tube(0.1, 0.1, L * 2 + 0.06, "#2a2f33", { at: [0, LIP + 0.12, W - 0.03], rot: [0, 0, Math.PI / 2] }, PLASTIC);
    for (const s of [1, -1]) k.tube(0.125, 0.125, 0.05, CAST, { at: [s * (L + 0.05), LIP + 0.12, W - 0.03], rot: [0, 0, Math.PI / 2] }, IRON);
    k.bar([L + 0.09, LIP + 0.12, W - 0.03], [L + 0.17, 2.3, W + 0.06], 0.018, "#b4b7b9", STEEL).bar([L + 0.17, 2.3, W + 0.07], [L + 0.17, 2.3, W - 0.14], 0.024, BLACK, RUBBER);
    for (const x of [-1.45, 0, 1.45]) k.bar([x, LIP + 0.02, 0.02 - W], [x, LIP + 0.17, 0], 0.017, "#b4b7b9", STEEL).bar([x, LIP + 0.17, 0], [x, LIP + 0.06, W - 0.08], 0.017, "#b4b7b9", STEEL);
    this.root.add(k.build(mat));
    // The front axle turns with the tongue: an A-frame out to a hitch eye, with safety chains.
    const f = new Kit(24), reach = RIGS.wagon.tongue! - AXLE;
    f.box(0.15, 0.15, 1.62, CAST, { at: [0, 0.5, 0] }, IRON).tube(0.3, 0.3, 0.05, CAST, { at: [0, 0.64, 0] }, IRON)
      .box(reach - 1.5, 0.11, 0.11, CAST, { at: [(reach + 1.3) / 2, 0.57, 0] }, IRON).box(0.22, 0.07, 0.1, CAST, { at: [reach - 0.16, 0.59, 0] }, IRON)
      .add(new THREE.TorusGeometry(0.085, 0.028, 8, 18).rotateX(Math.PI / 2), CAST, { at: [reach, 0.6, 0] }, IRON)
      // The tongue's sleeve and the pin that sets its length.
      .box(0.8, 0.15, 0.15, CAST, { at: [1.85, 0.57, 0] }, IRON).tube(0.022, 0.022, 0.23, SILVER, { at: [2.14, 0.57, 0] }, STEEL);
    for (const s of [1, -1]) f.bar([0.05, 0.5, s * 0.55], [1.5, 0.57, s * 0.05], 0.045, CAST, IRON).tube(0.05, 0.05, 0.22, CAST, { at: [0, 0.5, s * 0.9], rot: [Math.PI / 2, 0, 0] }, IRON)
      .bar([reach - 0.55, 0.55, s * 0.06], [reach - 0.26, 0.4, s * 0.13], 0.01, DARK, IRON).bar([reach - 0.26, 0.4, s * 0.13], [reach, 0.57, s * 0.08], 0.01, DARK, IRON);
    this.front.position.x = AXLE; this.front.add(f.build(mat)); this.root.add(this.front);
    for (const s of [1, -1] as const) for (const t of [1, -1]) {
      const wheel = new Kit(33);
      ribbed(wheel, s, 0.5, 0.34, "#d8d7d0");
      const w = wheel.build(mat);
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
    // The bottom is a wedge, so the first bushels rise fast in a small spot.
    const low = Math.min(1, full / SLOPED) ** 0.55, y = full < SLOPED ? lerp(1.08, BOX[1]!.y, low) : lerp(BOX[1]!.y, LEVEL, (full - SLOPED) / (1 - SLOPED));
    const [x0, x1, z0, z1] = within(BOX, y);
    this.load.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    this.load.scale.set((x1 - x0 - 0.1) / 4.3, lerp(0.35, 1, low), (z1 - z0 - 0.1) / 2.3);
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

const fourRow = (mat: THREE.Material): Head => {
  const { group, screw } = headPart(mat, -1.6, 1.6, 4, [-1, 1]);
  const k = new Kit(29);
  feeder(k, 1.75, 0.62, 1.05, 0.8, -0.35, -0.42);
  group.add(k.build(mat));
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
