/**
 * Getting around the farm without driving through anything. One of these per
 * farm. A coarse search finds the easiest way round, then curves the machine
 * can really drive are fitted to it, and each is checked along its whole length
 * against `Room`, with the machine's own shape and whatever it's towing.
 */
import { TRACTOR, YARD } from "../config";
import type { Pose } from "../config";
import { STEP, advance, dubinsFirst, dubinsLength, dubinsPaths, joinPaths, wrapPi, wrapTau } from "./dubins";
import type { PathPoint, Turn } from "./dubins";
import { FIELDS, REACH, fieldAt, inDitch, onVerge, onWay } from "../land/land";
import type { Field, Pt } from "../land/land";
import { FINE, NX, Room, shapeOf, straightBehind, towed } from "./solid";
import type { Discs, Shape, Solid, Tow } from "./solid";

/** Meters to leave on each side of a machine if there's space, and at a pinch. */
const EASY = 1.3, SNUG = 0.3;
/** As tight as anything's wheels will go, in a pinch. */
const TIGHTEST = 4.8;
const CELL = FINE * 2;
const W = Math.round((REACH.x1 - REACH.x0) / CELL), H = Math.round((REACH.z1 - REACH.z0) / CELL);
const TURNS = Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2);

const cellAt = (x: number, z: number): number => {
  const i = Math.floor((x - REACH.x0) / CELL), j = Math.floor((z - REACH.z0) / CELL);
  return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i;
};
const spot = (c: number): Pt => ({ x: REACH.x0 + ((c % W) + 0.5) * CELL, z: REACH.z0 + (Math.floor(c / W) + 0.5) * CELL });
/** The point of `Room`'s map in the middle of a square. */
const middle = (c: number): number => (2 * ((c / W) | 0) + 1) * NX + 2 * (c % W) + 1;

const inYard = (p: Pt): boolean => p.x > YARD.x0 && p.x < YARD.x1 && p.z > YARD.z0 && p.z < YARD.z1;

/** How hard each square is to cross, and which field it's in, from 1. Roads are easy, grass marks, crop ground is best left alone, fields have entrances, and ditches are for going round. */
let land: { cost: Float32Array; field: Uint8Array; /** Is there a ditch in the square or right beside it? */ ditch: Uint8Array } | null = null;
function bareLand(): NonNullable<typeof land> {
  if (land) return land;
  const cost = new Float32Array(W * H), field = new Uint8Array(W * H);
  for (let c = 0; c < W * H; c++) {
    const p = spot(c), f = fieldAt(p.x, p.z);
    if (f) field[c] = FIELDS.indexOf(f) + 1;
    cost[c] = onWay(p) ? 0.55 : inDitch(p) ? 40 : onVerge(p) ? 14 : f ? 2.6 : inYard(p) ? 1 : 1.5;
  }
  const ditch = new Uint8Array(W * H);
  for (let c = W + 1; c < W * (H - 1) - 1; c++) if (cost[c] === 40) for (const j of [-W, 0, W]) for (let i = -1; i <= 1; i++) ditch[c + j + i] = 1;
  return (land = { cost, field, ditch });
}
/** What it costs instead on a field it has business on, and how much more on planted ground or right beside something. */
const OWN_FIELD = 1.1, PLANTED_COST = 7, TIGHT_COST = 1.7;

/** Meters of a short hop that may go through a ditch. */
const THROUGH_DITCH = 2;
/** Meters of a hop that may go over planted ground before it's worth finding another way. */
const THROUGH_CROP = 7;

/** Meters between looks along a path. */
const LOOK = 0.75;

/** Steps to feel out before letting the game carry on for a moment. */
const CHUNK = 150;

type Goal = Pt & { h?: number };
/** Somewhere along the way: how the machine stands, and what it's towing. */
interface Stand { pose: Pose; tow: Pose | null }
/** A clear way between two stands, drawn out only if it's used. */
interface Leg { length: number; tow: Pose | null; path: () => PathPoint[] }
/** One step of feeling the way, and the one before it. */
interface Node extends Stand { cost: number; up: Node | null; turn: Turn; n: number; back: boolean }
/** Facing the other way. */
const about = (p: Pose): Pose => ({ x: p.x, z: p.z, h: p.h + Math.PI });
const lengthOf = (p: PathPoint[]): number => p[p.length - 1]!.s;
const lengthAlong = (p: Pt[]): number => p.reduce((sum, q, i) => i ? sum + Math.hypot(q.x - p[i - 1]!.x, q.z - p[i - 1]!.z) : 0, 0);

// Kept from one search to the next. `seen` says which search a square's numbers belong to.
const g = new Float32Array(W * H), prev = new Int32Array(W * H), seen = new Uint32Array(W * H), done = new Uint32Array(W * H);
const quote = new Float32Array(W * H), quoted = new Uint32Array(W * H);
/** Squares in a pocket small enough to check for a way out of first. */
const POCKET = 1500;
let search = 0, asked = 0;
/** Things to look at next, the most promising first. */
class Heap {
  readonly items: number[] = []; readonly score: number[] = [];
  clear(): void { this.items.length = this.score.length = 0; }
  get size(): number { return this.items.length; }
  push(s: number, c: number): void { push(this.items, this.score, s, c); }
  pop(): number { return pop(this.items, this.score); }
}
const shared = new Heap();
function push(heap: number[], score: number[], s: number, c: number): void {
  let i = heap.length;
  heap.push(c); score.push(s);
  while (i > 0) { const up = (i - 1) >> 1; if (score[up]! <= s) break; heap[i] = heap[up]!; score[i] = score[up]!; i = up; }
  heap[i] = c; score[i] = s;
}
function pop(heap: number[], score: number[]): number {
  const top = heap[0]!, c = heap.pop()!, s = score.pop()!, n = heap.length;
  if (n) {
    let i = 0;
    for (;;) { let k = i * 2 + 1; if (k >= n) break; if (k + 1 < n && score[k + 1]! < score[k]!) k++; if (score[k]! >= s) break; heap[i] = heap[k]!; score[i] = score[k]!; i = k; }
    heap[i] = c; score[i] = s;
  }
  return top;
}

const PLAIN = shapeOf(TRACTOR, null);
/** How far any part of a machine, or what it's towing, can move while it goes a meter. */
function swings({ body, tow }: Shape, radius: number): number {
  const far = ({ at }: Discs): number => Math.max(...at.map(Math.abs)), own = Math.hypot(1, far(body) / radius);
  return 1.15 * (tow ? Math.max(own, Math.hypot(1, tow.pin / radius) * Math.hypot(1, far(tow.body) / tow.tongue)) : own);
}
/** `towed`, but moving the same pose along. Straight ahead there's no need to work out any angles. */
function follow(t: Tow, at: Pose, x: number, z: number, cos: number, sin: number, ds: number, back: boolean): void {
  const px = x - cos * t.pin, pz = z - sin * t.pin;
  if (t.eases || back) { const q = towed(t, at, { x, z, h: Math.atan2(sin, cos) }, ds, back); at.x = q.x; at.z = q.z; at.h = q.h; return; }
  const dx = px - at.x, dz = pz - at.z, d = Math.sqrt(dx * dx + dz * dz) || 1;
  at.x = px - (dx / d) * t.tongue; at.z = pz - (dz / d) * t.tongue; at.h = Math.atan2(dz, dx);
}

export class Roads {
  readonly room = new Room();
  /** Is this ground planted, from fresh seed to ripe corn? The farm fills this in; null when there's none anywhere. */
  planted: ((x: number, z: number) => boolean) | null = null;
  /** Is this field being picked just now, so machines come and go on it? The farm fills this in. */
  working: (f: Field) => boolean = () => false;
  /** The last route had no clear way through, and just goes the shortest way. */
  forced = false;
  private radius = TRACTOR.turnRadius;
  private shape: Shape = PLAIN;
  /** Room to spare that this try insists on, and what there is at each end, which may be less. */
  private spare = SNUG;
  private ends = { from: 0, to: 0 };
  /** The most any corner of it moves for each meter it goes, in a tight turn. */
  private swings = 2;
  /** Where what it's towing starts out. */
  private start: Pose | null = null;

  constructor() { bareLand(); }

  /** Is a point within `pad` of something solid, in the woods, or off the land? */
  blocked(x: number, z: number, pad: number): boolean { return this.room.at(x, z) < pad; }
  /** Would an ordinary tractor hit something in this pose? */
  poseBlocked(p: Pose, pad = 1.6): boolean { return this.room.at(p.x, p.z) < pad || this.room.at(p.x + Math.cos(p.h) * 3, p.z + Math.sin(p.h) * 3) < pad; }

  private least({ at, r }: Discs, x: number, z: number, c: number, s: number): number {
    const { room } = this, n = at.length;
    // Out in the open, one look in the middle says it all.
    const mid = (at[0]! + at[n - 1]!) / 2, open = room.at(x + c * mid, z + s * mid) - (at[n - 1]! - at[0]!) / 2 - r;
    if (open > EASY) return open;
    let least = Infinity;
    for (let i = 0; i < n; i++) { const g = room.at(x + c * at[i]!, z + s * at[i]!) - r; if (g < least) least = g; }
    return least;
  }
  /** Meters to spare all round a machine and what it's towing. Less than 0 and it's touching something. */
  slack(shape: Shape, pose: Pose, tow: Pose | null = shape.tow && (shape.tow.now ?? straightBehind(shape.tow, pose))): number {
    const own = this.least(shape.body, pose.x, pose.z, Math.cos(pose.h), Math.sin(pose.h));
    return shape.tow && tow ? Math.min(own, this.least(shape.tow.body, tow.x, tow.z, Math.cos(tow.h), Math.sin(tow.h))) : own;
  }
  /** Can it drive all along a path without touching anything? It may start or end a little tight. */
  fits(shape: Shape, path: PathPoint[], spare = 0.1, tow: Pose | null = shape.tow && (shape.tow.now ?? straightBehind(shape.tow, path[0]!))): boolean {
    let at = tow;
    for (let i = 0; i < path.length; i = i + 3 < path.length || i === path.length - 1 ? i + 3 : path.length - 1) {
      const p = path[i]!;
      if (shape.tow && at && i) at = towed(shape.tow, at, p, 0.75);
      if (this.slack(shape, p, at) < spare) return false;
    }
    return true;
  }

  /** A way between two poses that keeps clear of everything, and where that leaves what's towed. `back` does it all in reverse. */
  private clear(from: Stand, to: Pose, { hop = false, first = false, last = false, back = false } = {}): Leg | null {
    const { shape: { body, tow: pulls }, spare, ends, swings, planted } = this, flip = back ? -1 : 1;
    let tow: Pose | null = null;
    const way = dubinsFirst(back ? about(from.pose) : from.pose, back ? about(to) : to, this.radius, (way) => {
      const { total } = way, n = Math.max(1, Math.ceil(total / LOOK)), ds = total / n;
      let corn = 0, ditch = 0, clearTo = 0;
      if (pulls && from.tow) tow = { ...from.tow };
      for (let i = 0; i <= n; i++) {
        const s = i * ds;
        // With space all round, there's no need to look again until it's gone far enough to have used it up.
        if (s < clearTo && i < n && !tow && !planted && !hop) continue;
        way.at(s);
        const c = way.cos * flip, e = way.sin * flip;
        if (pulls && tow && i) follow(pulls, tow, way.x, way.z, c, e, ds, back);
        if (planted?.(way.x, way.z) && (corn += ds) > THROUGH_CROP) return false;
        if (hop && land!.ditch[cellAt(way.x, way.z)] && inDitch(way) && (ditch += ds) > THROUGH_DITCH) return false;
        if (s < clearTo && i < n) continue;
        let slack = this.least(body, way.x, way.z, c, e);
        if (pulls && tow) slack = Math.min(slack, this.least(pulls.body, tow.x, tow.z, Math.cos(tow.h), Math.sin(tow.h)));
        if (slack < spare && slack < Math.min(first && s < 7 ? ends.from : spare, last && total - s < 6 ? ends.to : spare)) return false;
        clearTo = s + (slack - spare) / swings;
      }
      return true;
    });
    return way && { length: way.total, tow, path: () => { const path = way.path(); if (back) for (const p of path) { p.h += Math.PI; p.k = -p.k; p.back = true; } return path; } };
  }

  /** What each square costs on the way to a spot, staying `need` meters from everything. */
  private prices(to: Pt, need: number): (c: number) => number {
    const { cost, field } = bareLand(), { gap } = this.room, { planted } = this, goalField = fieldAt(to.x, to.z), own = FIELDS.map((f) => f === goalField || this.working(f));
    const me = ++asked;
    return (c) => {
      if (quoted[c] === me) return quote[c]!;
      quoted[c] = me;
      const free = gap[middle(c)]!;
      if (free < need) return (quote[c] = Infinity);
      const f = field[c]!;
      let v = f && own[f - 1] ? OWN_FIELD : cost[c]!;
      if (f && planted) { const p = spot(c); if (planted(p.x, p.z)) v *= PLANTED_COST; }
      return (quote[c] = free < need + 1.5 ? v * TIGHT_COST : v);
    };
  }
  /** The nearest square to a spot with that much space. */
  private nearest(p: Pt, need: number): number {
    const { gap } = this.room;
    let best = -1, bestD = Infinity;
    for (let dz = -10; dz <= 10; dz += CELL) for (let dx = -10; dx <= 10; dx += CELL) {
      const c = cellAt(p.x + dx, p.z + dz), d = Math.hypot(dx, dz);
      if (c >= 0 && d < bestD && gap[middle(c)]! >= need) { bestD = d; best = c; }
    }
    return best;
  }
  /** Search outward from `start` until `goal`, leaving what it costs to get to each square in `g`. Without `aim`, it spreads evenly. */
  private spread(start: number, goal: number, price: (c: number) => number, aim: boolean): boolean {
    if (start < 0 || goal < 0) return false;
    const gi = goal % W, gj = (goal / W) | 0, me = ++search;
    shared.clear();
    g[start] = 0; prev[start] = -1; seen[start] = me;
    shared.push(0, start);
    while (shared.size) {
      const cur = shared.pop();
      if (cur === goal) return true;
      if (done[cur] === me) continue;
      done[cur] = me;
      const ci = cur % W, cj = (cur / W) | 0, here = price(cur), so = g[cur]!;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const i = ci + di, j = cj + dj;
        if ((!di && !dj) || i < 0 || j < 0 || i >= W || j >= H) continue;
        const n = j * W + i;
        if (done[n] === me) continue;
        const c = price(n);
        if (c === Infinity) continue;
        const ng = so + ((di && dj ? 1.4142 : 1) * (c + here)) / 2;
        if (seen[n] !== me || ng < g[n]!) { g[n] = ng; prev[n] = cur; seen[n] = me; const a = i - gi, b = j - gj; shared.push(aim ? ng + Math.sqrt(a * a + b * b) * 0.55 : ng, n); }
      }
    }
    return false;
  }

  /** Is a square in a small pocket with no way out, and the other one not in there with it? Saves searching the whole farm for nothing. */
  private shutIn(at: number, other: number, price: (c: number) => number): boolean {
    if (at < 0 || other < 0) return true;
    const me = ++search, near = [at];
    seen[at] = me;
    for (let k = 0; k < near.length; k++) {
      if (near.length > POCKET) return false;
      const c = near[k]!, ci = c % W, cj = (c / W) | 0;
      if (c === other) return false;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const i = ci + di, j = cj + dj, n = j * W + i;
        if (i < 0 || j < 0 || i >= W || j >= H || seen[n] === me || price(n) === Infinity) continue;
        seen[n] = me; near.push(n);
      }
    }
    return true;
  }

  /** Corner points of the easiest way between two spots, on the coarse grid. */
  private corners(from: Pt, to: Pt, need: number): Pt[] | null {
    const price = this.prices(to, need), goal = this.nearest(to, need), start = this.nearest(from, need);
    if (this.shutIn(goal, start, price) || !this.spread(start, goal, price, true)) return null;
    const cells: number[] = [];
    for (let c = goal; c >= 0; c = prev[c]!) cells.push(c);
    cells.reverse();
    // Pull the string tight, but not if that cuts a corner through a crop.
    const worth = (a: number, b: number): boolean => {
      const p = spot(a), q = spot(b), len = Math.hypot(q.x - p.x, q.z - p.z), n = Math.ceil(len / 1.5), most = ((g[b]! - g[a]!) * 1.04 + 0.5) * (n + 1) / (len / CELL);
      let sum = 0;
      for (let i = 0; i <= n; i++) {
        const c = cellAt(p.x + ((q.x - p.x) * i) / n, p.z + ((q.z - p.z) * i) / n);
        sum += c < 0 ? Infinity : price(c);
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
    const { cost } = bareLand();
    let sum = 0;
    for (let i = 0; i < path.length; i += 4) sum += cost[cellAt(path[i]!.x, path[i]!.z)] ?? 3;
    return sum;
  }

  /** The shortest clear way through a list of stops, each passed at one of the given angles off its own. */
  private thread(stops: Pose[], angles: number[]): PathPoint[] | null {
    let at: (Stand & { cost: number; legs: Leg[] })[] = [{ pose: stops[0]!, tow: this.start, cost: 0, legs: [] }];
    for (let i = 1; i < stops.length; i++) {
      const next: typeof at = [], last = i === stops.length - 1;
      for (const a of last ? [0] : angles) {
        const pose = { ...stops[i]!, h: stops[i]!.h + a };
        let best: (typeof at)[number] | null = null;
        for (const was of at) {
          if (best && was.cost + Math.hypot(pose.x - was.pose.x, pose.z - was.pose.z) >= best.cost) continue;
          const leg = this.clear(was, pose, { first: i === 1, last }), cost = was.cost + (leg ? leg.length : 0);
          if (leg && (!best || cost < best.cost)) best = { pose, tow: leg.tow, cost, legs: [...was.legs, leg] };
        }
        if (best) next.push(best);
      }
      if (!next.length) return null;
      at = next;
    }
    return joinPaths(...at[0]!.legs.map((l) => l.path()));
  }

  /**
   * A drivable, collision-free way from a pose to a spot. Leave out the goal's
   * heading to arrive whichever way is easiest. `others` are machines standing
   * about, to steer around. `quick` is for a line on the map: it doesn't look for a way through tight spots.
   */
  plan(from: Pose, to: Goal, others: Solid[] = [], radius: number = TRACTOR.turnRadius, shape: Shape = PLAIN, quick = false): PathPoint[] {
    const way = this.planning(from, to, others, radius, shape, quick);
    for (;;) { const r = way.next(); if (r.done) return r.value; }
  }
  /** `plan`, a bit at a time: a hard one takes many goes, so the picture never has to wait for it. */
  *planning(from: Pose, to: Goal, others: Solid[], radius: number, shape: Shape, quick = false): Generator<void, PathPoint[], void> {
    const { room, planted } = this, alone: Shape = { ...shape, tow: null }, start = shape.tow && (shape.tow.now ?? straightBehind(shape.tow, from));
    const stand = (): number => to.h === undefined ? 0 : this.slack(shape, to as Pose, shape.tow && straightBehind(shape.tow, to as Pose)), least = stand();
    let ends = this.ends;
    /** Get everything ready for this one, as another may have been worked on since. */
    const ready = (spare: number, r: number): void => { this.shape = shape; this.start = start; this.ends = ends; this.spare = spare; this.radius = r; this.swings = swings(shape, r); this.planted = planted; };
    let path = room.among(others, () => {
      ends = { from: this.slack(shape, from) - 0.05, to: to.h === undefined ? room.at(to.x, to.z) - shape.body.r - 0.05 : this.slack(alone, to as Pose) - 0.05 };
      // Nothing for it if someone's standing right where it wants to be.
      const there = stand();
      if (there < -0.25 && there < least - 0.05) return undefined;
      // With room to spare all the way if there is any, and otherwise as close as it fits.
      ready(EASY, radius);
      return this.search(from, to);
    });
    if (path === null) { yield; path = room.among(others, () => { ready(SNUG, radius); return this.search(from, to); }); }
    this.forced = false;
    if (path) return path;
    // It's a squeeze. Something long can shuffle round tighter than it likes to turn, if it must.
    if (path === null && !quick) for (const fine of [false, true]) {
      const r = fine ? Math.max(TIGHTEST, radius * 0.75) : radius, steps = this.creep(from, to, fine);
      for (;;) {
        const got = room.among(others, () => { ready(SNUG, r); return steps.next(); });
        if (!got.done) { yield; continue; }
        this.forced = false;
        if (got.value) return got.value;
        break;
      }
    }
    // There's no way through. Whoever asked decides what to do about it.
    this.forced = true;
    return dubinsPaths(from, { ...to, h: to.h ?? Math.atan2(to.z - from.z, to.x - from.x) }, radius)[0]!;
  }

  /**
   * For tight spots: feel the way there a couple of meters at a time, steering
   * left, right or straight, or backing up, heading for wherever the coarse
   * grid says is closer. Slower, but if there's a way through, this finds it.
   */
  private *creep(from: Pose, to: Goal, fine = false): Generator<void, PathPoint[] | null, void> {
    const { shape, spare, ends, radius } = this;
    if (ends.to < -0.4) return null;
    // Steer by gaps that are wide enough for sure, or on the second go, by any that might be.
    const need = fine ? shape.half * 0.8 : Math.max(shape.half, shape.body.r, shape.tow?.body.r ?? 0) + spare - 0.2, price = this.prices(to, need);
    // To end up facing the right way it has to come from behind there, so aim for that, as far back as it's clear.
    let run = to.h === undefined ? 0 : 12;
    const behind = (d: number): Pt => ({ x: to.x - Math.cos(to.h!) * d, z: to.z - Math.sin(to.h!) * d });
    for (let d = 2; d <= run; d += 2) { const p = behind(d); if (this.room.at(p.x, p.z) < shape.half + spare) run = d - 2; }
    const hub = this.nearest(from, need), goal = this.nearest(run > 0 ? behind(run) : to, need);
    if (this.shutIn(hub, goal, price) || !this.spread(goal, hub, price, false)) return null;
    // Other searches may go on in between, so this one keeps its own notes.
    const me = search, far = g.slice(), todo = new Heap(), HOP = (fine ? 4 : 8) * STEP, bin = fine ? FINE / 2 : FINE, across = Math.round((REACH.x1 - REACH.x0) / bin) + 1, ways: Turn[] = [0, 1, -1];
    for (let c = 0; c < far.length; c++) if (seen[c] !== me) far[c] = Infinity;
    const nodes: Node[] = [{ pose: from, tow: this.start, cost: 0, up: null, turn: 0, n: 0, back: false }], been = new Map<number, number>();
    const hubAt = spot(hub), span = (p: Pt, q: Pt): number => Math.hypot(p.x - q.x, p.z - q.z);
    // How much further it is. Right up against something at either end there's no telling from the grid.
    const left = (p: Pt): number => {
      const c = cellAt(p.x, p.z);
      return c >= 0 && far[c]! < Infinity ? far[c]! : span(p, to) < 9 ? (span(p, to) + run) / CELL : span(p, from) < 9 ? far[hub]! + span(p, hubAt) / CELL : Infinity;
    };
    todo.push(0, 0);
    for (let tries = 0; todo.size && tries < 5000; tries++) {
      if (tries % CHUNK === CHUNK - 1) yield;
      const node = nodes[todo.pop()]!, { pose } = node, dx = to.x - pose.x, dz = to.z - pose.z, d = Math.hypot(dx, dz);
      if (to.h === undefined && d < 1.2 && node.up) return this.ease(joinPaths(...this.trace(node, HOP)));
      // Close by, see if one curve does it.
      if ((d < 26 && tries % 3 === 0) || tries % 24 === 0) {
        const bend = wrapPi(Math.atan2(dz, dx) - pose.h);
        if (to.h !== undefined || d < 1 || d / (2 * Math.abs(Math.sin(bend)) + 1e-6) >= radius) {
          const end = { x: to.x, z: to.z, h: to.h ?? pose.h + bend * 2 }, ways = { first: node.n < 3, last: true };
          let last = this.clear(node, end, ways);
          if (!last || last.length > d * 1.6 + 12) last = to.h !== undefined && d < 16 ? this.clear(node, end, { ...ways, back: true }) : null;
          if (last && last.length < d * 1.6 + 12) {
            return this.ease(joinPaths(...this.trace(node, HOP), last.path()));
          }
        }
      }
      for (const back of [false, true]) for (const turn of ways) {
        const go = back ? -HOP : HOP, end = advance(pose, turn, go, radius);
        const ahead = left(end), c = cellAt(end.x, end.z);
        if (ahead === Infinity) continue;
        const key = (Math.round((end.z - REACH.z0) / bin) * across + Math.round((end.x - REACH.x0) / bin)) * 48 + (Math.round((wrapTau(end.h) / (Math.PI * 2)) * 24) % 24) + (back ? 24 : 0);
        const cost = node.cost + (HOP / CELL) * (c >= 0 && far[c]! < Infinity ? price(c) : 2) * (back ? 2 : 1) + (back !== node.back && node.up ? 3 : 0) + (turn !== node.turn ? 0.12 : 0) + (turn ? 0.04 : 0);
        if ((been.get(key) ?? Infinity) <= cost) continue;
        const least = node.n < 3 ? Math.min(spare, ends.from) : spare;
        const mid = advance(pose, turn, go / 2, radius), t1 = shape.tow && node.tow && towed(shape.tow, node.tow, mid, HOP / 2, back), t2 = shape.tow && t1 && towed(shape.tow, t1, end, HOP / 2, back);
        if (this.slack(shape, mid, t1) < least || this.slack(shape, end, t2) < least) continue;
        been.set(key, cost);
        nodes.push({ pose: end, tow: t2, cost, up: node, turn, n: node.n + 1, back });
        // It's no closer than the curve to end up facing the right way.
        let swing = to.h !== undefined && Math.hypot(to.x - end.x, to.z - end.z) < 45 ? dubinsLength(end, to as Pose, radius) / CELL : 0;
        if (swing > ahead) swing = Math.min(swing, (4 + 1.6 * dubinsLength(about(end), about(to as Pose), radius)) / CELL);
        todo.push(cost + Math.max(ahead, swing) * 2, nodes.length - 1);
      }
    }
    return null;
  }
  /** The steps that led somewhere, drawn out. */
  private trace(node: Node, hop: number): PathPoint[][] {
    const legs: PathPoint[][] = [], { radius } = this;
    for (let q = node; q.up; q = q.up) { const from = q.up.pose; legs.unshift(Array.from({ length: hop / STEP + 1 }, (_, i) => ({ ...advance(from, q.turn, i * (q.back ? -STEP : STEP), radius), s: i * STEP, k: q.turn / radius, back: q.back }))); }
    return legs;
  }
  /** Smooth out a felt way: wherever one clean curve can replace a stretch of it, use that. */
  private ease(path: PathPoint[]): PathPoint[] {
    const legs: PathPoint[][] = [], n = path.length - 1;
    let at: Stand = { pose: path[0]!, tow: this.start };
    for (let i = 0; i < n; ) {
      let took: Leg | null = null, j: number;
      const { back } = path[i + 1]!;
      let run = i + 1;
      while (run < n && path[run + 1]!.back === back) run++;
      for (j = run; !back && j > i + 8; j = i + Math.floor((j - i) * 0.7)) {
        took = this.clear(at, path[j]!, { first: i < 28, last: n - j < 24 });
        if (took && took.length <= path[j]!.s - path[i]!.s + 0.5) break;
        took = null;
      }
      if (!took) {
        j = back ? run : Math.min(run, i + 8);
        let { tow } = at;
        if (this.shape.tow && tow) for (let k = i + 1; k <= j; k++) tow = towed(this.shape.tow, tow, path[k]!, STEP, back);
        const from = i, to = j;
        took = { length: path[j]!.s - path[i]!.s, tow, path: () => path.slice(from, to + 1).map((p) => ({ ...p, s: p.s - path[from]!.s, back: back ?? false })) };
      }
      legs.push(took.path()); at = { pose: path[j]!, tow: took.tow }; i = j;
    }
    return joinPaths(...legs);
  }

  private search(from: Pose, to: Goal): PathPoint[] | null {
    const crow = Math.hypot(to.x - from.x, to.z - from.z), field = fieldAt(from.x, from.z), near = crow < 40 || (field !== null && field === fieldAt(to.x, to.z)), here: Stand = { pose: from, tow: this.start }, hop = { hop: true, first: true, last: true };
    let short: Leg | null = null;
    for (const h of to.h !== undefined ? [to.h] : near ? TURNS : [Math.atan2(to.z - from.z, to.x - from.x)]) {
      const p = this.clear(here, { x: to.x, z: to.z, h }, hop);
      if (p && (!short || p.length < short.length)) short = p;
    }
    const direct = short && short.path();
    // Short hops, and moves within one field, go straight there.
    if (direct && near && lengthOf(direct) < crow * 1.5 + 22) return direct;

    const corners = this.corners(from, to, this.shape.half + this.spare);
    let best: PathPoint[] | null = null, end: Pose = { x: to.x, z: to.z, h: to.h ?? Math.atan2(to.z - from.z, to.x - from.x) };
    if (corners && corners.length > 1) {
      // Drop corners so close to either end that they'd force a loop.
      let mid = corners.slice(1, -1).filter((c) => Math.hypot(c.x - from.x, c.z - from.z) > 6 && Math.hypot(c.x - to.x, c.z - to.z) > 6), last = mid[mid.length - 1];
      if (to.h === undefined && last) end = { x: to.x, z: to.z, h: Math.atan2(to.z - last.z, to.x - last.x) };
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
      // Corners too close together to steer through each: meet them halfway, the closest first.
      for (const close of [1, 2, 3]) {
        if (!loops()) break;
        const n = mid.length;
        for (let i = 0; i < mid.length - 1; ) {
          const a = mid[i]!, b = mid[i + 1]!;
          if (Math.hypot(b.x - a.x, b.z - a.z) > this.radius * close) { i++; continue; }
          mid = [...mid.slice(0, i), { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, ...mid.slice(i + 2)];
        }
        if (mid.length < n) tryFor(this.thread(through(), [0, 0.5, -0.5, 1.1, -1.1]));
      }
    }
    return best ?? direct;
  }

  /** The nearest spot to this one that a machine can stand on, or null if there's none close by. */
  standable(x: number, z: number, shape: Shape = PLAIN): Pt | null {
    const alone = { ...shape, tow: null }, ok = (p: Pt): boolean => !this.blocked(p.x, p.z, 2) && TURNS.some((h) => this.slack(alone, { ...p, h }) > SNUG);
    if (ok({ x, z })) return { x, z };
    for (let r = 2; r <= 14; r += 2) for (const a of TURNS) {
      const p = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
      if (ok(p)) return p;
    }
    return null;
  }
}
