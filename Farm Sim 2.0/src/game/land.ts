/**
 * The lay of the land: a real farmstead and the fields around it, on a gravel
 * road in Story County, Iowa. Everything here was traced from the public aerial
 * photo, in photo pixels, so it lines up with the picture drawn underneath.
 *
 * Everything is true size: a meter here is a meter there.
 */
import { YARD } from "./config";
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
 * driven in one go: the inside one bends 9 m tighter than the edge does, which
 * leaves it just wider than the combine can turn.
 */
export const FIELDS: Field[] = [
  field("front", "Front field", 0, [[1123, 784, 16], [1334, 783, 15], [1335, 878, 17], [1123, 878, 15]]),
  field("corner", "Corner field", 0, [[1124, 898, 15], [1332, 898, 16.5], [1332, 966, 15.5], [1280, 966, 80], [1215, 975, 80], [1131, 973, 16]]),
  field("middle", "Middle field", 0, [[1220, 668, 16], [1338, 666, 17], [1338, 776, 15], [1196, 777, 4], [1220, 748, 30]]),
  field("back", "Back field", 0, [[1142, 504, 17], [1336, 502, 15], [1337, 657, 16], [1145, 658, 15.5]]),
];

/** How wide the corners were in farms saved with the first rounded fields. */
const WIDER: Record<string, number[]> = { front: [30, 24, 34, 22], corner: [22, 32, 24, 150, 150, 27], middle: [26, 34, 23, 4, 45], back: [36, 25, 32, 24] };
export const widerOutline = (f: Field): Pt[] => wear(f.corners, WIDER[f.id]!, f.corners[0]!.x + f.corners[0]!.z).poly;

/** Gravel, as center lines with a half width. */
export const ROADS: { line: Pt[]; half: number }[] = [
  { line: ([[0, 882], [520, 884], [1113, 887], [1536, 889], [2000, 891]] as [number, number][]).map(at), half: 3.3 },
  { line: ([[1113, 887], [1119, 960], [1127, 1030], [1133, 1100], [1140, 1400]] as [number, number][]).map(at), half: 2.7 },
  { line: ([[1448, 300], [1451, 1400]] as [number, number][]).map(at), half: 3.2 },
  { line: ([[1061, 886], [1060, 760], [1061, 700]] as [number, number][]).map(at), half: 1.9 },
];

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

/** Woods, read off the photo: one bit for every 13 m square of the land. */
const WOOD_N = 128, WOOD_CELL = LAND.size / WOOD_N;
const woodBits = Uint8Array.from(atob(WOODS), (c) => c.charCodeAt(0));
export function wooded(x: number, z: number): boolean {
  const i = Math.floor((x - LAND.x0) / WOOD_CELL), j = Math.floor((z - LAND.z0) / WOOD_CELL);
  if (i < 0 || j < 0 || i >= WOOD_N || j >= WOOD_N || (x > YARD.x0 && x < YARD.x1 && z > YARD.z0 && z < YARD.z1)) return false;
  const n = j * WOOD_N + i;
  return ((woodBits[n >> 3] ?? 0) >> (n & 7) & 1) === 1;
}
