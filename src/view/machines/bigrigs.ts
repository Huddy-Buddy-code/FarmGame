/** The big tractors: one on dual rear tires, and one on eight tires that bends in the middle. Built like the others, in shapes.ts. */
import { poseOf } from "./shown";
import * as THREE from "three";
import { stand } from "../land/relief";
import { BIG_BOTTOMS, PLOW_PIN } from "../../game/config";
import { wrapPi } from "../../game/driving/dubins";
import type { Tool } from "../../game/machines/tractor";
import { Kit, MachineSkin } from "../kit";
import type { Finish } from "../kit";
import { BLACK, CAST, IRON, PAINT, SCALE, STEEL, moldboard, plowShare } from "./machines";
import { Hose, Ram, ribbed } from "./parts";
import type { TractorShape } from "./machines";
import { DARK, LED, PLASTIC, SILVER, slab } from "./shapes";
import { cab, exhaust } from "./cab";
import { engine, frontAxle, frontGuard, guards, joint, steps, tank } from "./chassis";
import type { Line } from "./chassis";
import { wheel } from "./wheels";
import { quadHood } from "./hood";
import { backEnd, tailLights } from "./rear";

/** Wheel sizes, in the models' own units: 1.3 of these is a meter and a third on the farm. */
const R = 1.04, W = 0.5, INNER = 0.79, OUTER = 1.38;
const GLOSS: Finish = { rough: 0.25 }, GRIT: Finish = { rough: 0.85 };

/** The big ones' cab, with its floor at `y` and its middle at `x`. `beacons`: how far out each one sits. */
function bigCab(k: Kit, mat: THREE.Material, x: number, y: number, beacons: number[]): ReturnType<typeof cab> {
  return cab(k, mat, {
    rows: [[y + 0.05, x - 0.72, x + 0.88, 0.5], [y + 0.5, x - 0.82, x + 0.93, 0.56], [y + 0.9, x - 0.88, x + 0.93, 0.68], [y + 1.6, x - 0.74, x + 0.78, 0.66]], door: 0.3,
    roof: { x0: x - 0.94, x1: x + 1.04, half: 0.84, corner: 0.26, bow: 0.07, y: y + 1.58 }, lamps: [0.3, 0.46, 0.62], beacons, seat: { x: x - 0.1, y: y + 0.45 },
  });
}

/** A long hood with a jutting jaw, from `x0` at the cab to `x1` at the nose, topping out at `top` and `wide` across. */
function hood(k: Kit, x0: number, x1: number, top: number, wide: number, trim: string, bulge: string): THREE.BufferGeometry[] {
  const L = x1 - x0, low = top - 0.74, X = (f: number): number => x0 + L * f;
  /** Pinched toward the nose, and rounded over the top. */
  const narrow = (p: THREE.Vector3): void => { const f = Math.max(0, (p.x - x0) / L); p.z *= (1 - 0.2 * f * f) * (1 - 0.22 * Math.max(0, (p.y - top + 0.3) / 0.3) ** 2); };
  k.add(slab((s) => {
    s.moveTo(X(0), top - 0.36); s.lineTo(X(0), top); s.bezierCurveTo(X(0.4), top + 0.01, X(0.7), top - 0.07, X(0.88), top - 0.17); s.quadraticCurveTo(X(0.96), top - 0.24, X(0.99), top - 0.42);
    s.lineTo(X(0.92), top - 0.45); s.lineTo(X(0.78), top - 0.36); s.lineTo(X(0.4), top - 0.32);
  }, wide, 0.08, narrow), "#ffffff", {}, PAINT);
  // A power bulge down the middle.
  k.add(slab((s) => { s.moveTo(X(0.02), top - 0.05); s.lineTo(X(0.02), top + 0.07); s.bezierCurveTo(X(0.4), top + 0.08, X(0.62), top + 0.01, X(0.8), top - 0.09); s.lineTo(X(0.78), top - 0.16); }, wide * 0.42, 0.035), bulge, {}, bulge === "#ffffff" ? PAINT : GLOSS);
  // The dark lower half, jutting out past the paint into a bumper.
  k.add(slab((s) => { s.moveTo(X(-0.02), low); s.lineTo(X(-0.02), top - 0.16); s.lineTo(X(0.4), top - 0.24); s.lineTo(X(0.8), top - 0.3); s.lineTo(X(0.97), top - 0.38); s.lineTo(X(1.02), low + 0.12); s.lineTo(X(0.97), low - 0.02); s.lineTo(X(0.5), low - 0.1); }, wide * 0.66, 0.05, narrow), DARK, {}, PLASTIC); // waisted, so the front tires can turn
  // A slash of color low on the side.
  k.add(slab((s) => { s.moveTo(X(0.03), top - 0.43); s.lineTo(X(0.03), top - 0.37); s.lineTo(X(0.45), top - 0.36); s.lineTo(X(0.8), top - 0.42); s.lineTo(X(0.76), top - 0.46); s.lineTo(X(0.42), top - 0.42); }, wide * 0.965, 0.008, narrow), trim, {}, GLOSS);
  const eyes: THREE.BufferGeometry[] = [];
  for (const s of [1, -1]) {
    // Slanted louvers down the flank.
    for (let i = 0; i < 9; i++) { const f = 0.1 + i * 0.075, z = s * wide * 0.332 * (1 - 0.2 * f * f); k.box(0.035, 0.24, 0.022, "#565c60", { at: [X(f), low + 0.16, z], rot: [0, 0, -0.55] }, { metal: 0.5, rough: 0.45 }); }
    eyes.push(new THREE.BoxGeometry(0.03, 0.05, 0.12).translate(X(1.02), low + 0.1, s * wide * 0.24));
    k.box(0.05, 0.08, 0.16, "#0d0e0f", { at: [X(1.012), low + 0.1, s * wide * 0.24] }, GLOSS);
  }
  // One slim bar of light right across the nose, bent back at the ends, in a dark socket.
  for (const [i, turn] of [[0, 0], [1, 0.55], [-1, -0.55]] as const) {
    const bar = (h: number, out: number, long: number): THREE.BufferGeometry => new THREE.BoxGeometry(out, h, wide * long).rotateZ(0.72).rotateY(-turn).translate(X(0.955) + 0.075 - Math.abs(i) * wide * 0.06, top - 0.2, i * wide * 0.262);
    k.add(bar(0.15, 0.1, 0.3), "#0d0e0f", {}, GLOSS).add(bar(0.055, 0.125, 0.27), LED, {}, { rough: 0.1 });
    eyes.push(bar(0.045, 0.135, 0.26));
  }
  // Grille.
  for (let i = 0; i < 7; i++) k.box(0.025, 0.026, wide * 0.44, i % 3 ? "#4b5154" : trim, { at: [X(1.025) - Math.abs(i - 2) * 0.006, low + 0.04 + i * 0.05, 0] }, { metal: 0.6, rough: 0.4 });
  return eyes;
}

/** Two tires side by side on one hub. */
function pair(mat: THREE.Material, side: 1 | -1, rim: string): THREE.Group {
  const g = new THREE.Group(), a = wheel(mat, side, R, W, rim, 22, 1.45, "inside"), b = wheel(mat, side, R, W, rim, 22, 1.45, "heavy");
  a.position.z = side * INNER; b.position.z = side * OUTER; b.rotation.z = 0.14;
  // The spacer between them.
  g.add(a, b, new Kit().tube(0.3, 0.3, 0.3, CAST, { at: [0, 0, side * (INNER + OUTER) / 2], rot: [Math.PI / 2, 0, 0] }, IRON).build(mat));
  return g;
}

/** The line of a guard over the inner tire of a pair, about an axle at height R. */
const GUARD: Line = [[1.03, 1.82], [0.74, 2.1], [0.3, 2.22], [-0.35, 2.22], [-0.78, 2.08], [-1.07, 1.8]];

/** Slabs of iron hung on the nose. */
function weights(k: Kit, x: number, y: number, n: number, trim: string): void {
  k.box(0.26, 0.12, n * 0.088 + 0.08, CAST, { at: [x - 0.16, y + 0.12, 0] }, IRON);
  for (let i = 0; i < n; i++) k.round(0.27, 0.4, 0.076, 0.025, i === 0 || i === n - 1 ? trim : "#2c3033", { at: [x, y, (i - (n - 1) / 2) * 0.088] }, IRON);
}

export function dualsShape(mat: THREE.Material): TractorShape {
  const k = new Kit(61), BASE = 3.5 / 1.3, F = 0.8, TRIM = "#e2580f", RIM = "#c4480a", CX = 0.42, CY = 1.5;
  // Gearbox, engine, the front casting and the shaft that drives the front wheels.
  k.round(1.7, 0.6, 0.58, 0.1, "#262a2d", { at: [0.3, 0.95, 0] }, IRON).tube(0.2, 0.2, 2.5, "#262a2d", { at: [0, R, 0], rot: [Math.PI / 2, 0, 0] }, IRON);
  engine(k, 1.15, 2.85, 1.02, 0.26);
  k.round(0.72, 0.46, 0.46, 0.08, "#262a2d", { at: [2.9, 1.04, 0] }, IRON).tube(0.045, 0.045, 1.6, "#55585a", { at: [1.85, 0.6, 0], rot: [0, 0, Math.PI / 2] }, STEEL, 10);
  const eyes = hood(k, 1.32, 3.72, 2.14, 0.9, TRIM, "#ffffff"), c = bigCab(k, mat, CX, CY, [-0.62]);
  weights(k, 3.88, 0.92, 9, TRIM);
  guards(k, GUARD, [0, R], 0.68, 1.14, null);
  tank(k, 1.52, 1.04, -0.5, 0.82, 0.68, 0.36); tank(k, 1.52, 1.06, 0.5, 0.78, 0.6, 0.34);
  steps(k, 1.34, 1.5, -0.98, 0.4, 4); k.box(0.46, 0.035, 0.36, "#4a4f52", { at: [1.34, 1.51, -0.68] }, IRON);
  const smoke = exhaust(k, 1.5, 0.61, 1.52, 2.42, 0.12, [[1.44, 2.89, 0.69], [1.36, 2.99, 0.76]]);
  tailLights(k, -1.155, 1.85, 0.82); backEnd(k, R, 0.54, 1.3, [-0.62, 1.95, 0.34]);

  const wheels: TractorShape["wheels"] = [];
  for (const s of [1, -1] as const) {
    const rear = pair(mat, s, RIM), front = wheel(mat, s, F, 0.42, RIM, 20, 1.3, "gear"), pivot = new THREE.Group(), over = new Kit();
    rear.position.y = R; pivot.position.set(BASE, F, s * 0.81);
    frontGuard(over, F + 0.07, 0.42, s, true);
    pivot.add(front, over.build(mat));
    wheels.push({ rear, pivot, front });
  }
  const axle = new Kit();
  frontAxle(axle, BASE, F, 0.81, 1.25);
  return { body: [k.build(mat), c.col, c.glass], still: [axle.build(mat)], wheels, rearR: R, frontR: F, steering: c.steering, lenses: [...eyes, ...c.lenses],
    lamps: { ahead: [[3.8, 1.7, 0.22], [3.8, 1.7, -0.22], [CX + 1.13, CY + 1.65, 0.46], [CX + 1.13, CY + 1.65, -0.46]], far: [[3.75, 1.85, 0], [18, 0, 0]], near: [[CX + 1.16, CY + 1.65, 0], [7.5, 0, 0]],
      back: [[CX - 1.02, CY + 1.65, 0.5], [-5, 0, 2.3]], tail: [-1.19, 1.85, 0.82], beacons: [[CX - 0.77, CY + 1.9, -0.62]] },
    exhaust: smoke, seat: { x: CX - 0.1, y: CY + 0.45 }, name: { x: 2.3, y: 1.955, out: 0.44, taper: 0.06, size: 1.05 } };
}

export function quadShape(mat: THREE.Material): TractorShape {
  const k = new Kit(62), back = new Kit(63), BASE = 4.2 / 1.3, TRIM = "#16181a", RIM = "#b9bcb8", CX = 2.2, CY = 1.62;
  // Front half: engine, cab, tanks behind the front wheels and the steps up.
  k.round(3.0, 0.5, 0.64, 0.1, "#262a2d", { at: [3.3, 1.05, 0] }, IRON).tube(0.22, 0.22, 2.5, "#262a2d", { at: [BASE, R, 0], rot: [Math.PI / 2, 0, 0] }, IRON).add(new THREE.SphereGeometry(0.34, 16, 12), "#262a2d", { at: [BASE, R, 0], scale: [1, 0.95, 1.1] }, IRON);
  engine(k, 3.45, 4.7, 1.04, 0.36);
  const eyes = quadHood(k), c = bigCab(k, mat, CX, CY, [-0.62, 0.62]);
  guards(k, GUARD, [0, R], 0.68, 1.14, null, BASE);
  for (const s of [1, -1]) tank(k, 1.96, 1.16, s * 0.56, 0.4, 0.74, 0.42);
  steps(k, 1.62, 1.6, -1.04, 0.4, 4); k.box(0.62, 0.05, 0.56, "#4a4f52", { at: [1.8, 1.6, -0.78] }, IRON);
  const smoke = exhaust(k, 3.3, 0.575, 2.12, 2.74, 0.095, [[3.2, 3.02, 0.73], [3.08, 3.14, 0.86]]);
  // Back half: fuel tank over the axle, and a deck on top.
  back.round(1.6, 0.5, 0.64, 0.1, "#262a2d", { at: [0.3, 1.0, 0] }, IRON).tube(0.22, 0.22, 2.5, "#262a2d", { at: [0, R, 0], rot: [Math.PI / 2, 0, 0] }, IRON).add(new THREE.SphereGeometry(0.34, 16, 12), "#262a2d", { at: [0, R, 0], scale: [1, 0.95, 1.1] }, IRON);
  back.round(1.56, 0.68, 1.04, 0.2, "#ffffff", { at: [0.02, 1.62, 0] }, PAINT).round(1.34, 0.07, 0.8, 0.03, "#22262a", { at: [0.02, 1.98, 0] }, GRIT).round(1.6, 0.12, 1.08, 0.05, TRIM, { at: [0.02, 1.46, 0] }, GLOSS).tube(0.09, 0.09, 0.09, BLACK, { at: [0.5, 2.03, 0.26] }, PLASTIC);
  guards(back, GUARD, [0, R], 0.68, 1.14, null);
  joint(back, BASE / 2);
  const links: NonNullable<TractorShape["links"]> = [];
  for (const s of [1, -1]) {
    // Steering rams across the joint, and hoses drooping over it. One end of each is on either half.
    links.push(new Ram(mat, [0.7, 0.92, s * 0.44], [1.72 - BASE / 2, 0.92, s * 0.4], 0.62));
    for (const y of [1.34, 1.42]) links.push(new Hose(mat, [0.8, y, s * 0.2], [1.74 - BASE / 2, y, s * 0.18]));
  }
  tailLights(back, -1.155, 1.85, 0.82); backEnd(back, R, 0.54, 1.18, [-0.82, 1.66, 0]);

  const wheels: TractorShape["wheels"] = [];
  for (const s of [1, -1] as const) {
    const rear = pair(mat, s, RIM), front = pair(mat, s, RIM), pivot = new THREE.Group();
    rear.position.y = R; pivot.position.set(BASE, R, 0); pivot.add(front);
    wheels.push({ rear, pivot, front });
  }
  return { body: [k.build(mat), c.col, c.glass], still: [back.build(mat)], hinge: BASE / 2, links, wheels, rearR: R, frontR: R, steering: c.steering, lenses: [...eyes, ...c.lenses],
    lamps: { ahead: [[5.02, 1.89, 0.26], [5.02, 1.89, -0.26], [CX + 1.13, CY + 1.65, 0.46], [CX + 1.13, CY + 1.65, -0.46]], far: [[4.98, 2.1, 0], [19, 0, 0]], near: [[CX + 1.16, CY + 1.65, 0], [9, 0, 0]],
      back: [[CX - 1.02, CY + 1.65, 0.5], [-4.6, 0, 2.6]], tail: [-1.19, 1.85, 0.82], beacons: [[CX - 0.77, CY + 1.9, -0.62], [CX - 0.77, CY + 1.9, 0.62]] },
    exhaust: smoke, seat: { x: CX - 0.1, y: CY + 0.45 }, name: { x: 4.19, y: 2.15, out: 0.522, taper: 0.04, size: 0.95 } };
}

/** The big plow: eight bottoms each way up, on a beam that swings out wide to work and folds in line for the road. */
export class BigPlowModel {
  readonly root = new THREE.Group();
  /** Swings on the pin, goes up and down, rolls over, and folds. */
  private readonly sway = new THREE.Group(); private readonly lifter = new THREE.Group(); private readonly roller = new THREE.Group(); private readonly beam = new THREE.Group();
  private readonly leg: THREE.Object3D; private readonly cart = new THREE.Group(); private readonly head: THREE.Object3D;
  readonly skin: MachineSkin;
  private roll = 0;

  constructor(readonly unit: Tool) {
    this.root.scale.setScalar(SCALE);
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, n = BIG_BOTTOMS;
    const head = new Kit(71);
    head.box(0.16, 0.18, 1.1, "#ffffff", { at: [-1.02, 0.62, 0] }, PAINT).box(0.95, 0.24, 0.3, "#ffffff", { at: [-1.5, 0.78, 0] }, PAINT).tube(0.17, 0.17, 0.5, CAST, { at: [PIN, 0.82, 0] }, IRON).tube(0.09, 0.09, 0.62, SILVER, { at: [PIN, 0.82, 0] }, STEEL);
    for (const s of [1, -1]) head.bar([-1.02, 0.62, s * 0.46], [-1.12, 1.5, 0], 0.06, "#ffffff", PAINT).bar([-1.02, 0.62, s * 0.46], [-1.9, 0.8, s * 0.1], 0.05, "#ffffff", PAINT).bar([-1.2, 1.3, s * 0.14], [-2.0, 1.0, s * 0.14], 0.022, BLACK);
    head.bar([-0.45, 1.2, 0], [-1.12, 1.44, 0], 0.04, "#77797a", STEEL).bar([-1.12, 1.44, 0], [-1.98, 0.95, 0], 0.05, "#ffffff", PAINT);
    this.head = head.build(mat);

    // The leg runs back from the pin to the middle of the beam. It's a meter long, and stretched to fit.
    this.leg = new Kit(72).box(1, 0.26, 0.26, "#ffffff", { at: [-0.5, 0, 0] }, PAINT).box(0.96, 0.05, 0.32, DARK, { at: [-0.5, 0, 0] }, IRON).build(mat);

    const k = new Kit(73), at = (i: number): [number, number] => [(3.5 - i) * 0.5, (3.5 - i) * 0.615], [ax, az] = at(0), len = Math.hypot(ax, az) * 2 + 0.6, turn = Math.atan2(-az, ax);
    k.box(len, 0.2, 0.24, "#ffffff", { rot: [0, turn, 0] }, PAINT).box(len * 0.94, 0.26, 0.09, DARK, { rot: [0, turn, 0] }, IRON).tube(0.3, 0.3, 0.42, CAST, {}, IRON).tube(0.13, 0.13, 0.62, SILVER, {}, STEEL);
    const blade = moldboard().scale(1.18, 1.18, 1.18);
    for (let i = 0; i < n; i++) for (const s of [1, -1] as const) {
      const [x, z] = at(i), put = (g: THREE.BufferGeometry, hex: string, f: Finish): void => { g.translate(x, 0, s * z); k.add(s > 0 ? g : g.rotateX(Math.PI), hex, {}, f, 0.05); };
      put(new THREE.BoxGeometry(0.15, 0.56, 0.07).rotateZ(0.2).translate(-0.06, -0.32, 0), "#ffffff", PAINT);
      put(blade.clone().translate(0, -0.93, 0), "#b9bbbd", { metal: 0.95, rough: 0.2 });
      put(plowShare().scale(1.18, 1.3, 1.18).translate(0, -0.91, 0), "#8f9294", STEEL);
      put(new THREE.BoxGeometry(0.06, 0.5, 0.035).rotateZ(0.385).translate(0.18, -0.66, -0.2), "#8f9294", STEEL);
      put(new THREE.BoxGeometry(0.4, 0.04, 0.035).rotateY(0.48).translate(-0.32, -0.62, 0.1), "#2b2e30", IRON);
      put(new THREE.CylinderGeometry(0.21, 0.21, 0.012, 28).rotateX(Math.PI / 2).translate(0.48, -0.62, -0.14), "#a7aaac", STEEL);
      put(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 10).rotateX(Math.PI / 2).translate(0.48, -0.62, -0.14), CAST, IRON);
      // A fork over the coulter, on its stalk.
      for (const f of [-0.19, -0.09]) put(new THREE.BoxGeometry(0.035, 0.27, 0.012).translate(0.48, -0.5, f), "#2b2e30", IRON);
      put(new THREE.BoxGeometry(0.08, 0.05, 0.13).translate(0.48, -0.37, -0.14), "#2b2e30", IRON);
      put(new THREE.BoxGeometry(0.055, 0.3, 0.055).translate(0.48, -0.22, -0.11), "#ffffff", PAINT);
      // A trip spring on each leg, for rocks.
      put(new THREE.CylinderGeometry(0.055, 0.055, 0.4, 10).rotateZ(Math.PI / 2).translate(-0.3, -0.16, 0), DARK, IRON);
      put(new THREE.CylinderGeometry(0.028, 0.028, 0.2, 8).rotateZ(Math.PI / 2).translate(-0.05, -0.16, 0), SILVER, STEEL);
    }
    this.beam.add(k.build(mat));
    this.roller.add(this.beam);

    // Road wheels, out behind on a pair of arms that swing up out of the way in the field.
    const c = new Kit(74);
    for (const s of [1, -1] as const) { c.bar([0, 0, s * 0.2], [-ARM, 0, s * 0.62], 0.055, "#ffffff", PAINT).bar([-ARM, 0, s * 0.62], [-ARM, 0, s * 0.82], 0.045, CAST, IRON); ribbed(c, s, WHEEL, 0.34, SILVER, [-ARM, 0, s * 0.86]); }
    c.tube(0.05, 0.05, 1.6, CAST, { at: [-ARM, 0, 0], rot: [Math.PI / 2, 0, 0] }, IRON);
    this.cart.add(c.build(mat));

    this.lifter.add(this.leg, this.roller, this.cart);
    this.sway.position.x = PIN; this.sway.add(this.lifter);
    this.root.add(this.head, this.sway);
  }

  update(dt: number): void {
    const p = this.unit, t = p.by, pose = poseOf(t) ?? p.pose;
    stand(this.root, pose, 0.4, 8, 0.9);
    const up = p.lift * p.lift * (3 - 2 * p.lift), wide = p.open * p.open * (3 - 2 * p.open), y = t ? THREE.MathUtils.lerp(-0.12, 0.66, up) : 0.12, back = LEG + (1 - wide) * 1.7;
    this.sway.rotation.y = p.frame && t ? -wrapPi(p.frame.h - pose.h) : 0;
    this.head.position.y = t ? y * 0.45 : 0;
    this.lifter.position.y = AXIS + y;
    this.leg.scale.x = back;
    this.roller.position.x = this.cart.position.x = -back;
    this.beam.rotation.y = (1 - wide) * 0.75;
    const down = -Math.asin(Math.min(0.95, (AXIS + y - WHEEL) / ARM));
    this.cart.rotation.z = -THREE.MathUtils.lerp(down, 0.75, wide);
    // Only roll over while it's clear of the ground.
    const target = p.side * Math.PI;
    if (p.lift > 0.6) this.roll += THREE.MathUtils.clamp(target - this.roll, -dt * 1.7, dt * 1.7); else this.roll += (target - this.roll) * Math.min(1, dt * 10);
    this.roller.rotation.x = this.roll;
    this.skin.update("#c2410c", p.fade);
  }
}
/** Where the pin is, how high the beam rides, from the pin to the middle of the beam, and the road wheels. */
const PIN = -PLOW_PIN / SCALE, AXIS = 0.86, LEG = 3.37 + PIN, ARM = 1.75, WHEEL = 0.44;
