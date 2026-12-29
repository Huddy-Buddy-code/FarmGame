/** Tools for working ground and sowing wheat: the disc, the old box drill, and the big air drill. */
import * as THREE from "three";
import { Churn } from "./churn";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { stand } from "../land/relief";
import { RIGS } from "../../game/config";
import { wrapPi } from "../../game/driving/dubins";
import type { Tool } from "../../game/machines/tractor";
import { Kit, MachineSkin } from "../kit";
import type { Finish } from "../kit";
import { BLACK, CAST, IRON, PAINT, RUBBER, SCALE, STEEL } from "./machines";
import { DARK, PLASTIC, radial, slab } from "./shapes";
import { slowSign } from "./sign";
import { Jack, Ram, blade, drawbarEnd, ribbed } from "./parts";

const lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep, ease = (t: number): number => t * t * (3 - 2 * t);
export const ORANGE = "#e2580f", GLOSS: Finish = { rough: 0.25 }, POLY: Finish = { rough: 0.38 };
const REFLECT: Finish = { rough: 0.2 };

/** The slow-vehicle sign, tail reflectors and warning stripes for the back of anything wide. */
export function rear(k: Kit, x: number, y: number, z: number): void {
  slowSign(k, x, y);
  for (const s of [1, -1]) k.box(0.03, 0.1, 0.2, "#b3261a", { at: [x, y - 0.05, s * z] }, REFLECT).box(0.03, 0.07, 0.12, "#e58a1c", { at: [x, y - 0.05, s * (z + 0.18)] }, REFLECT);
}

// ---- Disc ----------------------------------------------------------------------

/** One stretch of disc, `long` meters out from its hinge: two ranks of blades, angled against each other, and a leveling harrow behind. */
function discPart(mat: THREE.Material, z0: number, z1: number, yaw: (z: number) => number): { group: THREE.Group; gangs: THREE.Mesh[] } {
  const group = new THREE.Group(), gangs: THREE.Mesh[] = [], still: THREE.BufferGeometry[] = [], k = new Kit(101), mid = (z0 + z1) / 2, long = z1 - z0;
  for (const [x, notched] of [[1.15, true], [-0.95, false]] as const) {
    k.box(0.15, 0.15, long, "#ffffff", { at: [x, 0.52, mid] }, PAINT);
    const n = Math.max(1, Math.round(long / 1.6)), each = long / n;
    for (let i = 0; i < n; i++) {
      const c = z0 + (i + 0.5) * each, turn = yaw(c) * (notched ? 1 : -1), b = new Kit(102), a = new Kit(103), blades = Math.round(each / 0.23);
      // The front rank throws the ground out and the back one brings it in, so they're dished opposite ways.
      const dish = 0.055 * (c > 0 ? 1 : -1) * (notched ? -1 : 1);
      for (let j = 0; j < blades; j++) { const z = (j - (blades - 1) / 2) * 0.23; b.add(blade(0.31, notched ? 10 : 0, dish), "#a7aaac", { at: [0, 0, z] }, STEEL, 0.06).tube(0.055, 0.055, 0.21, CAST, { at: [0, 0, z], rot: [Math.PI / 2, 0, 0] }, IRON, 8); }
      // A big washer and nut at each end of the gang.
      for (const s of [1, -1]) b.tube(0.085, 0.085, 0.03, CAST, { at: [0, 0, s * ((blades - 1) / 2 * 0.23 + 0.1)], rot: [Math.PI / 2, 0, 0] }, IRON, 10);
      // The gang beam over them, hung on spring hangers, with a scraper to each blade.
      a.box(0.13, 0.13, each * 0.97, "#ffffff", { at: [0, 0.4, 0] }, PAINT);
      for (const s of [1, -1]) a.bar([0, 0.36, s * each * 0.3], [-0.16, 0.18, s * each * 0.3], 0.035, "#2b2e30", IRON).bar([-0.16, 0.18, s * each * 0.3], [0, 0.0, s * each * 0.3], 0.035, "#2b2e30", IRON).tube(0.09, 0.09, 0.1, CAST, { at: [0, 0, s * each * 0.3], rot: [Math.PI / 2, 0, 0] }, IRON);
      a.box(0.04, 0.04, each * 0.95, CAST, { at: [-0.3, 0.3, 0] }, IRON); for (let j = 0; j < blades; j++) a.box(0.2, 0.02, 0.035, "#77797a", { at: [-0.22, 0.24, (j - (blades - 1) / 2) * 0.23 + 0.03], rot: [0, 0, 0.7] }, STEEL);
      const spin = b.build(mat);
      spin.position.set(x, 0, c); spin.rotation.y = turn; gangs.push(spin); group.add(spin);
      // What holds the gang stays put, so it's welded in with the rest of the frame.
      still.push(a.build(mat).geometry.applyMatrix4(new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, c)));
    }
  }
  for (let z = z0 + 0.25; z < z1; z += (long - 0.5) / Math.max(1, Math.round((long - 0.5) / 1.1)) - 1e-6) k.box(2.5, 0.12, 0.1, "#ffffff", { at: [0, 0.62, z] }, PAINT).bar([-1.2, 0.6, z], [-1.75, 0.34, z], 0.03, CAST, IRON);
  // Leveling harrow: two bars of coil tines, and a rolling basket.
  for (const x of [-1.55, -1.8]) { k.box(0.05, 0.05, long, CAST, { at: [x, 0.32, mid] }, IRON); for (let z = z0 + 0.1; z < z1; z += 0.2) k.bar([x, 0.32, z + (x < -1.7 ? 0.1 : 0)], [x - 0.16, -0.26, z + (x < -1.7 ? 0.1 : 0)], 0.009, "#55585a", STEEL, 5); }
  // A rolling basket behind breaks the last clods and firms the ground.
  const roll = new Kit(109), wide = long - 0.14;
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; roll.box(0.034, 0.012, wide, "#6d7072", { at: [Math.cos(a) * 0.19, Math.sin(a) * 0.19, 0], rot: [0, 0, a + Math.PI / 2] }, STEEL); }
  for (let i = 0, n = Math.max(1, Math.round(wide / 0.75)); i <= n; i++) roll.add(new THREE.TorusGeometry(0.19, 0.013, 5, 18), CAST, { at: [0, 0, (i / n - 0.5) * wide] }, IRON);
  roll.tube(0.032, 0.032, long - 0.06, CAST, { rot: [Math.PI / 2, 0, 0] }, IRON, 8);
  const basket = roll.build(mat); basket.position.set(-2.16, 0.16, mid); gangs.push(basket); group.add(basket);
  for (const z of [z0 + 0.05, z1 - 0.05]) k.bar([-1.8, 0.32, z], [-2.16, 0.16, z], 0.028, CAST, IRON);
  const frame = k.build(mat);
  frame.geometry = mergeGeometries([frame.geometry, ...still])!;
  group.add(frame);
  return { group, gangs };
}

/** Where the disc's tongue pins to the drawbar. */
const HITCH = [-0.62, 0.6] as const;

export class DiscModel {
  readonly root = new THREE.Group();
  readonly skin: MachineSkin;
  private readonly sway = new THREE.Group(); private readonly lifter = new THREE.Group(); private readonly truck = new THREE.Group(); private readonly tongue = new THREE.Group(); private readonly jack: Jack;
  private readonly wings: { g: THREE.Group; s: number; ram: Ram }[] = [];
  private readonly spin: THREE.Object3D[] = []; private readonly wheels: THREE.Object3D[] = [];
  private readonly churn: Churn[] = [];

  constructor(readonly unit: Tool) {
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, yaw = (z: number): number => (z > 0 ? -0.3 : 0.3), HALF = 1.6, mid = discPart(mat, -HALF, HALF, yaw);
    this.spin.push(...mid.gangs); this.lifter.add(mid.group);
    // The front rank throws out from the middle, the back one brings it in.
    this.churn.push(new Churn(mid.group, -HALF, HALF, Math.sign, 41));
    for (const s of [1, -1]) {
      const g = new THREE.Group(), p = discPart(mat, s > 0 ? 0 : -HALF, s > 0 ? HALF : 0, () => yaw(s));
      p.group.add(new Kit(104).tube(0.09, 0.09, 2.3, CAST, { at: [0, 0.62, 0], rot: [0, 0, Math.PI / 2] }, IRON).box(0.14, 0.14, 0.08, CAST, { at: [0.45, 0.82, s * 0.4] }, IRON).box(0.6, 0.18, 0.03, ORANGE, { at: [0, 0.66, s * 1.36] }, GLOSS).box(0.03, 0.1, 0.2, "#b3261a", { at: [-1.02, 0.66, s * 1.3] }, REFLECT).build(mat));
      // The fold ram: its barrel pivots on the center mast and its rod pulls on a lug out on the wing.
      const ram = new Ram(mat, [0.45, 1.2, s * 0.15], [0.45, 0.82, s * 0.4], 0.95);
      g.position.set(0, 0, s * HALF); g.add(p.group); this.churn.push(new Churn(p.group, s > 0 ? 0 : -HALF, s > 0 ? HALF : 0, () => s, 43 + s)); this.wings.push({ g, s, ram }); this.lifter.add(g, ram.group); this.spin.push(...p.gangs);
    }
    // The frame between, its hitch, and a turnbuckle that keeps it level.
    const k = new Kit(105);
    for (const s of [1, -1]) k.box(2.9, 0.2, 0.15, "#ffffff", { at: [0.15, 0.66, s * 0.62] }, PAINT).bar([1.5, 0.68, s * 0.62], [PIN - 0.15, 0.68, s * 0.06], 0.085, "#ffffff", PAINT).bar([1.1, 0.8, s * 0.12], [PIN - 0.3, 0.78, s * 0.08], 0.018, BLACK, RUBBER).box(0.11, 0.52, 0.09, "#ffffff", { at: [0.45, 0.98, s * 0.15] }, PAINT);
    k.box(0.16, 0.16, 1.4, "#ffffff", { at: [1.5, 0.68, 0] }, PAINT).bar([0.55, 0.98, 0], [1.95, 0.8, 0], 0.045, "#2b2e30", IRON).box(0.32, 0.36, 0.05, DARK, { at: [1.2, 0.98, 0] }, IRON);
    k.tube(0.045, 0.045, 0.46, CAST, { at: [0.45, 1.2, 0], rot: [Math.PI / 2, 0, 0] }, IRON);
    rear(k, -1.1, 0.86, 1.1);
    this.lifter.add(k.build(mat)); this.lifter.position.x = -PIN;
    // Four road wheels on a rockshaft, which go down as the disc comes up.
    this.truck.position.x = -PIN + 0.1;
    // One axle, so all four turn as one.
    const tires = new Kit(106);
    for (const z of [-1.15, -0.5, 0.5, 1.15]) ribbed(tires, z < 0 ? -1 : 1, 0.42, 0.27, ORANGE, [0, 0, z], 24);
    const wheels = tires.build(mat); wheels.position.set(-0.1, 0.42, 0); this.wheels.push(wheels); this.truck.add(wheels);
    this.truck.add(new Kit(107).tube(0.07, 0.07, 2.6, CAST, { at: [-0.1, 0.42, 0], rot: [Math.PI / 2, 0, 0] }, IRON).bar([-0.1, 0.42, 0.82], [0.5, 0.72, 0.82], 0.06, "#ffffff", PAINT).bar([-0.1, 0.42, -0.82], [0.5, 0.72, -0.82], 0.06, "#ffffff", PAINT).build(mat));
    this.sway.position.x = -PIN; this.sway.add(this.lifter, this.truck);
    // The tongue out to the tractor: a clevis and pin, safety chain and hoses, and a jack that swings up once it's hitched.
    // It reaches the frame's nose, and hinges at the hitch pin so it stays joined as the frame rides up and down.
    const nose = PIN + 0.15, t = new Kit(108).box(nose - 0.75, 0.15, 0.17, CAST, { at: [-(nose + 0.75) / 2, 0.58, 0] }, IRON).box(PIN - 1.1, 0.02, 0.13, DARK, { at: [-(PIN + 1.1) / 2, 0.665, 0] }, IRON).tube(0.11, 0.11, 0.3, CAST, { at: [-nose, 0.62, 0] }, IRON);
    for (const s of [1, -1]) t.bar([-PIN + 0.2, 0.7, s * 0.05], [-1.2, 0.69, s * 0.05], 0.017, BLACK, RUBBER).bar([-1.2, 0.69, s * 0.05], [-0.7, 0.8, s * 0.09], 0.017, BLACK, RUBBER);
    drawbarEnd(t);
    const beam = t.build(mat); beam.position.set(-HITCH[0], -HITCH[1], 0); this.tongue.position.set(HITCH[0], HITCH[1], 0); this.tongue.add(beam);
    this.jack = new Jack(mat, -1.45, 0.56, 0.16, !!unit.by);
    this.root.add(this.tongue, this.jack.group, this.sway);
  }

  update(dt: number, real: number): void {
    const p = this.unit, t = p.by, pose = t?.stance ?? p.pose;
    stand(this.root, pose, 0.4, 6.5, 1.4);
    this.sway.rotation.y = p.frame && t ? -wrapPi(p.frame.h - pose.h) : 0;
    this.lifter.position.y = t ? lerp(0.2, 0.6, ease(Math.max(p.lift, 1 - p.open))) : 0.34;
    // The tongue's far end climbs to the frame, carrying the jack with it; the leg stretches to keep its foot down.
    const tilt = Math.atan2(this.lifter.position.y + 0.04, PIN + 0.15 + HITCH[0]);
    this.tongue.rotation.z = -tilt;
    this.jack.update(dt, !!t, (HITCH[0] + 1.45) * Math.tan(tilt), tilt);
    for (const { g, s, ram } of this.wings) { g.rotation.x = -s * (Math.PI / 2) * (1 - smooth(p.open, 0, 1)); ram.aim(g); }
    if (t) {
      for (const w of this.wheels) w.rotation.z -= (t.speed * dt) / 0.42;
      if (p.lift < 0.4) for (const d of this.spin) d.rotation.z -= (t.speed * dt) / 0.31;
    }
    for (const c of this.churn) c.update(t?.cutting === "disc", -this.lifter.position.y, t?.speed ?? 0, dt, real);
    this.skin.update("#c2410c", p.fade);
  }
}
const PIN = RIGS.disc.pin!;

// ---- Drills --------------------------------------------------------------------

/** One opener: an arm, a disc that cuts the slot, the tube that drops the seed, and a little wheel that presses it shut. */
function opener(k: Kit, x: number, z: number, y: number, hose: [number, number, number]): void {
  k.bar([x, y, z], [x - 0.42, 0.2, z], 0.022, CAST, IRON, 6).tube(0.19, 0.19, 0.012, "#a7aaac", { at: [x - 0.4, 0.17, z + 0.02], rot: [Math.PI / 2, 0.09, 0] }, STEEL, 18).tube(0.04, 0.04, 0.04, CAST, { at: [x - 0.4, 0.17, z + 0.03], rot: [Math.PI / 2, 0, 0] }, IRON, 8);
  k.bar(hose, [x - 0.36, 0.3, z], 0.019, "#26282a", RUBBER, 6).bar([x - 0.42, 0.24, z], [x - 0.72, 0.13, z], 0.016, CAST, IRON, 6).tube(0.13, 0.13, 0.04, "#262627", { at: [x - 0.74, 0.12, z], rot: [Math.PI / 2, 0, 0] }, RUBBER, 16).tube(0.07, 0.07, 0.045, "#c9c4b4", { at: [x - 0.74, 0.12, z], rot: [Math.PI / 2, 0, 0] }, STEEL, 12);
}

/** The old box drill: one long seed box between two tall wheels, carried on the linkage. */
export class DrillModel {
  readonly root = new THREE.Group();
  readonly skin: MachineSkin;
  private readonly lifter = new THREE.Group();
  private readonly wheels: THREE.Object3D[] = [];

  constructor(readonly unit: Tool) {
    this.root.scale.setScalar(SCALE);
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, k = new Kit(111), W = 1.17;
    // Frame and tower.
    k.round(0.12, 0.12, W * 2, 0.02, "#ffffff", { at: [-1.5, 0.56, 0] }, PAINT).round(0.1, 0.1, W * 2, 0.02, "#ffffff", { at: [-2.0, 0.6, 0] }, PAINT);
    for (const s of [1, -1]) {
      k.bar([-1.5, 0.56, s * 0.38], [-1.06, 0.48, s * 0.38], 0.05, "#ffffff", PAINT).bar([-1.06, 0.48, s * 0.38], [-1.12, 1.18, s * 0.05], 0.034, "#ffffff", PAINT).bar([-1.12, 1.18, s * 0.05], [-1.62, 0.95, s * 0.3], 0.03, "#ffffff", PAINT).tube(0.028, 0.028, 0.16, "#b4b7b9", { at: [-1.02, 0.47, s * 0.42], rot: [Math.PI / 2, 0, 0] }, STEEL);
      k.box(0.7, 0.08, 0.07, "#ffffff", { at: [-1.75, 0.58, s * (W - 0.05)] }, PAINT);
      // End plates, and a chain case that drives the feed shaft off the wheel.
      k.add(slab((q) => { q.moveTo(-1.44, 0.8); q.lineTo(-1.42, 1.32); q.lineTo(-1.98, 1.32); q.lineTo(-1.94, 1.1); q.lineTo(-1.78, 0.78); }, 0.03, 0.005), "#ffffff", { at: [0, 0, s * (W + 0.01)] }, PAINT).round(0.16, 0.56, 0.05, 0.02, "#2b2e30", { at: [-1.66, 0.62, s * (W + 0.02)], rot: [0, 0, 0.12] }, IRON);
      k.box(0.02, 0.09, 0.14, "#b3261a", { at: [-2.07, 0.62, s * (W - 0.1)] }, REFLECT).bar([-1.72, 0.52, s * W], [-1.72, 0.36, s * (W + 0.14)], 0.035, CAST, IRON);
    }
    const tires = new Kit(112);
    for (const s of [1, -1] as const) ribbed(tires, s, 0.36, 0.13, "#d9b13b", [0, 0, s * (W + 0.14)], 28);
    const wheels = tires.build(mat); wheels.position.set(-1.72, 0.36, 0); this.wheels.push(wheels);
    // The lever that sets the seed rate, on the chain case, and the sign on the back.
    k.bar([-1.66, 0.82, -(W + 0.06)], [-1.56, 1.2, -(W + 0.1)], 0.014, CAST, IRON).tube(0.03, 0.03, 0.08, "#b3261a", { at: [-1.555, 1.22, -(W + 0.1)] }, { rough: 0.4 });
    k.bar([-2.2, 0.62, -0.55], [-2.22, 0.84, -0.55], 0.016, CAST, IRON); slowSign(k, -2.22, 0.86, -0.55, 0.16);
    k.bar([-0.45, 1.06, 0], [-1.12, 1.18, 0], 0.03, "#77797a", STEEL);
    // The box: sloped to the back, with a hinged lid, and a small one for grass seed on the front of it.
    k.add(slab((q) => { q.moveTo(-1.6, 0.8); q.lineTo(-1.78, 0.8); q.lineTo(-1.98, 1.08); q.lineTo(-1.98, 1.3); q.lineTo(-1.44, 1.3); q.lineTo(-1.44, 1.0); }, W * 2, 0.015), "#ffffff", {}, PAINT);
    k.add(slab((q) => { q.moveTo(-1.4, 1.31); q.lineTo(-2.02, 1.31); q.lineTo(-1.98, 1.37); q.lineTo(-1.46, 1.39); }, W * 2 + 0.03, 0.01), "#e9e6dc", {}, { rough: 0.45 }); for (const z of [-0.75, 0, 0.75]) k.box(0.05, 0.05, 0.12, CAST, { at: [-1.44, 1.35, z] }, IRON);
    for (const s of [1, -1]) k.bar([-2.0, 1.35, s * 0.42], [-2.06, 1.4, s * 0.42], 0.011, CAST, IRON).bar([-2.0, 1.35, s * 0.62], [-2.06, 1.4, s * 0.62], 0.011, CAST, IRON).bar([-2.06, 1.4, s * 0.42], [-2.06, 1.4, s * 0.62], 0.013, CAST, IRON);
    k.box(0.02, 0.05, W * 1.9, "#d9b13b", { at: [-1.992, 1.2, 0] }, { rough: 0.45 }).tube(0.018, 0.018, W * 2, "#b4b7b9", { at: [-1.68, 0.76, 0], rot: [Math.PI / 2, 0, 0] }, STEEL);
    k.box(0.24, 0.03, W * 1.96, "#5b4a35", { at: [-2.16, 0.6, 0] }, { rough: 0.9 }).bar([-2.0, 0.6, 0.9], [-2.26, 0.6, 0.9], 0.02, CAST, IRON).bar([-2.0, 0.6, -0.9], [-2.26, 0.6, -0.9], 0.02, CAST, IRON); // the plank you stood on to fill it
    for (let i = 0; i < 16; i++) { const z = (i - 7.5) * 0.148; k.box(0.08, 0.07, 0.06, CAST, { at: [-1.69, 0.78, z] }, IRON); opener(k, -1.62 - (i % 2) * 0.14, z, 0.52, [-1.7, 0.74, z]); }
    this.lifter.add(k.build(mat), ...this.wheels);
    this.root.add(this.lifter);
  }

  update(dt: number): void {
    const p = this.unit;
    stand(this.root, p.by?.stance ?? p.pose, 0.4, 3.4, 1.2);
    this.lifter.position.y = p.by ? lerp(-0.03, 0.34, ease(p.lift)) : 0;
    if (p.by && p.lift < 0.4) for (const w of this.wheels) w.rotation.z -= (p.by.speed * dt) / (0.36 * SCALE);
    this.skin.update("#3a6a7c", p.fade);
  }
}

/** Toolbar from `z0` to `z1` with an opener every eight inches, in two ranks. */
function airPart(mat: THREE.Material, z0: number, z1: number): THREE.Group {
  const k = new Kit(121), g = new THREE.Group(), mid = (z0 + z1) / 2, long = z1 - z0;
  for (const x of [0.62, 0]) k.box(0.15, 0.15, long, "#ffffff", { at: [x, 0.72, mid] }, PAINT);
  for (let z = z0 + 0.4; z < z1; z += 0.8) k.box(0.62, 0.1, 0.08, "#ffffff", { at: [0.31, 0.72, z] }, PAINT);
  // A tower for every eight openers, with its hoses fanning out.
  for (let z = z0 + 0.8; z < z1; z += 1.6) k.tube(0.05, 0.05, 0.55, "#2b2e30", { at: [0.3, 1.02, z] }, PLASTIC).tube(0.16, 0.12, 0.1, DARK, { at: [0.3, 1.32, z] }, PLASTIC, 18).tube(0.1, 0.16, 0.05, ORANGE, { at: [0.3, 1.39, z] }, GLOSS, 18);
  for (let i = 0; i < Math.round(long / 0.2); i++) { const z = z0 + (i + 0.5) * 0.2, x = i % 2 ? 0.62 : 0, t = z0 + (Math.floor((z - z0) / 1.6) + 0.5) * 1.6; k.bar([0.3, 1.32, t + (z - t) * 0.12], [x - 0.02, 0.86, z], 0.018, "#26282a", RUBBER, 5); opener(k, x, z, 0.68, [x - 0.02, 0.86, z]); }
  g.add(k.build(mat));
  return g;
}

/** The 42-foot air drill: a folding toolbar, with its seed cart coupled close behind. */
export class AirDrillModel {
  readonly root = new THREE.Group();
  readonly skin: MachineSkin;
  private readonly sway = new THREE.Group(); private readonly lifter = new THREE.Group();
  private readonly wings: { inner: THREE.Group; outer: THREE.Group; s: number; rams: [Ram, Ram] }[] = [];
  private readonly wheels: { w: THREE.Object3D; r: number }[] = [];
  private readonly jack: Jack;

  constructor(readonly unit: Tool) {
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, P = RIGS.airdrill.pin!;
    this.lifter.add(airPart(mat, -1.6, 1.6)); this.lifter.position.x = -P + 0.35;
    for (const s of [1, -1]) {
      const inner = new THREE.Group(), outer = new THREE.Group(), a = airPart(mat, s > 0 ? 0 : -3.2, s > 0 ? 3.2 : 0), b = airPart(mat, s > 0 ? 0 : -1.6, s > 0 ? 1.6 : 0);
      // Each hinges a hand above the bar, and everything on it hangs from there.
      for (const g of [a, b]) g.position.y = -0.8;
      inner.position.set(0, 0.8, s * 1.6); outer.position.z = s * 3.2;
      // Hinges, the lugs the fold rams pull on, and the post the outer ram pivots from.
      a.add(new Kit(122).tube(0.1, 0.1, 0.8, CAST, { at: [0.31, 0.8, 0], rot: [0, 0, Math.PI / 2] }, IRON).box(0.13, 0.14, 0.09, CAST, { at: [0.45, 0.92, s * 1.0] }, IRON).box(0.09, 0.56, 0.09, "#ffffff", { at: [0.45, 1.07, s * 2.4] }, PAINT).build(mat));
      b.add(new Kit(123).tube(0.09, 0.09, 0.8, CAST, { at: [0.31, 0.8, 0], rot: [0, 0, Math.PI / 2] }, IRON).box(0.13, 0.12, 0.09, CAST, { at: [0.45, 0.87, s * 0.6] }, IRON).box(0.75, 0.24, 0.05, ORANGE, { at: [0.3, 0.74, s * 1.6] }, GLOSS).box(0.03, 0.12, 0.24, "#b3261a", { at: [-0.1, 0.72, s * 1.4] }, REFLECT).build(mat));
      const rams: [Ram, Ram] = [new Ram(mat, [0.45, 1.36, s * 0.6], [0.45, 0.14, s * 1.0], 0.92, 0.065), new Ram(mat, [0.45, 0.55, s * 2.4], [0.45, 0.09, s * 0.6], 0.65, 0.05)];
      outer.add(b); inner.add(a, outer, rams[1].group); this.lifter.add(inner, rams[0].group); this.wings.push({ inner, outer, s, rams });
    }
    const mast = new Kit(129).tube(0.045, 0.045, 1.2, "#ffffff", { at: [0.45, 1.36, 0], rot: [Math.PI / 2, 0, 0] }, PAINT);
    for (const s of [1, -1]) mast.box(0.1, 0.6, 0.1, "#ffffff", { at: [0.45, 1.07, s * 0.6] }, PAINT);
    this.lifter.add(mast.build(mat));
    const k = new Kit(124);
    for (const s of [1, -1]) k.bar([-P + 0.95, 0.74, s * 1.3], [-0.06, 0.68, s * 0.06], 0.085, "#ffffff", PAINT).bar([-0.3, 0.82, s * 0.08], [-P + 0.9, 0.95, s * 0.12], 0.02, BLACK, RUBBER).bar([-P + 0.35, 0.8, s * 0.45], [-P - 1.0, 0.72, s * 0.45], 0.07, "#ffffff", PAINT);
    this.sway.add(k.build(mat), this.lifter);
    // The cart: two bins in one shell, a fan at the front, and stairs up the side.
    const c = new Kit(125), X = -P - 1.85;
    c.box(2.3, 0.2, 1.3, CAST, { at: [X, 0.78, 0] }, IRON);
    const bin = (q: THREE.Shape): void => { q.moveTo(-1.05, 1.62); q.lineTo(-1.1, 2.55); q.quadraticCurveTo(-1.05, 2.86, -0.7, 2.88); q.lineTo(0.8, 2.88); q.quadraticCurveTo(1.12, 2.86, 1.12, 2.5); q.lineTo(1.05, 1.62); q.lineTo(0.72, 1.05); q.lineTo(0.42, 1.05); q.lineTo(0.02, 1.6); q.lineTo(-0.38, 1.05); q.lineTo(-0.7, 1.05); };
    c.add(slab(bin, 2.2, 0.12, (v) => { if (v.y < 1.6) v.z *= 0.45 + (0.55 * (v.y - 1.05)) / 0.55; }), "#ffffff", { at: [X, 0, 0] }, PAINT);
    for (const s of [1, -1]) c.add(slab((q) => { q.moveTo(-0.98, 1.72); q.lineTo(1.0, 2.1); q.lineTo(1.0, 2.34); q.lineTo(-0.98, 1.96); }, 0.02, 0.004), ORANGE, { at: [X, 0, s * 1.105] }, GLOSS);
    for (const x of [-0.5, 0.55]) c.tube(0.4, 0.4, 0.08, DARK, { at: [X + x, 2.92, 0] }, PLASTIC, 26).tube(0.32, 0.36, 0.06, ORANGE, { at: [X + x, 2.98, 0] }, GLOSS, 26).box(0.56, 0.035, 0.07, DARK, { at: [X + x, 3.025, 0] }, PLASTIC).box(0.09, 0.09, 0.12, CAST, { at: [X + x + 0.38, 2.94, 0] }, IRON).round(0.42, 0.2, 0.7, 0.04, DARK, { at: [X + x, 0.98, 0] }, PLASTIC);
    // Ribs down each side of the shell, and the sight windows that show how full the bins are.
    for (const s of [1, -1]) { for (const x of [-0.62, 0.1, 0.78]) c.box(0.05, 0.9, 0.03, "#ffffff", { at: [X + x, 2.12, s * 1.11] }, PAINT); for (const x of [-0.28, 0.46]) c.round(0.2, 0.32, 0.035, 0.012, DARK, { at: [X + x, 2.52, s * 1.108] }, PLASTIC).round(0.13, 0.24, 0.04, 0.01, "#c98f2e", { at: [X + x, 2.5, s * 1.112] }, { rough: 0.15 }); }
    c.tube(0.34, 0.34, 0.24, DARK, { at: [X + 1.3, 1.25, 0.52], rot: [Math.PI / 2, 0, 0] }, PLASTIC, 26).tube(0.2, 0.2, 0.26, "#77797a", { at: [X + 1.3, 1.25, 0.53], rot: [Math.PI / 2, 0, 0] }, STEEL, 20);
    c.box(0.4, 0.07, 0.34, CAST, { at: [X + 1.22, 0.9, 0.52] }, IRON);
    for (const r of [0.13, 0.25]) c.add(new THREE.TorusGeometry(r, 0.012, 5, 20), "#8b8b86", { at: [X + 1.3, 1.25, 0.665] }, STEEL);
    c.bar([X + 1.06, 1.25, 0.665], [X + 1.54, 1.25, 0.665], 0.012, "#8b8b86", STEEL).bar([X + 1.3, 1.01, 0.665], [X + 1.3, 1.49, 0.665], 0.012, "#8b8b86", STEEL);
    for (const z of [-0.3, -0.1, 0.1, 0.3]) c.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(X + 0.55, 0.94, z), new THREE.Vector3(X + 1.2, 0.72, z * 1.5), new THREE.Vector3(X + 1.75, 0.78, z * 2.2), new THREE.Vector3(X + 2.2, 1.0, z * 3)]), 14, 0.055, 7), "#1c1d1e", {}, RUBBER);
    for (const x of [-0.55, -0.15]) c.bar([X + x, 0.7, -1.5], [X + x, 2.9, -1.2], 0.022, DARK, IRON); for (let i = 0; i < 6; i++) c.box(0.42, 0.03, 0.2, "#4a4f52", { at: [X - 0.35, 0.78 + i * 0.36, -1.44 + i * 0.045] }, IRON);
    // A rail round the top, open where the ladder comes up.
    for (const s of [1, -1]) { const ends = s > 0 ? [[-1, 0.95]] : [[-1, -0.6], [-0.1, 0.95]]; for (const [a, b] of ends as [number, number][]) { for (const y of [3.5, 3.18]) c.bar([X + a, y, s * 0.95], [X + b, y, s * 0.95], 0.02, DARK, IRON); for (const x of [a, (a + b) / 2, b]) c.bar([X + x, 2.83, s * 0.95], [X + x, 3.5, s * 0.95], 0.02, DARK, IRON); } }
    for (const x of [-1, 0.95]) c.bar([X + x, 3.5, -0.95], [X + x, 3.5, 0.95], 0.02, DARK, IRON);
    rear(c, X - 1.21, 2.1, 0.75);
    this.sway.add(c.build(mat));
    // Lugged flotation tires under the cart, and a pair of ribbed ones that carry the toolbar.
    for (const s of [1, -1] as const) { const o = radial(mat, s, 0.66, 0.55, ORANGE, 18); o.position.set(X - 0.1, 0.66, s * 1.1); this.wheels.push({ w: o, r: 0.66 }); this.sway.add(o); }
    const small = new Kit(126);
    for (const s of [1, -1] as const) ribbed(small, s, 0.4, 0.26, ORANGE, [0, 0, s * 1.15], 24);
    const pair = small.build(mat); pair.position.set(-P + 1.25, 0.4, 0); this.wheels.push({ w: pair, r: 0.4 }); this.sway.add(pair);
    this.sway.add(new Kit(127).tube(0.09, 0.09, 2.2, CAST, { at: [X - 0.1, 0.66, 0], rot: [Math.PI / 2, 0, 0] }, IRON).build(mat));
    this.sway.position.x = -P;
    // Everything in it was laid out from the pin.
    const drawbar = new Kit(128).box(P - 0.75, 0.13, 0.15, CAST, { at: [-(P + 0.75) / 2, 0.59, 0] }, IRON).tube(0.11, 0.11, 0.3, CAST, { at: [-P, 0.64, 0] }, IRON);
    for (const s of [1, -1]) drawbar.bar([-P + 0.15, 0.72, s * 0.05], [-1.3, 0.69, s * 0.05], 0.018, BLACK, RUBBER).bar([-1.3, 0.69, s * 0.05], [-0.72, 0.8, s * 0.09], 0.018, BLACK, RUBBER);
    drawbarEnd(drawbar);
    this.jack = new Jack(mat, -1.45, 0.56, 0.16, !!unit.by);
    this.root.add(drawbar.build(mat), this.jack.group, this.sway);
  }

  update(dt: number): void {
    const p = this.unit, t = p.by, pose = t?.stance ?? p.pose, e = p.open;
    stand(this.root, pose, 0.4, 7.5, 1.4);
    this.sway.rotation.y = p.frame && t ? -wrapPi(p.frame.h - pose.h) : 0;
    this.lifter.position.y = t ? lerp(-0.03, 0.34, ease(Math.max(p.lift, 1 - e))) : 0.3;
    for (const { inner, outer, s, rams } of this.wings) { inner.rotation.x = -s * (Math.PI / 2) * (1 - smooth(e, 0, 0.62)); outer.rotation.x = -s * (Math.PI / 2) * (1 - smooth(e, 0.5, 1)); rams[0].aim(inner); rams[1].aim(outer); }
    this.jack.update(dt, !!t);
    if (t) for (const { w, r } of this.wheels) w.rotation.z -= (t.speed * dt) / r;
    this.skin.update("#c2410c", p.fade);
  }
}
