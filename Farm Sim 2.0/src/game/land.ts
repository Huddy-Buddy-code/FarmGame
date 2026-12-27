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
export interface Field { id: string; name: string; acres: number; poly: Pt[]; /** Which way the rows run. */ rows: number; center: Pt }

const SQM_PER_ACRE = 4046.86;
/** Everything the game keeps track of. A square, so maps of it are simple. */
export const LAND = { x0: -864.4, z0: -868.62, size: 1710.08 };
/** The part you can drive on. */
export const REACH = { x0: -376, z0: -815, x1: 492, z1: 340 };

/** Size of one photo pixel, in meters. */
export const PIXEL = 1.77253;
/** From photo pixels to meters. The road past the farm is at z = -57. */
export const at = ([px, py]: readonly [number, number]): Pt => ({ x: (px - 1113) * PIXEL + 4, z: (py - 887) * PIXEL - 57 });

function field(id: string, name: string, rows: number, outline: [number, number][]): Field {
  const poly = outline.map(at);
  let twice = 0, cx = 0, cz = 0;
  poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length]!, c = a.x * b.z - b.x * a.z; twice += c; cx += (a.x + b.x) * c; cz += (a.z + b.z) * c; });
  return { id, name, rows, poly, acres: Math.abs(twice) / 2 / SQM_PER_ACRE, center: { x: cx / (3 * twice), z: cz / (3 * twice) } };
}

export const FIELDS: Field[] = [
  field("front", "Front field", 0, [[1123, 784], [1334, 783], [1335, 878], [1123, 878]]),
  field("corner", "Corner field", 0, [[1124, 898], [1332, 898], [1332, 966], [1280, 966], [1215, 975], [1131, 973]]),
  field("middle", "Middle field", 0, [[1220, 668], [1338, 666], [1338, 776], [1196, 777], [1220, 748]]),
  field("back", "Back field", 0, [[1142, 504], [1336, 502], [1337, 657], [1145, 658]]),
];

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

/** Meters inside a field's edge; negative outside. */
export function depthIn(f: Field, p: Pt): number {
  let inside = false;
  const n = f.poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = f.poly[i]!, b = f.poly[j]!;
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  const d = lineDistance(p, [...f.poly, f.poly[0]!]);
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
