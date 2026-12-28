/**
 * The lay of the land: a real farmstead and the fields around it, on a gravel
 * road in Story County, Iowa. Everything here was traced from the public aerial
 * photo, in photo pixels, so it lines up with the picture drawn underneath.
 *
 * Everything is true size: a meter here is a meter there.
 */
import { YARD } from "../config";
import { WOODS } from "./woods";

export interface Pt { x: number; z: number }
/** A stretch of a field's edge a machine can follow without stopping, a point a meter, with the field on the right. A closed one goes all the way round. */
export interface Edge { line: Pt[]; closed: boolean }
export interface Field {
  id: string; name: string; acres: number; poly: Pt[]; /** Which way the rows run. */ rows: number; center: Pt;
  /** Where the sides would meet if the corners weren't rounded. */
  corners: Pt[]; edges: Edge[];
}

const SQM_PER_ACRE = 4046.86;
/** Everything the game keeps track of. A square, so maps of it are simple. */
export const LAND = { x0: -864.4, z0: -868.62, size: 1710.08 };
/** The part you can drive on. */
export const REACH = { x0: -376, z0: -815, x1: 492, z1: 340 };

/** Size of one photo pixel, in meters. */
export const PIXEL = 1.77253;
/** From photo pixels to meters. The road past the farm is at z = -57. */
export const at = ([px, py]: readonly [number, number]): Pt => ({ x: (px - 1113) * PIXEL + 4, z: (py - 887) * PIXEL - 57 });

/** Corners rounded tighter than this are too sharp to drive round. Machines stop there and turn. */
const SHARP = 8;
/** How far the sides wander in from the straight line. They never go outside it. */
const WANDER = 2.8;
const heading = (a: Pt, b: Pt): number => Math.atan2(b.z - a.z, b.x - a.x);
const turned = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** An outline as a plow would have shaped it over the years: corners rounded, sides not quite straight. */
function wear(corners: Pt[], radii: number[], seed: number): { poly: Pt[]; edges: Edge[] } {
  const n = corners.length, all: (Pt & { sharp: boolean })[] = [], cut = corners.map((c, i) => {
    const h0 = heading(corners[(i + n - 1) % n]!, c), turn = turned(h0, heading(c, corners[(i + 1) % n]!));
    return { h0, turn, back: radii[i]! * Math.tan(Math.abs(turn) / 2) };
  });
  corners.forEach((c, i) => {
    const { h0, turn, back } = cut[i]!, r = radii[i]! * Math.sign(turn), steps = Math.ceil(radii[i]! * Math.abs(turn)), x = c.x - Math.cos(h0) * back, z = c.z - Math.sin(h0) * back;
    for (let k = 0; k <= steps; k++) { const h = h0 + (turn * k) / steps; all.push({ x: x + r * (Math.sin(h) - Math.sin(h0)), z: z - r * (Math.cos(h) - Math.cos(h0)), sharp: radii[i]! < SHARP }); }
    const from = all[all.length - 1]!, d = corners[(i + 1) % n]!, h = h0 + turn, long = Math.hypot(d.x - c.x, d.z - c.z) - back - cut[(i + 1) % n]!.back;
    for (let k = 1; k < Math.round(long); k++) { const f = (k * long) / Math.round(long); all.push({ x: from.x + Math.cos(h) * f, z: from.z + Math.sin(h) * f, sharp: false }); }
  });
  // Start from a sharp corner, if there is one, so no stretch is split by where the list begins.
  const first = all.findIndex((p, i) => !p.sharp && all[(i + all.length - 1) % all.length]!.sharp), closed = first < 0;
  if (!closed) all.push(...all.splice(0, first));
  const N = all.length, near = all.map((_, i) => { if (closed) return 1; let d = 0; while (d < 25 && !all[(i + d) % N]!.sharp && !all[(i - d + N) % N]!.sharp) d++; return d / 25; });
  const moved = all.map((p, i) => {
    const h = heading(all[(i + N - 1) % N]!, all[(i + 1) % N]!), a = (i / N) * Math.PI * 2, wave = 0.5 * Math.sin(a * 3 + seed) + 0.32 * Math.sin(a * 7 + seed * 2.3) + 0.18 * Math.sin(a * 11 + seed * 4.1), t = near[i]!;
    const inward = WANDER * (0.5 + 0.5 * wave) * t * t * (3 - 2 * t);
    return { x: p.x - Math.sin(h) * inward, z: p.z + Math.cos(h) * inward, sharp: p.sharp };
  });
  const edges: Edge[] = [];
  let run: Pt[] = [];
  const end = (): void => { if (run.length) edges.push({ line: ease(run, closed), closed }); run = []; };
  for (const p of moved) if (p.sharp) end(); else run.push({ x: p.x, z: p.z });
  end();
  // The outline itself needs only enough points to stay within a couple of centimeters.
  const eased = edges.flatMap((e) => e.line), smooth: Pt[] = [];
  let k = 0;
  for (const p of moved) smooth.push(p.sharp ? { x: p.x, z: p.z } : eased[k++]!);
  const poly: Pt[] = [smooth[0]!];
  let h = heading(smooth[0]!, smooth[1]!);
  for (let i = 1; i < N; i++) {
    const last = poly[poly.length - 1]!, p = smooth[i]!, on = heading(p, smooth[(i + 1) % N]!);
    if (Math.abs(turned(h, on)) * Math.hypot(p.x - last.x, p.z - last.z) > 0.16) { poly.push(p); h = on; }
  }
  return { poly, edges };
}

/** Take the kinks out of a line. The ends of an open one stay put. */
function ease(line: Pt[], closed: boolean): Pt[] {
  const n = line.length;
  return line.map((_, i) => {
    const reach = closed ? 9 : Math.min(9, i, n - 1 - i);
    let x = 0, z = 0, all = 0;
    for (let k = -reach; k <= reach; k++) { const p = line[(i + k + n) % n]!, w = Math.exp(-(k * k) / 32); x += p.x * w; z += p.z * w; all += w; }
    return { x: x / all, z: z / all };
  });
}

/** Corners as (photo x, photo y, radius in meters), clockwise as seen from above. */
function field(id: string, name: string, rows: number, outline: [number, number, number][]): Field {
  const corners = outline.map(([x, y]) => at([x, y])), { poly, edges } = wear(corners, outline.map((c) => c[2]), corners[0]!.x + corners[0]!.z);
  let twice = 0, cx = 0, cz = 0;
  poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length]!, c = a.x * b.z - b.x * a.z; twice += c; cx += (a.x + b.x) * c; cz += (a.z + b.z) * c; });
  return { id, name, rows, poly, corners, edges, acres: Math.abs(twice) / 2 / SQM_PER_ACRE, center: { x: cx / (3 * twice), z: cz / (3 * twice) } };
}

/**
 * Square corners are about as tight as they can be and still have every lap
 * driven in one go: the inside one bends 13 m tighter than the edge does, which
 * leaves it just wider than the combine can turn.
 */
export const FIELDS: Field[] = [
  field("front", "Front field", 0, [[1123, 784, 18.5], [1334, 783, 18], [1335, 878, 19.5], [1123, 878, 18]]),
  field("corner", "Corner field", 0, [[1124, 898, 18], [1332, 898, 19], [1332, 966, 18], [1280, 966, 80], [1215, 975, 80], [1131, 973, 18.5]]),
  field("middle", "Middle field", 0, [[1220, 668, 18.5], [1338, 666, 19.5], [1338, 776, 18], [1196, 777, 4], [1220, 748, 30]]),
  field("back", "Back field", 0, [[1142, 504, 19.5], [1336, 502, 18], [1337, 657, 18.5], [1145, 658, 18]]),
];

/** How wide the corners were in farms saved with earlier outlines, by the number each was saved under. */
const EARLIER: Record<number, Record<string, number[]>> = {
  2: { front: [30, 24, 34, 22], corner: [22, 32, 24, 150, 150, 27], middle: [26, 34, 23, 4, 45], back: [36, 25, 32, 24] },
  3: { front: [16, 15, 17, 15], corner: [15, 16.5, 15.5, 80, 80, 16], middle: [16, 17, 15, 4, 30], back: [17, 15, 16, 15.5] },
};
/** The outline a farm was saved with. The first ones had square corners. */
export const earlierOutline = (f: Field, shape = 1): Pt[] => { const r = EARLIER[shape]?.[f.id]; return r ? wear(f.corners, r, f.corners[0]!.x + f.corners[0]!.z).poly : f.corners; };

/**
 * Ways into the fields. The two along the road have a gravel entrance across the
 * ditch, flared so a wagon can swing in, and a landing beside it to wait on. The
 * two behind them are reached by a lane that runs up between the fields.
 */
const LANE = 1.9;
const lane = (...line: [number, number][]): { line: Pt[]; half: number } => ({ line: line.map(([x, z]) => ({ x, z })), half: LANE });
const entrance = (x: number, road: number, mouth: number, edge: number): ReturnType<typeof lane>[] => [lane([x, road], [x, edge]), lane([x - 8, road], [x, mouth]), lane([x + 8, road], [x, mouth])];

/** Gravel, as center lines with a half width. A `landing` is for standing on, not a way through, and leaves the ditch beside it alone. */
export const ROADS: { line: Pt[]; half: number; landing?: boolean }[] = [
  { line: ([[0, 882], [520, 884], [1113, 887], [1536, 889], [2000, 891]] as [number, number][]).map(at), half: 3.3 },
  { line: ([[1113, 887], [1119, 960], [1127, 1030], [1133, 1100], [1140, 1400]] as [number, number][]).map(at), half: 2.7 },
  { line: ([[1448, 300], [1451, 1400]] as [number, number][]).map(at), half: 3.2 },
  { line: ([[1061, 886], [1060, 760], [1061, 700]] as [number, number][]).map(at), half: 1.9 },
  ...entrance(64, -56.7, -65.5, -76), { ...lane([34, -68.9], [94, -68.9]), landing: true },
  ...entrance(95, -56.6, -47.8, -35.5), { ...lane([65, -43.7], [125, -43.7]), landing: true },
  lane([6, -57], [10.5, -67], [12, -78], [13, -130], [11.4, -185], [12, -235], [13.2, -241.4], [17, -245.2], [23, -246.5], [212, -246.7]), { ...lane([212, -246.7], [264, -246.8]), landing: true }, lane([212, -246.7], [212, -255]),
  lane([12, -235], [11.6, -330], [12, -443], [13.2, -449.6], [17.4, -453.8], [24, -455], [122, -455]), { ...lane([122, -455], [174, -455]), landing: true }, lane([122, -455], [122, -466.5]),
];
/** Where wagons wait for each field: the middle of each spot. They face along the landing, either way. */
export const LANDINGS: Record<string, Pt[]> = {
  front: [{ x: 81, z: -68.9 }, { x: 47, z: -68.9 }],
  corner: [{ x: 112, z: -43.7 }, { x: 78, z: -43.7 }],
  middle: [{ x: 250, z: -246.8 }, { x: 230, z: -246.8 }],
  back: [{ x: 160, z: -455 }, { x: 140, z: -455 }],
};
/** How far short of its spot a wagon lines up, so it ends up straight. */
export const LINE_UP = 11;
/** Where the first lap of a harvest starts, and so where the combine empties at the end of each: a straight side, well past the landing. */
export const LAP_START: Record<string, Pt> = { front: { x: 150, z: -75 }, corner: { x: 180, z: -36 }, middle: { x: 310, z: -254 }, back: { x: 225, z: -466 } };
/** Other places where there's a pipe and no ditch, and how far it reaches: the yard's drives, the elevator's and the sale barn's. */
export const CROSSINGS: [number, number, number][] = [[-49, -55, 5], [9, -9.5, 5], [0, -9.5, 5], [440, -60, 17], [-300, -57, 17]];

export function lineDistance(p: Pt, line: Pt[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!, dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t));
  }
  return best;
}

/** For each field, the smallest box around it, and which sides are worth measuring to from each 16 m square, worked out as they're needed. */
const TILE = 16, NEAR = 20, shapes = new Map<Field, { x0: number; z0: number; x1: number; z1: number; sides: Map<number, number[]> }>();
function toSide(f: Field, i: number, x: number, z: number): number {
  const a = f.poly[i]!, b = f.poly[(i + 1) % f.poly.length]!, dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
}

/** Meters inside a field's edge; negative outside. Well away from a field it's the least it could be. */
export function depthIn(f: Field, p: Pt): number {
  let s = shapes.get(f);
  if (!s) { const xs = f.poly.map((q) => q.x), zs = f.poly.map((q) => q.z); shapes.set(f, s = { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs), sides: new Map() }); }
  const off = Math.hypot(Math.max(s.x0 - p.x, 0, p.x - s.x1), Math.max(s.z0 - p.z, 0, p.z - s.z1));
  if (off > NEAR) return -off;
  let inside = false;
  const n = f.poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = f.poly[i]!, b = f.poly[j]!;
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  const ti = Math.floor(p.x / TILE), tj = Math.floor(p.z / TILE), key = ti * 4096 + tj;
  let sides = s.sides.get(key);
  if (!sides) {
    const from = f.poly.map((_, i) => toSide(f, i, (ti + 0.5) * TILE, (tj + 0.5) * TILE)), reach = Math.min(...from) + TILE * Math.SQRT2;
    s.sides.set(key, sides = from.flatMap((d, i) => (d <= reach ? [i] : [])));
  }
  let d = Infinity;
  for (const i of sides) d = Math.min(d, toSide(f, i, p.x, p.z));
  return inside ? d : -d;
}

export const fieldAt = (x: number, z: number): Field | null => FIELDS.find((f) => depthIn(f, { x, z }) > 0) ?? null;
/** Meters inside the nearest road's edge; negative outside. */
export const depthInRoad = (p: Pt): number => Math.max(...ROADS.map((r) => r.half - lineDistance(p, r.line)));

/** On a road or a lane that goes somewhere? */
export const onWay = (p: Pt): boolean => ROADS.some((r) => !r.landing && lineDistance(p, r.line) < r.half);
/** Is it on the edge of a field, away from its entrance and landing? */
export const onVerge = (p: Pt): boolean => FIELDS.some((f) => { const d = depthIn(f, p); return d < 0.5 && d > -4; }) && !ROADS.some((r) => r.landing && lineDistance(p, r.line) < 9);
/** Is it down in a roadside ditch? Not where a lane or a drive goes over. */
export function inDitch(p: Pt): boolean {
  let road = -99, over = -99;
  for (const r of ROADS) { if (r.landing) continue; const d = r.half - lineDistance(p, r.line); if (r.half > LANE) road = Math.max(road, d); else over = Math.max(over, d); }
  return road > -5 && road < -1.4 && over < -2 && !CROSSINGS.some(([x, z, r]) => Math.hypot(p.x - x, p.z - z) < r + 1);
}

/** Woods, read off the photo: one bit for every 13 m square of the land. */
const WOOD_N = 128, WOOD_CELL = LAND.size / WOOD_N;
const woodBits = Uint8Array.from(atob(WOODS), (c) => c.charCodeAt(0));
export function wooded(x: number, z: number): boolean {
  const i = Math.floor((x - LAND.x0) / WOOD_CELL), j = Math.floor((z - LAND.z0) / WOOD_CELL);
  if (i < 0 || j < 0 || i >= WOOD_N || j >= WOOD_N || (x > YARD.x0 && x < YARD.x1 && z > YARD.z0 && z < YARD.z1)) return false;
  const n = j * WOOD_N + i;
  return ((woodBits[n >> 3] ?? 0) >> (n & 7) & 1) === 1;
}
