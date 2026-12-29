/** The shape of the small tractor, and the parts the machines share: cab glass, hoods, radial tires. */
import * as THREE from "three";
import { Kit } from "../kit";
import type { Finish } from "../kit";
import { BASE, CAST, IRON, REAR_R, RUBBER, STEEL } from "./machines";
import type { TractorShape } from "./machines";
import { rowHood } from "./hood";
import { backEnd, tailLights } from "./rear";
import { cab, exhaust } from "./cab";
import { engine, frontAxle, frontGuard, guards, steps, tank } from "./chassis";
import { wheel } from "./wheels";

export const PLASTIC: Finish = { rough: 0.55 }, SILVER = "#c9ccca", DARK = "#212426", LED = "#f4f8ff";

/** Clear enough to see the driver, with the sky on it. */
export const glass = new THREE.MeshStandardMaterial({ color: "#34505a", roughness: 0.04, metalness: 0.35, transparent: true, opacity: 0.55, depthWrite: false, envMapIntensity: 3.5, side: THREE.DoubleSide });

/** A cab's windows, stacked up from rows of [height, back, front, half the width]. */
export type Rows = [number, number, number, number][];
/** `bow`: how far the windshield curves out in the middle. */
export function loft(rows: Rows, bow = 0): THREE.Mesh {
  const v: number[] = [], n: number[] = [], mid = new THREE.Vector3((rows[0]![1] + rows[0]![2]) / 2, (rows[0]![0] + rows[rows.length - 1]![0]) / 2, 0);
  // The panes are flat, but lit as if they bowed out a little, so the sky slides across them as it does on real glass.
  const quad = (...p: [number, number, number][]): void => {
    const q = p.map((c) => new THREE.Vector3(...c)), c = q.reduce((s, e) => s.add(e), new THREE.Vector3()).divideScalar(4), size = c.distanceTo(q[0]!);
    const flat = q[1]!.clone().sub(q[0]!).cross(q[2]!.clone().sub(q[0]!)).normalize(), way = flat.dot(c.clone().sub(mid)) < 0 ? -1 : 1;
    for (const i of [0, 1, 2, 0, 2, 3]) { const e = q[i]!; v.push(e.x, e.y, e.z); n.push(...flat.clone().addScaledVector(e.clone().sub(c), (way * 0.32) / size).normalize().toArray()); }
  };
  for (let i = 1; i < rows.length; i++) {
    const [y0, a0, b0, w0] = rows[i - 1]!, [y1, a1, b1, w1] = rows[i]!;
    for (const s of [1, -1]) quad([a0, y0, s * w0], [b0, y0, s * w0], [b1, y1, s * w1], [a1, y1, s * w1]);
    if (bow) for (let j = 0; j < 8; j++) {
      const f = j / 4 - 1, g = f + 0.25, out = (q: number): number => bow * (1 - q * q), lean = (b0 - b1) / (y1 - y0);
      for (const [y, b, w, q] of [[y0, b0, w0, f], [y0, b0, w0, g], [y1, b1, w1, g], [y0, b0, w0, f], [y1, b1, w1, g], [y1, b1, w1, f]] as const) { v.push(b + out(q), y, q * w); n.push(...new THREE.Vector3(1, lean, (2.6 * bow * q) / w).normalize().toArray()); }
    } else quad([b0, y0, -w0], [b0, y0, w0], [b1, y1, w1], [b1, y1, -w1]);
    quad([a0, y0, -w0], [a0, y0, w0], [a1, y1, w1], [a1, y1, -w1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
  const m = new THREE.Mesh(g, glass);
  m.renderOrder = 4;
  return m;
}

/** Posts up the corners of those windows, and one behind the door. */
export function posts(k: Kit, rows: Rows, r: number, door: number): void {
  for (let i = 1; i < rows.length; i++) for (const s of [1, -1]) {
    const [y0, a0, b0, w0] = rows[i - 1]!, [y1, a1, b1, w1] = rows[i]!;
    k.bar([a0, y0, s * w0], [a1, y1, s * w1], r, DARK, PLASTIC).bar([b0, y0, s * w0], [b1, y1, s * w1], r, DARK, PLASTIC);
    k.bar([a0 + (b0 - a0) * door, y0, s * w0], [a1 + (b1 - a1) * door, y1, s * w1], r * 0.8, DARK, PLASTIC);
  }
}

/** A side view given thickness, with rounded edges. `shape` then adjusts each point. */
export function slab(outline: (s: THREE.Shape) => void, thick: number, round: number, shape?: (p: THREE.Vector3) => void): THREE.BufferGeometry {
  const o = new THREE.Shape();
  outline(o);
  const g = new THREE.ExtrudeGeometry(o, { depth: thick - round * 2, bevelEnabled: true, bevelSize: round, bevelThickness: round, bevelSegments: 4, curveSegments: 14 }).translate(0, 0, round - thick / 2);
  if (!shape) return g;
  const p = g.attributes.position!, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); shape(v); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  return g;
}

/** A guard curving over a wheel, from angle `a0` round to `a1`, with its edges rolled down. */
export function arch(r: number, w: number, a0: number, a1: number, thick = 0.035): THREE.BufferGeometry {
  const h = w / 2, e = Math.min(thick, h) * 0.5, lip = thick * 0.9, STEPS = 30, v: number[] = [], n: number[] = [];
  // Across the guard: [out to the side, up]. Up one edge, over the top, down the other and back underneath.
  const cut: [number, number][] = [[-h + e, r], [-h + e, r - lip], [-h, r - lip], [-h, r + thick * 0.45], [-h + e, r + thick], [h - e, r + thick], [h, r + thick * 0.45], [h, r - lip], [h - e, r - lip], [h - e, r]];
  const put = (i: number, [z, q]: [number, number], nz: number, nr: number): void => { const a = a0 + ((a1 - a0) * i) / STEPS, c = Math.cos(a), s = Math.sin(a); v.push(c * q, s * q, z); n.push(c * nr, s * nr, nz); };
  cut.forEach((p, j) => {
    const q = cut[(j + 1) % cut.length]!, len = Math.hypot(q[0] - p[0], q[1] - p[1]), nz = -(q[1] - p[1]) / len, nr = (q[0] - p[0]) / len;
    for (let i = 0; i < STEPS; i++) for (const [k, o] of [[i, p], [i + 1, q], [i, q], [i, p], [i + 1, p], [i + 1, q]] as const) put(k, o, nz, nr);
  });
  // Close off both ends.
  for (const [i, s] of [[0, 1], [STEPS, -1]] as const) {
    const a = i ? a1 : a0, face = (o: [number, number][]): void => { for (const m of i ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { const [z, q] = o[m]!; v.push(Math.cos(a) * q, Math.sin(a) * q, z); n.push(Math.sin(a) * s, -Math.cos(a) * s, 0); } };
    face([[-h, r], [h, r], [h - e, r + thick], [-h + e, r + thick]]); face([[-h, r - lip], [-h + e, r - lip], [-h + e, r], [-h, r]]); face([[h - e, r - lip], [h, r - lip], [h, r], [h - e, r]]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
  return g;
}

/**
 * The bars of a tractor tire's tread, all in one shape. Each starts just past the middle, sweeps back as it goes out,
 * and wraps down over the shoulder. The middle of each V meets the ground first, so mud is pushed out to the sides.
 */
function tread(r: number, w: number, lugs: number, bite: number, deep: number): THREE.BufferGeometry {
  const h = w / 2, wide = 0.026 * bite, v: number[] = [];
  // Along one bar: [out from the middle, how high its top is, how far down its foot goes, how wide].
  const run: [number, number, number, number][] = [[-0.07, r, 1.3, 0.85], [0.3, r * 0.998, 1.3, 1], [0.64, r * 0.988, 1.5, 1.08], [0.9, r * 0.958, 1.6, 1.15], [1.035, r * 0.875, 1.6, 1.1]];
  for (const s of [1, -1]) for (let i = 0; i < lugs; i++) {
    const turn = ((i + (s > 0 ? 0 : 0.5)) / lugs) * Math.PI * 2;
    const rings = run.map(([f, top, foot, fat]) => {
      const back = turn + (Math.max(0, f) * h * (1.05 - 0.3 * f)) / r;
      // Foot, top, top, foot: the sides slope, as molded rubber does.
      return ([[-1.5, top - deep * foot], [-0.85, top], [0.85, top], [1.5, top - deep * foot]] as const).map(([side, q]) => { const a = back + (side * wide * fat) / r; return [Math.cos(a) * q, Math.sin(a) * q, s * (q === top ? f : Math.min(f, 0.93)) * h] as const; });
    });
    const quad = (...p: (readonly [number, number, number])[]): void => { for (const m of s > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) v.push(...p[m]!); };
    for (let j = 1; j < rings.length; j++) for (let m = 0; m < 3; m++) quad(rings[j - 1]![m]!, rings[j]![m]!, rings[j]![m + 1]!, rings[j - 1]![m + 1]!);
    const [a, z] = [rings[0]!, rings[rings.length - 1]!];
    quad(a[0]!, a[1]!, a[2]!, a[3]!); quad(z[3]!, z[2]!, z[1]!, z[0]!);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
  return g;
}

/** The rubber: casing and tread, out to radius `r`, `w` wide, on a rim of radius `inner`. */
export function tire(k: Kit, r: number, w: number, inner: number, lugs: number, bite: number): void {
  const h = w / 2, deep = 0.042 * bite, c = r - deep;
  // The casing: nearly flat across the top, round at the shoulder, and bulging at the sides.
  const half: [number, number][] = [[inner, 0.62], [inner + 0.03, 0.84], [inner + (c - inner) * 0.3, 0.97], [inner + (c - inner) * 0.55, 1], [inner + (c - inner) * 0.78, 0.97], [c * 0.955, 0.88], [c * 0.985, 0.7], [c * 0.997, 0.4]];
  const all = [...half.map(([q, z]) => new THREE.Vector2(q, -z * h)), new THREE.Vector2(c, 0), ...half.map(([q, z]) => new THREE.Vector2(q, z * h)).reverse()];
  k.add(new THREE.LatheGeometry(all, 44).rotateX(Math.PI / 2), "#1b1c1d", {}, RUBBER).add(tread(r, w, lugs, bite, deep), "#262728", {}, RUBBER);
}

/** A wide radial tire on a steel rim, as the tools and combines wear. `bite` is how big and deep the lugs are. Tractors' own wheels are in wheels.ts. */
export function radial(mat: THREE.Material, side: 1 | -1, r: number, w: number, rim: string, lugs = 20, bite = 1): THREE.Mesh {
  const k = new Kit(31), inner = r * 0.6;
  tire(k, r, w, inner, lugs, bite);
  // A deep rim with the center set well in, and holes round it.
  const face: [number, number][] = [[0.001, 0.02], [inner * 0.42, 0.02], [inner * 0.5, -0.03], [inner * 0.86, -0.05], [inner * 0.92, w * 0.3], [inner * 1.03, w * 0.36], [inner * 1.03, w * 0.3]];
  for (const s of [1, -1]) k.add(new THREE.LatheGeometry(face.map(([a, b]) => new THREE.Vector2(a, b)), 36).rotateX(Math.PI / 2), rim, { rot: [s * side > 0 ? 0 : Math.PI, 0, 0] }, { metal: 0.35, rough: 0.35 });
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; k.tube(inner * 0.085, inner * 0.085, 0.02, "#141516", { at: [Math.cos(a) * inner * 0.69, Math.sin(a) * inner * 0.69, -side * 0.028], rot: [Math.PI / 2, 0, 0] }, {}, 10).tube(0.017, 0.017, 0.04, "#8b8b86", { at: [Math.cos(a + 0.4) * inner * 0.33, Math.sin(a + 0.4) * inner * 0.33, side * 0.04], rot: [Math.PI / 2, 0, 0] }, STEEL, 6); }
  k.tube(inner * 0.2, inner * 0.24, 0.12, CAST, { at: [0, 0, side * 0.06], rot: [Math.PI / 2, 0, 0] }, IRON);
  return k.build(mat);
}

export function tractorShape(mat: THREE.Material): TractorShape {
  const k = new Kit(32), FRONT = 0.6, RIM = "#aeb2b0";
  // Gearbox, engine and the casting that carries the front axle.
  k.round(1.5, 0.5, 0.48, 0.09, "#2b2e30", { at: [0.35, 0.8, 0] }, IRON).tube(0.15, 0.15, 1.3, "#2b2e30", { at: [0, REAR_R, 0], rot: [Math.PI / 2, 0, 0] }, IRON);
  engine(k, 1.08, 2.28, 0.72, 0.2);
  k.round(0.62, 0.36, 0.36, 0.07, "#2b2e30", { at: [2.44, 0.76, 0] }, IRON).tube(0.035, 0.035, 1.3, "#55585a", { at: [1.66, 0.43, 0], rot: [0, 0, Math.PI / 2] }, STEEL, 10);

  const eyes = rowHood(k);

  const c = cab(k, mat, {
    rows: [[1.12, -0.38, 1.0, 0.45], [1.5, -0.46, 1.04, 0.49], [1.88, -0.54, 1.06, 0.57], [2.62, -0.44, 0.94, 0.56]], door: 0.3,
    roof: { x0: -0.64, x1: 1.16, half: 0.72, corner: 0.22, bow: 0.06, y: 2.6 }, lamps: [0.3, 0.47], beacons: [-0.48], seat: { x: 0, y: 1.36 },
  });

  // Guards over the rear tires, tanks, and the steps up to the door.
  guards(k, [[0.9, 1.3], [0.8, 1.51], [0.55, 1.72], [0.25, 1.79], [-0.25, 1.79], [-0.6, 1.71], [-0.83, 1.52], [-0.92, 1.27]], [0, REAR_R], 0.575, 1.01, 1.1); // inner side just clear of the glass
  tank(k, 1.2, 0.8, -0.36, 0.68, 0.5, 0.27); tank(k, 1.2, 0.82, 0.36, 0.6, 0.44, 0.24);
  steps(k, 1.08, 1.08, -0.72, 0.32, 3); k.box(0.36, 0.03, 0.2, "#4a4f52", { at: [1.08, 1.09, -0.55] }, IRON);
  const smoke = exhaust(k, 1.12, 0.5, 1.2, 1.9, 0.1, [[1.09, 2.36, 0.64], [1.0, 2.47, 0.73]]);
  tailLights(k, -0.98, 1.42, 0.69); backEnd(k, REAR_R, 0.49, 1.12, [-0.6, 1.52, 0.3]);

  const wheels: TractorShape["wheels"] = [];
  for (const s of [1, -1] as const) {
    const rear = wheel(mat, s, REAR_R, 0.5, RIM, 20, 1, "axle"), front = wheel(mat, s, FRONT, 0.36, RIM, 18, 1, "gear"), pivot = new THREE.Group(), over = new Kit();
    rear.position.set(0, REAR_R, s * 0.74); pivot.position.set(BASE, FRONT, s * 0.72);
    frontGuard(over, 0.66, 0.34, s, false);
    pivot.add(front, over.build(mat));
    wheels.push({ rear, pivot, front });
  }
  const axle = new Kit();
  frontAxle(axle, BASE, FRONT, 0.72);
  return { body: [k.build(mat), c.col, c.glass], still: [axle.build(mat)], wheels, rearR: REAR_R, frontR: FRONT, steering: c.steering, lenses: [...eyes, ...c.lenses],
    lamps: { ahead: [[2.9, 1.25, 0.125], [2.9, 1.25, -0.125], [1.24, 2.67, 0.39], [1.24, 2.67, -0.39]], far: [[2.85, 1.3, 0], [15, 0, 0]], near: [[1.25, 2.67, 0], [6.5, 0, 0]],
      back: [[-0.72, 2.67, 0.39], [-4.2, 0, 1.7]], tail: [-1.01, 1.42, 0.69], beacons: [[-0.47, 2.92, -0.48]] },
    exhaust: smoke, seat: { x: 0, y: 1.36 }, name: { x: 1.66, y: 1.405, out: 0.336, taper: 0.014, size: 1 } };
}
