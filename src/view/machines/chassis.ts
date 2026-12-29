/** What's under and around the cab: guards over the tires, the engine and gearbox, the front axle, tanks and steps. */
import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Kit } from "../kit";
import { CAST, IRON, PAINT, STEEL } from "./machines";
import { DARK, PLASTIC, SILVER, slab } from "./shapes";

const HOUSING = "#2b2e30", BLOCK = "#33373a", SHADOW = "#1d1f21", TRIM = "#232628";
/** A line seen from the side: [how far forward, how high] at each bend. */
export type Line = [number, number][];

/** The line smoothed, with a second one `thick` outside it, on the far side from `about`. */
function skin(line: Line, thick: number, about: [number, number]): [THREE.Vector2[], THREE.Vector2[]] {
  const c = new THREE.Vector2(...about), inner = new THREE.SplineCurve(line.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(30);
  const outer = inner.map((p, i) => {
    const t = inner[Math.min(inner.length - 1, i + 1)]!.clone().sub(inner[Math.max(0, i - 1)]!).normalize(), n = new THREE.Vector2(-t.y, t.x);
    if (n.dot(p.clone().sub(c)) < 0) n.negate();
    return p.clone().addScaledVector(n, thick);
  });
  return [inner, outer];
}

/** A strip of sheet metal following a line, `thick` deep and `wide` across, with its edges rounded off. */
export function band(line: Line, thick: number, wide: number, about: [number, number] = [0, 0]): THREE.BufferGeometry {
  const [inner, outer] = skin(line, thick, about), all = [...inner, ...outer.reverse()];
  // Smoothed over, so the curve catches the light in one sweep, with its edges still crisp.
  return toCreasedNormals(slab((s) => { s.moveTo(all[0]!.x, all[0]!.y); for (const p of all.slice(1)) s.lineTo(p.x, p.y); }, wide, Math.min(thick, wide) * 0.3), 0.6);
}

/**
 * Guards over the rear tires, from `z0` out to `z1` each side: a painted top, a black lip along its outer edge, and,
 * if `low` is given, an inner wall from there up, which closes the gap between the tire and the cab.
 */
export function guards(k: Kit, line: Line, about: [number, number], z0: number, z1: number, low: number | null, x = 0): void {
  const [inner] = skin(line, 0, about);
  for (const s of [1, -1]) {
    k.add(band(line, 0.08, z1 - z0, about), "#ffffff", { at: [x, 0, s * (z0 + z1) / 2] }, PAINT);
    k.add(band(line, 0.052, 0.055, about), DARK, { at: [x, 0, s * (z1 + 0.018)] }, PLASTIC);
    if (low === null) continue;
    const wall = slab((q) => { q.moveTo(inner[0]!.x, low); for (const p of inner) q.lineTo(p.x, p.y + 0.02); q.lineTo(inner[inner.length - 1]!.x, low); }, 0.035, 0.008);
    k.add(wall, "#ffffff", { at: [x, 0, s * z0] }, PAINT).add(wall, TRIM, { at: [x, -0.012, s * (z0 - 0.03)] }, PLASTIC); // and black trim on the cab side of it
  }
}

/** A small guard over a front wheel, drawn about its axle, on a stay down to the hub. It turns with the wheel. */
export function frontGuard(k: Kit, r: number, wide: number, side: number, paint: boolean): void {
  const line: Line = [[-r * 0.86, r * 0.62], [-r * 0.5, r * 0.94], [0, r * 1.02], [r * 0.5, r * 0.94], [r * 0.86, r * 0.62]];
  k.add(band(line, 0.035, wide), paint ? "#ffffff" : DARK, {}, paint ? PAINT : PLASTIC);
  if (paint) k.add(band(line, 0.05, 0.05), DARK, { at: [0, 0, side * (wide / 2 + 0.015)] }, PLASTIC);
  const z = -side * (wide / 2 + 0.03);
  k.box(0.09, 0.05, 0.1, DARK, { at: [0, r * 1.02, z + side * 0.05] }, IRON).bar([0, r * 1.02, z], [-0.06, r * 0.12, z - side * 0.06], 0.024, HOUSING, IRON);
}

/** A front axle: the differential in the middle, a tube out to each wheel, the pins they steer on and the rod that joins them. */
export function frontAxle(k: Kit, x: number, y: number, half: number, size = 1): void {
  k.add(new THREE.SphereGeometry(0.17 * size, 16, 12), HOUSING, { at: [x, y, 0], scale: [1, 0.95, 1.15] }, IRON);
  k.tube(0.17 * size, 0.17 * size, 0.05, BLOCK, { at: [x + 0.14 * size, y, 0], rot: [0, 0, Math.PI / 2] }, IRON, 18);
  k.round(0.26 * size, 0.16 * size, 0.34 * size, 0.04, HOUSING, { at: [x, y + 0.17 * size, 0] }, IRON);
  for (const s of [1, -1]) {
    k.tube(0.075 * size, 0.115 * size, half - 0.12, HOUSING, { at: [x, y, s * (half - 0.12) / 2], rot: [-s * Math.PI / 2, 0, 0] }, IRON);
    k.tube(0.085 * size, 0.085 * size, 0.25 * size, BLOCK, { at: [x, y, s * (half - 0.11)] }, IRON).tube(0.04, 0.04, 0.3 * size, "#8b8b86", { at: [x, y, s * (half - 0.11)] }, STEEL, 8);
    // Steering arm back to the tie rod, and the ram that pushes it.
    k.bar([x, y - 0.05, s * (half - 0.11)], [x - 0.24 * size, y - 0.06, s * (half - 0.2)], 0.03, HOUSING, IRON);
    k.bar([x - 0.14 * size, y + 0.04, s * 0.14], [x - 0.19 * size, y + 0.02, s * (half - 0.28)], 0.034, BLOCK, IRON).bar([x - 0.19 * size, y + 0.02, s * (half - 0.28)], [x - 0.23 * size, y - 0.03, s * (half - 0.2)], 0.018, SILVER, STEEL);
  }
  k.bar([x - 0.24 * size, y - 0.06, -(half - 0.2)], [x - 0.24 * size, y - 0.06, half - 0.2], 0.02, "#55585a", STEEL);
}

/** The engine's sides, seen under the hood between the front and back wheels: block, sump, filters and pipes, from `x0` to `x1`, its crank at height `y`. */
export function engine(k: Kit, x0: number, x1: number, y: number, half: number): void {
  const long = x1 - x0, mid = (x0 + x1) / 2;
  k.round(long, 0.34, half * 2, 0.05, BLOCK, { at: [mid, y, 0] }, IRON).round(long * 0.66, 0.17, half * 1.5, 0.05, SHADOW, { at: [mid - long * 0.04, y - 0.24, 0] }, IRON);
  for (const s of [1, -1]) {
    for (let i = 0; i < 5; i++) k.box(0.028, 0.26, 0.018, HOUSING, { at: [x0 + long * (0.12 + i * 0.19), y - 0.01, s * (half + 0.006)] }, IRON);
    for (let i = 0; i < 6; i++) k.tube(0.011, 0.011, 0.02, "#8b8b86", { at: [x0 + long * (0.08 + i * 0.167), y - 0.15, s * (half + 0.01)], rot: [Math.PI / 2, 0, 0] }, STEEL, 6);
  }
  // Filters on the left, and the turbo's pipes on the right.
  for (const [f, hex] of [[0.3, "#d8d5cb"], [0.48, "#1b1b1c"]] as const) k.tube(0.055, 0.055, 0.19, hex, { at: [x0 + long * f, y - 0.07, -(half + 0.06)] }, { rough: 0.4 }, 14).tube(0.062, 0.062, 0.04, HOUSING, { at: [x0 + long * f, y + 0.045, -(half + 0.06)] }, IRON, 14);
  k.bar([x0 + long * 0.1, y + 0.1, half + 0.05], [x0 + long * 0.72, y + 0.1, half + 0.05], 0.05, "#2f3133", { metal: 0.4, rough: 0.55 }, 10).bar([x0 + long * 0.72, y + 0.1, half + 0.05], [x0 + long * 0.86, y - 0.1, half + 0.05], 0.05, "#2f3133", { metal: 0.4, rough: 0.55 }, 10)
    .add(new THREE.TorusGeometry(0.06, 0.035, 8, 16), "#6d7072", { at: [x0 + long * 0.1, y + 0.02, half + 0.05] }, STEEL);
}

/** A molded fuel or oil tank, with the seam round it, a strap at each end and a filler cap. */
export function tank(k: Kit, x: number, y: number, z: number, long: number, tall: number, deep: number): void {
  k.round(long, tall, deep, Math.min(tall, deep) * 0.3, "#202325", { at: [x, y, z] }, PLASTIC).round(long + 0.008, 0.012, deep + 0.008, 0.004, SHADOW, { at: [x, y - tall * 0.08, z] }, PLASTIC);
  for (const s of [1, -1]) k.round(0.045, tall + 0.016, deep + 0.016, 0.012, HOUSING, { at: [x + s * long * 0.3, y, z] }, IRON);
  k.tube(0.05, 0.05, 0.035, "#c9ccca", { at: [x - long * 0.08, y + tall / 2 + 0.012, z] }, STEEL, 14);
}

/** Steps up to the door on the left: treads between two side plates, from near the ground to the floor. `z` is the outer edge. */
export function steps(k: Kit, x: number, floor: number, z: number, wide: number, n: number): void {
  const low = 0.36, rise = (floor - low) / n;
  for (let i = 0; i < n; i++) {
    const y = low + i * rise, out = z + i * 0.035;
    k.box(wide, 0.028, 0.19, "#4a4f52", { at: [x, y, out + 0.1] }, IRON).box(wide, 0.018, 0.024, SILVER, { at: [x, y + 0.012, out + 0.012] }, STEEL);
  }
  for (const s of [1, -1]) k.bar([x + (s * wide) / 2, low - 0.04, z + 0.1], [x + (s * wide) / 2, floor, z + 0.1 + n * 0.035], 0.026, HOUSING, IRON);
}

/** The joint a tractor bends at: two yokes and their pins, one above the other, and the shaft through. */
export function joint(k: Kit, x: number): void {
  for (const [y, t] of [[0.66, 0.11], [1.3, 0.13]] as const) {
    k.round(0.62, t, 0.46, 0.04, HOUSING, { at: [x - 0.2, y, 0] }, IRON).round(0.46, t * 0.7, 0.34, 0.03, BLOCK, { at: [x + 0.14, y + t * 0.75, 0] }, IRON);
    k.tube(0.12, 0.12, t + 0.12, CAST, { at: [x, y + t * 0.3, 0] }, IRON, 20).tube(0.055, 0.055, t + 0.17, SILVER, { at: [x, y + t * 0.3, 0] }, STEEL, 14);
  }
  k.tube(0.09, 0.09, 1.1, "#55585a", { at: [x, 0.98, 0], rot: [0, 0, Math.PI / 2] }, STEEL).tube(0.14, 0.14, 0.14, HOUSING, { at: [x - 0.36, 0.98, 0], rot: [0, 0, Math.PI / 2] }, IRON).tube(0.14, 0.14, 0.14, HOUSING, { at: [x + 0.36, 0.98, 0], rot: [0, 0, Math.PI / 2] }, IRON);
}
