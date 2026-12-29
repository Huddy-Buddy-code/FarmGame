/** Weed sprayers: a tank on the linkage, and a big one on wheels with booms that fold along its sides. */
import { poseOf } from "./shown";
import * as THREE from "three";
import { stand } from "../land/relief";
import { RIGS } from "../../game/config";
import { wrapPi } from "../../game/driving/dubins";
import type { Tool } from "../../game/machines/tractor";
import { Kit, MachineSkin } from "../kit";
import { BLACK, CAST, IRON, PAINT, RUBBER, SCALE, STEEL } from "./machines";
import { Jack, Ram, drawbarEnd } from "./parts";
import { DARK, PLASTIC, SILVER, arch, radial, slab } from "./shapes";
import { slowSign } from "./sign";
import { GLOSS, ORANGE, POLY, rear } from "./tillage";

const lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep, ease = (t: number): number => t * t * (3 - 2 * t);

/** A length of boom out along z: a truss, and the wet line under it with a nozzle every `gap`. */
function boom(k: Kit, z0: number, z1: number, deep: number, gap: number, tube: number, hex: string): void {
  const s = Math.sign(z1 - z0), long = Math.abs(z1 - z0), mid = (z0 + z1) / 2, n = Math.max(2, Math.round(long / (deep * 1.5)));
  k.box(tube * 2, tube * 2, long, hex, { at: [0, deep, mid] }, PAINT).box(tube * 1.7, tube * 1.7, long, hex, { at: [0, 0, mid] }, PAINT);
  for (let i = 0; i < n; i++) { const a = z0 + (s * long * i) / n, b = a + (s * long) / n, m = (a + b) / 2; k.bar([0, 0, a], [0, deep, m], tube * 0.6, hex, PAINT, 6).bar([0, deep, m], [0, 0, b], tube * 0.6, hex, PAINT, 6); }
  k.tube(tube * 0.6, tube * 0.6, long, BLACK, { at: [-tube * 2.2, -tube * 1.4, mid], rot: [Math.PI / 2, 0, 0] }, RUBBER, 8);
  for (let z = gap / 2; z < long; z += gap) k.box(tube * 1.6, tube * 2.4, tube * 1.6, "#2f6f9f", { at: [-tube * 2.2, -tube * 2.6, z0 + s * z] }, { rough: 0.4 }).tube(tube * 0.9, tube * 0.6, tube * 1.2, "#e0b23a", { at: [-tube * 2.2, -tube * 4.2, z0 + s * z] }, { rough: 0.4 }, 8);
}

/** The starter sprayer: a white tank on the linkage, with booms that stand up for the road. */
export class SprayerModel {
  readonly root = new THREE.Group();
  readonly skin: MachineSkin;
  private readonly lifter = new THREE.Group(); private readonly rack = new THREE.Group();
  private readonly wings: { g: THREE.Group; s: number }[] = [];

  constructor(readonly unit: Tool) {
    this.root.scale.setScalar(SCALE);
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, k = new Kit(131);
    for (const s of [1, -1]) {
      k.bar([-1.05, 0.47, s * 0.4], [-1.14, 1.2, s * 0.07], 0.034, "#ffffff", PAINT).bar([-1.05, 0.47, s * 0.4], [-2.0, 0.42, s * 0.4], 0.042, "#ffffff", PAINT).bar([-2.0, 0.42, s * 0.4], [-2.05, 1.35, s * 0.4], 0.038, "#ffffff", PAINT).bar([-1.14, 1.2, s * 0.07], [-2.03, 1.2, s * 0.4], 0.026, "#ffffff", PAINT).tube(0.028, 0.028, 0.16, "#b4b7b9", { at: [-1.02, 0.47, s * 0.45], rot: [Math.PI / 2, 0, 0] }, STEEL);
      // Steel straps over the tank, and feet to stand on.
      k.add(new THREE.TorusGeometry(0.435, 0.012, 6, 30), SILVER, { at: [-1.52, 0.92, s * 0.36], scale: [1, 0.93, 2.4] }, STEEL).box(0.12, 0.3, 0.06, CAST, { at: [-1.95, 0.28, s * 0.4] }, IRON).box(0.12, 0.3, 0.06, CAST, { at: [-1.2, 0.28, s * 0.4] }, IRON);
      k.bar([-0.5, 1.0, s * 0.05], [-1.0, 1.1, s * 0.08], 0.014, BLACK, RUBBER);
    }
    k.bar([-0.45, 1.06, 0], [-1.14, 1.2, 0], 0.03, "#77797a", STEEL).bar([-2.05, 1.35, -0.42], [-2.05, 1.35, 0.42], 0.036, "#ffffff", PAINT).bar([-2.03, 0.44, -0.42], [-2.03, 0.44, 0.42], 0.036, "#ffffff", PAINT);
    // The tank, rounded at the ends, a sight tube, the lid, and a rinse tank on top.
    k.add(new THREE.CapsuleGeometry(0.42, 0.62, 10, 30).rotateX(Math.PI / 2), "#e6e7df", { at: [-1.52, 0.92, 0], scale: [1, 0.92, 1] }, POLY).tube(0.17, 0.17, 0.06, DARK, { at: [-1.52, 1.33, 0.12] }, PLASTIC, 24).tube(0.13, 0.15, 0.04, "#2f6f9f", { at: [-1.52, 1.375, 0.12] }, { rough: 0.4 }, 24).round(0.24, 0.2, 0.34, 0.05, "#2b6d86", { at: [-1.4, 1.36, -0.3] }, POLY).tube(0.012, 0.012, 0.62, "#8fb7a0", { at: [-1.1, 0.92, 0.28] }, { rough: 0.15 });
    k.add(slab((q) => { q.moveTo(-0.22, -0.05); q.lineTo(0.22, -0.05); q.lineTo(0.22, 0.05); q.lineTo(-0.22, 0.05); }, 0.012, 0.003).rotateY(Math.PI / 2), "#3e7a45", { at: [-1.95, 0.98, 0] }, GLOSS);
    // Pump, filter, and the valve block with its hoses.
    k.round(0.2, 0.2, 0.2, 0.04, "#b3261a", { at: [-1.0, 0.68, 0] }, { rough: 0.35 }).tube(0.05, 0.05, 0.22, DARK, { at: [-1.98, 0.68, 0.22] }, PLASTIC).round(0.1, 0.12, 0.4, 0.02, DARK, { at: [-2.1, 0.76, -0.1] }, PLASTIC); for (let i = 0; i < 4; i++) k.box(0.04, 0.05, 0.05, "#e0b23a", { at: [-2.12, 0.85, -0.25 + i * 0.1] }, GLOSS).bar([-2.12, 0.72, -0.25 + i * 0.1], [-2.18, 0.5, (i - 1.5) * 0.5], 0.013, BLACK, RUBBER, 6);
    k.bar([-1.0, 0.6, 0], [-1.5, 0.5, 0], 0.03, BLACK, RUBBER);
    // A guarded shaft forward to the tractor, the pressure gauge, marks beside the sight tube and feet under the legs.
    k.tube(0.05, 0.05, 0.3, "#e0b23a", { at: [-0.74, 0.68, 0], rot: [0, 0, Math.PI / 2] }, PLASTIC).bar([-0.6, 0.68, 0], [-0.45, 0.69, 0], 0.022, CAST, IRON);
    k.tube(0.055, 0.055, 0.025, "#f4f4f0", { at: [-2.14, 0.93, 0.14], rot: [0, 0, Math.PI / 2] }, { rough: 0.2 }).add(new THREE.TorusGeometry(0.058, 0.01, 6, 18), DARK, { at: [-2.155, 0.93, 0.14], rot: [0, Math.PI / 2, 0] }, IRON).bar([-2.1, 0.82, 0.08], [-2.13, 0.91, 0.14], 0.008, DARK, IRON);
    for (let i = 0; i < 6; i++) k.box(0.02, 0.012, i % 2 ? 0.05 : 0.09, DARK, { at: [-1.085, 0.66 + i * 0.105, 0.28 - (i % 2 ? 0.035 : 0.055)] }, PLASTIC);
    for (const s of [1, -1]) { for (const x of [-1.95, -1.2]) k.box(0.2, 0.035, 0.14, CAST, { at: [x, 0.14, s * 0.4] }, IRON); k.bar([-2.12, 0.74, s * 0.12], [-2.2, 0.5, s * 0.55], 0.014, BLACK, RUBBER, 6).bar([-2.2, 0.5, s * 0.55], [-2.29, 0.5, s * 0.96], 0.014, BLACK, RUBBER, 6); }
    slowSign(k, -2.09, 1.47, 0, 0.14);
    this.lifter.add(k.build(mat));
    const c = new Kit(132); boom(c, -0.98, 0.98, 0.24, 0.385, 0.02, "#ffffff"); this.rack.add(c.build(mat)); this.rack.position.set(-2.23, 0.52, 0);
    for (const s of [1, -1]) {
      const g = new THREE.Group(), w = new Kit(133); boom(w, 0, s * 1.48, 0.24, 0.385, 0.018, "#ffffff"); w.tube(0.035, 0.035, 0.32, CAST, { at: [0, 0.12, 0] }, IRON).bar([0, 0.3, 0], [0, 0.24, s * 0.9], 0.01, SILVER, STEEL).box(0.03, 0.09, 0.05, "#b3261a", { at: [-0.03, 0.12, s * 1.47] }, { rough: 0.2 });
      g.position.z = s * 0.98; g.add(w.build(mat)); this.rack.add(g); this.wings.push({ g, s });
    }
    this.lifter.add(this.rack); this.root.add(this.lifter);
  }

  update(): void {
    const p = this.unit;
    stand(this.root, poseOf(p.by) ?? p.pose, 0.4, 2.8, 1.2);
    this.lifter.position.y = p.by ? lerp(0.16, 0.38, ease(p.lift)) : -0.1;
    for (const { g, s } of this.wings) g.rotation.x = -s * 1.5 * (1 - smooth(p.open, 0, 1));
    this.skin.update("#c08a1f", p.fade);
  }
}

/** The 42-foot sprayer: a thousand-gallon tank on tall, narrow wheels that run between the rows. */
export class BigSprayerModel {
  readonly root = new THREE.Group();
  readonly skin: MachineSkin;
  private readonly sway = new THREE.Group(); private readonly rack = new THREE.Group();
  private readonly arms: { inner: THREE.Group; outer: THREE.Group; s: number; ram: Ram }[] = [];
  private readonly wheels: THREE.Object3D[] = [];
  private readonly jack: Jack;

  constructor(readonly unit: Tool) {
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, P = RIGS.bigsprayer.pin!, k = new Kit(141), R = 0.92, AX = -1.75, HINGE = 1.15;
    // Frame, tongue and axle.
    for (const s of [1, -1]) k.box(2.7, 0.2, 0.12, "#ffffff", { at: [-1.75, 0.98, s * 0.48] }, PAINT).bar([-0.5, 0.98, s * 0.48], [-0.05, 0.72, s * 0.05], 0.075, "#ffffff", PAINT).bar([AX, R, s * 0.85], [AX, 1.0, s * 0.48], 0.09, CAST, IRON).bar([-0.2, 0.84, s * 0.08], [-1.0, 1.1, s * 0.2], 0.02, BLACK, RUBBER);
    k.tube(0.09, 0.09, 1.9, CAST, { at: [AX, R, 0], rot: [Math.PI / 2, 0, 0] }, IRON).box(0.14, 0.2, 1.1, "#ffffff", { at: [-3.0, 0.98, 0] }, PAINT);
    // The tank: long, white, flattened, on a cradle, with bands and a lid you could climb in through.
    k.add(new THREE.CapsuleGeometry(0.78, 0.84, 14, 40).rotateZ(Math.PI / 2), "#e9eae3", { at: [-1.58, 1.78, 0], scale: [1, 0.9, 0.98] }, POLY);
    for (const x of [-1.95, -1.21]) k.add(new THREE.TorusGeometry(0.79, 0.022, 8, 44).rotateY(Math.PI / 2), DARK, { at: [x, 1.78, 0], scale: [1, 0.9, 0.98] }, IRON).add(slab((q) => { q.moveTo(-0.1, 0); q.lineTo(0.1, 0); q.lineTo(0.1, 0.4); q.lineTo(-0.1, 0.4); }, 1.1, 0.02), "#ffffff", { at: [x, 1.0, 0] }, PAINT);
    k.tube(0.27, 0.27, 0.08, DARK, { at: [-1.58, 2.5, 0] }, PLASTIC, 26).tube(0.22, 0.25, 0.05, ORANGE, { at: [-1.58, 2.56, 0] }, GLOSS, 26).round(0.5, 0.42, 1.25, 0.12, "#2b6d86", { at: [-0.62, 1.42, 0] }, POLY);
    for (const s of [1, -1]) k.add(slab((q) => { q.moveTo(-2.0, 1.56); q.lineTo(-1.16, 1.72); q.lineTo(-1.16, 1.88); q.lineTo(-2.0, 1.72); }, 0.02, 0.004), ORANGE, { at: [0, 0, s * 0.775] }, GLOSS).add(new THREE.BoxGeometry(0.02, 0.9, 0.05), "#bfc7b6", { at: [-1.05, 1.8, s * 0.77] }, { rough: 0.3 });
    // Walkway, steps and rail on the left, the mixing hopper, pump and filters.
    k.box(1.2, 0.04, 0.4, "#4a4f52", { at: [-1.0, 1.16, -0.9] }, IRON).bar([-0.45, 1.16, -1.04], [-0.45, 1.98, -1.04], 0.02, DARK, IRON).bar([-1.55, 1.16, -1.04], [-1.55, 1.98, -1.04], 0.02, DARK, IRON).bar([-1.55, 1.98, -1.04], [-0.45, 1.98, -1.04], 0.02, DARK, IRON); for (let i = 0; i < 3; i++) k.box(0.36, 0.03, 0.18, "#4a4f52", { at: [-0.42, 0.42 + i * 0.26, -1.05] }, IRON); for (const x of [-0.58, -0.26]) k.bar([x, 0.4, -1.12], [x, 1.16, -1.0], 0.016, DARK, IRON);
    k.tube(0.2, 0.08, 0.3, "#e0b23a", { at: [-0.65, 0.92, 0.75] }, POLY, 22).round(0.3, 0.26, 0.3, 0.05, "#b3261a", { at: [-0.35, 0.92, 0.2] }, { rough: 0.35 }); for (let i = 0; i < 3; i++) k.tube(0.05, 0.05, 0.3, DARK, { at: [-2.9, 1.22, -0.25 + i * 0.16] }, PLASTIC);
    k.box(0.1, 1.5, 0.1, "#ffffff", { at: [-2.86, 1.62, 0.46] }, PAINT).box(0.1, 1.5, 0.1, "#ffffff", { at: [-2.86, 1.62, -0.46] }, PAINT).box(0.1, 0.1, 1.0, "#ffffff", { at: [-2.86, 2.34, 0] }, PAINT);
    rear(k, -2.92, 2.12, 0.32);
    // Cradles up front that the folded booms rest in, high enough to clear the tires.
    for (const s of [1, -1]) k.bar([-0.6, 0.98, s * 0.48], [-0.6, 1.9, s * 1.14], 0.035, DARK, IRON).box(0.16, 0.05, 0.4, DARK, { at: [-0.6, 1.9, s * 1.16] }, RUBBER);
    this.sway.add(k.build(mat));
    for (const s of [1, -1] as const) {
      const w = radial(mat, s, R, 0.34, ORANGE, 24, 0.8); w.position.set(AX, R, s * 0.98); this.wheels.push(w); this.sway.add(w);
      // A curved fender on two stays, with a mud flap.
      const g = new Kit(142).add(arch(R + 0.09, 0.42, 0.45, 2.65), DARK, { at: [AX, R, s * 0.98] }, PLASTIC).box(0.025, 0.4, 0.4, "#1d1e1f", { at: [AX - 0.9, 1.2, s * 0.98] }, RUBBER);
      for (const dx of [-0.55, 0.55]) g.bar([AX + dx, 1.05, s * 0.5], [AX + dx, R + Math.sqrt((R + 0.09) ** 2 - dx * dx), s * 0.8], 0.018, DARK, IRON);
      this.sway.add(g.build(mat));
    }
    // Booms: a center section on the mast, and two sections a side.
    const c = new Kit(143); boom(c, -HINGE, HINGE, 0.42, 0.5, 0.03, "#ffffff"); c.box(0.08, 0.5, 0.95, DARK, { at: [0.08, 0.24, 0] }, IRON); for (const s of [1, -1]) c.bar([0.08, 0.05, s * 0.3], [0.3, 0.6, s * 0.46], 0.03, SILVER, STEEL).bar([0.08, 0.27, s * 0.45], [0.27, 0.27, s * 0.68], 0.028, DARK, IRON);
    this.rack.add(c.build(mat)); this.rack.position.x = -P - 0.1;
    const LONG = (16 * 0.8) / 2 - HINGE, half = LONG / 2;
    for (const s of [1, -1]) {
      const inner = new THREE.Group(), outer = new THREE.Group(), a = new Kit(144), b = new Kit(145);
      boom(a, 0, s * half, 0.42, 0.5, 0.027, "#ffffff"); a.tube(0.05, 0.05, 0.55, CAST, { at: [0, 0.21, 0] }, IRON).box(0.09, 0.1, 0.09, CAST, { at: [0.05, 0.27, s * 0.45] }, IRON);
      boom(b, 0, s * half, 0.3, 0.5, 0.022, "#ffffff"); b.tube(0.04, 0.04, 0.4, CAST, { at: [0, 0.15, 0] }, IRON).box(0.03, 0.2, 0.08, "#b3261a", { at: [-0.03, 0.15, s * half] }, { rough: 0.2 }).box(0.04, 0.32, 0.04, ORANGE, { at: [0, 0.15, s * (half + 0.02)] }, GLOSS);
      // The ram that swings the whole side forward.
      const ram = new Ram(mat, [0.27, 0.27, s * 0.68], [0.05, 0.27, s * 0.45], 0.42, 0.045);
      inner.position.z = s * HINGE; outer.position.set(0, 0.02, s * half); outer.add(b.build(mat)); inner.add(a.build(mat), outer); this.rack.add(inner, ram.group); this.arms.push({ inner, outer, s, ram });
    }
    this.sway.add(this.rack); this.sway.position.x = -P;
    const drawbar = new Kit(146).box(P - 0.75, 0.12, 0.14, CAST, { at: [-(P + 0.75) / 2, 0.61, 0] }, IRON).tube(0.1, 0.1, 0.28, CAST, { at: [-P, 0.66, 0] }, IRON);
    for (const s of [1, -1]) drawbar.bar([-P + 0.1, 0.74, s * 0.05], [-1.2, 0.71, s * 0.05], 0.017, BLACK, RUBBER).bar([-1.2, 0.71, s * 0.05], [-0.72, 0.82, s * 0.09], 0.017, BLACK, RUBBER);
    drawbar.tube(0.055, 0.055, P - 1.3, "#e0b23a", { at: [-(P + 0.75) / 2, 0.49, 0], rot: [0, 0, Math.PI / 2] }, PLASTIC).bar([-P + 0.2, 0.49, 0], [-0.7, 0.49, 0], 0.022, CAST, IRON);
    drawbarEnd(drawbar, 0.6);
    this.jack = new Jack(mat, -1.45, 0.58, 0.16, !!unit.by);
    this.root.add(drawbar.build(mat), this.jack.group, this.sway);
  }

  update(dt: number): void {
    const p = this.unit, t = p.by, pose = poseOf(t) ?? p.pose, e = p.open;
    stand(this.root, pose, 0.4, 6, 1.1);
    this.sway.rotation.y = p.frame && t ? -wrapPi(p.frame.h - pose.h) : 0;
    this.rack.position.y = lerp(2.06, lerp(0.92, 1.3, ease(p.lift)), smooth(e, 0.4, 1));
    // The ends fold back on themselves, then both swing forward along the tank.
    for (const { inner, outer, s, ram } of this.arms) { inner.rotation.y = s * (Math.PI / 2) * (1 - smooth(e, 0, 0.62)); outer.rotation.y = s * (Math.PI - 0.12) * (1 - smooth(e, 0.45, 1)); ram.aim(inner); }
    this.jack.update(dt, !!t);
    if (t) for (const w of this.wheels) w.rotation.z -= (t.speed * dt) / 0.92;
    this.skin.update("#c2410c", p.fade);
  }
}
