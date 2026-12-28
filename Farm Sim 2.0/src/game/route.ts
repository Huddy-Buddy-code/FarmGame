/**
 * Getting around the farm without driving through the barn. One of these per
 * farm: it knows the land, the old buildings, and whatever you've put up.
 */
import { KINDS, depthInBox } from "./buildings";
import type { Box, Building } from "./buildings";
import { OBSTACLES, TRACTOR, YARD } from "./config";
import type { Pose, Rect } from "./config";
import { dubinsFirst, dubinsPaths, joinPaths, wrapPi } from "./dubins";
import type { PathPoint } from "./dubins";
import { FIELDS, REACH, depthIn, fieldAt, inDitch, onVerge, onWay, wooded } from "./land";
import type { Field, Pt } from "./land";

const BODY_CLEARANCE = 1.6;
const NOSE = 3.4;
/** As tight as anything's wheels will go, in a pinch. */
const TIGHTEST = 4.8;
const CELL = 2.5;
const W = Math.round((REACH.x1 - REACH.x0) / CELL), H = Math.round((REACH.z1 - REACH.z0) / CELL);
const GRID_PAD = 3.4;
const CLOSE = 2.5;
const NONE: never[] = [];
/** Room to leave around something parked, and for the combine with its wide head. */
const PARKED = 2.6, PARKED_WIDE = 3.7;
const TURNS = Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2);

const cellAt = (x: number, z: number): number => {
  const i = Math.floor((x - REACH.x0) / CELL), j = Math.floor((z - REACH.z0) / CELL);
  return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i;
};
const spot = (c: number): Pt => ({ x: REACH.x0 + ((c % W) + 0.5) * CELL, z: REACH.z0 + (Math.floor(c / W) + 0.5) * CELL });

const offLand = (x: number, z: number, pad: number): boolean =>
  x < REACH.x0 + pad || x > REACH.x1 - pad || z < REACH.z0 + pad || z > REACH.z1 - pad || wooded(x, z)
  || OBSTACLES.some((o) => x > o.x0 - pad && x < o.x1 + pad && z > o.z0 - pad && z < o.z1 + pad);

const inYard = (p: Pt): boolean => p.x > YARD.x0 && p.x < YARD.x1 && p.z > YARD.z0 && p.z < YARD.z1;
const cells = new Map<Field, number[]>();
const cellsOf = (f: Field): number[] => { let at = cells.get(f); if (!at) cells.set(f, at = Array.from({ length: W * H }, (_, c) => c).filter((c) => { const p = spot(c); return depthIn(f, p) > 0; })); return at; };

/** How hard each square is to cross. Roads are easy, grass marks, crop ground is best left alone, fields have entrances, and ditches are for going round. */
let bare: Float32Array | null = null;
const bareCost = (): Float32Array => bare ??= Float32Array.from({ length: W * H }, (_, c) => {
  const p = spot(c);
  return offLand(p.x, p.z, GRID_PAD) ? Infinity : onWay(p) ? 0.55 : inDitch(p) ? 40 : onVerge(p) ? 14 : fieldAt(p.x, p.z) ? 2.6 : inYard(p) ? 1 : 1.5;
});
/** What it costs instead on a field it has business on. */
const OWN_FIELD = 1.1;

/** Meters of a short hop that may go through a ditch. */
const THROUGH_DITCH = 2;
/** Meters of a hop that may go over planted ground before it's worth finding another way. */
const THROUGH_CROP = 7;

type Goal = Pt & { h?: number };
/** Part of a building, with its heading's cosine and sine at hand: a long search asks about it a million times. */
interface Solid { at: Pose; box: Box; cos: number; sin: number }
const solids = (all: Building[], part: "solid" | "walls"): Solid[] => all.flatMap((b) => KINDS[b.kind][part].map((box) => ({ at: { x: b.x, z: b.z, h: b.h }, box, cos: Math.cos(b.h), sin: Math.sin(b.h) })));
/** Is a spot within `pad` of it? */
function touches({ at, box, cos, sin }: Solid, x: number, z: number, pad: number): boolean {
  const dx = x - at.x, dz = z - at.z, f = dx * cos + dz * sin, s = dz * cos - dx * sin, df = Math.max(box[0] - f, f - box[2]), ds = Math.max(box[1] - s, s - box[3]);
  return df > 0 && ds > 0 ? df * df + ds * ds < pad * pad : Math.max(df, ds) < pad;
}
const lengthOf = (p: PathPoint[]): number => p[p.length - 1]!.s;
const lengthAlong = (p: Pt[]): number => p.reduce((sum, q, i) => i ? sum + Math.hypot(q.x - p[i - 1]!.x, q.z - p[i - 1]!.z) : 0, 0);

export class Roads {
  private cost = bareCost();
  private solid: Solid[] = [];
  private walls: Solid[] = [];
  /** What's solid within CLOSE of any spot in each square, so there's no need to measure to every building on the farm. */
  private readonly close = new Map<number, Solid[]>();
  /** Is this ground planted, from fresh seed to ripe corn? The farm fills this in; null when there's none anywhere. */
  planted: ((x: number, z: number) => boolean) | null = null;
  /** Is this field being picked just now, so machines come and go on it? The farm fills this in. */
  working: (f: Field) => boolean = () => false;
  private radius = TRACTOR.turnRadius;
  /** Parked machines, for the route being worked out. */
  private parked: Pt[] = [];
  private room = PARKED;

  /** The first look at which squares are in which field takes a moment. Better while the farm loads than when the first job is given. */
  constructor() { FIELDS.forEach(cellsOf); }

  /** Call when buildings go up, move or come down. `fenced` is ground nobody drives on. */
  setBuildings(all: Building[], fenced: Rect | null = null): void {
    const f = fenced, x = f ? (f.x1 - f.x0) / 2 : 0, z = f ? (f.z1 - f.z0) / 2 : 0, pen: Solid[] = f ? [{ at: { x: f.x0 + x, z: f.z0 + z, h: 0 }, box: [-x, -z, x, z], cos: 1, sin: 0 }] : [];
    this.solid = [...solids(all, "solid"), ...pen];
    this.walls = [...solids(all, "walls"), ...pen];
    this.close.clear();
    for (const s of this.solid) {
      const { at, box } = s, r = Math.max(...box.map(Math.abs)) * 1.5 + CLOSE + CELL * 2;
      for (let z = at.z - r; z <= at.z + r; z += CELL) for (let x = at.x - r; x <= at.x + r; x += CELL) {
        const c = cellAt(x, z), p = spot(c);
        if (c < 0 || depthInBox(at, box, p.x, p.z) < -CLOSE - CELL) continue;
        const here = this.close.get(c);
        if (!here) this.close.set(c, [s]); else if (!here.includes(s)) here.push(s);
      }
    }
    this.cost = bareCost().slice();
    for (const { at, box } of this.solid) this.fence(at.x, at.z, Math.hypot(box[2] - box[0], box[3] - box[1]) + GRID_PAD, (x, z) => depthInBox(at, box, x, z) > -GRID_PAD, this.cost);
  }

  private fence(x: number, z: number, r: number, hit: (x: number, z: number) => boolean, cost: Float32Array): void {
    for (let b = z - r; b <= z + r; b += CELL) for (let a = x - r; a <= x + r; a += CELL) {
      const c = cellAt(a, b);
      if (c < 0) continue;
      const p = spot(c);
      if (hit(p.x, p.z)) cost[c] = Infinity;
    }
  }

  /** Is a point within `pad` of something solid, in the woods, or off the land? Driving by hand, only a shed's walls count. */
  blocked(x: number, z: number, pad: number, byHand = false): boolean {
    return offLand(x, z, pad) || (byHand ? this.walls : pad > CLOSE ? this.solid : this.close.get(cellAt(x, z)) ?? NONE).some((s) => touches(s, x, z, pad))
      || this.parked.some((p) => Math.hypot(p.x - x, p.z - z) < this.room + pad * 0.5);
  }

  /** Would the tractor's body or nose hit something in this pose? */
  poseBlocked(p: Pose, pad = BODY_CLEARANCE, byHand = false): boolean {
    return this.blocked(p.x, p.z, pad, byHand) || this.blocked(p.x + Math.cos(p.h) * NOSE, p.z + Math.sin(p.h) * NOSE, pad * 0.8, byHand);
  }

  private clear(from: Pose, to: Pose, hop = false): PathPoint[] | null {
    return dubinsFirst(from, to, this.radius, (path) => {
      let corn = 0, ditch = 0;
      for (let i = 0; i < path.length; i += 3) {
        const p = path[i]!;
        if (this.poseBlocked(p)) return false;
        if (this.planted?.(p.x, p.z) && (corn += 0.75) > THROUGH_CROP) return false;
        if (hop && inDitch(p) && (ditch += 0.75) > THROUGH_DITCH) return false;
      }
      return !this.poseBlocked(path[path.length - 1]!);
    });
  }

  /** Corner points of the easiest way between two spots (A* on a coarse grid). */
  private corners(from: Pt, to: Pt): Pt[] | null {
    let cost = this.cost;
    if (this.parked.length) { cost = cost.slice(); for (const p of this.parked) this.fence(p.x, p.z, this.room + 2, (x, z) => Math.hypot(x - p.x, z - p.z) < this.room + 1.5, cost); }
    for (const f of FIELDS) if (f === fieldAt(to.x, to.z) || this.working(f)) {
      if (cost === this.cost) cost = cost.slice();
      for (const c of cellsOf(f)) if (cost[c]! < 10) cost[c] = OWN_FIELD;
    }
    if (this.planted) {
      if (cost === this.cost) cost = cost.slice();
      for (const f of FIELDS) for (const c of cellsOf(f)) { const p = spot(c); if (this.planted(p.x, p.z)) cost[c] = cost[c]! * 7; }
    }
    const nearest = (p: Pt): number => {
      let best = -1, bestD = Infinity;
      for (let dz = -10; dz <= 10; dz += CELL) for (let dx = -10; dx <= 10; dx += CELL) {
        const c = cellAt(p.x + dx, p.z + dz), d = Math.hypot(dx, dz);
        if (c >= 0 && d < bestD && cost[c]! < Infinity) { bestD = d; best = c; }
      }
      return best;
    };
    const start = nearest(from), goal = nearest(to);
    if (start < 0 || goal < 0) return null;
    const g = new Float32Array(W * H).fill(Infinity), prev = new Int32Array(W * H).fill(-1), gi = goal % W, gj = Math.floor(goal / W);
    // A heap of squares, easiest on top, with their scores alongside.
    const heap: number[] = [], score: number[] = [];
    const push = (s: number, c: number): void => {
      let i = heap.length;
      heap.push(c); score.push(s);
      while (i > 0) { const up = (i - 1) >> 1; if (score[up]! <= s) break; heap[i] = heap[up]!; score[i] = score[up]!; i = up; }
      heap[i] = c; score[i] = s;
    };
    const pop = (): number => {
      const top = heap[0]!, c = heap.pop()!, s = score.pop()!, n = heap.length;
      if (n) {
        let i = 0;
        for (;;) { let k = i * 2 + 1; if (k >= n) break; if (k + 1 < n && score[k + 1]! < score[k]!) k++; if (score[k]! >= s) break; heap[i] = heap[k]!; score[i] = score[k]!; i = k; }
        heap[i] = c; score[i] = s;
      }
      return top;
    };
    const done = new Uint8Array(W * H);
    g[start] = 0;
    push(0, start);
    while (heap.length) {
      const cur = pop();
      if (cur === goal) break;
      if (done[cur]) continue;
      done[cur] = 1;
      const ci = cur % W, cj = (cur / W) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const i = ci + di, j = cj + dj;
        if ((!di && !dj) || i < 0 || j < 0 || i >= W || j >= H) continue;
        const n = j * W + i;
        if (done[n] || cost[n] === Infinity) continue;
        const ng = g[cur]! + ((di && dj ? 1.4142 : 1) * (cost[n]! + cost[cur]!)) / 2;
        if (ng < g[n]!) { g[n] = ng; prev[n] = cur; const a = i - gi, b = j - gj; push(ng + Math.sqrt(a * a + b * b) * 0.55, n); }
      }
    }
    if (g[goal] === Infinity) return null;
    const cells: number[] = [];
    for (let c = goal; c >= 0; c = prev[c]!) cells.push(c);
    cells.reverse();
    // Pull the string tight, but not if that cuts a corner through a crop.
    const worth = (a: number, b: number): boolean => {
      const p = spot(a), q = spot(b), len = Math.hypot(q.x - p.x, q.z - p.z), n = Math.ceil(len / 1.5), most = ((g[b]! - g[a]!) * 1.04 + 0.5) * (n + 1) / (len / CELL);
      let sum = 0;
      for (let i = 0; i <= n; i++) {
        sum += cost[cellAt(p.x + ((q.x - p.x) * i) / n, p.z + ((q.z - p.z) * i) / n)] ?? Infinity;
        if (sum > most) return false;
      }
      return true;
    };
    const out = [spot(cells[0]!)];
    for (let at = 0; at < cells.length - 1; ) {
      let next = at + 1;
      for (let k = at + 2; k < cells.length; k++) if (worth(cells[at]!, cells[k]!)) next = k; else if (k > next + 24) break;
      out.push(spot(cells[next]!));
      at = next;
    }
    return out;
  }

  /** How much a way costs in distance, grass and ditches. */
  private wear(path: PathPoint[]): number {
    let sum = 0;
    for (let i = 0; i < path.length; i += 4) { const c = this.cost[cellAt(path[i]!.x, path[i]!.z)] ?? 3; sum += c === Infinity ? 3 : c; }
    return sum;
  }

  /** The shortest clear way through a list of stops, each passed at one of the given angles off its own. */
  private thread(stops: Pose[], angles: number[]): PathPoint[] | null {
    let at: { pose: Pose; cost: number; legs: PathPoint[][] }[] = [{ pose: stops[0]!, cost: 0, legs: [] }];
    for (let i = 1; i < stops.length; i++) {
      const next: typeof at = [];
      for (const a of i === stops.length - 1 ? [0] : angles) {
        const pose = { ...stops[i]!, h: stops[i]!.h + a };
        let best: (typeof at)[number] | null = null;
        for (const was of at) {
          if (best && was.cost + Math.hypot(pose.x - was.pose.x, pose.z - was.pose.z) >= best.cost) continue;
          const leg = this.clear(was.pose, pose), cost = was.cost + (leg ? lengthOf(leg) : 0);
          if (leg && (!best || cost < best.cost)) best = { pose, cost, legs: [...was.legs, leg] };
        }
        if (best) next.push(best);
      }
      if (!next.length) return null;
      at = next;
    }
    return joinPaths(...at[0]!.legs);
  }

  /**
   * A drivable, collision-free way from a pose to a spot. Leave out the goal's
   * heading to arrive whichever way is easiest. `parked` machines are steered
   * around, unless they're right at either end.
   */
  plan(from: Pose, to: Goal, parked: Pt[] = [], radius: number = TRACTOR.turnRadius, wide = false, reach = 0): PathPoint[] {
    this.radius = radius; this.room = (wide ? PARKED_WIDE : PARKED) + reach;
    this.parked = parked.filter((p) => Math.hypot(p.x - from.x, p.z - from.z) > 7 && Math.hypot(p.x - to.x, p.z - to.z) > 7);
    const path = this.search(from, to);
    this.parked = [];
    return path;
  }

  private search(from: Pose, to: Goal): PathPoint[] {
    const crow = Math.hypot(to.x - from.x, to.z - from.z), field = fieldAt(from.x, from.z), near = crow < 40 || (field !== null && field === fieldAt(to.x, to.z));
    let direct: PathPoint[] | null = null;
    if (to.h !== undefined) direct = this.clear(from, to as Pose, true);
    else for (const h of near ? TURNS : [Math.atan2(to.z - from.z, to.x - from.x)]) {
      const p = this.clear(from, { ...to, h }, true);
      if (p && (!direct || lengthOf(p) < lengthOf(direct))) direct = p;
    }
    // Short hops, and moves within one field, go straight there.
    if (direct && near && lengthOf(direct) < crow * 1.5 + 22) return direct;

    const corners = this.corners(from, to);
    let best: PathPoint[] | null = null, end: Pose = { ...to, h: to.h ?? Math.atan2(to.z - from.z, to.x - from.x) };
    if (corners && corners.length > 1) {
      // Drop corners so close to either end that they'd force a loop.
      let mid = corners.slice(1, -1).filter((c) => Math.hypot(c.x - from.x, c.z - from.z) > 6 && Math.hypot(c.x - to.x, c.z - to.z) > 6), last = mid[mid.length - 1];
      if (to.h === undefined && last) end = { ...to, h: Math.atan2(to.z - last.z, to.x - last.x) };
      const through = (): Pose[] => [from, ...mid.map((c, i) => {
        const a = i === 0 ? from : mid[i - 1]!, b = i === mid.length - 1 ? to : mid[i + 1]!;
        const h1 = Math.atan2(c.z - a.z, c.x - a.x), h2 = Math.atan2(b.z - c.z, b.x - c.x);
        return { x: c.x, z: c.z, h: h1 + wrapPi(h2 - h1) / 2 };
      }), end];
      const crowFlies = lengthAlong([from, ...mid, to]), tryFor = (p: PathPoint[] | null): void => { const w = p ? this.wear(p) : Infinity; if (w < least) { best = p; least = w; } };
      let least = Infinity;
      const loops = (): boolean => !best || lengthOf(best) > crowFlies + this.radius * 2.5;
      // Take each corner at the natural angle; if something's in the way, or it means going right round in a circle, try others.
      tryFor(this.thread(through(), [0]));
      if (loops()) tryFor(this.thread(through(), [0, 0.5, -0.5, 1.1, -1.1]));
      // Two corners too close together to steer through both: meet them halfway.
      for (let i = 0; loops() && i < mid.length - 1; ) {
        const a = mid[i]!, b = mid[i + 1]!;
        if (Math.hypot(b.x - a.x, b.z - a.z) > this.radius * 3) { i++; continue; }
        mid = [...mid.slice(0, i), { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, ...mid.slice(i + 2)];
        tryFor(this.thread(through(), [0, 0.5, -0.5, 1.1, -1.1]));
      }
    }
    // Boxed in: something long can shuffle round tighter than it likes to turn.
    if (!best && !direct && this.radius > TIGHTEST) { this.radius *= 0.85; return this.search(from, to); }
    // Still boxed in: take the shortest way regardless, rather than refuse to move.
    return best ?? direct ?? dubinsPaths(from, end, this.radius)[0]!;
  }

  /** The nearest spot to this one that a tractor can stand on, or null if there's none close by. */
  standable(x: number, z: number): Pt | null {
    if (!this.blocked(x, z, 2)) return { x, z };
    for (let r = 2; r <= 14; r += 2) for (const a of TURNS) {
      const p = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
      if (!this.blocked(p.x, p.z, 2)) return p;
    }
    return null;
  }
}
