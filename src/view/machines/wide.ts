/** The 16-row planter, which folds up. Built at world size, axle at the origin. */
import { poseOf } from "./shown";
import * as THREE from "three";
import { stand } from "../land/relief";
import { PLANTER_PIN } from "../../game/config";
import { wrapPi } from "../../game/driving/dubins";
import type { Tool } from "../../game/machines/tractor";
import { Kit, MachineSkin } from "../kit";
import { BLACK, CAST, IRON, PAINT, RUBBER, STEEL, dishGeo, tireGeo } from "./machines";
import { Jack, Ram, band, blade, drawbarEnd, hull, ribbed } from "./parts";
import type { Ring } from "./parts";
import { DARK, PLASTIC, slab } from "./shapes";
import { slowSign } from "./sign";

const lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep, ROW = 0.8;
const GLOSS = { rough: 0.25 }, ORANGE = "#e2580f";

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
    const p = this.unit, t = p.by, pose = poseOf(t) ?? p.pose, e = p.open;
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
