/** The big machines for corn: a 16-row planter that folds up, and an 8-row harvester whose head folds over itself. Built at world size, axle at the origin. */
import * as THREE from "three";
import { stand } from "../land/relief";
import { BIG_AUGER, PLANTER_PIN } from "../../game/config";
import { wrapPi } from "../../game/driving/dubins";
import type { Tool } from "../../game/machines/tractor";
import type { CombinePlan, Head } from "./harvest";
import { feeder, headPart } from "./cornhead";
import { bigGrain } from "./grainhead";
import { Kit, MachineSkin } from "../kit";
import { BLACK, CAST, IRON, PAINT, RUBBER, STEEL, dishGeo, tireGeo } from "./machines";
import { Jack, Ram, band, blade, drawbarEnd, hull, ribbed } from "./parts";
import type { Ring } from "./parts";
import { DARK, LED, PLASTIC, SILVER, arch, loft, posts, slab } from "./shapes";
import type { Rows } from "./shapes";
import { slowSign } from "./sign";

const lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep, ROW = 0.8;
const GLOSS = { rough: 0.25 }, ORANGE = "#e2580f";

// ---- Planter -------------------------------------------------------------------

/** How high the toolbar rides, and how far forward of it the row units' discs run. */
const BAR = 0.95;
/** A length of toolbar from `z0` to `z1` with its row units, and the discs that turn under it. */
function planterPart(mat: THREE.Material, rows: number[], z0: number, z1: number): { group: THREE.Group; discs: THREE.Mesh[] } {
  const k = new Kit(81), cut = new Kit(82), press = new Kit(83), group = new THREE.Group(), long = z1 - z0, mid = (z0 + z1) / 2;
  k.box(0.2, 0.2, long, "#ffffff", { at: [0, 0, mid] }, PAINT).box(0.09, 0.09, long, "#ffffff", { at: [0.34, 0.16, mid] }, PAINT);
  for (let z = z0 + 0.4; z < z1; z += 0.8) k.bar([0, 0.06, z - 0.3], [0.34, 0.16, z], 0.03, "#ffffff", PAINT).bar([0, 0.06, z + 0.3], [0.34, 0.16, z], 0.03, "#ffffff", PAINT);
  // Seed line along the bar, feeding every row.
  k.tube(0.05, 0.05, long, BLACK, { at: [-0.05, 0.19, mid], rot: [Math.PI / 2, 0, 0] }, RUBBER);
  for (const z of rows) {
    // A pair of links each side holds the unit level while it follows the ground.
    for (const y of [-0.05, -0.27]) for (const s of [1, -1]) k.box(0.46, 0.03, 0.028, CAST, { at: [-0.3, y, z + s * 0.085], rot: [0, 0, 0.1] }, IRON);
    // Two star wheels out front kick the trash off the row, and the seed drops down a tube behind them.
    for (const s of [1, -1]) k.add(blade(0.15, 9, 0.025 * s), "#8b8e90", { at: [-0.42, -0.76, z + s * 0.075], rot: [0, s * 0.5, 0] }, STEEL);
    k.bar([-0.55, -0.4, z], [-0.42, -0.76, z], 0.025, CAST, IRON).bar([-0.78, -0.22, z], [-0.95, -0.7, z], 0.024, BLACK, RUBBER);
    k.box(0.09, 0.44, 0.18, "#ffffff", { at: [-0.55, -0.2, z] }, PAINT).box(0.72, 0.1, 0.11, "#ffffff", { at: [-0.86, -0.32, z] }, PAINT);
    // Little seed hopper with a bright lid, the meter under it, and its hoses.
    k.round(0.34, 0.3, 0.32, 0.07, DARK, { at: [-0.76, 0.06, z] }, PLASTIC).round(0.35, 0.05, 0.33, 0.02, ORANGE, { at: [-0.76, 0.23, z] }, GLOSS);
    k.tube(0.12, 0.12, 0.09, "#d8dad8", { at: [-0.78, -0.18, z + 0.12], rot: [Math.PI / 2, 0, 0] }, { rough: 0.4 }).bar([-0.05, 0.19, z], [-0.68, 0.22, z], 0.028, BLACK, RUBBER);
    k.bar([-0.55, 0.05, z], [-0.05, 0.1, z], 0.045, "#2b2e30", RUBBER); // air spring, pushing it down
    k.bar([-1.18, -0.33, z], [-1.42, -0.66, z], 0.03, CAST, IRON);
    for (const s of [1, -1]) {
      cut.tube(0.24, 0.24, 0.014, "#b4b7b9", { at: [0, 0, z + s * 0.035], rot: [Math.PI / 2, 0, 0] }, STEEL, 20).box(0.03, 0.4, 0.02, "#77797a", { at: [0, 0, z + s * 0.045] }, STEEL).add(tireGeo(0.2, 0.09, 0.12, 20), "#262627", { at: [0, 0, z + s * 0.12] }, RUBBER);
      press.add(tireGeo(0.18, 0.055, 0.11, 20), "#262627", { at: [0, 0, z + s * 0.075] }, RUBBER).add(dishGeo(0.11, 0.03, 18), ORANGE, { at: [0, 0, z + s * 0.075] }, { rough: 0.4 });
    }
  }
  const a = cut.build(mat), b = press.build(mat);
  a.position.set(-0.84, -0.72, 0); b.position.set(-1.44, -0.76, 0);
  group.add(k.build(mat), a, b);
  return { group, discs: [a, b] };
}

export class BigPlanterModel {
  readonly root = new THREE.Group();
  readonly skin: MachineSkin;
  private readonly sway = new THREE.Group();
  private readonly tongue = new THREE.Group();
  private readonly lifter = new THREE.Group();
  /** On each side, the wing, and the end of it that folds in over the top. */
  private readonly wings: { inner: THREE.Group; outer: THREE.Group; s: number; rams: [Ram, Ram] }[] = [];
  private readonly discs: THREE.Mesh[] = [];
  private readonly wheels: THREE.Mesh[] = [];
  private readonly jack: Jack;

  constructor(readonly unit: Tool) {
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, at = (from: number, n: number): number[] => Array.from({ length: n }, (_, i) => from + (i + 0.5) * ROW);
    // The middle carries four rows, each wing four more, and its end the last two.
    const mid = planterPart(mat, at(-1.6, 4), -1.6, 1.6);
    this.discs.push(...mid.discs); this.lifter.add(mid.group);
    for (const s of [1, -1]) {
      const inner = new THREE.Group(), outer = new THREE.Group(), a = planterPart(mat, at(s > 0 ? 0 : -3.2, 4), s > 0 ? 0 : -3.2, s > 0 ? 3.2 : 0), b = planterPart(mat, at(s > 0 ? 0 : -1.6, 2), s > 0 ? 0 : -1.6, s > 0 ? 1.6 : 0);
      inner.position.z = s * 1.6; outer.position.z = s * 3.2; this.discs.push(...a.discs, ...b.discs);
      // Hinges, the lugs the fold rams pull on, and the post the outer ram pivots from.
      a.group.add(new Kit(84).tube(0.13, 0.13, 0.5, CAST, { at: [0.05, 0.05, 0], rot: [0, 0, Math.PI / 2] }, IRON).box(0.13, 0.12, 0.09, CAST, { at: [0, 0.13, s * 0.8] }, IRON).box(0.09, 0.4, 0.09, "#ffffff", { at: [0, 0.27, s * 2.5] }, PAINT).box(0.02, 0.1, 0.3, "#b3261a", { at: [-0.11, 0.1, s * 2.9] }, { rough: 0.2 }).build(mat));
      b.group.add(new Kit(85).tube(0.12, 0.12, 0.4, CAST, { at: [0.05, 0.05, 0], rot: [0, 0, Math.PI / 2] }, IRON).box(0.13, 0.12, 0.09, CAST, { at: [0, 0.13, s * 0.6] }, IRON).box(0.5, 0.3, 0.05, ORANGE, { at: [-0.1, 0.05, s * 1.6] }, GLOSS).build(mat));
      const rams: [Ram, Ram] = [new Ram(mat, [0, 0.7, s * 0.6], [0, 0.13, s * 0.8], 0.88), new Ram(mat, [0, 0.45, s * 2.5], [0, 0.13, s * 0.6], 0.6, 0.05)];
      outer.add(b.group); inner.add(a.group, outer, rams[1].group); this.lifter.add(inner, rams[0].group); this.wings.push({ inner, outer, s, rams });
    }

    // Two seed tanks and a liquid tank on the frame, with walkways between.
    const k = new Kit(86);
    for (const s of [1, -1]) {
      // A seed tank: a hopper that narrows to the fan's pickup, with rounded shoulders and a screw-down lid.
      const c = s * 0.64, ring = (y: number, hx: number, hz: number, r: number): Ring => ({ y, x0: 0.75 - hx, x1: 0.75 + hx, z0: c - hz, z1: c + hz, r });
      const tank = [ring(0.44, 0.22, 0.22, 0.1), ring(0.92, 0.575, 0.56, 0.22), ring(1.38, 0.575, 0.56, 0.22), ring(1.52, 0.47, 0.455, 0.2), ring(1.56, 0.1, 0.1, 0.09)];
      k.add(hull(tank), "#d9dcd9", {}, { rough: 0.32 }).add(band(tank[1]!, 0.014, 0.022, 0.022), "#c2c5c2", {}, { rough: 0.4 });
      k.tube(0.3, 0.3, 0.06, DARK, { at: [0.75, 1.57, c] }, PLASTIC, 24).tube(0.22, 0.25, 0.07, ORANGE, { at: [0.75, 1.62, c] }, GLOSS, 24).box(0.12, 0.05, 0.06, DARK, { at: [1.04, 1.59, c] }, PLASTIC);
      k.add(slab((q) => { q.moveTo(-0.45, -0.17); q.lineTo(0.45, 0.1); q.lineTo(0.45, 0.22); q.lineTo(-0.45, -0.05); }, 0.02, 0.004), ORANGE, { at: [0.75, 1.13, s * 1.205] }, GLOSS);
      // Seed hoses from the bottom of the tank down to the bar.
      for (const [dx, out] of [[-0.12, 0.95], [0.1, 1.45]] as const) k.bar([0.75 + dx, 0.47, c], [0.35, 0.26, s * (out - 0.2)], 0.05, BLACK, RUBBER, 6).bar([0.35, 0.26, s * (out - 0.2)], [-0.04, 0.2, s * out], 0.05, BLACK, RUBBER, 6);
      // The mast the inner ram pivots from.
      k.box(0.11, 0.66, 0.11, "#ffffff", { at: [0, 0.4, s * 0.6] }, PAINT);
      k.box(0.12, 0.14, 0.12, "#ffffff", { at: [0.3, 0.36, s * 1.1] }, PAINT).bar([0, 0, s * 1.2], [1.35, 0.2, s * 0.5], 0.07, "#ffffff", PAINT).tube(0.17, 0.12, 0.34, DARK, { at: [0.42, 0.34, s * 0.62] }, PLASTIC, 18);
      k.box(0.03, 0.1, 0.16, "#b3261a", { at: [-0.14, 0.32, s * 1.4] }, { rough: 0.2 });
    }
    k.box(1.5, 0.05, 2.5, "#3f4447", { at: [0.75, 0.4, 0] }, IRON).round(0.72, 0.62, 1.7, 0.26, "#26292b", { at: [1.85, 0.62, 0] }, PLASTIC).tube(0.24, 0.28, 0.28, DARK, { at: [1.35, 0.55, 0.9], rot: [Math.PI / 2, 0, 0] }, PLASTIC, 20);
    for (const s of [1, -1]) k.bar([0.12, 0.4, s * 1.24], [0.12, 1.75, s * 1.24], 0.022, DARK, IRON).bar([0.12, 1.75, s * 1.24], [0.12, 1.75, 0], 0.022, DARK, IRON);
    k.bar([0.12, 0.4, 0], [0.12, 1.75, 0], 0.022, DARK, IRON); slowSign(k, 0.1, 1.35);
    k.tube(0.04, 0.04, 1.3, "#ffffff", { at: [0, 0.71, 0], rot: [Math.PI / 2, 0, 0] }, PAINT).bar([1.35, 0.55, 0.9], [0.86, 0.46, 0.66], 0.08, BLACK, RUBBER);
    // A ladder up to the walkway, out ahead of the wheels.
    for (const x of [1.1, 1.44]) k.bar([x, -0.7, 1.38], [x, 0.42, 1.27], 0.022, DARK, IRON);
    for (let i = 0; i < 4; i++) k.box(0.36, 0.03, 0.09, "#4a4f52", { at: [1.27, -0.66 + i * 0.3, 1.374 - i * 0.029] }, IRON);
    this.lifter.add(k.build(mat));
    this.lifter.position.set(-PLANTER_PIN, BAR, 0);

    // The tongue, from the tractor to the pin, and from there to the frame.
    const drawbar = new Kit(87).box(PLANTER_PIN - 0.75, 0.14, 0.16, CAST, { at: [-(PLANTER_PIN + 0.75) / 2, 0.59, 0] }, IRON).tube(0.12, 0.12, 0.3, CAST, { at: [-PLANTER_PIN, 0.64, 0] }, IRON);
    for (const s of [1, -1]) drawbar.bar([-PLANTER_PIN + 0.15, 0.72, s * 0.05], [-1.3, 0.69, s * 0.05], 0.018, BLACK, RUBBER).bar([-1.3, 0.69, s * 0.05], [-0.72, 0.8, s * 0.09], 0.018, BLACK, RUBBER);
    drawbarEnd(drawbar);
    this.tongue.add(drawbar.build(mat));
    this.jack = new Jack(mat, -1.45, 0.56, 0.16, !!unit.by);
    const t = new Kit(88);
    t.box(PLANTER_PIN - 1.2, 0.22, 0.24, "#ffffff", { at: [-(PLANTER_PIN - 1.2) / 2, 0.72, 0] }, PAINT);
    for (const s of [1, -1]) t.bar([-0.55, 0.72, 0], [-PLANTER_PIN + 0.2, 0.86, s * 1.35], 0.075, "#ffffff", PAINT).bar([-0.3, 0.86, s * 0.07], [-1.5, 1.0, s * 0.1], 0.02, BLACK, RUBBER);
    this.sway.position.x = -PLANTER_PIN; this.sway.add(t.build(mat), this.lifter);
    // Four transport wheels on one axle, so they turn as one.
    const tires = new Kit(89).tube(0.07, 0.07, 2.6, CAST, { rot: [Math.PI / 2, 0, 0] }, IRON);
    for (const z of [-1.2, -0.42, 0.42, 1.2]) ribbed(tires, z < 0 ? -1 : 1, 0.48, 0.28, ORANGE, [0, 0, z], 24);
    const axle = tires.build(mat); axle.position.set(-PLANTER_PIN + 0.55, 0.48, 0); this.wheels.push(axle); this.sway.add(axle);
    this.root.add(this.tongue, this.jack.group, this.sway);
  }

  update(dt: number): void {
    const p = this.unit, t = p.by, pose = t?.pose ?? p.pose, e = p.open;
    stand(this.root, pose, 0.4, 6, 1.4);
    this.sway.rotation.y = p.frame && t ? -wrapPi(p.frame.h - pose.h) : 0;
    this.lifter.position.y = BAR + (t ? lerp(-0.04, 0.34, smooth(Math.max(p.lift, 1 - e), 0, 1)) : 0.3);
    // The ends fold in first, then the wings stand up. Out again the other way about.
    for (const { inner, outer, s, rams } of this.wings) {
      inner.rotation.x = -s * (Math.PI / 2) * (1 - smooth(e, 0, 0.62));
      outer.rotation.x = -s * (Math.PI / 2) * (1 - smooth(e, 0.5, 1));
      rams[0].aim(inner); rams[1].aim(outer);
    }
    this.jack.update(dt, !!t);
    if (t) {
      for (const w of this.wheels) w.rotation.z -= (t.speed * dt) / 0.48;
      if (p.lift < 0.4) for (const d of this.discs) d.rotation.z -= (t.speed * dt) / 0.22;
    }
    this.skin.update("#c2410c", p.fade);
  }
}

// ---- Harvester -----------------------------------------------------------------

/** Eight rows: four in the middle, and two on each end that fold over on top of them for the road. */
function foldingHead(mat: THREE.Material): Head {
  const group = new THREE.Group(), HINGE = -0.02, HALF = 1.6;
  const mid = headPart(mat, -HALF, HALF, 4, [], DARK), spin = [mid.screw], wings: { g: THREE.Group; s: number }[] = [];
  const house = new Kit(91);
  feeder(house, 2.3, 0.72, 1.3, 0.5, -0.3, -0.36);
  for (const s of [1, -1]) house.box(0.12, 0.26, 0.14, "#ffffff", { at: [1.6, HINGE - 0.13, s * (HALF - 0.09)] }, PAINT);
  group.add(mid.group, house.build(mat));
  for (const s of [1, -1]) {
    const g = new THREE.Group(), part = headPart(mat, s > 0 ? HALF : -2 * HALF, s > 0 ? 2 * HALF : -HALF, 2, [s], DARK);
    part.group.position.set(0, -HINGE, -s * HALF); g.position.set(0, HINGE, s * HALF);
    part.group.add(new Kit(92).tube(0.06, 0.06, 0.42, CAST, { at: [1.68, HINGE, s * HALF], rot: [0, 0, Math.PI / 2] }, IRON).box(0.12, 0.26, 0.14, "#ffffff", { at: [1.6, HINGE - 0.13, s * (HALF + 0.09)] }, PAINT).box(0.62, 0.11, 0.02, ORANGE, { at: [1.95, -1.0, s * 3.24] }, GLOSS).box(0.03, 0.12, 0.3, "#b3261a", { at: [1.55, -0.4, s * 2.95] }, { rough: 0.2 }).build(mat));
    g.add(part.group); group.add(g); spin.push(part.screw); wings.push({ g, s });
  }
  // One side goes over a little ahead of the other.
  return { group, spin, fold: (open) => { for (const { g, s } of wings) g.rotation.x = -s * Math.PI * (1 - (s > 0 ? smooth(open, 0.12, 1) : smooth(open, 0, 0.88))); } };
}

function harvesterShape(k: Kit): THREE.Mesh {
  const rows: Rows = [[2.15, 0.55, 2.2, 0.86], [2.6, 0.5, 2.62, 0.98], [3.86, 0.58, 2.5, 1.0]];
  // Chassis, and the dark underside.
  k.box(6.2, 0.4, 1.2, CAST, { at: [-2.4, 1.12, 0] }, IRON).tube(0.24, 0.24, 3.6, CAST, { at: [0, 1.14, 0], rot: [Math.PI / 2, 0, 0] }, IRON).round(0.8, 0.9, 1.3, 0.1, CAST, { at: [0, 1.4, 0] }, IRON).round(5.6, 1.2, 1.9, 0.08, "#2a2d2f", { at: [-2.7, 1.95, 0] }, IRON);
  // The body: high shoulders, chopped off hard at the back.
  k.add(slab((s) => {
    s.moveTo(-1.35, 1.7); s.quadraticCurveTo(-1.2, 2.42, -0.25, 2.5); s.lineTo(0.45, 2.5); s.lineTo(0.45, 3.42); s.lineTo(0.2, 3.62);
    s.lineTo(-3.9, 3.62); s.lineTo(-5.6, 3.3); s.lineTo(-6.35, 2.72); s.lineTo(-6.2, 2.2); s.lineTo(-3.6, 2.02);
  }, 2.96, 0.12), "#ffffff", {}, PAINT);
  k.add(slab((s) => { s.moveTo(-1.5, 1.45); s.lineTo(-1.35, 2.02); s.lineTo(-3.6, 2.3); s.lineTo(-6.25, 2.62); s.lineTo(-6.42, 2.0); s.lineTo(-5.8, 1.42); s.lineTo(-3.9, 1.5); }, 2.82, 0.08), DARK, {}, PLASTIC);
  k.box(1.2, 0.75, 1.9, "#2a2c2e", { at: [-5.95, 1.55, 0], rot: [0, 0, 0.45] }, IRON); for (let i = 0; i < 9; i++) k.box(0.5, 0.3, 0.025, CAST, { at: [-6.4, 1.22, (i - 4) * 0.2], rot: [0, 0, 0.5] }, IRON);
  for (const s of [1, -1]) {
    // A dark blade down the flank with an orange edge, and slanted louvers behind it.
    k.add(slab((q) => { q.moveTo(0.3, 2.62); q.lineTo(-1.2, 2.72); q.lineTo(-3.4, 3.42); q.lineTo(-0.9, 3.42); q.lineTo(0.3, 3.2); }, 0.03, 0.006), DARK, { at: [0, 0, s * 1.485] }, PLASTIC);
    k.add(slab((q) => { q.moveTo(0.3, 2.56); q.lineTo(-1.22, 2.66); q.lineTo(-3.62, 3.42); q.lineTo(-3.48, 3.42); q.lineTo(-1.2, 2.72); q.lineTo(0.3, 2.62); }, 0.035, 0.006), ORANGE, { at: [0, 0, s * 1.488] }, GLOSS);
    for (let i = 0; i < 8; i++) k.box(0.05, 0.62, 0.03, DARK, { at: [-4.1 - i * 0.17, 2.95 - i * 0.02, s * 1.49], rot: [0, 0, -0.5] }, PLASTIC);
    k.box(0.05, 0.42, 0.12, "#a11d16", { at: [-6.36, 2.5, s * 1.2], rot: [0, 0, 0.12] }, { rough: 0.2 });
    // Guards over the duals.
    k.add(arch(1.16, 0.95, 0.35, 2.5, 0.05), "#ffffff", { at: [0, 1.08, s * 1.72] }, PAINT).add(arch(1.21, 0.06, 0.35, 2.5, 0.03), DARK, { at: [0, 1.08, s * 2.2] }, PLASTIC);
    // Tank walls, flared wide open.
    k.box(3.1, 0.95, 0.04, "#2c3033", { at: [-1.5, 4.02, s * 1.32], rot: [s * 0.36, 0, 0] }, PLASTIC).box(0.04, 0.95, 2.7, "#2c3033", { at: [-1.5 + s * 1.62, 4.02, 0], rot: [0, 0, -s * 0.2] }, PLASTIC).box(3.14, 0.05, 0.06, "#ffffff", { at: [-1.5, 4.46, s * 1.49] }, PAINT);
    k.bar([-3.5, 3.7, s * 1.3], [-3.5, 4.35, s * 1.3], 0.024, DARK, IRON).bar([-5.2, 3.5, s * 1.2], [-5.2, 4.2, s * 1.2], 0.024, DARK, IRON).bar([-5.2, 4.2, s * 1.2], [-3.5, 4.35, s * 1.3], 0.024, DARK, IRON);
  }
  k.box(3.05, 0.06, 2.4, "#3a3d3f", { at: [-1.5, 3.77, 0] }, IRON);
  // Engine deck: a big screened intake, and twin stacks.
  k.round(1.8, 0.42, 2.3, 0.1, "#2c3033", { at: [-4.35, 3.66, 0], rot: [0, 0, 0.1] }, PLASTIC).tube(0.55, 0.55, 0.08, "#4a4f52", { at: [-4.45, 3.93, 0.45], rot: [0, 0, 0.1] }, IRON, 28);
  for (const z of [-0.45, -0.75]) k.tube(0.09, 0.09, 0.6, "#4a4e51", { at: [-3.95, 4.1, z] }, STEEL).tube(0.075, 0.075, 0.24, SILVER, { at: [-4.0, 4.46, z], rot: [0, 0, 0.62] }, STEEL);
  // Cab: glass right down to the floor, leaning out over the head under a deep visor.
  k.round(1.75, 0.34, 1.86, 0.08, DARK, { at: [1.35, 2.04, 0] }, PLASTIC); posts(k, rows, 0.045, 0.25);
  k.round(2.5, 0.24, 2.3, 0.1, "#ffffff", { at: [1.55, 4.0, 0] }, PAINT).round(2.55, 0.08, 2.34, 0.03, DARK, { at: [1.55, 3.87, 0] }, PLASTIC).add(slab((s) => { s.moveTo(2.6, 3.9); s.lineTo(3.12, 3.82); s.lineTo(3.06, 3.98); s.lineTo(2.6, 4.12); }, 2.2, 0.03), DARK, {}, PLASTIC).tube(0.18, 0.21, 0.1, "#e9e7df", { at: [2.1, 4.17, 0] }, { rough: 0.35 }, 22);
  k.round(0.55, 0.16, 0.6, 0.06, "#2a2d30", { at: [1.12, 2.62, 0] }, PLASTIC).round(0.13, 0.72, 0.56, 0.06, "#2a2d30", { at: [0.82, 2.98, 0], rot: [0, 0, 0.12] }, PLASTIC).bar([1.95, 2.2, 0], [1.75, 2.9, 0], 0.045, DARK, PLASTIC).box(0.03, 0.28, 0.4, "#5fa6c9", { at: [1.9, 3.02, 0.46], rot: [0, 0.5, 0] }, { rough: 0.1 });
  for (const s of [1, -1]) {
    k.tube(0.022, 0.03, 0.4, DARK, { at: [0.85, 4.3, s * 0.95] }, IRON).bar([2.5, 3.8, s * 1.0], [2.75, 3.68, s * 1.55], 0.022, DARK, PLASTIC).round(0.07, 0.48, 0.25, 0.03, DARK, { at: [2.77, 3.42, s * 1.6] }, PLASTIC).box(0.01, 0.4, 0.2, "#9fb0b8", { at: [2.73, 3.42, s * 1.6] }, STEEL);
    for (const z of [0.3, 0.58, 0.86]) k.box(0.06, 0.1, 0.21, LED, { at: [2.79, 4.0, s * z] }, { rough: 0.15 });
  }
  // Platform and ladder.
  k.box(1.5, 0.05, 0.75, "#3f4447", { at: [1.25, 2.42, -1.4] }, IRON); for (const x of [1.62, 2.02]) k.bar([x, 2.42, -1.76], [x + 0.12, 0.6, -1.95], 0.028, DARK, IRON);
  for (let i = 0; i < 6; i++) k.box(0.42, 0.03, 0.18, "#3f4447", { at: [1.93 - i * 0.02, 0.66 + i * 0.33, -1.93 + i * 0.03] }, IRON);
  k.bar([0.5, 3.4, -1.75], [1.6, 3.4, -1.75], 0.024, DARK, IRON).bar([0.5, 3.4, -1.75], [0.5, 2.42, -1.75], 0.024, DARK, IRON).bar([1.6, 3.4, -1.75], [1.6, 2.42, -1.75], 0.024, DARK, IRON);
  k.box(0.2, 0.2, 2.3, CAST, { at: [-4.7, 0.86, 0] }, IRON).box(0.55, 0.5, 0.4, CAST, { at: [-4.7, 1.1, 0] }, IRON).add(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 3), "#ee5a1c", { at: [-6.46, 2.5, 0.5], rot: [0, 0, Math.PI / 2] }, { rough: 0.5 });
  return loft(rows);
}

export const HARVESTER: CombinePlan = {
  shape: harvesterShape, decal: [-2.3, 2.3, 1.5, 1.9], load: [2.9, 2.6, -1.5, 3.79, 4.4], driver: [1.16, 2.7], front: [[2.835, 4.0]], frontZ: [0.3, 0.58, 0.86], rear: [-6.05, 3.36, 1.05],
  lamps: { ahead: [0.3, 0.86].flatMap((z) => [[2.9, 4.0, z], [2.9, 4.0, -z]] as [number, number, number][]), far: [[2.9, 4.0, 0], [21, 0, 0]], near: [[2.9, 3.95, 0], [8.5, 0, 0]],
    back: [[-6.1, 3.36, 1.05], [-10.5, 0, 3.4]], tail: [-6.4, 2.5, 1.2], beacons: [[0.85, 4.6, 0.95], [0.85, 4.6, -0.95]] },
  auger: BIG_AUGER, augerAt: [4.1, -1.35], heads: { corn: foldingHead, wheat: bigGrain }, headAt: [1.7, 1.42],
  big: { r: 1.08, w: 0.6, z: [1.22, 1.98] }, small: { x: -4.7, z: 1.25, r: 0.74, w: 0.5 }, rim: "#d9540f", exhaust: [-4.05, 4.6, -0.6],
};
