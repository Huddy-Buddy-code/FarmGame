/** What the two combines are built from, at world size with the front axle at the origin: cab, grain tank, engine deck, everything underneath, the back end and the way up. */
import * as THREE from "three";
import { Kit } from "../kit";
import type { Finish } from "../kit";
import { cab } from "./cab";
import type { CabPlan } from "./cab";
import { frontAxle } from "./chassis";
import { screwAcross } from "./cornhead";
import { bin, folds, reach } from "./hide";
import type { Hide, Level } from "./hide";
import { BLACK, CAST, IRON, PAINT, SCALE, STEEL } from "./machines";
import { pipe } from "./pipe";
import { DARK, PLASTIC, SILVER, slab } from "./shapes";
import { slowSign } from "./sign";

export type V3 = [number, number, number];
export const SATIN: Finish = { metal: 0.3, rough: 0.5 }, GLOSSY: Finish = { rough: 0.25 }, GALV: Finish = { metal: 0.3, rough: 0.42 };
const FRAME = "#2b2e30", SHADOW = "#1b1d1f", GRIP = "#4a4f52", LYING: V3 = [Math.PI / 2, 0, 0], ALONG: V3 = [0, 0, Math.PI / 2];

/** Something that turns by itself: about which axis, how fast, and whether only while it's cutting. */
export interface Turning { part: THREE.Object3D; axis: "x" | "y" | "z"; rate: number; cutting: boolean }

/** The tractors' cab, made bigger: `p` is at world size. */
export function bigCab(k: Kit, mat: THREE.Material, p: CabPlan): { parts: THREE.Object3D[]; steering: THREE.Object3D; lenses: THREE.BufferGeometry[]; beacons: V3[] } {
  const u = 1 / SCALE, own = new Kit(41), r = p.roof;
  const c = cab(own, mat, {
    rows: p.rows.map((q) => q.map((n) => n * u) as [number, number, number, number]), door: p.door, lamps: p.lamps.map((n) => n * u), beacons: p.beacons.map((n) => n * u),
    roof: { x0: r.x0 * u, x1: r.x1 * u, half: r.half * u, corner: r.corner * u, bow: r.bow * u, y: r.y * u }, seat: { x: p.seat.x * u, y: p.seat.y * u }, bow: p.bow! * u, column: p.column! * u, stalks: p.stalks! * u,
  });
  k.join(own, SCALE);
  const grown = new THREE.Group();
  grown.add(c.glass, c.col); grown.scale.setScalar(SCALE);
  return { parts: [grown], steering: c.steering, lenses: c.lenses.map((g) => g.scale(SCALE, SCALE, SCALE)), beacons: p.beacons.map((z): V3 => [r.x0 + 0.17 * SCALE, r.y + 0.28 * SCALE + 0.11 + p.stalks!, z]) };
}

/** The grain tank: sloping sides down to a floor inside the body, and sheets that flare out over the top of it. `neck` is which level it comes out of the body at. */
export function grainTank(k: Kit, levels: Level[], neck: number, hex: string, finish: Finish): void {
  const inner = bin(levels, 0.035), outer = bin(levels.slice(neck), 0.035);
  k.add(outer.outside, hex, {}, finish).add(inner.inside, "#7f8587", {}, GALV).add(outer.rim, DARK, {}, PLASTIC);
  for (let i = neck + 1; i < levels.length; i++) for (const [a, b] of folds(levels[i - 1]!, levels[i]!)) k.bar([a.x, a.y, a.z], [b.x, b.y, b.z], 0.018, DARK, PLASTIC, 6);
  const top = levels[levels.length - 1]!, low = levels[levels.length - 2]!, mid = (top.x0 + top.x1) / 2;
  // Braces up the outside of each wall, and the arms that fold it.
  for (const s of [1, -1]) for (const f of [-0.55, 0, 0.55]) {
    const x = mid + (f * (low.x1 - low.x0 - low.cut * 2)) / 2;
    k.bar([x, low.y + 0.04, s * (low.half + 0.02)], [x, top.y - 0.05, s * (top.half + 0.004)], 0.02, FRAME, PLASTIC, 6);
  }
  // Inside: covers over the two cross screws along the floor, and the screw that brings the grain up.
  const floor = levels[0]!, cx = (floor.x0 + floor.x1) / 2;
  k.box(floor.x1 - floor.x0, 0.02, floor.half * 2, "#6d7274", { at: [cx, floor.y + 0.01, 0] }, GALV);
  for (const z of [-0.5, 0.5]) k.add(new THREE.CylinderGeometry(0.11, 0.11, floor.x1 - floor.x0, 3).rotateZ(Math.PI / 2), "#a9adae", { at: [cx, floor.y + 0.05, z * floor.half] }, GALV);
  const up = levels[neck]!.y + 0.1;
  k.tube(0.13, 0.13, up - floor.y - 0.2, "#9da1a2", { at: [cx, (up + floor.y - 0.2) / 2, 0] }, GALV, 16);
  const lift = screwAcross(new Kit(), 0.035, 0.115, 0, 0.42); // the bare end of the screw, standing up out of its tube
  k.join(lift.turn(-Math.PI / 2, [cx, up - 0.2, 0]), 1);
}

/** Plates that close the gap between the tank and the body's shoulders. */
export function rimPlates(k: Kit, neck: Level, front: number, half: number, y: number): void {
  const long = front - neck.x0, deep = half - neck.half + 0.02;
  for (const s of [1, -1]) k.box(long, 0.04, deep, "#33373a", { at: [(front + neck.x0) / 2, y, s * (half - deep / 2)] }, SATIN);
  k.box(front - neck.x1 + 0.02, 0.04, half * 2, "#33373a", { at: [(front + neck.x1) / 2 - 0.01, y, 0] }, SATIN);
  // The corners it leaves, where the tank's are cut off.
  for (const s of [1, -1]) for (const [x, w] of [[neck.x0, 1], [neck.x1, -1]] as const) k.box(neck.cut * 0.7, 0.04, neck.cut * 0.7, "#33373a", { at: [x + w * neck.cut * 0.2, y, s * (neck.half - neck.cut * 0.2)], rot: [0, Math.PI / 4, 0] }, SATIN);
}

/** What's on the engine deck, behind the tank: plates with grips, rails round it, the engine's cover, its muffler and pipe, and the air cleaner. Returns where the smoke comes out. */
export function engineDeck(k: Kit, x0: number, x1: number, y: number, half: number, tall: number): V3 {
  const long = x1 - x0, mid = (x0 + x1) / 2;
  k.box(long, 0.04, half * 2, "#33373a", { at: [mid, y, 0] }, SATIN);
  for (let i = 1; i < Math.round(long / 0.16); i++) k.box(0.02, 0.012, half * 2 - 0.1, GRIP, { at: [x0 + i * 0.16, y + 0.025, 0] }, SATIN);
  // The engine's cover, louvered across the top.
  const e: V3 = [x1 - long * 0.36, y + 0.15, 0.05];
  k.round(long * 0.52, 0.32, half * 1.05, 0.09, "#26292b", { at: e }, PLASTIC);
  for (let i = 0; i < 7; i++) k.box(0.035, 0.014, half * 0.78, SHADOW, { at: [e[0] - long * 0.17 + i * long * 0.057, y + 0.314, 0.05] }, PLASTIC);
  // Muffler along the left, and a pipe that comes up out of it and turns back.
  const z = -half * 0.68, m = x1 - long * 0.42;
  k.tube(0.13, 0.13, long * 0.36, "#2c2f31", { at: [m, y + 0.23, z], rot: ALONG }, SATIN, 20);
  for (const s of [1, -1]) k.tube(s > 0 ? 0.06 : 0.13, s > 0 ? 0.13 : 0.06, 0.08, "#222426", { at: [m + s * (long * 0.18 + 0.04), y + 0.23, z], rot: ALONG }, SATIN, 20).tube(0.138, 0.138, 0.03, "#55595c", { at: [m + s * long * 0.12, y + 0.23, z], rot: ALONG }, SATIN, 20).box(0.05, 0.12, 0.2, FRAME, { at: [m + s * long * 0.12, y + 0.07, z] }, SATIN);
  const px = m - long * 0.18 - 0.05;
  k.add(pipe([[px + 0.02, y + 0.23, z], [px - 0.14, y + 0.23, z], [px - 0.14, y + tall - 0.16, z], [px - 0.34, y + tall, z]], 0.062, 0.12, 14), "#222426", {}, SATIN);
  k.add(new THREE.CylinderGeometry(0.052, 0.052, 0.01, 14).rotateZ(Math.PI / 2 - 0.68), "#0c0c0d", { at: [px - 0.345, y + tall + 0.002, z] }, { rough: 0.9 });
  // Air cleaner: a canister, and the bowl that spins the dust out.
  const ax = x0 + long * 0.2, az = half * 0.45;
  k.tube(0.15, 0.15, 0.34, "#26292b", { at: [ax, y + 0.19, az] }, PLASTIC, 20).tube(0.158, 0.158, 0.03, FRAME, { at: [ax, y + 0.28, az] }, SATIN, 20).tube(0.05, 0.05, 0.16, "#26292b", { at: [ax, y + 0.43, az] }, PLASTIC, 12)
    .add(new THREE.LatheGeometry([[0.05, 0], [0.13, 0.03], [0.14, 0.09], [0.1, 0.14], [0.001, 0.15]].map(([a, b]) => new THREE.Vector2(a, b)), 20), "#303436", { at: [ax, y + 0.5, az] }, GLOSSY);
  k.add(pipe([[ax + 0.14, y + 0.16, az], [ax + 0.34, y + 0.16, az], [e[0] - long * 0.24, y + 0.16, az * 0.6]], 0.055, 0.1, 10), BLACK, {}, PLASTIC);
  return [px - 0.4, y + tall + 0.05, z];
}

/** A handrail: tube through `line`, with a lower one `drop` below it if given, and posts at `posts` (which points of the line stand on the floor already). */
export function rail(k: Kit, line: V3[], r = 0.022, hex = DARK, bend = 0.1): void { k.add(pipe(line, r, bend, 8), hex, {}, SATIN); }

/** A round screen that keeps chaff out of the radiator: the housing goes in `k`, and the arm that sweeps it clean comes back. Drawn facing along z, at `at`. */
export function screen(k: Kit, mat: THREE.Material, r: number, at: V3, face: "side" | "up", tilt = 0): Turning {
  const own = new Kit(43);
  own.tube(r * 1.1, r * 1.14, 0.09, "#1b1d1f", { at: [0, 0.045, 0] }, PLASTIC, 40).add(new THREE.TorusGeometry(r * 1.05, 0.026, 8, 40).rotateX(Math.PI / 2), FRAME, { at: [0, 0.09, 0] }, SATIN).tube(r, r, 0.02, "#565c5f", { at: [0, 0.09, 0] }, { metal: 0.3, rough: 0.6 }, 40);
  for (const f of [0.35, 0.62, 0.86]) own.add(new THREE.TorusGeometry(r * f, 0.006, 4, 32).rotateX(Math.PI / 2), "#33383a", { at: [0, 0.102, 0] }, SATIN);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; own.box(r * 0.9, 0.008, 0.01, "#33383a", { at: [Math.cos(a) * r * 0.52, 0.102, Math.sin(a) * r * 0.52], rot: [0, -a, 0] }, SATIN); }
  const lie = face === "side" ? Math.PI / 2 : 0;
  k.join(own.turn(lie, at, tilt), 1);
  const arm = new Kit(44);
  arm.tube(0.09, 0.1, 0.07, DARK, { at: [0, 0.14, 0] }, PLASTIC, 16);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; arm.box(r * 0.86, 0.035, i % 2 ? 0.035 : 0.1, i % 2 ? "#33383a" : "#d8d5cb", { at: [Math.cos(a) * r * 0.5, 0.135, Math.sin(a) * r * 0.5], rot: [0, -a, 0] }, PLASTIC); }
  const spin = new THREE.Group(), hold = new THREE.Group();
  spin.add(arm.build(mat)); hold.add(spin); hold.position.set(...at); hold.rotation.set(lie, 0, tilt);
  return { part: spin, axis: "y", rate: 1.7, cutting: false };
}

export interface Belly {
  /** Front tire: how high its axle is, and how far out the inside of it stands. */
  r: number; room: number;
  /** The steering axle: how far back, how high, and out to its wheels. */
  rear: { x: number; r: number; half: number };
  /** Half as wide as the works inside, where they end, and how high the frame runs. */
  half: number; end: number; frame: number;
}

/** Everything under the panels: frame, front axle with its final drives, cleaning fan, the shoe the grain falls through, belts, elevators and the steering axle. */
export function belly(k: Kit, b: Belly): void {
  const { r, room, rear, half, end, frame } = b, fan = -r - 0.32;
  k.box(-0.5 - end, 0.9, half * 1.5, SHADOW, { at: [(0.1 + end + 0.6) / 2, frame + 0.62, 0] }, PLASTIC); // dark behind it all
  for (const s of [1, -1]) k.box(0.2 - rear.x + 0.35, 0.2, 0.12, FRAME, { at: [(0.2 + rear.x - 0.35) / 2, frame, s * half * 0.62] }, SATIN);
  // Front axle: gearbox in the middle, a tube each way, and a tall case that steps down to the wheel.
  k.round(0.62, 0.56, 0.6, 0.07, CAST, { at: [-0.04, r + 0.1, 0] }, IRON).tube(0.17, 0.17, 0.06, FRAME, { at: [0.29, r + 0.1, 0], rot: ALONG }, IRON, 20);
  for (const s of [1, -1]) {
    k.tube(0.13, 0.13, room - 0.3, CAST, { at: [0, r + 0.16, s * (room + 0.2) / 2], rot: LYING }, IRON).round(0.5, 0.78, 0.17, 0.07, FRAME, { at: [0, r + 0.12, s * (room - 0.09)] }, IRON).tube(0.17, 0.17, 0.3, CAST, { at: [0, r, s * room], rot: LYING }, IRON, 18);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.tube(0.02, 0.02, 0.03, "#8b8b86", { at: [Math.cos(a) * 0.19, r + 0.12 + Math.sin(a) * 0.3, s * (room - 0.195)], rot: LYING }, STEEL, 6); }
  }
  // The cleaning fan: a drum across the machine, drawing air in at both ends.
  k.tube(0.38, 0.38, half * 1.72, "#34383a", { at: [fan, frame + 0.02, 0], rot: LYING }, SATIN, 28);
  for (const s of [1, -1]) {
    const z = s * half * 0.87;
    k.add(new THREE.TorusGeometry(0.3, 0.035, 8, 28), FRAME, { at: [fan, frame + 0.02, z] }, SATIN).tube(0.28, 0.28, 0.01, "#0e0f10", { at: [fan, frame + 0.02, z], rot: LYING }, { rough: 0.9 }, 24);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; k.box(0.27, 0.035, 0.012, "#55595c", { at: [fan + Math.cos(a) * 0.15, frame + 0.02 + Math.sin(a) * 0.15, z + s * 0.008], rot: [0, 0, a] }, SATIN); }
  }
  // The shoe behind it, sloping up to the back, with a trough across under each end.
  const low = frame - 0.26, back = end + 0.55, over = Math.max(frame + 0.12, rear.r * 2 + 0.12);
  k.add(slab((s) => { s.moveTo(fan - 0.2, low + 0.02); s.lineTo(fan - 0.42, low - 0.09); s.lineTo(fan - 1.22, low - 0.09); s.lineTo(rear.x + rear.r + 0.35, over); s.lineTo(back, over + 0.22); s.lineTo(back, frame + 0.9); s.lineTo(fan - 0.2, frame + 0.9); }, half * 1.6, 0.03), "#34383a", {}, SATIN);
  for (const x of [fan - 0.52, fan - 1.12]) k.tube(0.14, 0.14, half * 1.66, FRAME, { at: [x, low, 0], rot: LYING }, SATIN, 16);
  for (let i = 0; i < 6; i++) for (const s of [1, -1]) k.box(0.035, 0.55, 0.02, FRAME, { at: [fan - 0.45 - i * 0.42, frame + 0.32 + i * 0.03, s * half * 0.81] }, SATIN);
  // Left: pulleys and the belts between them. Right: the elevator that carries clean grain up to the tank.
  const wheels: [number, number, number][] = [[fan, frame + 0.02, 0.17], [fan - 0.54, low + 0.05, 0.1], [fan - 1.14, low + 0.05, 0.1], [fan - 1.0, frame + 0.52, 0.27], [rear.x + 0.35, over + 0.42, 0.2]], bz = -half * 0.96;
  for (const [x, y, q] of wheels) k.tube(q, q, 0.05, "#5d6366", { at: [x, y, bz], rot: LYING }, SATIN, 24).tube(q * 0.72, q * 0.72, 0.056, SHADOW, { at: [x, y, bz], rot: LYING }, SATIN, 20).tube(0.045, 0.045, 0.09, SILVER, { at: [x, y, bz], rot: LYING }, STEEL, 10).box(q * 1.6, 0.035, 0.058, "#5d6366", { at: [x, y, bz] }, SATIN).box(0.035, q * 1.6, 0.058, "#5d6366", { at: [x, y, bz] }, SATIN);
  const belt = (a: number, c: number): void => {
    const [x0, y0, r0] = wheels[a]!, [x1, y1, r1] = wheels[c]!, d = Math.hypot(x1 - x0, y1 - y0), n = [-(y1 - y0) / d, (x1 - x0) / d];
    for (const s of [1, -1]) k.bar([x0 + n[0]! * r0 * s, y0 + n[1]! * r0 * s, bz], [x1 + n[0]! * r1 * s, y1 + n[1]! * r1 * s, bz], 0.014, "#141414", { rough: 0.8 }, 5);
  };
  belt(0, 1); belt(0, 3); belt(2, 3); belt(3, 4);
  k.round(0.2, 1.1, 0.3, 0.03, "#ffffff", { at: [fan - 0.6, low + 0.5, half * 0.94], rot: [0, 0, 0.12] }, PAINT).round(0.26, 0.24, 0.34, 0.04, FRAME, { at: [fan - 0.53, low - 0.02, half * 0.94] }, SATIN);
  // A tool box and the batteries, slung under the doors.
  for (const [s, x, hex] of [[1, fan - 1.75, "#303437"], [-1, fan - 1.7, "#303437"]] as const) k.round(0.62, 0.34, 0.3, 0.03, hex, { at: [x, frame - 0.1, s * half * 0.98] }, SATIN).round(0.64, 0.03, 0.32, 0.01, FRAME, { at: [x, frame + 0.02, s * half * 0.98] }, SATIN).box(0.1, 0.05, 0.02, SILVER, { at: [x, frame - 0.04, s * (half * 0.98 + 0.158)] }, STEEL);
  // Steering axle, hung from the frame on a pin.
  frontAxle(k, rear.x, rear.r, rear.half, 1.25);
  k.round(0.5, frame - rear.r + 0.02, 0.34, 0.05, FRAME, { at: [rear.x, (frame + rear.r) / 2 + 0.16, 0] }, IRON).tube(0.08, 0.08, 0.62, CAST, { at: [rear.x, rear.r + 0.24, 0], rot: ALONG }, IRON, 12);
  k.box(0.24, 0.18, half * 1.3, FRAME, { at: [rear.x, frame + 0.03, 0] }, SATIN);
  // Hoses along the frame.
  for (const [z, y] of [[0.1, 0.13], [0.02, 0.15]] as const) k.add(pipe([[0.1, r + 0.35, z], [-0.5, frame + y, half * 0.55 + z], [rear.x + 0.6, frame + y, half * 0.5 + z], [rear.x - 0.25, rear.r + 0.2, 0.25 + z]], 0.018, 0.2, 6), BLACK, {}, PLASTIC);
}

/** The chopper under the back of the body, the board that spreads what comes out, and a hitch for pulling the header behind on the road. */
export function chopper(k: Kit, x: number, y: number, half: number): void {
  k.add(slab((s) => { s.moveTo(x + 1.0, y + 0.05); s.lineTo(x - 0.02, y + 0.05); s.quadraticCurveTo(x - 0.16, y - 0.1, x - 0.14, y - 0.3); s.lineTo(x + 0.02, y - 0.52); s.quadraticCurveTo(x + 0.3, y - 0.62, x + 0.55, y - 0.48); s.lineTo(x + 1.0, y - 0.1); }, half * 1.62, 0.04), "#303437", {}, SATIN);
  k.tube(0.07, 0.07, half * 1.7, FRAME, { at: [x + 0.32, y - 0.3, 0], rot: LYING }, SATIN, 14); for (const s of [1, -1]) k.tube(0.15, 0.15, 0.05, "#5d6366", { at: [x + 0.32, y - 0.3, s * half * 0.84], rot: LYING }, SATIN, 20);
  // The board, and curved vanes under it that fan the chaff out.
  const tip: [number, number] = [x - 0.44, y - 0.46], root: [number, number] = [x - 0.08, y - 0.22], tilt = Math.atan2(root[1] - tip[1], root[0] - tip[0]);
  k.box(Math.hypot(tip[0] - root[0], tip[1] - root[1]) + 0.04, 0.025, half * 1.62, DARK, { at: [(tip[0] + root[0]) / 2, (tip[1] + root[1]) / 2, 0], rot: [0, 0, tilt] }, SATIN);
  for (let i = 0; i < 9; i++) { const f = i / 4 - 1, z = f * half * 0.74; const way = f < 0 ? 1 : -1; // each curves away from the middle
    k.add(new THREE.CylinderGeometry(0.9, 0.9, 0.14, 6, 1, true, -0.27, 0.54).rotateY(way > 0 ? Math.PI : 0).translate(0, -0.08, way * 0.9).rotateY(-f * 0.3).rotateZ(tilt), "#5d6366", { at: [(tip[0] + root[0]) / 2, (tip[1] + root[1]) / 2, z] }, SATIN); }
}

/** Lamps, signs and reflectors on the back: `x` is the panel's face at `z`, a way out from the middle. Amber flashers stand out on arms, past the sides. */
export function tailEnd(k: Kit, x: (z: number) => number, y: number, z: number, wide: number, sign: number): void {
  for (const s of [1, -1]) {
    const at = x(z);
    k.round(0.07, 0.17, 0.5, 0.025, "#0d0e0f", { at: [at + 0.01, y, s * z] }, PLASTIC).box(0.03, 0.11, 0.2, "#a11d16", { at: [at - 0.022, y, s * (z - 0.1)] }, { rough: 0.15 }).box(0.03, 0.11, 0.13, "#e58a1c", { at: [at - 0.022, y, s * (z + 0.09)] }, { rough: 0.15 }).box(0.03, 0.11, 0.05, "#e4e2da", { at: [at - 0.022, y, s * (z + 0.2)] }, { rough: 0.15 });
    k.box(0.014, 0.07, 0.24, "#d8420f", { at: [at - 0.006, y - 0.17, s * z] }, { rough: 0.3 });
    // The flasher's arm, its amber lens, and a striped reflector.
    const out = x(z) + 0.3;
    k.add(pipe([[out, y - 0.05, s * (z + 0.22)], [out - 0.12, y - 0.02, s * (wide - 0.12)], [out - 0.12, y + 0.24, s * wide]], 0.018, 0.12, 8), DARK, {}, SATIN);
    k.tube(0.085, 0.085, 0.07, DARK, { at: [out - 0.12, y + 0.3, s * wide], rot: ALONG }, PLASTIC, 20);
    for (const e of [1, -1]) k.add(new THREE.SphereGeometry(0.076, 16, 6, 0, Math.PI * 2, 0, 1.2), "#ef8c17", { at: [out - 0.12 + e * 0.018, y + 0.3, s * wide], rot: [0, 0, -e * Math.PI / 2] }, { rough: 0.15 });
  }
  slowSign(k, x(0) - 0.004, sign, 0, 0.24);
}

export interface Landing { x0: number; x1: number; y: number; z0: number; z1: number; /** The opening onto the ladder, and how far down and out it goes. */ gate: number; foot: [number, number] }
/** The way up on the left: a ladder ahead of the front tire, a landing outside the cab door with rails round it, and a fire extinguisher. */
export function landing(k: Kit, p: Landing): void {
  const { x0, x1, y, z0, z1, gate, foot } = p, [down, out] = foot, mid = (x0 + x1) / 2, wide = Math.abs(z1 - z0);
  k.box(x1 - x0, 0.045, wide, "#3f4447", { at: [mid, y, (z0 + z1) / 2] }, SATIN).box(x1 - x0 + 0.02, 0.09, 0.03, FRAME, { at: [mid, y - 0.02, z1] }, SATIN);
  for (let i = 1; i < Math.round((x1 - x0) / 0.13); i++) k.box(0.022, 0.014, wide - 0.08, GRIP, { at: [x0 + i * 0.13, y + 0.027, (z0 + z1) / 2] }, SATIN);
  for (const x of [x0 + 0.12, gate]) k.bar([x, y - 0.03, z1 + 0.05], [x, y - 0.24, z0 + 0.1], 0.028, FRAME, SATIN);
  // Rails: along the outside and round the back.
  const top = y + 1.02, z = z1 + 0.02;
  rail(k, [[x0 + 0.03, y, z0 - 0.1], [x0 + 0.03, top, z0 - 0.1], [x0 + 0.03, top, z], [gate, top, z], [gate, y, z]], 0.023, DARK, 0.14);
  rail(k, [[x0 + 0.03, y + 0.52, z0 - 0.1], [x0 + 0.03, y + 0.52, z], [gate, y + 0.52, z]], 0.018, DARK, 0.12); k.bar([mid - 0.15, y, z], [mid - 0.15, top, z], 0.018, DARK, SATIN);
  // The ladder: two sides, treads with a bright nose, and a handrail that follows it down.
  const far = z1 - out, at = (f: number): [number, number] => [y - (y - down) * f, z1 + (far - z1) * f];
  for (const x of [gate + 0.05, x1 - 0.02]) { const [ya, za] = at(0), [yb, zb] = at(1); k.bar([x, ya, za], [x, yb - 0.05, zb], 0.03, FRAME, SATIN, 6); }
  const n = Math.round((y - down) / 0.3), w = x1 - gate - 0.07, cx = (gate + 0.05 + x1 - 0.02) / 2;
  for (let i = 1; i <= n; i++) { const [ty, tz] = at(i / n); k.box(w, 0.03, 0.2, GRIP, { at: [cx, ty, tz - 0.01] }, SATIN).box(w, 0.02, 0.025, SILVER, { at: [cx, ty + 0.012, tz - 0.11] }, STEEL); }
  for (const x of [gate - 0.0, x1 + 0.05]) { const [ya, za] = at(0.62); rail(k, [[x, y + (x > gate ? 0 : 0.4), z1 + 0.04], [x, y + 0.9, z1 + 0.02], [x, y + 0.72, z1 - 0.16], [x, ya + 0.3, za - 0.18], [x, ya, za]], 0.02, DARK, 0.14); }
  // The extinguisher, strapped to the rail.
  const ex: V3 = [mid - 0.15, y + 0.42, z + 0.09];
  k.tube(0.07, 0.07, 0.34, "#c0221a", { at: ex }, GLOSSY, 18).add(new THREE.SphereGeometry(0.07, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2), "#c0221a", { at: [ex[0], ex[1] + 0.17, ex[2]] }, GLOSSY).tube(0.022, 0.026, 0.07, BLACK, { at: [ex[0], ex[1] + 0.26, ex[2]] }, PLASTIC, 10).box(0.11, 0.02, 0.03, BLACK, { at: [ex[0] + 0.04, ex[1] + 0.3, ex[2]] }, PLASTIC).tube(0.074, 0.074, 0.03, DARK, { at: [ex[0], ex[1] + 0.02, ex[2]] }, SATIN, 18);
  k.add(pipe([[ex[0], ex[1] + 0.27, ex[2] + 0.02], [ex[0] + 0.09, ex[1] + 0.2, ex[2] + 0.07], [ex[0] + 0.08, ex[1] - 0.06, ex[2] + 0.06]], 0.012, 0.06, 6), BLACK, {}, PLASTIC);
}

/** Headlights low on the front corners, for the road, on brackets out from under the cab. Returns the lenses. */
export function headlights(k: Kit, x: number, y: number, z: number): THREE.BufferGeometry[] {
  return [1, -1].map((s) => {
    k.round(0.12, 0.17, 0.27, 0.035, "#0d0e0f", { at: [x, y, s * z] }, PLASTIC).bar([x - 0.03, y, s * (z - 0.1)], [x - 0.3, y + 0.02, s * (z - 0.3)], 0.025, FRAME, SATIN).box(0.02, 0.1, 0.055, "#e58a1c", { at: [x + 0.056, y, s * (z + 0.085)] }, { rough: 0.15 });
    return new THREE.BoxGeometry(0.014, 0.1, 0.14).toNonIndexed().translate(x + 0.06, y, s * (z - 0.03));
  });
}

/** The foot of the unloading spout: a pipe up the left side out of the tank's sump, to the collar it swings on. */
export function spoutFoot(k: Kit, h: Hide, x: number, y: number, z: number, r: number): void {
  const from = y - 1.0, wall = -reach(h, x, from);
  k.add(pipe([[x, from, wall + 0.1], [x, from, z], [x, y - r * 1.15, z]], r * 1.04, 0.3, 18, false), "#ffffff", {}, PAINT).tube(r * 1.3, r * 1.3, 0.05, CAST, { at: [x, y - r * 1.5, z] }, IRON, 24).tube(r * 1.34, r * 1.34, 0.05, FRAME, { at: [x, y - r * 1.15, z] }, SATIN, 24);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; k.tube(0.018, 0.018, 0.03, "#8b8b86", { at: [x + Math.cos(a) * r * 1.2, y - r * 1.62, z + Math.sin(a) * r * 1.2] }, STEEL, 6); }
  k.round(0.52, 0.5, 0.16, 0.05, FRAME, { at: [x, from + 0.02, wall - 0.03] }, SATIN); // the gearbox it stands on
  for (const [dx, dy] of [[0.2, 0.19], [-0.2, 0.19], [0.2, -0.15], [-0.2, -0.15]] as const) k.tube(0.02, 0.02, 0.03, "#8b8b86", { at: [x + dx, from + dy, wall - 0.115], rot: LYING }, STEEL, 6);
  // The ram that swings it.
  k.bar([x - 0.62, y - r * 1.4, wall + 0.02], [x - 0.3, y - r * 1.4, z + r * 0.9], 0.04, FRAME, SATIN, 10).bar([x - 0.3, y - r * 1.4, z + r * 0.9], [x - 0.02, y - r * 1.35, z + r * 1.25], 0.022, SILVER, STEEL);
}

/** The spout itself, reaching out along -z from its collar: the elbow, a jointed tube with bands round it, a work light, and a rubber boot that turns the grain down. */
export function spout(mat: THREE.Material, long: number, r: number, boot: string): THREE.Mesh {
  const k = new Kit(26), tip = -long;
  k.add(pipe([[0, -r * 1.1, 0], [0, 0, 0], [0, 0, -r * 2.4]], r * 1.02, r * 1.6, 20, false), "#ffffff", {}, PAINT).tube(r * 1.3, r * 1.3, 0.05, FRAME, { at: [0, -r * 1.0, 0] }, SATIN, 24);
  k.tube(r, r, long - r * 1.6, "#ffffff", { at: [0, 0, (tip - r * 1.6) / 2], rot: LYING }, PAINT, 24);
  for (const f of [0.1, 0.52]) k.tube(r * 1.16, r * 1.16, 0.045, f < 0.2 ? CAST : "#ffffff", { at: [0, 0, tip * f - 0.1], rot: LYING }, f < 0.2 ? IRON : PAINT, 24);
  k.bar([0, r * 1.05, tip * 0.12], [0, r * 1.05, tip * 0.92], 0.014, BLACK, PLASTIC, 6); // a wire along the top to the light
  k.round(0.09, 0.07, 0.07, 0.02, DARK, { at: [r * 0.7, -r * 0.9, tip * 0.86] }, PLASTIC);
  // The hood at the end, and the boot that hangs from it: rubber, folded, open at the bottom.
  k.add(pipe([[0, 0, tip + 0.16], [0, 0, tip - r * 0.6], [0, -r * 1.7, tip - r * 0.75]], [r * 1.05, r * 1.18], r * 1.3, 20, false), "#ffffff", {}, PAINT);
  k.add(new THREE.CylinderGeometry(r * 1.24, r * 1.02, r * 1.7, 20, 3, true), boot, { at: [0, -r * 2.15, tip - r * 0.76], scale: [1, 1, 1.1] }, { rough: 0.85 }).tube(r * 1.27, r * 1.27, 0.035, DARK, { at: [0, -r * 1.42, tip - r * 0.76] }, SATIN, 20);
  return k.build(mat);
}

/** A latch on a side door, where the skin is. */
export function latch(k: Kit, h: Hide, x: number, y: number): void {
  for (const s of [1, -1]) k.round(0.14, 0.05, 0.02, 0.009, DARK, { at: [x, y, s * (reach(h, x, y) + 0.028)] }, PLASTIC);
}
export { PAINT };
