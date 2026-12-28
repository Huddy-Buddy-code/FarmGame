/**
 * Everything on the farm you can't drive through: walls, trees, fences, poles,
 * brush, clutter. Two ways to ask about it. `hits` is exact, for a machine's
 * whole outline. `Room` is a map of how far it is to the nearest solid thing
 * from anywhere, so a route can check a spot with one look, however much there
 * is on the farm.
 */
import { KINDS, corners, depthInBox } from "./buildings";
import type { Box, Building } from "./buildings";
import { YARD_TREES } from "./config";
import type { Pose, Rect } from "./config";
import { FIELDS, LAND, REACH, depthIn, depthInRoad, wooded } from "./land";
import type { Pt } from "./land";

export interface Solid { at: Pose; box: Box; what: string; /** Its corners, and how far out they reach. */ pts: Pt[]; r: number; cos: number; sin: number }
export function solid(x: number, z: number, h: number, box: Box, what: string): Solid {
  const at = { x, z, h }, pts = corners(at, box);
  return { at, box, what, pts, r: Math.max(...pts.map((p) => Math.hypot(p.x - x, p.z - z))), cos: Math.cos(h), sin: Math.sin(h) };
}
const square = (x: number, z: number, half: number, what: string): Solid => solid(x, z, 0, [-half, -half, half, half], what);
const slab = (x0: number, z0: number, x1: number, z1: number, what: string): Solid => solid((x0 + x1) / 2, (z0 + z1) / 2, 0, [(x0 - x1) / 2, (z0 - z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2], what);

/** Brush along the edges of the yard: x, z, how tall, and whether it's maple. */
export const HEDGE: [number, number, number, 0 | 1][] = [
  [-82.2, 36.9, 1.9, 1], [-81.6, 40.4, 1.3, 0], [-81.5, 38.2, 2.1, 0], [0.8, 48.7, 2.2, 0], [-2.6, 48.3, 1.6, 0], [-1.9, 48.7, 1.8, 0], [-30.9, 48.8, 1.6, 0], [-33.9, 48.4, 2.1, 0], [-32.9, 47.9, 1.2, 1],
  [-81.9, 8, 1.2, 0], [-81.4, 7.7, 1.9, 1], [-81.5, 10.5, 1.1, 0], [-64.7, 48.9, 1.6, 1], [-64.3, 48.5, 1.8, 0], [-65.6, 48.4, 2.2, 0], [-65.5, 49.1, 1.1, 0], [-66.6, 47.8, 1.3, 0], [-62.2, 49, 1.3, 0],
  [-81.3, -18, 1.4, 0], [-81.9, -19.4, 1.7, 0], [-81.4, -15.3, 1.4, 1], [-57.2, 48.7, 1.2, 0], [-53.2, 47.9, 1.7, 1], [-55.9, 48.2, 1.2, 0], [-13.1, 48.9, 1.4, 1], [-14.1, 48.6, 1.7, 0], [-14.5, 48, 1.4, 0],
  [-81.6, 26.4, 1.5, 0], [-81.9, 27.7, 1.5, 0], [-82, 30.9, 1.7, 0], [-23.1, 48.6, 1.9, 0], [-24.2, 48.1, 1.8, 0], [-23.6, 48.7, 1.6, 1], [-54.9, 48.2, 1.8, 0], [-56.8, 48.2, 1.3, 1], [-54, 47.9, 1.9, 0],
  [-82.1, 20.3, 2.1, 1], [-81.9, 18.8, 1.4, 0], [-81.7, 19.8, 1.6, 0], [-72.4, 48.5, 1.3, 0], [-73.8, 48.2, 1.2, 0], [-76.4, 48.7, 1.9, 0], [-1.8, 49, 2.2, 0], [-1.6, 48.4, 1.5, 0], [-0.3, 48.1, 1.9, 1],
];
/** Power poles along the road, by their x. */
export const POLES = [-190, -152, -114, -76, -38, 0, 38, 76, 114, 152, 190];
export const POLE_Z = -52.8;
/** Old square bales, stacked beside the barn. */
export const STRAW: Pt = { x: -74.6, z: -44 };

/** Piles of clutter, each drawn around its own middle. One is cleared away from any spot you build on or park on. `clutter.ts` draws them, in this order. */
export const CLUTTER: (Pose & { box: Box })[] = [
  { x: -28.6, z: -44, h: 0, box: [-1.5, -3.6, 1.5, 3.6] }, // pallets, tires and drums beside the workshop
  { x: -52.7, z: -42.6, h: 0, box: [-0.8, -5, 1.1, 5] }, // posts and a wheelbarrow along the barn's end wall
  { x: -76, z: -36.5, h: 0.35, box: [-2.4, -1.9, 2.4, 1.9] }, // scrap
  { x: -36.5, z: 45.2, h: 0.5, box: [-1.2, -1.7, 2.7, 1.7] }, // an old rake
  { x: -62.6, z: 8.2, h: 0.12, box: [-2.7, -1.1, 2.7, 1.1] }, // the old truck
  { x: -57.4, z: 31.4, h: 0, box: [-1.5, -0.7, 1.5, 0.7] }, // the house's gas tank
  { x: -44, z: -50.4, h: 0, box: [-0.3, -1.7, 0.3, 1.7] }, { x: -54, z: -50.4, h: 0, box: [-0.3, -1.7, 0.3, 1.7] }, // a gate on each side of the way in
  { x: -51.9, z: -35.9, h: 0, box: [-0.4, -0.4, 0.4, 0.4] }, // the yard light's pole
];
/** The one the yard is lit from can't be cleared away. */
export const clutter = (i: number): Solid => { const c = CLUTTER[i]!; return solid(c.x, c.z, c.h, c.box, "clutter"); };

/** What came with the land and never moves. */
export const SCENERY: Solid[] = [
  slab(-45.5, -48.5, -30.5, -39.5, "workshop"), slab(-25.2, -47.4, -18.4, -40.6, "bin"), slab(-17.5, -47.1, -12.5, -42.1, "bin"),
  slab(-72, 17.8, -61, 28, "house"), slab(-76.4, -14.4, -73.6, -11.6, "windmill"), square(-76, -8.4, 1.4, "stock tank"),
  slab(-82, -52.1, -54, -51.9, "fence"), slab(-44, -52.1, -6, -51.9, "fence"), slab(-79, 33.9, -54, 34.1, "fence"), slab(-54.1, 30, -53.9, 34, "fence"),
  slab(9.6, -50.6, 18.8, -48.7, "hay"), slab(13.2, -47.8, 15.2, -45.6, "hay"), slab(STRAW.x - 1.8, STRAW.z - 0.7, STRAW.x + 1.9, STRAW.z + 0.7, "straw"), slab(-60.4, 16, -57.3, 17.2, "woodpile"), square(-45.6, -53, 0.15, "mailbox"),
  ...YARD_TREES.map(([x, z, h]) => square(x, z, h * 0.045, "tree")),
  ...POLES.map((x) => square(x, POLE_Z, 0.16, "pole")),
  ...HEDGE.map(([x, z, h]) => square(x, z, h * 0.35, "brush")),
];

/** Where each tree in the woods stands. */
let woods: Pt[] | null = null;
export function woodTrees(): Pt[] {
  if (woods) return woods;
  let s = 5;
  // The same dice as the scenery's, so the woods stay as they were.
  const rnd = (): number => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const APART = 9, out: Pt[] = [];
  for (let z = LAND.z0; z < LAND.z0 + LAND.size; z += APART) for (let x = LAND.x0; x < LAND.x0 + LAND.size; x += APART) {
    const p = { x: x + (rnd() - 0.5) * 8, z: z + (rnd() - 0.5) * 8 };
    if (wooded(p.x, p.z) && depthInRoad(p) < -5 && !FIELDS.some((f) => depthIn(f, p) > -4)) out.push(p);
  }
  return (woods = out);
}
let trunks: Solid[] | null = null;
/** The ones within reach, as solid things. */
export const TRUNKS = (): Solid[] => trunks ??= woodTrees().filter((p) => p.x > REACH.x0 - 4 && p.x < REACH.x1 + 4 && p.z > REACH.z0 - 4 && p.z < REACH.z1 + 4).map((p) => square(p.x, p.z, 0.3, "woods"));

/** Buildings as they stand, or with `sheds`, as solid blocks nobody plans a way through. */
export const buildingSolids = (all: Building[], sheds: boolean): Solid[] => all.flatMap((b) => KINDS[b.kind][sheds ? "solid" : "walls"].map((box) => solid(b.x, b.z, b.h, box, KINDS[b.kind].name)));
export const fenced = (r: Rect, what: string): Solid => slab(r.x0, r.z0, r.x1, r.z1, what);

/** Do two outlines overlap? */
export const hits = (a: Solid, b: Solid): boolean => overlapOf(a, b) > 0;
/** How far one outline would have to move to be clear of another: 0 if it already is. */
export function overlapOf(a: Solid, b: Solid): number {
  const dx = a.at.x - b.at.x, dz = a.at.z - b.at.z, r = a.r + b.r;
  if (dx * dx + dz * dz > r * r) return 0;
  let least = Infinity;
  for (const [cos, sin] of [[a.cos, a.sin], [-a.sin, a.cos], [b.cos, b.sin], [-b.sin, b.cos]] as const) {
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const p of a.pts) { const d = p.x * cos + p.z * sin; if (d < a0) a0 = d; if (d > a1) a1 = d; }
    for (const p of b.pts) { const d = p.x * cos + p.z * sin; if (d < b0) b0 = d; if (d > b1) b1 = d; }
    const over = Math.min(a1 - b0, b1 - a0);
    if (over <= 0) return 0;
    if (over < least) least = over;
  }
  return least;
}
/** How far a spot is from an outline: 0 or less inside it. */
export const gapTo = (s: Solid, x: number, z: number): number => -depthInBox(s.at, s.box, x, z);

// ---- How far to the nearest solid thing ------------------------------------------

/** Meters between the map's points, and as far as it bothers to measure. */
export const FINE = 1.25, FAR = 7;
export const NX = Math.round((REACH.x1 - REACH.x0) / FINE) + 1, NZ = Math.round((REACH.z1 - REACH.z0) / FINE) + 1;

function stamp(gap: Float32Array, { at, box, cos, sin, r }: Solid, undo: number[] | null = null): void {
  const reach = r + FAR, [f0, s0, f1, s1] = box, i0 = Math.max(0, Math.ceil((at.x - reach - REACH.x0) / FINE)), i1 = Math.min(NX - 1, Math.floor((at.x + reach - REACH.x0) / FINE)), j1 = Math.min(NZ - 1, Math.floor((at.z + reach - REACH.z0) / FINE));
  for (let j = Math.max(0, Math.ceil((at.z - reach - REACH.z0) / FINE)); j <= j1; j++) {
    const dz = REACH.z0 + j * FINE - at.z;
    for (let i = i0, n = j * NX + i0; i <= i1; i++, n++) {
      const dx = REACH.x0 + i * FINE - at.x, f = dx * cos + dz * sin, s = dz * cos - dx * sin, df = f0 - f > f - f1 ? f0 - f : f - f1, ds = s0 - s > s - s1 ? s0 - s : s - s1;
      const d = df > 0 && ds > 0 ? Math.sqrt(df * df + ds * ds) : df > ds ? df : ds;
      if (d < gap[n]!) { if (undo) undo.push(n, gap[n]!); gap[n] = d; }
    }
  }
}

/** The woods and the edge of the land, which are the same on every farm. Trees stand 9 m apart, so each one takes up enough to close the gaps between them. */
let wild: Float32Array | null = null;
function wilds(): Float32Array {
  if (wild) return wild;
  wild = new Float32Array(NX * NZ);
  for (let j = 0, n = 0; j < NZ; j++) for (let i = 0; i < NX; i++, n++) wild[n] = Math.min(FAR, Math.min(i, NX - 1 - i, j, NZ - 1 - j) * FINE);
  for (const t of TRUNKS()) stamp(wild, square(t.at.x, t.at.z, 3, "woods"));
  return wild;
}

export class Room {
  private readonly still = wilds().slice();
  readonly gap = this.still.slice();
  private readonly undo: number[] = [];

  /** Call when anything that stays put is put up, moved or taken away. */
  set(all: Solid[]): void {
    this.still.set(wilds());
    for (const s of all) stamp(this.still, s);
    this.gap.set(this.still);
  }
  /** Have some other things stand there too, just for as long as `use` takes. */
  among<T>(others: Solid[], use: () => T): T {
    const { gap, undo } = this;
    undo.length = 0;
    for (const s of others) stamp(gap, s, undo);
    try { return use(); } finally { for (let i = undo.length - 2; i >= 0; i -= 2) gap[undo[i]!] = undo[i + 1]!; undo.length = 0; }
  }
  /** Meters from a spot to the nearest solid thing. Less than 0 is inside one. */
  at(x: number, z: number): number {
    const u = (x - REACH.x0) / FINE, v = (z - REACH.z0) / FINE;
    if (!(u >= 0 && v >= 0 && u < NX - 1 && v < NZ - 1)) return 0;
    const i = u | 0, j = v | 0, a = u - i, b = v - j, n = j * NX + i, g = this.gap;
    return (g[n]! * (1 - a) + g[n + 1]! * a) * (1 - b) + (g[n + NX]! * (1 - a) + g[n + NX + 1]! * a) * b;
  }
}

// ---- A machine's own shape -------------------------------------------------------

/** Circles down the middle that cover a box from end to end: how far ahead of its pose each one is, and how big. */
export type Discs = { at: number[]; r: number };
function discs(f0: number, f1: number, half: number): Discs {
  const n = Math.max(1, Math.ceil((f1 - f0) / (half * 1.1))), step = (f1 - f0) / n;
  return { at: Array.from({ length: n }, (_, i) => f0 + (i + 0.5) * step), r: Math.hypot(half, step / 2) };
}
/** Something that follows on a pin. `eases` if the driver straightens it up on the go. */
export interface Tow { pin: number; tongue: number; eases: boolean; body: Discs; now: Pose | null }
export interface Shape { body: Discs; tow: Tow | null; /** Half its width at the widest. */ half: number }
export function shapeOf(spec: { nose: number; tail: number; half: number }, tool: { rig: { tail: number; half: number; pin?: number; tongue?: number; box: number[] }; pose: Pose; frame: Pose | null; reach: number } | null): Shape {
  if (!tool) return { body: discs(-spec.tail, spec.nose, spec.half), tow: null, half: spec.half };
  const { tail, half, pin, tongue, box } = tool.rig, wide = Math.max(half, spec.half);
  if (tongue) return { body: discs(-spec.tail, spec.nose, spec.half), tow: { pin: pin!, tongue, eases: false, body: discs(tool.reach - tail + 0.1, box[3]!, half), now: tool.pose }, half: wide };
  if (pin) return { body: discs(-spec.tail, spec.nose, spec.half), tow: { pin, tongue: pin, eases: true, body: discs(2 * pin - tail, 2 * pin - 1.2, half), now: tool.frame }, half: wide };
  return { body: discs(-tail, spec.nose, wide), tow: null, half: wide };
}
/** Where a towed thing ends up once the machine has gone `ds` meters to `p`. */
export function towed(t: Tow, was: Pose, p: Pose, ds: number, back = false): Pose {
  const px = p.x - Math.cos(p.h) * t.pin, pz = p.z - Math.sin(p.h) * t.pin;
  let h = Math.atan2(pz - was.z, px - was.x);
  if (t.eases || back) { let bend = h - p.h; bend -= Math.PI * 2 * Math.round(bend / (Math.PI * 2)); h = p.h + bend * Math.exp(-ds / 2); }
  return { x: px - Math.cos(h) * t.tongue, z: pz - Math.sin(h) * t.tongue, h };
}
export const straightBehind = (t: Tow, p: Pose): Pose => ({ x: p.x - Math.cos(p.h) * (t.pin + t.tongue), z: p.z - Math.sin(p.h) * (t.pin + t.tongue), h: p.h });
