/** The two combines: Goldie's kind, which takes four rows, and the big 880, which takes eight. */
import * as THREE from "three";
import { AUGER, BIG_AUGER } from "../../game/config";
import { Kit } from "../kit";
import { belly, bigCab, chopper, engineDeck, grainTank, headlights, landing, latch, rail, rimPlates, screen, spoutFoot, tailEnd, GLOSSY, SATIN } from "./combinebody";
import type { V3 } from "./combinebody";
import type { CabPlan } from "./cab";
import type { CombinePlan, CombineShape, Head } from "./combine";
import { feeder, headPart } from "./cornhead";
import { bigGrain, smallGrain } from "./grainhead";
import { panel, reach, run, tail } from "./hide";
import type { Hide, Level } from "./hide";
import type { LampPlan } from "./lights";
import { CAST, IRON, PAINT } from "./machines";
import { DARK, PLASTIC, SILVER } from "./shapes";

const SHADOW = "#17191a", COAL = "#26292b", ORANGE = "#e2580f";

/** Where a cab's lights are, for lighting the ground, along with the ones on the back. */
function lampsOf(cab: CabPlan, far: number, back: V3, tailLight: V3, beacons: V3[]): LampPlan {
  const { x1, y, bow, half } = cab.roof, at = (z: number): V3 => [x1 + bow * (1 - (z / half) ** 2) + 0.04, y + 0.087, z], front = at(0);
  return { ahead: [cab.lamps[0]!, cab.lamps[cab.lamps.length - 1]!].flatMap((z) => [at(z), at(-z)]), far: [front, [far, 0, 0]], near: [front, [far * 0.4, 0, 0]], back: [back, [back[0] - 4.2, 0, back[2] + 2.2]], tail: tailLight, beacons };
}
/** The curve of a wheel arch about the front axle, laid over a bottom edge. */
const arched = (low: (x: number) => number, r: number, up: number) => (x: number): number => Math.max(low(x), Math.abs(x) < r ? up + Math.sqrt(r * r - x * x) : 0);

// ---- Four rows -----------------------------------------------------------------

const fourRow = (mat: THREE.Material): Head => {
  const { group, screw } = headPart(mat, -1.6, 1.6, 4, [-1, 1]);
  const k = new Kit(29);
  feeder(k, 1.75, 0.62, 1.05, 0.8, -0.35, -0.42);
  group.add(k.build(mat));
  return { group, spin: [screw] };
};

const SMALL_TANK: Level[] = [{ y: 2.4, x0: -1.85, x1: -0.55, half: 0.42, cut: 0.12 }, { y: 3.1, x0: -2.4, x1: -0.1, half: 0.98, cut: 0.2 }, { y: 3.3, x0: -2.4, x1: -0.1, half: 0.98, cut: 0.2 }, { y: 3.98, x0: -2.86, x1: -0.08, half: 1.42, cut: 0.56 }];
const SMALL_CAB: CabPlan = {
  rows: [[1.86, 0.14, 1.44, 0.8], [2.3, 0.1, 1.76, 0.88], [3.42, 0.18, 1.84, 0.88]], door: 0.24, bow: 0.18, column: 1.24, seat: { x: 0.66, y: 2.3 },
  roof: { x0: 0.12, x1: 2.1, half: 1.02, corner: 0.26, bow: 0.14, y: 3.38 }, lamps: [0.22, 0.46, 0.7], beacons: [0.72, -0.72], stalks: 0.26,
};
const SMALL_SPOUT = { y: 3.0, z: -1.52, r: 0.17, rise: 0.2, boot: "#1b1b1c" };

function smallShape(mat: THREE.Material): CombineShape {
  const k = new Kit(25), low = run([[-5.55, 1.94], [-4.9, 1.78], [-3.55, 1.64], [-3.2, 1.26], [-1.4, 1.18], [0.02, 1.18]], 0.12);
  const h: Hide = { back: -5.55, front: 0.02, half: run([[-5.55, 1.18], [-4.6, 1.25], [-2.5, 1.29], [0.02, 1.25]], 0.4), top: run([[-5.55, 2.98], [-4.7, 3.12], [-3.4, 3.2], [0.02, 3.2]], 0.4), low: arched(low, 1.18, 1.0), shoulder: 0.24, turn: 0.42, nose: 0.12, tuck: 0.1 };
  belly(k, { r: 1, room: 0.95, rear: { x: -4.2, r: 0.66, half: 1.05 }, half: 1.02, end: -5.4, frame: 1.16 });
  // A dark skin all over, and the painted panels on top of it with gaps between.
  panel(k, h, { x0: h.back, x1: h.front, over: 2, out: -0.012, edge: 0 }, SHADOW, PLASTIC);
  const doors: [number, number][] = [[-1.24, h.front], [-3.02, -1.262], [-4.6, -3.042]];
  for (const [x0, x1] of doors) panel(k, h, { x0, x1, over: 2 }, "#ffffff", PAINT);
  panel(k, h, { x0: h.back, x1: -4.622, over: 3 }, "#ffffff", PAINT); tail(k, h, 0.12, "#ffffff", PAINT);
  // A black band down each side for the name, with a fine line under it.
  const lo = run([[-4.6, 2.36], [-1.24, 2.2]], 0), hi = run([[-4.6, 2.72], [-1.24, 2.62]], 0), under = (y: (x: number) => number, by: number) => (x: number): number => y(x) - by;
  for (const [x0, x1] of doors.slice(1)) panel(k, h, { x0, x1, lo, hi, out: 0.026, edge: 0.008 }, COAL, GLOSSY), panel(k, h, { x0, x1, lo: under(lo, 0.055), hi: under(lo, 0.025), out: 0.025, edge: 0.006 }, "#e9dfc4", GLOSSY);
  // The front wall, either side of the cab.
  k.round(0.05, h.top(0) - 2.2, 2.2, 0.02, "#ffffff", { at: [h.front - 0.03, (h.top(0) + 2.16) / 2, 0] }, PAINT);
  for (const x of [-1.5, -3.3]) latch(k, h, x, 2.0);
  for (const s of [1, -1]) for (let i = 0; i < 5; i++) { const x = -0.35 - i * 0.12; k.box(0.05, 0.36, 0.02, SHADOW, { at: [x, 2.72, s * (reach(h, x, 2.72) + 0.024)], rot: [0, 0, 0.25] }, PLASTIC); }
  // Left: slots behind the engine. Right: the round screen that keeps chaff out of the radiator.
  for (let i = 0; i < 5; i++) { const y = 2.02 - i * 0.055, x = -3.85; k.box(1.0, 0.026, 0.014, SHADOW, { at: [x, y, -(reach(h, x, y) + 0.024)] }, PLASTIC); }
  const disc = screen(k, mat, 0.47, [-3.82, 2.54, reach(h, -3.82, 2.54) + 0.012], "side");

  grainTank(k, SMALL_TANK, 1, COAL, PLASTIC);
  rimPlates(k, SMALL_TANK[1]!, h.front, 1.06, 3.15);
  const smoke = engineDeck(k, -4.6, -2.46, 3.13, 1.03, 0.86);
  rail(k, [[-2.7, 3.15, 0.98], [-2.7, 3.78, 0.98], [-4.5, 3.74, 0.98], [-4.5, 3.74, -0.98], [-2.7, 3.78, -0.98], [-2.7, 3.15, -0.98]], 0.02, DARK, 0.14);
  for (const s of [1, -1]) { k.bar([-4.48, 3.1, s * 0.96], [-4.48, 3.72, s * 0.96], 0.018, DARK, SATIN); k.bar([-3.6, 3.12, s * 0.98], [-3.6, 3.76, s * 0.98], 0.016, DARK, SATIN); }
  spoutFoot(k, h, AUGER.ahead, SMALL_SPOUT.y, SMALL_SPOUT.z, SMALL_SPOUT.r);
  k.box(0.08, 0.05, 0.42, DARK, { at: [-3.5, 2.79, -1.42] }, SATIN).box(0.08, 0.16, 0.04, DARK, { at: [-3.5, 2.87, -1.72] }, SATIN); // where it rests
  landing(k, { x0: 0.64, x1: 1.8, y: 1.88, z0: -0.86, z1: -1.58, gate: 1.3, foot: [0.5, 0.18] });
  chopper(k, h.back, 1.94, 1.12);
  tailEnd(k, (z) => h.back - 0.02 - 0.12 * (1 - (z / 0.8) ** 2) * 0.96, 2.2, 0.72, 1.72, 2.5);

  const c = bigCab(k, mat, SMALL_CAB), back: V3 = [-4.56, 3.62, 0.8];
  for (const s of [1, -1]) k.round(0.09, 0.13, 0.22, 0.025, DARK, { at: [back[0] + 0.03, back[1], s * back[2]] }, PLASTIC);
  const lenses = [...c.lenses, ...headlights(k, 1.3, 1.62, 0.92), ...[1, -1].map((s) => new THREE.BoxGeometry(0.012, 0.09, 0.17).translate(back[0] - 0.02, back[1], s * back[2]))].map((g) => (g.index ? g.toNonIndexed() : g));
  return { body: [k.build(mat), ...c.parts], steering: c.steering, turning: [disc], smoke, lenses,
    lamps: lampsOf(SMALL_CAB, 18, back, [h.back - 0.06, 2.2, 0.62], c.beacons), name: { x: -2.14, y: 2.44, out: reach(h, -2.14, 2.44) + 0.036, size: 1.5, lean: 0 } };
}

export const FOUR_ROW: CombinePlan = {
  build: smallShape, tank: SMALL_TANK, driver: [0.66, 2.3], auger: AUGER, spout: SMALL_SPOUT, heads: { corn: fourRow, wheat: smallGrain }, headAt: [1.0, 1.42],
  big: { r: 1, w: 0.74, z: [1.33], lugs: 22 }, small: { x: -4.2, z: 1.05, r: 0.66, w: 0.42 }, rim: SILVER,
};

// ---- Eight rows ----------------------------------------------------------------

function foldingHead(mat: THREE.Material): Head {
  const group = new THREE.Group(), HINGE = -0.02, HALF = 1.6;
  const mid = headPart(mat, -HALF, HALF, 4, [], DARK), spin = [mid.screw], wings: { g: THREE.Group; s: number }[] = [];
  const house = new Kit(91);
  feeder(house, 2.3, 0.72, 1.3, 0.5, -0.3, -0.36);
  for (const s of [1, -1]) house.box(0.12, 0.26, 0.14, "#ffffff", { at: [1.6, HINGE - 0.13, s * (HALF - 0.09)] }, PAINT);
  group.add(mid.group, house.build(mat));
  for (const s of [1, -1]) {
    const g = new THREE.Group(), part = headPart(mat, s > 0 ? HALF : -2 * HALF, s > 0 ? 2 * HALF : -HALF, 2, [s], DARK);
    part.group.position.set(0, -HINGE, -s * HALF); g.position.set(0, HINGE, s * HALF);
    part.group.add(new Kit(92).tube(0.06, 0.06, 0.42, CAST, { at: [1.68, HINGE, s * HALF], rot: [0, 0, Math.PI / 2] }, IRON).box(0.12, 0.26, 0.14, "#ffffff", { at: [1.6, HINGE - 0.13, s * (HALF + 0.09)] }, PAINT).box(0.62, 0.11, 0.02, ORANGE, { at: [1.95, -1.0, s * 3.24] }, GLOSSY).box(0.03, 0.12, 0.3, "#b3261a", { at: [1.55, -0.4, s * 2.95] }, { rough: 0.2 }).build(mat));
    g.add(part.group); group.add(g); spin.push(part.screw); wings.push({ g, s });
  }
  // One side goes over a little ahead of the other.
  return { group, spin, fold: (open) => { for (const { g, s } of wings) g.rotation.x = -s * Math.PI * (1 - (s > 0 ? THREE.MathUtils.smoothstep(open, 0.12, 1) : THREE.MathUtils.smoothstep(open, 0, 0.88))); } };
}

const BIG_TANK: Level[] = [{ y: 2.6, x0: -2.4, x1: -0.7, half: 0.5, cut: 0.14 }, { y: 3.5, x0: -3.0, x1: 0.2, half: 1.16, cut: 0.22 }, { y: 3.72, x0: -3.0, x1: 0.2, half: 1.16, cut: 0.22 }, { y: 4.52, x0: -3.5, x1: 0.22, half: 1.7, cut: 0.66 }];
const BIG_CAB: CabPlan = {
  rows: [[2.12, 0.58, 2.1, 0.86], [2.6, 0.54, 2.48, 0.98], [3.86, 0.62, 2.5, 0.98]], door: 0.24, bow: 0.24, column: 1.78, seat: { x: 1.16, y: 2.7 },
  roof: { x0: 0.5, x1: 2.78, half: 1.14, corner: 0.24, bow: 0.18, y: 3.82 }, lamps: [0.2, 0.42, 0.64, 0.84], beacons: [0.84, -0.84], stalks: 0.3,
};
const BIG_SPOUT = { y: 3.42, z: -1.78, r: 0.2, rise: 0.19, boot: "#1b1b1c" };

function bigShape(mat: THREE.Material): CombineShape {
  const k = new Kit(35), low = run([[-6.25, 2.22], [-5.4, 2.02], [-4.0, 1.86], [-3.62, 1.4], [-1.5, 1.32], [0.4, 1.32]], 0.12);
  const h: Hide = { back: -6.25, front: 0.4, half: run([[-6.25, 1.36], [-5.2, 1.46], [-2.5, 1.51], [0.4, 1.46]], 0.3), top: run([[-6.25, 3.24], [-5.35, 3.52], [-4.2, 3.62], [0.4, 3.62]], 0.2), low: arched(low, 1.28, 1.08), shoulder: 0.17, turn: 0.3, nose: 0.1, tuck: 0.14 };
  belly(k, { r: 1.08, room: 0.9, rear: { x: -4.7, r: 0.78, half: 1.25 }, half: 1.16, end: -6.05, frame: 1.28 });
  panel(k, h, { x0: h.back, x1: h.front, over: 2, out: -0.012, edge: 0 }, SHADOW, PLASTIC);
  const doors: [number, number][] = [[-1.4, h.front], [-3.3, -1.422], [-5.18, -3.322]];
  // Paint above, a black sash that sweeps up to the back, and paint again below it.
  const lo = run([[-6.25, 2.72], [-3.6, 2.12], [-1.4, 1.92]], 0.3), hi = run([[-6.25, 2.98], [-3.6, 2.66], [-1.4, 2.5]], 0.3), shift = (y: (x: number) => number, by: number) => (x: number): number => y(x) + by;
  panel(k, h, { x0: doors[0]![0], x1: h.front, over: 2 }, "#ffffff", PAINT);
  for (const [x0, x1] of [...doors.slice(1), [h.back, -5.202] as [number, number]]) {
    panel(k, h, { x0, x1, lo: shift(hi, 0.02), over: x0 === h.back ? 3 : 2, out: 0.024 }, "#ffffff", PAINT); panel(k, h, { x0, x1, lo, hi, out: 0.012 }, COAL, GLOSSY);
    panel(k, h, { x0, x1, lo: shift(lo, -0.05), hi: shift(lo, -0.012), out: 0.018, edge: 0.01 }, ORANGE, GLOSSY); panel(k, h, { x0, x1, hi: shift(lo, -0.06), out: 0.02 }, "#ffffff", PAINT);
  }
  tail(k, h, 0.12, "#ffffff", PAINT); tail(k, h, 0.12, COAL, GLOSSY, 0.034, 2.72, 2.98, 0.86);
  k.round(0.05, h.top(0) - 2.4, 2.6, 0.02, "#ffffff", { at: [h.front - 0.03, (h.top(0) + 2.36) / 2, 0] }, PAINT);
  for (const x of [-1.7, -3.6]) latch(k, h, x, 1.78);
  // Gills behind the front wheel arch, and slots at the back.
  for (const s of [1, -1]) {
    for (let i = 0; i < 6; i++) { const x = -3.75 - i * 0.17, y = 3.12; k.box(0.06, 0.34, 0.016, SHADOW, { at: [x, y, s * (reach(h, x, y) + 0.028)], rot: [0, 0, -0.45] }, PLASTIC); }
    for (let i = 0; i < 4; i++) { const x = -0.45 - i * 0.13, y = 3.02; k.box(0.05, 0.4, 0.016, SHADOW, { at: [x, y, s * (reach(h, x, y) + 0.024)], rot: [0, 0, -0.45] }, PLASTIC); }
  }

  grainTank(k, BIG_TANK, 1, COAL, PLASTIC);
  rimPlates(k, BIG_TANK[1]!, h.front, 1.32, 3.56);
  const smoke = engineDeck(k, -5.18, -3.06, 3.54, 1.28, 0.95);
  const disc = screen(k, mat, 0.44, [-4.66, 3.92, 0.62], "up", 0.12);
  k.round(1.0, 0.36, 1.0, 0.08, "#ffffff", { at: [-4.66, 3.72, 0.62], rot: [0, 0, 0.12] }, PAINT);
  rail(k, [[-3.62, 3.56, 1.22], [-3.62, 4.26, 1.22], [-5.1, 4.2, 1.22], [-5.1, 4.2, -1.22], [-3.62, 4.26, -1.22], [-3.62, 3.56, -1.22]], 0.022, DARK, 0.16);
  for (const s of [1, -1]) { k.bar([-5.08, 3.5, s * 1.2], [-5.08, 4.18, s * 1.2], 0.018, DARK, SATIN); k.bar([-4.4, 3.54, s * 1.22], [-4.4, 4.22, s * 1.22], 0.016, DARK, SATIN); }
  spoutFoot(k, h, BIG_AUGER.ahead, BIG_SPOUT.y, BIG_SPOUT.z, BIG_SPOUT.r);
  k.box(0.09, 0.05, 0.5, DARK, { at: [-4.6, 3.18, -1.66] }, SATIN).box(0.09, 0.18, 0.04, DARK, { at: [-4.6, 3.26, -2.0] }, SATIN);
  landing(k, { x0: 0.66, x1: 2.24, y: 2.13, z0: -0.92, z1: -1.72, gate: 1.66, foot: [0.5, 0.3] });
  chopper(k, h.back, 2.2, 1.28);
  tailEnd(k, (z) => h.back - 0.02 - 0.12 * (1 - (z / 1.05) ** 2) * 0.96, 2.42, 0.86, 1.95, 2.42);

  const c = bigCab(k, mat, BIG_CAB), back: V3 = [-5.16, 4.06, 1.02];
  for (const s of [1, -1]) k.round(0.1, 0.14, 0.26, 0.03, DARK, { at: [back[0] + 0.03, back[1], s * back[2]] }, PLASTIC);
  const lenses = [...c.lenses, ...headlights(k, 1.86, 1.86, 0.98), ...[1, -1].map((s) => new THREE.BoxGeometry(0.012, 0.1, 0.2).translate(back[0] - 0.024, back[1], s * back[2]))].map((g) => (g.index ? g.toNonIndexed() : g));
  return { body: [k.build(mat), ...c.parts], steering: c.steering, turning: [disc], smoke, lenses,
    lamps: lampsOf(BIG_CAB, 21, back, [h.back - 0.06, 2.42, 0.76], c.beacons), name: { x: -2.36, y: 2.3, out: reach(h, -2.36, 2.3) + 0.03, size: 1.7, lean: 0 } };
}

export const HARVESTER: CombinePlan = {
  build: bigShape, tank: BIG_TANK, driver: [1.16, 2.7], auger: BIG_AUGER, spout: BIG_SPOUT, heads: { corn: foldingHead, wheat: bigGrain }, headAt: [1.7, 1.42],
  big: { r: 1.08, w: 0.6, z: [1.22, 1.98], lugs: 24 }, small: { x: -4.7, z: 1.25, r: 0.78, w: 0.5 }, rim: "#d9540f",
};
