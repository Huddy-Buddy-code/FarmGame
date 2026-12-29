/** The shapes of the tractor and combine, and the parts they share: cab glass, hoods, radial tires. */
import * as THREE from "three";
import { Kit } from "../kit";
import type { Finish } from "../kit";
import { BASE, BLACK, CAST, IRON, PAINT, REAR_R, RUBBER, STEEL } from "./machines";
import type { TractorShape } from "./machines";
import { rowHood } from "./hood";

export const PLASTIC: Finish = { rough: 0.55 }, SILVER = "#c9ccca", DARK = "#212426", LED = "#f4f8ff";

/** Clear enough to see the driver, with the sky on it. */
export const glass = new THREE.MeshStandardMaterial({ color: "#34505a", roughness: 0.04, metalness: 0.35, transparent: true, opacity: 0.55, depthWrite: false, envMapIntensity: 3.5, side: THREE.DoubleSide });

/** A cab's windows, stacked up from rows of [height, back, front, half the width]. */
export type Rows = [number, number, number, number][];
export function loft(rows: Rows): THREE.Mesh {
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
    quad([b0, y0, -w0], [b0, y0, w0], [b1, y1, w1], [b1, y1, -w1]); quad([a0, y0, -w0], [a0, y0, w0], [a1, y1, w1], [a1, y1, -w1]);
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

/** What finishes a tractor's windows: rounded corners where the posts bend, sills, seals round the big panes, door handles and a wiper. */
export function trim(k: Kit, rows: Rows, r: number, door: number): void {
  const [low, bend, wide, top] = rows as [Rows[0], Rows[0], Rows[0], Rows[0]], SEAL = "#0d0e0f";
  for (const [y, a, b, w] of [bend, wide]) for (const s of [1, -1]) for (const x of [a, b]) k.add(new THREE.IcosahedronGeometry(r * 1.02, 1), DARK, { at: [x, y, s * w] }, PLASTIC);
  for (const [y, a, b, w] of [low, top]) k.bar([b, y, -w], [b, y, w], r, DARK, PLASTIC).bar([a, y, -w], [a, y, w], r, DARK, PLASTIC);
  /** Partway up the upper panes: how far back, how far forward, how wide. */
  const at = (f: number): [number, number, number, number] => [wide[0] + (top[0] - wide[0]) * f, wide[1] + (top[1] - wide[1]) * f, wide[2] + (top[2] - wide[2]) * f, wide[3] + (top[3] - wide[3]) * f];
  const [y0, a0, b0, w0] = at(0.05), [y1, a1, b1, w1] = at(0.93), t = 0.011, inset = r * 1.5;
  for (const s of [1, -1]) {
    k.bar([b0 + 0.004, y0, s * (w0 - inset)], [b1 + 0.004, y1, s * (w1 - inset)], t, SEAL, PLASTIC, 5).bar([a0 - 0.004, y0, s * (w0 - inset)], [a1 - 0.004, y1, s * (w1 - inset)], t, SEAL, PLASTIC, 5);
    const x = bend[1] + (bend[2] - bend[1]) * (door + 0.07);
    k.box(0.15, 0.035, 0.03, SILVER, { at: [x + 0.04, bend[0] - 0.03, s * (bend[3] + 0.018)] }, STEEL).box(0.2, 0.09, 0.012, SEAL, { at: [x + 0.04, bend[0] - 0.03, s * (bend[3] + 0.002)] }, PLASTIC);
  }
  // Wiper, parked across the windshield.
  const [ym, , bm] = at(0.62), [yl, , bl] = at(0.12);
  k.bar([b0 + 0.03, y0, 0.12], [(bm + bl) / 2 + 0.035, (ym + yl) / 2, -0.07], 0.009, SEAL, PLASTIC, 5).bar([bl + 0.024, yl, -0.13], [bm + 0.024, ym, -0.02], 0.011, SEAL, PLASTIC, 5);
}

/** A row of work lights let into a roof, facing ahead or (`way` -1) behind: dark housings with bright rims. Returns their lenses. */
export function worklights(k: Kit, x: number, y: number, spots: number[], way: 1 | -1, tall = 0.075, wide = 0.15): THREE.BufferGeometry[] {
  return spots.flatMap((z) => {
    k.box(0.05, tall + 0.022, wide + 0.022, "#0d0e0f", { at: [x, y, z] }, PLASTIC).box(0.056, tall, wide, SILVER, { at: [x, y, z] }, STEEL).box(0.064, tall, 0.012, "#0d0e0f", { at: [x, y, z] }, PLASTIC);
    return [1, -1].map((s) => new THREE.BoxGeometry(0.012, tall - 0.018, wide / 2 - 0.018).translate(x + way * 0.026, y, z + (s * wide) / 4));
  });
}

/** The foot under a beacon, and on the roof ahead of it a hatch and the cooling vents. */
export function roofTop(k: Kit, x: number, y: number, long: number, wide: number): void {
  k.round(long * 0.42, 0.03, wide * 0.62, 0.012, "#0f1112", { at: [x + long * 0.16, y, 0] }, { rough: 0.18 });
  for (let i = 0; i < 6; i++) k.box(0.028, 0.022, wide * 0.62, "#4b5154", { at: [x - long * (0.16 + i * 0.05), y + 0.004, 0], rot: [0, 0, 0.5] }, { metal: 0.3, rough: 0.5 });
}
export function beaconFoot(k: Kit, x: number, y: number, z: number): void { k.tube(0.1, 0.115, 0.05, "#141618", { at: [x, y, z] }, PLASTIC, 18); }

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

/** A wide radial tire on a steel rim. `bite` is how big and deep the lugs are. */
export function radial(mat: THREE.Material, side: 1 | -1, r: number, w: number, rim: string, lugs = 20, bite = 1): THREE.Mesh {
  const k = new Kit(31), inner = r * 0.6, h = w / 2, deep = 0.042 * bite, c = r - deep;
  // The casing: nearly flat across the top, round at the shoulder, and bulging at the sides.
  const half: [number, number][] = [[inner, 0.62], [inner + 0.03, 0.84], [inner + (c - inner) * 0.3, 0.97], [inner + (c - inner) * 0.55, 1], [inner + (c - inner) * 0.78, 0.97], [c * 0.955, 0.88], [c * 0.985, 0.7], [c * 0.997, 0.4]];
  const all = [...half.map(([q, z]) => new THREE.Vector2(q, -z * h)), new THREE.Vector2(c, 0), ...half.map(([q, z]) => new THREE.Vector2(q, z * h)).reverse()];
  k.add(new THREE.LatheGeometry(all, 44).rotateX(Math.PI / 2), "#1b1c1d", {}, RUBBER).add(tread(r, w, lugs, bite, deep), "#262728", {}, RUBBER);
  // A deep rim with the center set well in, and holes round it.
  const face: [number, number][] = [[0.001, 0.02], [inner * 0.42, 0.02], [inner * 0.5, -0.03], [inner * 0.86, -0.05], [inner * 0.92, w * 0.3], [inner * 1.03, w * 0.36], [inner * 1.03, w * 0.3]];
  for (const s of [1, -1]) k.add(new THREE.LatheGeometry(face.map(([a, b]) => new THREE.Vector2(a, b)), 36).rotateX(Math.PI / 2), rim, { rot: [s * side > 0 ? 0 : Math.PI, 0, 0] }, { metal: 0.35, rough: 0.35 });
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; k.tube(inner * 0.085, inner * 0.085, 0.02, "#141516", { at: [Math.cos(a) * inner * 0.69, Math.sin(a) * inner * 0.69, -side * 0.028], rot: [Math.PI / 2, 0, 0] }, {}, 10).tube(0.017, 0.017, 0.04, "#8b8b86", { at: [Math.cos(a + 0.4) * inner * 0.33, Math.sin(a + 0.4) * inner * 0.33, side * 0.04], rot: [Math.PI / 2, 0, 0] }, STEEL, 6); }
  k.tube(inner * 0.2, inner * 0.24, 0.12, CAST, { at: [0, 0, side * 0.06], rot: [Math.PI / 2, 0, 0] }, IRON);
  return k.build(mat);
}

export function tractorShape(mat: THREE.Material): TractorShape {
  const k = new Kit(32), FRONT = 0.6;
  // Frame, gearbox and front axle.
  k.round(1.5, 0.5, 0.52, 0.06, "#2b2e30", { at: [0.35, 0.8, 0] }, IRON).round(2, 0.34, 0.42, 0.05, DARK, { at: [1.75, 0.76, 0] }, IRON);
  k.tube(0.15, 0.15, 1.3, "#2b2e30", { at: [0, REAR_R, 0], rot: [Math.PI / 2, 0, 0] }, IRON);

  const eyes = rowHood(k);

  // Cab: narrow between the tires, wide above them.
  const rows: Rows = [[1.12, -0.38, 0.98, 0.44], [1.72, -0.5, 1.05, 0.46], [1.88, -0.55, 1.06, 0.63], [2.42, -0.42, 0.9, 0.61]];
  k.round(1.5, 0.22, 0.94, 0.05, DARK, { at: [0.3, 1.04, 0] }, PLASTIC); posts(k, rows, 0.03, 0.3); trim(k, rows, 0.03, 0.3);
  k.box(1.5, 0.045, 0.05, DARK, { at: [0.25, 1.87, 0.63] }, PLASTIC).box(1.5, 0.045, 0.05, DARK, { at: [0.25, 1.87, -0.63] }, PLASTIC);
  k.round(1.82, 0.15, 1.42, 0.07, "#ffffff", { at: [0.26, 2.52, 0] }, PAINT).round(1.4, 0.09, 1.08, 0.04, "#2c3033", { at: [0.2, 2.6, 0] }, PLASTIC).round(1.86, 0.05, 1.46, 0.02, DARK, { at: [0.26, 2.44, 0] }, PLASTIC);
  for (const s of [1, -1]) {
    k.bar([0.95, 2.3, s * 0.62], [1.12, 2.26, s * 0.93], 0.014, DARK, PLASTIC).round(0.05, 0.26, 0.15, 0.02, DARK, { at: [1.13, 2.13, s * 0.96] }, PLASTIC).box(0.01, 0.21, 0.115, "#9fb0b8", { at: [1.103, 2.13, s * 0.96] }, STEEL);
  }
  for (const x of [1.165, -0.645]) k.box(0.02, 0.105, 1.24, DARK, { at: [x, 2.505, 0] }, PLASTIC);
  const roof = [...worklights(k, 1.165, 2.505, [-0.52, -0.33, 0.33, 0.52], 1), ...worklights(k, -0.645, 2.505, [-0.52, -0.33, 0.33, 0.52], -1)];
  roofTop(k, 0.12, 2.648, 1.24, 1.08); beaconFoot(k, -0.45, 2.635, -0.5);
  // Guidance dome and aerial.
  k.tube(0.13, 0.16, 0.08, "#e9e7df", { at: [0.86, 2.68, 0] }, { rough: 0.35 }, 22).bar([-0.5, 2.6, 0.5], [-0.62, 3.05, 0.5], 0.006, BLACK);
  // Inside: seat, armrest, screen and column.
  k.round(0.42, 0.12, 0.46, 0.05, "#2a2d30", { at: [-0.02, 1.28, 0] }, PLASTIC).round(0.1, 0.55, 0.44, 0.045, "#2a2d30", { at: [-0.26, 1.56, 0], rot: [0, 0, 0.13] }, PLASTIC).round(0.4, 0.07, 0.1, 0.03, "#2a2d30", { at: [0.14, 1.5, 0.29] }, PLASTIC);
  k.box(0.02, 0.17, 0.23, "#5fa6c9", { at: [0.52, 1.72, 0.32], rot: [0, 0.5, 0] }, { rough: 0.1 }).bar([0.72, 1.12, 0], [0.5, 1.58, 0], 0.03, DARK, PLASTIC);

  // Guards over the rear tires, tail lights, steps and tanks.
  for (const s of [1, -1]) {
    k.add(arch(0.9, 0.56, 0.42, 2.72), "#ffffff", { at: [0, REAR_R, s * 0.74] }, PAINT).add(arch(0.935, 0.07, 0.42, 2.72), DARK, { at: [0, REAR_R, s * 1.0] }, PLASTIC);
    k.box(0.05, 0.09, 0.2, "#a11d16", { at: [-0.8, 1.32, s * 0.78], rot: [0, 0, 0.6] }, { rough: 0.2 });
    k.round(0.62, 0.42, 0.24, 0.09, DARK, { at: [1.27, 0.7, s * 0.36] }, PLASTIC);
  }
  for (let i = 0; i < 4; i++) k.box(0.34, 0.03, 0.2, "#3f4447", { at: [0.98, 0.34 + i * 0.22, -0.62 + i * 0.03] }, IRON); for (const x of [0.8, 1.16]) k.bar([x, 0.3, -0.72], [x, 1.1, -0.6], 0.016, DARK, IRON);
  // Exhaust ahead of the right-hand post, clear of the roof.
  k.tube(0.075, 0.075, 0.85, "#5a5e60", { at: [1.31, 1.8, 0.45] }, STEEL).tube(0.045, 0.045, 0.6, SILVER, { at: [1.31, 2.47, 0.45] }, STEEL).tube(0.045, 0.045, 0.1, SILVER, { at: [1.34, 2.79, 0.45], rot: [0, 0, -0.6] }, STEEL);
  // Back end: linkage tower, drawbar, hoses and the slow-vehicle sign.
  k.box(0.14, 0.36, 0.34, CAST, { at: [-0.42, 1.02, 0] }, IRON).box(0.75, 0.06, 0.09, CAST, { at: [-0.5, 0.42, 0] }, IRON).tube(0.03, 0.03, 0.2, "#aaaaa6", { at: [-0.45, 0.72, 0], rot: [0, 0, Math.PI / 2] }, STEEL);
  for (let i = 0; i < 4; i++) k.tube(0.025, 0.025, 0.06, ["#b3261a", "#2f6f9f", "#3e7a45", "#d9a032"][i]!, { at: [-0.51, 1.1, -0.12 + i * 0.08], rot: [0, 0, Math.PI / 2] }, { rough: 0.4 }, 8);
  k.add(new THREE.CylinderGeometry(0.17, 0.17, 0.015, 3).rotateY(Math.PI / 2), "#ee5a1c", { at: [-0.56, 1.52, 0.3], rot: [0, 0, Math.PI / 2] }, { rough: 0.5 });

  const steering = new Kit().add(new THREE.TorusGeometry(0.17, 0.018, 8, 26), BLACK, {}, { rough: 0.5 }).box(0.32, 0.02, 0.014, BLACK).tube(0.045, 0.045, 0.03, BLACK, { rot: [Math.PI / 2, 0, 0] }).build(mat);
  const col = new THREE.Group(), tilt = new THREE.Group();
  col.position.set(0.48, 1.61, 0); col.rotation.y = -Math.PI / 2; tilt.rotation.x = -0.85; tilt.add(steering); col.add(tilt);

  const wheels: TractorShape["wheels"] = [];
  for (const s of [1, -1] as const) {
    const rear = radial(mat, s, REAR_R, 0.5, SILVER), front = radial(mat, s, FRONT, 0.36, SILVER, 18), pivot = new THREE.Group();
    rear.position.set(0, REAR_R, s * 0.74); pivot.position.set(BASE, FRONT, s * 0.66);
    pivot.add(front, new Kit().add(arch(0.65, 0.34, 0.75, 2.75, 0.025), DARK, {}, PLASTIC).build(mat));
    wheels.push({ rear, pivot, front });
  }
  const axle = new Kit().round(0.2, 0.2, 1.1, 0.05, CAST, { at: [BASE, FRONT, 0] }, IRON).tube(0.09, 0.09, 1.2, CAST, { at: [BASE, FRONT, 0], rot: [Math.PI / 2, 0, 0] }, IRON).build(mat);
  // Headlights in the nose, and work lights along the roof, front and back.
  const lenses = [...eyes, ...roof];
  return { body: [k.build(mat), col, loft(rows)], still: [axle], wheels, rearR: REAR_R, frontR: FRONT, steering, lenses, 
    lamps: { ahead: [[2.9, 1.25, 0.125], [2.9, 1.25, -0.125], [1.26, 2.5, 0.41], [1.26, 2.5, -0.41]], far: [[2.85, 1.3, 0], [15, 0, 0]], near: [[1.25, 2.5, 0], [6.5, 0, 0]],
      back: [[-0.74, 2.5, 0.42], [-4.2, 0, 1.7]], tail: [-0.84, 1.33, 0.78], beacons: [[-0.45, 2.7, -0.5]] },
    exhaust: [1.37, 2.85, 0.45], seat: { x: 0, y: 1.36 }, name: { x: 1.66, y: 1.405, out: 0.336, taper: 0.014, size: 1 } };
}

/** The combine, from the axle up. World size. Returns its windows. */
export function combineShape(k: Kit): THREE.Mesh {
  const rows: Rows = [[1.86, 0.12, 1.5, 0.8], [2.3, 0.1, 1.86, 0.9], [3.42, 0.16, 1.98, 0.92]];
  // Chassis and the wide body, arched over the drive wheels.
  k.box(5.6, 0.36, 1.1, CAST, { at: [-2.2, 1.0, 0] }, IRON).tube(0.2, 0.2, 2.3, CAST, { at: [0, 1.08, 0], rot: [Math.PI / 2, 0, 0] }, IRON).round(5, 1.1, 1.7, 0.08, "#2a2d2f", { at: [-2.3, 1.75, 0] }, IRON);
  k.add(slab((s) => {
    s.moveTo(-1.2, 1.35); s.quadraticCurveTo(-1.1, 2.12, -0.2, 2.2); s.lineTo(0.08, 2.2); s.lineTo(0.08, 3.05); s.lineTo(-0.15, 3.22);
    s.lineTo(-3.2, 3.22); s.bezierCurveTo(-4.4, 3.2, -5.3, 3.0, -5.62, 2.35); s.lineTo(-5.6, 1.95); s.bezierCurveTo(-4.4, 1.9, -2.6, 1.75, -1.2, 1.35);
  }, 2.5, 0.12), "#ffffff", {}, PAINT);
  k.add(slab((s) => { s.moveTo(-1.3, 1.22); s.lineTo(-1.2, 1.75); s.lineTo(-5.56, 2.3); s.lineTo(-5.7, 1.7); s.lineTo(-5.2, 1.2); s.lineTo(-3.4, 1.25); }, 2.38, 0.08), DARK, {}, PLASTIC);
  k.box(1.1, 0.65, 1.5, "#2a2c2e", { at: [-5.35, 1.35, 0], rot: [0, 0, 0.45] }, IRON); // chopper
  for (const s of [1, -1]) {
    for (const x of [-1.62, -3.3]) k.box(0.018, 1.05, 0.02, "#6f7375", { at: [x, 2.55, s * 1.25] }, { rough: 0.6 });
    for (let i = 0; i < 6; i++) k.box(1.15, 0.035, 0.02, DARK, { at: [-4.15, 2.45 + i * 0.09, s * 1.252] }, PLASTIC);
    k.box(0.05, 0.3, 0.12, "#a11d16", { at: [-5.7, 2.15, s * 1.02] }, { rough: 0.2 });
    // Tank walls folded open above the roof.
    k.box(2.5, 0.72, 0.04, "#2c3033", { at: [-1.15, 3.55, s * 0.98], rot: [s * 0.24, 0, 0] }, PLASTIC).box(0.04, 0.72, 2, "#2c3033", { at: [-1.15 + s * 1.27, 3.55, 0], rot: [0, 0, -s * 0.2] }, PLASTIC);
  }
  k.box(2.45, 0.06, 1.8, "#3a3d3f", { at: [-1.15, 3.25, 0] }, IRON);
  // Engine deck, exhaust and rails.
  k.round(1.7, 0.3, 1.9, 0.08, "#2c3033", { at: [-3.7, 3.28, 0] }, PLASTIC).tube(0.09, 0.09, 0.5, SILVER, { at: [-3.4, 3.65, -0.5] }, STEEL).tube(0.075, 0.075, 0.2, SILVER, { at: [-3.45, 3.95, -0.5], rot: [0, 0, 0.6] }, STEEL).tube(0.2, 0.2, 0.3, BLACK, { at: [-4.1, 3.55, 0.4] }, PLASTIC);
  for (const s of [1, -1]) k.bar([-2.9, 3.4, s * 0.98], [-2.9, 3.95, s * 0.98], 0.022, DARK, IRON).bar([-4.4, 3.35, s * 0.98], [-4.4, 3.9, s * 0.98], 0.022, DARK, IRON).bar([-4.4, 3.9, s * 0.98], [-2.9, 3.95, s * 0.98], 0.022, DARK, IRON);
  // Cab: nearly all glass, out over the head.
  k.round(1.55, 0.3, 1.66, 0.08, DARK, { at: [0.85, 1.74, 0] }, PLASTIC); posts(k, rows, 0.04, 0.25);
  k.round(2.3, 0.2, 2.06, 0.09, "#ffffff", { at: [1.08, 3.53, 0] }, PAINT).round(2.34, 0.07, 2.1, 0.03, DARK, { at: [1.08, 3.42, 0] }, PLASTIC).tube(0.17, 0.2, 0.1, "#e9e7df", { at: [1.7, 3.68, 0] }, { rough: 0.35 }, 22);
  k.round(0.55, 0.16, 0.6, 0.06, "#2a2d30", { at: [0.62, 2.22, 0] }, PLASTIC).round(0.13, 0.72, 0.56, 0.06, "#2a2d30", { at: [0.32, 2.58, 0], rot: [0, 0, 0.12] }, PLASTIC).bar([1.35, 1.9, 0], [1.2, 2.5, 0], 0.04, DARK, PLASTIC).box(0.03, 0.24, 0.32, "#5fa6c9", { at: [1.3, 2.62, 0.42], rot: [0, 0.5, 0] }, { rough: 0.1 });
  for (const s of [1, -1]) {
    k.tube(0.022, 0.03, 0.44, DARK, { at: [0.5, 3.83, s * 0.86] }, IRON).bar([1.95, 3.35, s * 0.9], [2.1, 3.25, s * 1.32], 0.02, DARK, PLASTIC).round(0.07, 0.4, 0.22, 0.03, DARK, { at: [2.12, 3.05, s * 1.36] }, PLASTIC);
    for (const z of [0.35, 0.62, 0.88]) k.box(0.06, 0.09, 0.2, LED, { at: [2.23, 3.53, s * z] }, { rough: 0.15 });
  }
  // Platform over the wheel, and the ladder down ahead of it.
  k.box(1.5, 0.05, 0.6, "#3f4447", { at: [0.75, 2.1, -1.22] }, IRON); for (const x of [1.15, 1.55]) k.bar([x, 2.1, -1.5], [x + 0.1, 0.55, -1.62], 0.025, DARK, IRON);
  for (let i = 0; i < 5; i++) k.box(0.42, 0.03, 0.16, "#3f4447", { at: [1.44 - i * 0.02, 0.62 + i * 0.32, -1.61 + i * 0.02] }, IRON);
  k.bar([0, 3.0, -1.5], [1.1, 3.0, -1.5], 0.022, DARK, IRON).bar([0, 3.0, -1.5], [0, 2.1, -1.5], 0.022, DARK, IRON).bar([1.1, 3.0, -1.5], [1.1, 2.1, -1.5], 0.022, DARK, IRON);
  k.box(0.16, 0.16, 1.9, CAST, { at: [-4.2, 0.66, 0] }, IRON).box(0.5, 0.4, 0.3, CAST, { at: [-4.2, 0.9, 0] }, IRON);
  k.add(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 3).rotateY(Math.PI / 2), "#ee5a1c", { at: [-5.78, 2.35, 0.5], rot: [0, 0, Math.PI / 2] }, { rough: 0.5 });
  return loft(rows);
}
