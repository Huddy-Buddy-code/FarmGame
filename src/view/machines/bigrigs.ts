/** The big tractors: one on dual rear tires, and one on eight tires that bends in the middle. Built like the others, in shapes.ts. */
import * as THREE from "three";
import { stand } from "../land/relief";
import { BIG_BOTTOMS, PLOW_PIN } from "../../game/config";
import { wrapPi } from "../../game/driving/dubins";
import type { Tool } from "../../game/machines/tractor";
import { Kit, MachineSkin } from "../kit";
import type { Finish } from "../kit";
import { BLACK, CAST, IRON, PAINT, SCALE, STEEL, moldboard, plowShare } from "./machines";
import { ribbed } from "./parts";
import type { TractorShape } from "./machines";
import { DARK, LED, PLASTIC, SILVER, arch, loft, posts, radial, slab } from "./shapes";
import type { Rows } from "./shapes";

/** Wheel sizes, in the models' own units: 1.3 of these is a meter and a third on the farm. */
const R = 1.04, W = 0.5, INNER = 0.79, OUTER = 1.38;
const GLOSS: Finish = { rough: 0.25 }, GRIT: Finish = { rough: 0.85 };

/** A cab with its roof lights, seat and wheel, sitting with its floor at `y` and its middle at `x`. */
function cab(k: Kit, mat: THREE.Material, x: number, y: number): { rows: Rows; col: THREE.Group; steering: THREE.Object3D; lenses: THREE.BufferGeometry[] } {
  const at = (a: number, b: number, c: number): [number, number, number] => [x + a, y + b, c];
  // Windshield raked forward at the bottom, wide shoulders, and a deep visor over it.
  const rows: Rows = [[y + 0.05, x - 0.74, x + 0.86, 0.5], [y + 0.55, x - 0.84, x + 0.92, 0.55], [y + 0.72, x - 0.88, x + 0.92, 0.74], [y + 1.42, x - 0.74, x + 0.68, 0.7]];
  k.round(1.72, 0.24, 1.08, 0.05, DARK, { at: at(0, -0.04, 0) }, PLASTIC); posts(k, rows, 0.034, 0.3);
  for (const s of [1, -1]) {
    k.box(1.8, 0.05, 0.06, DARK, { at: at(0.02, 0.71, s * 0.74) }, PLASTIC);
    // Mirrors out on arms, and grab rails by the doors.
    k.bar(at(0.74, 1.3, s * 0.7), at(0.98, 1.24, s * 1.12), 0.018, DARK, PLASTIC).round(0.06, 0.36, 0.2, 0.025, DARK, { at: at(1.0, 1.06, s * 1.15) }, PLASTIC).box(0.01, 0.3, 0.16, "#9fb0b8", { at: at(0.968, 1.06, s * 1.15) }, STEEL);
    k.bar(at(0.62, 0.02, s * 0.62), at(0.56, 0.62, s * 0.8), 0.014, SILVER, STEEL);
    for (const z of [0.2, 0.42, 0.64]) { k.box(0.06, 0.085, 0.17, LED, { at: at(0.99, 1.53, s * z) }, { rough: 0.12 }); k.box(0.06, 0.085, 0.17, LED, { at: at(-0.94, 1.53, s * z) }, { rough: 0.12 }); }
  }
  k.round(1.98, 0.09, 1.66, 0.035, DARK, { at: at(0.02, 1.45, 0) }, PLASTIC).round(1.9, 0.17, 1.6, 0.075, "#ffffff", { at: at(0.02, 1.57, 0) }, PAINT).round(1.4, 0.1, 1.15, 0.04, "#22262a", { at: at(-0.06, 1.66, 0) }, PLASTIC);
  k.add(slab((s) => { s.moveTo(0.9, 1.5); s.lineTo(1.2, 1.44); s.lineTo(1.16, 1.56); s.lineTo(0.9, 1.64); }, 1.56, 0.02).translate(x, y, 0), DARK, {}, PLASTIC);
  k.tube(0.14, 0.18, 0.09, "#e9e7df", { at: at(0.62, 1.74, 0) }, { rough: 0.35 }, 22).bar(at(-0.6, 1.66, 0.6), at(-0.78, 2.25, 0.6), 0.007, BLACK).bar(at(-0.6, 1.66, -0.35), at(-0.74, 2.05, -0.35), 0.006, BLACK);
  k.round(0.46, 0.13, 0.5, 0.05, "#26292c", { at: at(-0.12, 0.36, 0) }, PLASTIC).round(0.11, 0.62, 0.48, 0.05, "#26292c", { at: at(-0.4, 0.68, 0), rot: [0, 0, 0.13] }, PLASTIC).round(0.42, 0.07, 0.12, 0.03, "#26292c", { at: at(0.06, 0.6, 0.33) }, PLASTIC);
  k.box(0.02, 0.2, 0.28, "#5fa6c9", { at: at(0.46, 0.8, 0.38), rot: [0, 0.5, 0] }, { rough: 0.1 }).bar(at(0.62, 0.1, 0), at(0.4, 0.6, 0), 0.034, DARK, PLASTIC);
  const steering = new Kit().add(new THREE.TorusGeometry(0.18, 0.019, 8, 26), BLACK, {}, { rough: 0.5 }).box(0.34, 0.02, 0.014, BLACK).tube(0.045, 0.045, 0.03, BLACK, { rot: [Math.PI / 2, 0, 0] }).build(mat);
  const col = new THREE.Group(), tilt = new THREE.Group();
  col.position.set(...at(0.38, 0.64, 0)); col.rotation.y = -Math.PI / 2; tilt.rotation.x = -0.85; tilt.add(steering); col.add(tilt);
  const lenses = [1, -1].flatMap((s) => [0.2, 0.42, 0.64].flatMap((z) => [new THREE.BoxGeometry(0.02, 0.065, 0.145).translate(x + 1.025, y + 1.53, s * z), new THREE.BoxGeometry(0.02, 0.065, 0.145).translate(x - 0.975, y + 1.53, s * z)]));
  return { rows, col, steering, lenses };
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
  k.add(slab((s) => { s.moveTo(X(-0.02), low); s.lineTo(X(-0.02), top - 0.16); s.lineTo(X(0.4), top - 0.24); s.lineTo(X(0.8), top - 0.3); s.lineTo(X(0.97), top - 0.38); s.lineTo(X(1.02), low + 0.12); s.lineTo(X(0.97), low - 0.02); s.lineTo(X(0.5), low - 0.1); }, wide * 0.9, 0.05, narrow), DARK, {}, PLASTIC);
  // A slash of color low on the side.
  k.add(slab((s) => { s.moveTo(X(0.03), top - 0.43); s.lineTo(X(0.03), top - 0.37); s.lineTo(X(0.45), top - 0.36); s.lineTo(X(0.8), top - 0.42); s.lineTo(X(0.76), top - 0.46); s.lineTo(X(0.42), top - 0.42); }, wide * 0.965, 0.008, narrow), trim, {}, GLOSS);
  const eyes: THREE.BufferGeometry[] = [];
  for (const s of [1, -1]) {
    // Slanted louvers down the flank.
    for (let i = 0; i < 9; i++) { const f = 0.1 + i * 0.075, z = s * wide * 0.452 * (1 - 0.2 * f * f); k.box(0.035, 0.24, 0.022, "#565c60", { at: [X(f), low + 0.16, z], rot: [0, 0, -0.55] }, { metal: 0.5, rough: 0.45 }); }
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

/** Tall stack with a chrome tip and a heat shield. */
function stack(k: Kit, x: number, z: number, from: number, to: number): void {
  const h = to - from;
  k.tube(0.1, 0.1, h * 0.52, "#4a4e51", { at: [x, from + h * 0.26, z] }, STEEL).tube(0.062, 0.062, h * 0.5, SILVER, { at: [x, from + h * 0.74, z] }, STEEL).tube(0.066, 0.066, 0.2, SILVER, { at: [x - 0.045, to + 0.05, z], rot: [0, 0, 0.62] }, STEEL);
  for (let i = 0; i < 5; i++) k.tube(0.108, 0.108, 0.018, "#1c1e20", { at: [x, from + 0.08 + i * h * 0.095, z] }, IRON);
}

/** Two tires side by side on one hub. */
function pair(mat: THREE.Material, side: 1 | -1, rim: string): THREE.Group {
  const g = new THREE.Group(), a = radial(mat, side, R, W, rim, 22, 1.45), b = radial(mat, side, R, W, rim, 22, 1.45);
  a.position.z = side * INNER; b.position.z = side * OUTER; b.rotation.z = 0.14;
  // The spacer between them, and a big hub sticking out of the outer one.
  g.add(a, b, new Kit().tube(0.3, 0.3, 0.3, CAST, { at: [0, 0, side * (INNER + OUTER) / 2], rot: [Math.PI / 2, 0, 0] }, IRON).tube(0.13, 0.17, 0.22, CAST, { at: [0, 0, side * (OUTER + 0.14)], rot: [side * Math.PI / 2, 0, 0] }, IRON).tube(0.075, 0.075, 0.05, SILVER, { at: [0, 0, side * (OUTER + 0.26)], rot: [Math.PI / 2, 0, 0] }, STEEL).build(mat));
  return g;
}

/** Guards over a pair of tires, with a dark lip. */
function guard(k: Kit, x: number, a0: number, a1: number): void {
  for (const s of [1, -1]) k.add(arch(R + 0.1, 0.62, a0, a1, 0.045), "#ffffff", { at: [x, R, s * 0.84] }, PAINT).add(arch(R + 0.09, 0.52, a0 + 0.08, a1 - 0.08, 0.03), DARK, { at: [x, R, s * 1.4] }, PLASTIC).add(arch(R + 0.135, 0.05, a0, a1, 0.02), DARK, { at: [x, R, s * 1.15] }, PLASTIC);
}

/** Linkage, drawbar, hoses and the slow-vehicle sign on the back. */
function backEnd(k: Kit, sign: number): void {
  k.box(0.18, 0.5, 0.44, CAST, { at: [-0.44, 1.0, 0] }, IRON).box(0.8, 0.09, 0.13, CAST, { at: [-0.52, 0.42, 0] }, IRON).tube(0.04, 0.04, 0.22, "#aaaaa6", { at: [-0.5, 0.72, 0], rot: [0, 0, Math.PI / 2] }, STEEL);
  for (let i = 0; i < 6; i++) k.tube(0.026, 0.026, 0.07, ["#b3261a", "#2f6f9f", "#3e7a45", "#d9a032", "#b3261a", "#2f6f9f"][i]!, { at: [-0.56, 1.14, -0.18 + i * 0.072], rot: [0, 0, Math.PI / 2] }, { rough: 0.4 }, 8);
  k.add(new THREE.CylinderGeometry(0.2, 0.2, 0.015, 3).rotateY(Math.PI / 2), "#ee5a1c", { at: [-0.62, sign, 0.34], rot: [0, 0, Math.PI / 2] }, { rough: 0.5 });
}

function ladder(k: Kit, x: number, y: number, z: number): void {
  for (const a of [-0.2, 0.2]) k.bar([x + a, 0.34, -z - 0.1], [x + a, y, -z + 0.12], 0.02, DARK, IRON);
  for (let i = 0; i < 5; i++) k.box(0.4, 0.035, 0.2, "#4a4f52", { at: [x, 0.4 + (i * (y - 0.4)) / 4.4, -z - 0.08 + i * 0.045] }, IRON);
}

/** Slabs of iron hung on the nose. */
function weights(k: Kit, x: number, y: number, n: number, trim: string): void {
  k.box(0.26, 0.12, n * 0.088 + 0.08, CAST, { at: [x - 0.16, y + 0.12, 0] }, IRON);
  for (let i = 0; i < n; i++) k.round(0.27, 0.4, 0.076, 0.025, i === 0 || i === n - 1 ? trim : "#2c3033", { at: [x, y, (i - (n - 1) / 2) * 0.088] }, IRON);
}

export function dualsShape(mat: THREE.Material): TractorShape {
  const k = new Kit(61), BASE = 3.5 / 1.3, F = 0.8, TRIM = "#e2580f", RIM = "#d9540f", CX = 0.42, CY = 1.5;
  // Frame and axles.
  k.round(1.7, 0.62, 0.62, 0.07, "#262a2d", { at: [0.3, 0.95, 0] }, IRON).round(2.3, 0.4, 0.54, 0.05, DARK, { at: [2.1, 0.92, 0] }, IRON).tube(0.2, 0.2, 2.5, "#262a2d", { at: [0, R, 0], rot: [Math.PI / 2, 0, 0] }, IRON);
  const eyes = hood(k, 1.32, 3.72, 2.14, 0.9, TRIM, "#ffffff"), c = cab(k, mat, CX, CY);
  weights(k, 3.88, 0.92, 9, TRIM);
  guard(k, 0, 0.5, 2.75);
  for (const s of [1, -1]) {
    k.round(0.8, 0.52, 0.3, 0.1, DARK, { at: [1.36, 0.84, s * 0.46] }, PLASTIC).box(0.62, 0.03, 0.31, SILVER, { at: [1.36, 0.95, s * 0.465] }, STEEL);
    k.box(0.05, 0.1, 0.24, "#a11d16", { at: [-0.99, 1.62, s * 0.86], rot: [0, 0, 0.6] }, { rough: 0.2 });
  }
  ladder(k, 0.98, 1.46, 0.72);
  stack(k, 1.42, 0.56, 1.7, 3.3); stack(k, 1.42, -0.56, 1.7, 3.3);
  backEnd(k, 1.95);

  const wheels: TractorShape["wheels"] = [];
  for (const s of [1, -1] as const) {
    const rear = pair(mat, s, RIM), front = radial(mat, s, F, 0.42, RIM, 20, 1.3), pivot = new THREE.Group();
    rear.position.y = R; pivot.position.set(BASE, F, s * 0.81);
    pivot.add(front, new Kit().add(arch(F + 0.07, 0.42, 0.7, 2.85, 0.035), "#ffffff", {}, PAINT).add(arch(F + 0.06, 0.05, 0.66, 2.89, 0.05), DARK, { at: [0, 0, s * 0.22] }, PLASTIC).build(mat));
    wheels.push({ rear, pivot, front });
  }
  const axle = new Kit().round(0.3, 0.28, 1.2, 0.06, CAST, { at: [BASE, F, 0] }, IRON).tube(0.11, 0.11, 1.5, CAST, { at: [BASE, F, 0], rot: [Math.PI / 2, 0, 0] }, IRON).build(mat);
  return { body: [k.build(mat), c.col, loft(c.rows)], still: [axle], wheels, rearR: R, frontR: F, steering: c.steering, lenses: [...eyes, ...c.lenses],
    lamps: { ahead: [[3.8, 1.7, 0.22], [3.8, 1.7, -0.22], [CX + 1.08, CY + 1.53, 0.42], [CX + 1.08, CY + 1.53, -0.42]], far: [[3.75, 1.85, 0], [18, 0, 0]], near: [[CX + 1.05, CY + 1.55, 0], [7.5, 0, 0]],
      back: [[CX - 1.02, CY + 1.53, 0.5], [-5, 0, 2.3]], tail: [-1.03, 1.63, 0.86], beacons: [[CX - 0.55, CY + 1.76, -0.62]] },
    exhaust: [1.37, 3.4, 0.56], seat: { x: CX - 0.1, y: CY + 0.45 }, name: { x: 2.3, y: 1.955, out: 0.44, taper: 0.06, size: 1.05 } };
}

export function quadShape(mat: THREE.Material): TractorShape {
  const k = new Kit(62), back = new Kit(63), BASE = 4.2 / 1.3, TRIM = "#16181a", RIM = SILVER, CX = 2.2, CY = 1.62;
  // Front half: engine and cab.
  k.round(3.3, 0.55, 0.72, 0.07, "#262a2d", { at: [3.3, 1.0, 0] }, IRON).tube(0.22, 0.22, 2.5, "#262a2d", { at: [BASE, R, 0], rot: [Math.PI / 2, 0, 0] }, IRON).round(0.5, 0.8, 0.5, 0.06, CAST, { at: [1.82, 0.98, 0] }, IRON);
  const eyes = hood(k, 3.1, 4.95, 2.4, 1.06, TRIM, TRIM), c = cab(k, mat, CX, CY);
  weights(k, 5.1, 1.12, 10, "#c2410c");
  guard(k, BASE, 0.62, 2.62);
  ladder(k, 1.98, 1.58, 1.02); k.box(0.62, 0.05, 0.6, "#4a4f52", { at: [1.98, 1.58, -0.78] }, IRON);
  stack(k, 3.2, 0.64, 2.0, 3.55); stack(k, 3.2, -0.64, 2.0, 3.55);
  // Back half: fuel tank over the axle, and a deck on top.
  back.round(2.3, 0.5, 0.72, 0.07, "#262a2d", { at: [0.25, 0.98, 0] }, IRON).tube(0.22, 0.22, 2.5, "#262a2d", { at: [0, R, 0], rot: [Math.PI / 2, 0, 0] }, IRON);
  back.round(1.72, 0.68, 1.04, 0.14, "#ffffff", { at: [0.1, 1.62, 0] }, PAINT).round(1.5, 0.07, 0.84, 0.03, "#22262a", { at: [0.1, 1.98, 0] }, GRIT).round(1.76, 0.12, 1.08, 0.04, TRIM, { at: [0.1, 1.5, 0] }, GLOSS).tube(0.09, 0.09, 0.09, BLACK, { at: [0.62, 2.03, 0.26] }, PLASTIC);
  guard(back, 0, 0.52, 2.62);
  for (const s of [1, -1]) {
    back.box(0.05, 0.1, 0.24, "#a11d16", { at: [-0.93, 1.72, s * 0.9], rot: [0, 0, 0.6] }, { rough: 0.2 });
    // Steering rams across the joint, and hoses drooping over it.
    back.bar([0.7, 0.92, s * 0.44], [1.3, 0.92, s * 0.48], 0.06, "#ffffff", PAINT).bar([1.3, 0.92, s * 0.48], [1.72, 0.92, s * 0.4], 0.034, SILVER, STEEL);
    for (const y of [1.25, 1.33]) back.bar([0.85, y, s * 0.2], [1.28, y - 0.16, s * 0.24], 0.022, BLACK).bar([1.28, y - 0.16, s * 0.24], [1.74, y, s * 0.18], 0.022, BLACK);
  }
  back.tube(0.13, 0.13, 0.95, SILVER, { at: [BASE / 2, 0.98, 0] }, STEEL).round(0.44, 0.16, 0.5, 0.04, CAST, { at: [BASE / 2 - 0.1, 0.62, 0] }, IRON).round(0.44, 0.16, 0.5, 0.04, CAST, { at: [BASE / 2 - 0.1, 1.34, 0] }, IRON);
  backEnd(back, 2.0);

  const wheels: TractorShape["wheels"] = [];
  for (const s of [1, -1] as const) {
    const rear = pair(mat, s, RIM), front = pair(mat, s, RIM), pivot = new THREE.Group();
    rear.position.y = R; pivot.position.set(BASE, R, 0); pivot.add(front);
    wheels.push({ rear, pivot, front });
  }
  return { body: [k.build(mat), c.col, loft(c.rows)], still: [back.build(mat)], hinge: BASE / 2, wheels, rearR: R, frontR: R, steering: c.steering, lenses: [...eyes, ...c.lenses],
    lamps: { ahead: [[5.05, 1.96, 0.26], [5.05, 1.96, -0.26], [CX + 1.08, CY + 1.53, 0.42], [CX + 1.08, CY + 1.53, -0.42]], far: [[4.98, 2.1, 0], [19, 0, 0]], near: [[CX + 1.05, CY + 1.55, 0], [9, 0, 0]],
      back: [[CX - 1.02, CY + 1.53, 0.5], [-4.6, 0, 2.6]], tail: [-0.97, 1.73, 0.9], beacons: [[CX - 0.55, CY + 1.76, -0.62], [CX - 0.55, CY + 1.76, 0.62]] },
    exhaust: [3.15, 3.65, 0.64], seat: { x: CX - 0.1, y: CY + 0.45 }, name: { x: 3.95, y: 2.21, out: 0.525, taper: 0.06, size: 1.05 } };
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
    const p = this.unit, t = p.by, pose = t?.pose ?? p.pose;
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
