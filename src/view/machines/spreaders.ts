/** Fertilizer spreaders: a hopper on the linkage, and a 5-ton box on wheels. Both throw it off spinning discs at the back. */
import * as THREE from "three";
import { stand } from "../land/relief";
import { RIGS } from "../../game/config";
import { wrapPi } from "../../game/driving/dubins";
import type { Tool } from "../../game/machines/tractor";
import { Kit, MachineSkin } from "../kit";
import type { Finish } from "../kit";
import { funnel } from "./harvest";
import { BLACK, CAST, IRON, PAINT, RUBBER, SCALE, STEEL } from "./machines";
import { DARK, SILVER, radial, slab } from "./shapes";
import { GLOSS, ORANGE, rear } from "./tillage";

const lerp = THREE.MathUtils.lerp, ease = (t: number): number => t * t * (3 - 2 * t);
/** Granules, seen from above. */
const GRAIN: Finish = { rough: 0.95 }, PRILL = "#d9d6cb";

/** A disc with vanes that flings the fertilizer out. */
function spinner(mat: THREE.Material, r: number): THREE.Mesh {
  const k = new Kit(161).tube(r, r, 0.015, "#a7aaac", {}, STEEL, 28).tube(0.05, 0.07, 0.07, CAST, { at: [0, 0.03, 0] }, IRON);
  for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; k.box(r * 0.8, 0.05, 0.015, "#8d9193", { at: [Math.cos(a) * r * 0.55, 0.03, -Math.sin(a) * r * 0.55], rot: [0, a + 0.2, 0] }, STEEL); }
  return k.build(mat);
}
/** A mound of it, filling a box so long and wide. */
const mound = (k: Kit, x: number, y: number, long: number, wide: number, high: number): void => { k.add(new THREE.SphereGeometry(0.5, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2), PRILL, { at: [x, y, 0], scale: [long, high * 2, wide] }, GRAIN); };

/** The starter spreader: a steel hopper on the linkage, over two discs. */
export class SpreaderModel {
  readonly root = new THREE.Group();
  readonly skin: MachineSkin;
  private readonly lifter = new THREE.Group(); private readonly discs: THREE.Mesh[] = [];

  constructor(readonly unit: Tool) {
    this.root.scale.setScalar(SCALE);
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, k = new Kit(162), X = -1.55, W = 0.84;
    for (const s of [1, -1]) {
      k.bar([-1.05, 0.47, s * 0.4], [-1.12, 1.2, s * 0.07], 0.034, "#ffffff", PAINT).bar([-1.05, 0.47, s * 0.4], [-1.95, 0.42, s * 0.4], 0.042, "#ffffff", PAINT).bar([-1.95, 0.42, s * 0.4], [-1.9, 0.86, s * 0.42], 0.034, "#ffffff", PAINT).bar([-1.1, 0.6, s * 0.4], [-1.2, 0.98, s * 0.46], 0.034, "#ffffff", PAINT).tube(0.028, 0.028, 0.16, "#b4b7b9", { at: [-1.02, 0.47, s * 0.45], rot: [Math.PI / 2, 0, 0] }, STEEL);
      // Two funnels side by side, each over its own disc.
      k.add(funnel([X - 0.42, s > 0 ? 0 : -W, X + 0.42, s > 0 ? W : 0], 1.16, [X - 0.1, s * 0.36 - 0.08, X + 0.1, s * 0.36 + 0.08], 0.62), "#f4f4f4", {}, PAINT);
      k.box(0.84, 0.3, 0.025, "#ffffff", { at: [X, 1.3, s * W] }, PAINT, 0.01).box(0.025, 0.3, W * 2, "#ffffff", { at: [X + s * 0.42, 1.3, 0] }, PAINT, 0.01).round(0.9, 0.035, 0.045, 0.012, DARK, { at: [X, 1.46, s * W] }, PAINT).round(0.045, 0.035, W * 2 + 0.04, 0.012, DARK, { at: [X + s * 0.42, 1.46, 0] }, PAINT);
      k.bar([-0.5, 1.0, s * 0.05], [-1.0, 1.0, s * 0.08], 0.014, BLACK, RUBBER).tube(0.05, 0.05, 0.14, CAST, { at: [X - 0.14, 0.5, s * 0.36] }, IRON).box(0.12, 0.26, 0.06, CAST, { at: [-1.9, 0.3, s * 0.4] }, IRON).box(0.12, 0.26, 0.06, CAST, { at: [-1.15, 0.3, s * 0.4] }, IRON).box(0.02, 0.08, 0.12, "#b3261a", { at: [X - 0.45, 1.2, s * 0.7] }, { rough: 0.2 });
      const d = spinner(mat, 0.25); d.position.set(X - 0.14, 0.42, s * 0.36); this.discs.push(d); this.lifter.add(d);
    }
    k.bar([-0.45, 1.06, 0], [-1.12, 1.2, 0], 0.03, "#77797a", STEEL).bar([-1.95, 0.42, -0.42], [-1.95, 0.42, 0.42], 0.036, "#ffffff", PAINT).bar([-1.0, 0.56, 0], [X - 0.14, 0.5, 0], 0.035, BLACK, RUBBER).round(0.22, 0.16, 0.2, 0.03, CAST, { at: [X - 0.1, 0.5, 0] }, IRON);
    // A guard round the back, and a grate over the top.
    k.bar([-2.2, 0.62, -0.55], [-2.2, 0.62, 0.55], 0.018, SILVER, STEEL); for (const s of [1, -1]) k.bar([-2.2, 0.62, s * 0.55], [-1.92, 0.7, s * 0.72], 0.018, SILVER, STEEL);
    for (let z = -0.7; z < 0.75; z += 0.14) k.bar([X - 0.41, 1.43, z], [X + 0.41, 1.43, z], 0.007, "#55585a", STEEL, 5);
    mound(k, X, 1.24, 0.82, 1.64, 0.15);
    this.lifter.add(k.build(mat)); this.root.add(this.lifter);
  }

  update(dt: number): void {
    const p = this.unit;
    stand(this.root, p.by?.pose ?? p.pose, 0.4, 2.8, 1.2);
    this.lifter.position.y = p.by ? lerp(0.2, 0.36, ease(p.lift)) : -0.12;
    if (p.by?.cutting === "feed") this.discs.forEach((d, i) => { d.rotation.y += (i ? -1 : 1) * dt * 26; });
    this.skin.update("#3d6379", p.fade);
  }
}

/** The 5-ton spreader: a long steel box with a belt along the floor, on two big tires. */
export class BigSpreaderModel {
  readonly root = new THREE.Group();
  readonly skin: MachineSkin;
  private readonly sway = new THREE.Group(); private readonly discs: THREE.Mesh[] = []; private readonly wheels: THREE.Object3D[] = [];

  constructor(readonly unit: Tool) {
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, P = RIGS.bigspreader.pin!, k = new Kit(165), L0 = -3.75, L1 = -0.35, W = 1.22, DECK = 1.72, LIP = 2.12, R = 0.8, AX = -2.15, MID = (L0 + L1) / 2, LONG = L1 - L0;
    // Sloped sides down to the belt, with a lip round the top and ribs down the outside.
    k.add(funnel([L0, -W, L1, W], DECK, [L0 + 0.02, -0.3, L1 - 0.5, 0.3], 0.98), "#f4f4f4", {}, PAINT);
    for (const s of [1, -1]) {
      k.box(LONG, LIP - DECK, 0.04, "#ffffff", { at: [MID, (LIP + DECK) / 2, s * W] }, PAINT, 0.015).box(0.04, LIP - DECK, W * 2, "#ffffff", { at: [s > 0 ? L1 : L0, (LIP + DECK) / 2, 0] }, PAINT, 0.015).round(LONG + 0.12, 0.08, 0.1, 0.02, DARK, { at: [MID, LIP, s * W] }, PAINT).round(0.1, 0.08, W * 2 + 0.1, 0.02, DARK, { at: [s > 0 ? L1 : L0, LIP, 0] }, PAINT);
      for (let i = 0; i <= 4; i++) { const x = L0 + 0.08 + (i * (LONG - 0.16)) / 4; k.box(0.06, LIP - DECK, 0.06, "#ececec", { at: [x, (LIP + DECK) / 2, s * (W + 0.04)] }, PAINT).bar([x, DECK, s * (W + 0.02)], [Math.min(x, L1 - 0.5), 1.0, s * 0.42], 0.032, "#ececec", PAINT); }
      k.add(slab((q) => { q.moveTo(-3.3, 1.8); q.lineTo(-0.8, 1.94); q.lineTo(-0.8, 2.04); q.lineTo(-3.3, 1.9); }, 0.02, 0.004), "#f1ead8", { at: [0, 0, s * (W + 0.03)] }, GLOSS);
      k.box(3.5, 0.18, 0.1, CAST, { at: [-2.0, 0.88, s * 0.42] }, IRON).bar([-0.3, 0.88, s * 0.42], [-0.05, 0.7, s * 0.05], 0.07, CAST, IRON).bar([AX, R, s * 0.95], [AX, 0.86, s * 0.42], 0.08, CAST, IRON).box(1.5, 0.03, 0.56, DARK, { at: [AX, R * 2 + 0.06, s * 1.3] }, IRON);
      const w = radial(mat, s as 1 | -1, R, 0.52, ORANGE, 22, 1); w.position.set(AX, R, s * 1.3); this.wheels.push(w); this.sway.add(w);
      const d = spinner(mat, 0.34); d.position.set(L0 - 0.32, 0.72, s * 0.38); this.discs.push(d); this.sway.add(d);
      k.tube(0.07, 0.07, 0.16, CAST, { at: [L0 - 0.32, 0.62, s * 0.38] }, IRON).bar([L0 - 0.75, 0.84, s * 0.85], [L0, 1.0, s * 0.85], 0.02, SILVER, STEEL);
    }
    k.tube(0.1, 0.1, 2.3, CAST, { at: [AX, R, 0], rot: [Math.PI / 2, 0, 0] }, IRON).box(0.75, 0.08, 0.9, CAST, { at: [L0 - 0.2, 0.52, 0] }, IRON).bar([L0 - 0.75, 0.84, -0.85], [L0 - 0.75, 0.84, 0.85], 0.02, SILVER, STEEL);
    // The belt, the gate it runs out under, and a chute over the discs.
    k.box(LONG + 0.2, 0.04, 0.58, "#55585a", { at: [MID - 0.08, 0.97, 0] }, STEEL).box(0.05, 0.55, 0.66, "#c7cac9", { at: [L0 - 0.05, 1.42, 0] }, STEEL).tube(0.08, 0.08, 0.64, CAST, { at: [L0 - 0.14, 0.95, 0], rot: [Math.PI / 2, 0, 0] }, IRON).box(0.3, 0.02, 0.9, "#a7aaac", { at: [L0 - 0.26, 0.9, 0], rot: [0, 0, 0.5] }, STEEL);
    k.bar([-0.2, 0.8, 0.08], [-0.6, 0.95, 0.2], 0.018, BLACK, RUBBER).bar([L1 + 0.06, 0.95, 0.72], [L1 + 0.06, LIP, 0.72], 0.016, DARK, IRON).bar([L1 + 0.06, 0.95, 0.98], [L1 + 0.06, LIP, 0.98], 0.016, DARK, IRON); for (let i = 0; i < 4; i++) k.bar([L1 + 0.06, 1.1 + i * 0.28, 0.72], [L1 + 0.06, 1.1 + i * 0.28, 0.98], 0.014, DARK, IRON);
    for (let i = 0; i < 3; i++) k.bar([L0 + 0.7 + i, LIP + 0.02, -W], [L0 + 0.7 + i, LIP + 0.02, W], 0.022, "#ececec", PAINT);
    mound(k, MID, 1.82, LONG - 0.06, W * 2 - 0.06, 0.34);
    rear(k, L0 - 0.03, 1.9, 0.85);
    this.sway.add(k.build(mat)); this.sway.position.x = -P;
    this.root.add(new Kit(166).box(P - 0.75, 0.12, 0.14, CAST, { at: [-(P + 0.75) / 2, 0.62, 0] }, IRON).tube(0.1, 0.1, 0.28, CAST, { at: [-P, 0.66, 0] }, IRON).build(mat), this.sway);
  }

  update(dt: number): void {
    const p = this.unit, t = p.by, pose = t?.pose ?? p.pose;
    stand(this.root, pose, 0.4, 6, 1.1);
    this.sway.rotation.y = p.frame && t ? -wrapPi(p.frame.h - pose.h) : 0;
    if (t) for (const w of this.wheels) w.rotation.z -= (t.speed * dt) / 0.8;
    if (t?.cutting === "feed") this.discs.forEach((d, i) => { d.rotation.y += (i ? -1 : 1) * dt * 26; });
    this.skin.update("#c2410c", p.fade);
  }
}
