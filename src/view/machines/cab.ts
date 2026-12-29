/** The tractors' cab: glass and posts, a molded roof with its lights, mirrors, the seat and wheel inside, and the exhaust up the front corner. */
import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Kit } from "../kit";
import type { Finish } from "../kit";
import { BLACK, IRON, PAINT, STEEL } from "./machines";
import { DARK, PLASTIC, SILVER, loft } from "./shapes";
import type { Rows } from "./shapes";

const SEAL = "#0d0e0f", SEAT = "#2a2d30", GLOSSY: Finish = { rough: 0.25 }, MIRROR = "#9fb0b8";
/** Satin black, for the exhaust. */
const SOOTY: Finish = { metal: 0.3, rough: 0.5 };
type V3 = [number, number, number];

/** A roof seen from above: from `x0` to `x1`, half as wide as `half`, its corners rounded, and its front and back bowed. */
export interface Roof { x0: number; x1: number; half: number; corner: number; bow: number; /** Where its underside is. */ y: number }

/** Points round that outline, drawn in by `inset`. */
function outline(r: Roof, inset: number): [number, number][] {
  const a = r.x0 + inset, b = r.x1 - inset, h = r.half - inset, c = Math.max(0.02, r.corner - inset), out: [number, number][] = [];
  const bend = (z: number): number => r.bow * (1 - Math.min(1, (z / r.half) ** 2));
  const corner = (cx: number, cz: number, from: number, way: 1 | -1): void => {
    for (let i = 0; i <= 5; i++) { const t = from + (i / 5) * (Math.PI / 2), z = cz + Math.sin(t) * c; out.push([cx + Math.cos(t) * c + way * bend(z), z]); }
  };
  const edge = (x: number, from: number, to: number, way: 1 | -1): void => { for (let i = 1; i < 6; i++) { const z = from + ((to - from) * i) / 6; out.push([x + way * bend(z), z]); } };
  corner(b - c, h - c, 0, 1); corner(a + c, h - c, Math.PI / 2, -1); edge(a, h - c, c - h, -1);
  corner(a + c, c - h, Math.PI, -1); corner(b - c, c - h, Math.PI * 1.5, 1); edge(b, c - h, h - c, 1);
  return out;
}

/** A rounded shape built up in rings of [height, how far drawn in], closed underneath, or domed over up to `crown`. */
export function molded(r: Roof, levels: [number, number][], ends: { under?: boolean; crown?: number }): THREE.BufferGeometry {
  const rings = levels.map(([y, inset]) => outline(r, inset).map(([x, z]) => new THREE.Vector3(x, y, z))), v: number[] = [];
  const tri = (...p: THREE.Vector3[]): void => { for (const q of p) v.push(q.x, q.y, q.z); };
  const n = rings[0]!.length, mid = (r.x0 + r.x1) / 2;
  for (let i = 1; i < rings.length; i++) for (let j = 0; j < n; j++) {
    const a = rings[i - 1]![j]!, b = rings[i - 1]![(j + 1) % n]!, c = rings[i]![(j + 1) % n]!, d = rings[i]![j]!;
    tri(a, d, c); tri(a, c, b);
  }
  const low = rings[0]!, high = rings[rings.length - 1]!;
  if (ends.under) { const m = new THREE.Vector3(mid, levels[0]![0], 0); for (let j = 0; j < n; j++) tri(m, low[j]!, low[(j + 1) % n]!); }
  if (ends.crown !== undefined) { const m = new THREE.Vector3(mid, ends.crown, 0); for (let j = 0; j < n; j++) tri(m, high[(j + 1) % n]!, high[j]!); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  return toCreasedNormals(g, 0.75);
}

/**
 * The roof: a dark band with work lights let into it front and back, a painted cap domed over that, and on top a hatch,
 * vents, the guidance receiver, aerials and beacons. `lamps` are how far out each light sits. Returns the lenses.
 * With `stalks`, the beacons stand up on them, and there are no lights at the back: there's a grain tank right behind.
 */
function roof(k: Kit, r: Roof, lamps: number[], beacons: number[], stalks = 0): THREE.BufferGeometry[] {
  const { y } = r, top = y + 0.27;
  k.add(molded(r, [[y, 0.075], [y + 0.035, 0.012], [y + 0.12, 0]], { under: true }), "#1a1c1e", {}, PLASTIC);
  k.add(molded(r, [[y + 0.118, -0.004], [y + 0.175, 0.012], [y + 0.222, 0.06], [y + 0.25, 0.15], [y + 0.264, 0.25]], { crown: top }), "#ffffff", {}, PAINT);
  const lenses: THREE.BufferGeometry[] = [];
  for (const way of stalks ? [1] as const : [1, -1] as const) for (const s of [1, -1]) for (const z of lamps) {
    const at = (way > 0 ? r.x1 : r.x0) + way * r.bow * (1 - (z / r.half) ** 2);
    k.round(0.06, 0.074, 0.135, 0.018, SEAL, { at: [at - way * 0.016, y + 0.067, s * z] }, GLOSSY);
    lenses.push(new THREE.BoxGeometry(0.012, 0.046, 0.1).translate(at + way * 0.013, y + 0.067, s * z));
  }
  const long = r.x1 - r.x0, mid = (r.x0 + r.x1) / 2;
  // A hatch set into the top, and vents behind it.
  k.add(molded({ x0: mid - long * 0.1, x1: mid + long * 0.22, half: r.half * 0.45, corner: 0.08, bow: 0, y: 0 }, [[top - 0.025, 0], [top + 0.006, 0.004], [top + 0.015, 0.028], [top + 0.015, 0.05]], { crown: top + 0.015 }), "#17191b", {}, { rough: 0.2 });
  for (let i = 0; i < 4; i++) k.box(0.022, 0.016, r.half * 0.8, "#33373a", { at: [mid - long * (0.17 + i * 0.04), top - 0.004, 0] }, PLASTIC);
  // The guidance receiver, up front.
  k.add(new THREE.LatheGeometry([[0.13, 0], [0.13, 0.025], [0.11, 0.055], [0.06, 0.072], [0.001, 0.076]].map(([a, b]) => new THREE.Vector2(a, b)), 24), "#e4e2da", { at: [r.x1 - 0.24, top - 0.022, 0] }, { rough: 0.35 });
  for (const [dz, tall] of [[0.34, 0.4], [-0.16, 0.22]] as const) k.tube(0.022, 0.03, 0.05, BLACK, { at: [r.x0 + 0.2, top, dz] }, PLASTIC, 8).bar([r.x0 + 0.2, top, dz], [r.x0 + 0.12, top + tall, dz], 0.005, BLACK, PLASTIC, 5);
  for (const z of beacons) k.tube(0.09, 0.105, 0.07, "#141618", { at: [r.x0 + 0.17, y + 0.245 + stalks, z] }, PLASTIC, 18);
  if (stalks) for (const z of beacons) k.tube(0.02, 0.024, stalks + 0.06, "#141618", { at: [r.x0 + 0.17, y + 0.22 + stalks / 2, z] }, PLASTIC, 8).tube(0.05, 0.062, 0.05, "#141618", { at: [r.x0 + 0.17, y + 0.255, z] }, PLASTIC, 12);
  return lenses;
}

export interface CabPlan {
  /** The glass: rows of [height, back, front, half the width], from the floor up to the roof. */
  rows: Rows;
  /** How far back to front the door's rear post stands. */
  door: number;
  roof: Roof;
  lamps: number[]; beacons: number[];
  /** Where the driver sits. */
  seat: { x: number; y: number };
  /** How far the windshield curves out in the middle. */
  bow?: number;
  /** Where the steering column stands, in a cab with glass to the floor and no dash. */
  column?: number;
  /** How far up on stalks its beacons stand, on a machine with something tall behind the cab. */
  stalks?: number;
}

/** Builds the cab into `k`. The glass, the wheel and the light lenses come back to be added on their own. */
export function cab(k: Kit, mat: THREE.Material, p: CabPlan): { glass: THREE.Mesh; col: THREE.Group; steering: THREE.Object3D; lenses: THREE.BufferGeometry[] } {
  const rows = p.rows, [floor, back, front, half] = rows[0]!, last = rows[rows.length - 1]!, bow = p.bow ?? 0, bend = (f: number): number => bow * (1 - f * f);
  // The tub it sits in, so there's no looking straight through underneath.
  if (bow) k.add(molded({ x0: back - 0.04, x1: front + 0.03, half: half + 0.03, corner: 0.06, bow, y: 0 }, [[floor - 0.2, 0.09], [floor - 0.15, 0.02], [floor - 0.06, 0], [floor + 0.02, 0]], { under: true, crown: floor + 0.02 }), DARK, {}, PLASTIC);
  else k.round(front - back + 0.08, 0.2, half * 2 + 0.06, 0.05, DARK, { at: [(front + back) / 2, floor - 0.07, 0] }, PLASTIC);
  // Posts: stout at the corners, slimmer behind the door.
  for (let i = 1; i < rows.length; i++) for (const s of [1, -1]) {
    const [y0, a0, b0, w0] = rows[i - 1]!, [y1, a1, b1, w1] = rows[i]!;
    k.bar([a0, y0, s * w0], [a1, y1, s * w1], 0.046, SEAL, GLOSSY, 10).bar([b0, y0, s * w0], [b1, y1, s * w1], 0.036, SEAL, GLOSSY, 10);
    k.bar([a0 + (b0 - a0) * p.door, y0, s * w0], [a1 + (b1 - a1) * p.door, y1, s * w1], 0.028, SEAL, GLOSSY);
    if (i < rows.length - 1) for (const [x, r] of [[a1, 0.047], [b1, 0.037], [a1 + (b1 - a1) * p.door, 0.029]] as const) k.add(new THREE.IcosahedronGeometry(r, 1), SEAL, { at: [x, y1, s * w1] }, GLOSSY);
  }
  for (const [y, a, b, w] of [rows[0]!, last]) {
    if (bow) for (let i = 0; i < 8; i++) { const f = i / 4 - 1, g = f + 0.25; k.bar([b + bend(f), y, f * w], [b + bend(g), y, g * w], 0.036, SEAL, GLOSSY); }
    else k.bar([b, y, -w], [b, y, w], 0.038, SEAL, GLOSSY);
    k.bar([a, y, -w], [a, y, w], 0.042, SEAL, GLOSSY);
    for (const s of [1, -1]) k.bar([a, y, s * w], [b, y, s * w], 0.032, SEAL, GLOSSY);
  }
  /** A spot partway up the glass: [height, back, front, half the width]. */
  const at = (f: number): Rows[0] => {
    const y = floor + (last[0] - floor) * f, i = Math.max(1, rows.findIndex((r) => r[0] >= y)), a = rows[i - 1]!, b = rows[i]!, t = (y - a[0]) / (b[0] - a[0]);
    return [y, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
  };
  for (const s of [1, -1]) {
    // The door's handle, and a grab rail down the post beside it.
    const h = at(0.36), x = h[1] + (h[2] - h[1]) * (p.door + 0.08);
    k.box(0.16, 0.036, 0.03, SILVER, { at: [x + 0.04, h[0], s * (h[3] + 0.022)] }, STEEL).box(0.21, 0.085, 0.014, SEAL, { at: [x + 0.04, h[0], s * (h[3] + 0.005)] }, PLASTIC);
    const lo = at(0.08), hi = at(0.55);
    k.bar([lo[2] + 0.02, lo[0], s * (lo[3] + 0.06)], [hi[2] + 0.02, hi[0], s * (hi[3] + 0.06)], 0.016, "#3a3e41", { metal: 0.3, rough: 0.35 });
    for (const q of [lo, hi]) k.bar([q[2], q[0], s * q[3]], [q[2] + 0.02, q[0], s * (q[3] + 0.06)], 0.01, DARK, IRON);
    // Mirrors, out on arms from the front posts.
    const m = at(0.78), tip: V3 = [m[2] + 0.13, m[0] + 0.02, s * (m[3] + 0.34)];
    k.bar([m[2], m[0], s * m[3]], tip, 0.018, DARK, PLASTIC).bar(tip, [tip[0], tip[1] - 0.14, tip[2]], 0.018, DARK, PLASTIC);
    k.round(0.085, 0.36, 0.19, 0.038, "#17191b", { at: [tip[0] + 0.01, tip[1] - 0.29, tip[2] + s * 0.02] }, GLOSSY).box(0.012, 0.29, 0.14, MIRROR, { at: [tip[0] - 0.036, tip[1] - 0.29, tip[2] + s * 0.02] }, STEEL);
  }
  // A wiper parked across the windshield.
  const w0 = at(0.08), w1 = at(0.62);
  k.bar([w0[2] + bow + 0.035, w0[0], 0.12], [w1[2] + bow + 0.04, w1[0], -0.08], 0.009, SEAL, PLASTIC, 5).bar([w0[2] + bow + 0.02, w0[0], -0.1], [w1[2] + bow + 0.025, w1[0] - 0.06, 0.03], 0.011, SEAL, PLASTIC, 5);

  // Inside: seat on its pedestal, armrest with its lever, screen, dash and column.
  const { x, y } = p.seat;
  k.round(0.3, Math.max(0.06, y - floor - 0.1), 0.3, 0.04, DARK, { at: [x - 0.04, (y - 0.08 + floor) / 2, 0] }, PLASTIC).round(0.46, 0.13, 0.48, 0.055, SEAT, { at: [x - 0.02, y - 0.07, 0] }, PLASTIC)
    .round(0.13, 0.62, 0.46, 0.06, SEAT, { at: [x - 0.27, y + 0.26, 0], rot: [0, 0, 0.13] }, PLASTIC).round(0.11, 0.14, 0.26, 0.05, SEAT, { at: [x - 0.33, y + 0.66, 0] }, PLASTIC);
  k.round(0.44, 0.075, 0.13, 0.03, SEAT, { at: [x + 0.08, y + 0.17, 0.31] }, PLASTIC).round(0.36, 0.3, 0.12, 0.04, DARK, { at: [x + 0.04, y - 0.01, 0.33] }, PLASTIC).bar([x + 0.24, y + 0.2, 0.31], [x + 0.28, y + 0.33, 0.31], 0.018, "#d9a032", PLASTIC);
  const ahead = p.column === undefined ? front - 0.34 : p.column + 0.12;
  k.round(0.05, 0.2, 0.28, 0.015, SEAL, { at: [ahead, y + 0.4, half - 0.06], rot: [0, 0.5, 0] }, GLOSSY).box(0.012, 0.16, 0.23, "#5fa6c9", { at: [ahead - 0.03, y + 0.4, half - 0.075], rot: [0, 0.5, 0] }, { rough: 0.1 });
  const col: V3 = [p.column ?? front - 0.5, floor + 0.51, 0];
  if (p.column !== undefined) k.bar([p.column + 0.13, floor, 0], [p.column + 0.02, floor + 0.49, 0], 0.045, DARK, PLASTIC).round(0.24, 0.03, 0.34, 0.012, "#1f2123", { at: [p.column + 0.14, floor + 0.05, 0], rot: [0, 0, 0.3] }, PLASTIC).round(0.09, 0.07, 0.2, 0.025, "#1f2123", { at: [p.column + 0.05, floor + 0.47, 0], rot: [0, 0, 0.45] }, PLASTIC);
  else k.round(0.2, 0.42, 0.34, 0.07, "#1f2123", { at: [front - 0.2, floor + 0.22, 0] }, PLASTIC).round(0.14, 0.09, 0.3, 0.035, "#1f2123", { at: [front - 0.24, floor + 0.46, 0], rot: [0, 0, 0.35] }, PLASTIC).bar([front - 0.24, floor + 0.2, 0], col, 0.035, DARK, PLASTIC);
  const steering = new Kit().add(new THREE.TorusGeometry(0.175, 0.019, 8, 28), BLACK, {}, { rough: 0.5 }).box(0.33, 0.022, 0.016, BLACK).box(0.016, 0.17, 0.014, BLACK, { at: [0, -0.085, 0] }).tube(0.048, 0.048, 0.034, BLACK, { rot: [Math.PI / 2, 0, 0] }).build(mat);
  const wheel = new THREE.Group(), tilt = new THREE.Group();
  wheel.position.set(...col); wheel.rotation.y = -Math.PI / 2; tilt.rotation.x = -0.85; tilt.add(steering); wheel.add(tilt);
  const lenses = roof(k, p.roof, p.lamps, p.beacons, p.stalks);
  return { glass: loft(rows, bow), col: wheel, steering, lenses };
}

/**
 * The exhaust: a fat can of cleaning gear in front of the right-hand post, and a pipe on up the corner. It stops short of the
 * roof and turns out. `path` runs from the top of the can to the tip. Returns where the smoke comes out.
 */
export function exhaust(k: Kit, x: number, z: number, from: number, can: number, r: number, path: V3[]): V3 {
  const tall = can - from;
  k.tube(r, r, tall, "#2c2f31", { at: [x, from + tall / 2, z] }, SOOTY, 22);
  k.tube(r * 0.62, r, 0.08, "#222426", { at: [x, can + 0.04, z] }, SOOTY, 22).tube(r, r * 0.6, 0.07, "#222426", { at: [x, from - 0.035, z] }, SOOTY, 22);
  // Its shield: a band round each end, and a row of slots in the outer side.
  for (const f of [0.08, 0.92]) k.tube(r * 1.06, r * 1.06, 0.026, "#55595c", { at: [x, from + tall * f, z] }, SOOTY, 22);
  for (let i = 0; i < 6; i++) k.box(r * 0.95, 0.018, 0.012, SEAL, { at: [x, from + tall * (0.22 + i * 0.11), z + r * 0.985] });
  let was: V3 = [x, can + 0.06, z];
  for (const next of path) { k.bar(was, next, 0.048, "#222426", SOOTY, 14).add(new THREE.IcosahedronGeometry(0.049, 1), "#222426", { at: next }, SOOTY); was = next; }
  const tip = path[path.length - 1]!, before = path[path.length - 2] ?? [x, can, z], way = new THREE.Vector3(...tip).sub(new THREE.Vector3(...before)).normalize();
  const end: V3 = [tip[0] + way.x * 0.07, tip[1] + way.y * 0.07, tip[2] + way.z * 0.07];
  k.bar(tip, end, 0.055, "#55595c", SOOTY, 14);
  // Clamped back to the cab.
  const mid = path[0]!;
  k.bar(mid, [mid[0] - 0.14, mid[1], mid[2] - 0.03], 0.012, DARK, IRON);
  return end;
}
