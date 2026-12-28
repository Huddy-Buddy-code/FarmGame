/** What state the ground is in, stubble, plowed or planted: a 0.4 m grid over each field. */
import { BIG_ROWS, BOTTOMS, HEADLAND_STRIPS, PLOW_WIDTH, ROW } from "../config";
import type { Op, Pose } from "../config";
import { CROPS, FEED, ROTATION, bushels, fedYield, growth, inputCost, leftOver, ripeDay, stand, weedLoss, weedy } from "../crops/crop";
import type { Crop, Stand } from "../crops/crop";
import { wrapPi } from "../driving/dubins";
import { depthIn, earlierOutline } from "./land";
import type { Edge, Field, Pt } from "./land";
import { CUT, DISCED, SOWN, STRIDE } from "./marks";
import type { Marks } from "./marks";

const CELL = 0.4;
/** Goes up when the fields are drawn differently. */
const SHAPE = 4;
/** An open lap is followed this far past its ends, to reach into the corner. */
const PAST = 12;
export const STUBBLE = 0, PLOWED = 1, PLANTED = 2;
/** The ground each job works on, and what it leaves. Spraying leaves the crop as it is, less the weeds. Fertilizer goes on anything. */
export const BEFORE: Record<Op, number> = { plow: STUBBLE, disc: STUBBLE, feed: -1, plant: PLOWED, spray: PLANTED, harvest: PLANTED }, AFTER: Record<Op, number> = { plow: PLOWED, disc: PLOWED, feed: -1, plant: PLANTED, spray: PLANTED, harvest: STUBBLE };

/** A way round just inside the edge of a field: a line of poses, a meter or so apart. */
export interface Lap { line: (Pose & { s: number })[]; long: number; closed: boolean }
/** One pass across the field: a line through `at` heading `h`, or a lap round the turning ground. */
export interface Strip {
  at: Pt; h: number; lap: Lap | null; rank: number;
  /** Nothing left to do here. */
  done: boolean;
  /** The tractor working it, so two never take the same one. */
  by: number | null;
  /** The strips side by side in it, for a tool that does more than one at a time. */
  parts?: Strip[];
  /** How many strips wide it is. */
  wide: number;
}

/** How a season went on a field, kept once the crop is off. */
export interface Season {
  year: number; crop: Crop;
  /** The days it went in and came off. */
  planted: number; cut: number;
  /** Bushels an acre, what they were worth that day, and what went on the field. */
  each: number; worth: number; spent: number;
  /** Share of the nitrogen it wanted, and of the crop that weeds took. */
  fed: number; weeds: number;
  rotated: boolean;
  /** Winter got it. */
  lost: boolean;
}
/** Pounds an acre a crop can be short of and never miss. */
const ENOUGH = 6;
/** Seasons a field remembers. */
const MEMORY = 12;

interface Plan { x0: number; z0: number; cols: number; rows: number; zone: Uint8Array; total: number; passes: number; length: number; edge: number; strips: Pick<Strip, "at" | "h" | "lap" | "rank">[] }
/** Working out a field's shape takes a moment and never changes, so it's kept. */
const plans = new Map<string, Plan>();

/** The way round a field, so many meters in from its edge. */
export function lapInside(edge: Edge, deep: number): Lap {
  const { line, closed } = edge, n = line.length, near = (i: number): Pt => line[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))]!;
  const out: Lap["line"] = [];
  let s = 0;
  for (let i = 0; i < n + (closed ? 1 : 0); i++) {
    const a = near(i - 1), b = near(i + 1), c = near(i), h = Math.atan2(b.z - a.z, b.x - a.x), p = { x: c.x - Math.sin(h) * deep, z: c.z + Math.cos(h) * deep, h }, was = out[i - 1];
    if (was) s += Math.hypot(p.x - was.x, p.z - was.z);
    out.push({ ...p, s });
  }
  return { line: out, long: s, closed };
}
/** Where you are `s` meters round a lap. An open one carries straight on past its ends. */
export function onLap(lap: Lap, s: number): Pose {
  const { line, long, closed } = lap, last = line.length - 1;
  if (closed) s = ((s % long) + long) % long;
  else if (s <= 0 || s >= long) { const e = line[s <= 0 ? 0 : last]!, d = s <= 0 ? s : s - long; return { x: e.x + Math.cos(e.h) * d, z: e.z + Math.sin(e.h) * d, h: e.h }; }
  let lo = 0, hi = last;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (line[m]!.s <= s) lo = m; else hi = m; }
  const a = line[lo]!, b = line[hi]!, f = (s - a.s) / (b.s - a.s);
  return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, h: a.h + wrapPi(b.h - a.h) * f };
}

export class SoilGrid {
  readonly field: Field;
  readonly strips: Strip[];
  /** The same ground in passes for bigger tools, each made of so many strips side by side. */
  private readonly wide = new Map<number, Strip[]>();
  private readonly x0: number;
  private readonly z0: number;
  private readonly cols: number;
  private readonly rows: number;
  /** 0 outside, 1 turning ground round the edge, 2 the middle. */
  private readonly zone: Uint8Array;
  private readonly state: Uint8Array;
  private readonly total: number;
  /** Where the crop has been sprayed, how many squares that is, and how far along it was, on average. */
  private readonly sprayed: Uint8Array;
  private clean = 0;
  private sprayedAt = 0;
  /** Pounds of nitrogen an acre where nothing has been spread, and where it has. Which squares those are, and how many. */
  lb = FEED.start;
  fedTo = 0;
  private readonly dosed: Uint8Array;
  private doses = 0;
  /** The day each job was last at work on this crop, and dollars put into it. */
  when: Partial<Record<Op, number>> = {};
  spent = 0;
  /** The seasons before this one, oldest first. */
  past: Season[] = [];
  /** Once the harvest is under way: when, and what has come off. */
  private reaped: { year: number; day: number; bushels: number; worth: number; lost?: boolean } | null = null;
  /** Share of the turned ground that was disced rather than plowed. */
  rough = 0;
  /** Squares in each state. */
  private count: [number, number, number];
  /** The job the strips are being ticked off for. */
  private op: Op = "plow";
  /** What's growing on it, or was last. */
  crop: Crop = "corn";
  /** The last crop harvested off it. */
  grew: Crop = "corn";
  /** What had grown there before the crop that's in it now. */
  after: Crop = "corn";
  /** The day it went in, on average. */
  planted = 0;
  /** Squares there were to harvest, and bushels picked off them so far. */
  private sown = 0;
  picked = 0;
  /** Rows in the whole field, and their length end to end. */
  readonly passes: number;
  readonly length: number;
  /** Share of the field that's turning ground. */
  readonly edge: number;

  constructor(field: Field) {
    this.field = field;
    let p = plans.get(field.id);
    if (!p) plans.set(field.id, p = SoilGrid.survey(field));
    ({ x0: this.x0, z0: this.z0, cols: this.cols, rows: this.rows, zone: this.zone, total: this.total } = p);
    this.state = new Uint8Array(this.cols * this.rows);
    this.sprayed = new Uint8Array(this.cols * this.rows);
    this.dosed = new Uint8Array(this.cols * this.rows);
    this.count = [this.total, 0, 0];
    this.strips = p.strips.map((s) => ({ ...s, done: false, by: null, wide: 1 }));
    if (!p.passes) for (const s of this.strips) { const r = this.remaining(s); if (r) { p.passes++; p.length += r.hi - r.lo; } }
    for (let n = 2; n <= BIG_ROWS / BOTTOMS; n *= 2) this.wide.set(n, this.sideBySide(n));
    this.passes = p.passes; this.length = p.length; this.edge = p.edge;
  }

  private static survey(field: Field): Plan {
    const xs = field.poly.map((p) => p.x), zs = field.poly.map((p) => p.z);
    const x0 = Math.min(...xs), z0 = Math.min(...zs), cols = Math.ceil((Math.max(...xs) - x0) / CELL), rows = Math.ceil((Math.max(...zs) - z0) / CELL);
    const zone = new Uint8Array(cols * rows), strips: Plan["strips"] = [];
    const edge = HEADLAND_STRIPS * PLOW_WIDTH, nx = -Math.sin(field.rows), nz = Math.cos(field.rows);
    let total = 0, lo = Infinity, hi = -Infinity;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const p = { x: x0 + (i + 0.5) * CELL, z: z0 + (j + 0.5) * CELL }, d = depthIn(field, p);
      if (d <= 0) continue;
      total++;
      zone[j * cols + i] = d > edge ? 2 : 1;
      if (d > edge) { const v = p.x * nx + p.z * nz; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    }
    // Long rows first, in order. Then the turning ground, inner lap before outer.
    // Passes start on a whole number of rows, so corn lines up from one to the next.
    lo = Math.floor((lo - CELL / 2) / ROW + 0.01) * ROW;
    const along = field.center.x * nz - field.center.z * nx, n = Math.ceil((hi + CELL / 2 - lo) / PLOW_WIDTH - 0.05);
    for (let r = 0; r < n; r++) {
      const v = lo + (r + 0.5) * PLOW_WIDTH;
      strips.push({ at: { x: nx * v + nz * along, z: nz * v - nx * along }, h: field.rows, lap: null, rank: r });
    }
    for (const e of field.edges) for (let n = 0; n < HEADLAND_STRIPS; n++) {
      const lap = lapInside(e, (n + 0.5) * PLOW_WIDTH);
      strips.push({ at: lap.line[0]!, h: lap.line[0]!.h, lap, rank: HEADLAND_STRIPS - n });
    }
    return { x0, z0, cols, rows, zone, total, passes: 0, length: 0, edge: zone.reduce((n, v) => n + Number(v === 1), 0) / total, strips };
  }

  /** The passes to make with a tool that does so many bottoms or rows at once. */
  passesFor(bottoms: number): Strip[] { return this.wide.get(bottoms / BOTTOMS) ?? this.strips; }

  private sideBySide(many: number): Strip[] {
    const out: Strip[] = [], join = (parts: Strip[], where: Pick<Strip, "at" | "h" | "lap" | "rank">): void => {
      out.push({ ...where, parts, wide: many,
        get done() { return parts.every((s) => s.done); }, set done(v) { for (const s of parts) s.done = v; },
        get by() { return parts.find((s) => s.by !== null)?.by ?? null; }, set by(v) { for (const s of parts) s.by = v; } });
    };
    const rows = this.strips.filter((s) => !s.lap), laps = this.strips.filter((s) => s.lap), { x, z } = { x: -Math.sin(this.field.rows), z: Math.cos(this.field.rows) }, off = ((many - 1) / 2) * PLOW_WIDTH;
    for (let i = 0; i < rows.length; i += many) { const s = rows[i]!; join(rows.slice(i, i + many), { at: { x: s.at.x + x * off, z: s.at.z + z * off }, h: s.h, lap: null, rank: s.rank }); }
    this.field.edges.forEach((e, i) => {
      for (let n = 0; n < HEADLAND_STRIPS; n += many) { const lap = lapInside(e, (n + many / 2) * PLOW_WIDTH), k = i * HEADLAND_STRIPS + n; join(laps.slice(k, k + many), { at: lap.line[0]!, h: lap.line[0]!.h, lap, rank: laps[k]!.rank }); }
    });
    return out;
  }

  private cell(i: number, j: number): Pt { return { x: this.x0 + (i + 0.5) * CELL, z: this.z0 + (j + 0.5) * CELL }; }
  private index(x: number, z: number): number {
    const i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL);
    return i < 0 || j < 0 || i >= this.cols || j >= this.rows ? -1 : j * this.cols + i;
  }

  /** Share of the field in a state, 0 to 1. */
  share(state: number): number { return this.count[state]! / this.total; }
  /** The job this field needs next. */
  get next(): Op { const [bare, plowed, corn] = this.count; return corn ? (plowed && !bare ? "plant" : "harvest") : plowed && !bare ? "plant" : "plow"; }
  /** How much of a job is done, 0 to 1. */
  progress(op: Op): number {
    if (op === "feed") return this.doses / this.total;
    if (op === "spray") return this.count[PLANTED] ? this.clean / this.count[PLANTED] : 1;
    if (op === "harvest") return this.count[PLANTED] ? 1 - this.count[PLANTED] / Math.max(this.sown, this.count[PLANTED]) : 1;
    const left = this.count[BEFORE[op]]!, did = this.count[AFTER[op]]!;
    return left ? did / (left + did) : 1;
  }
  /** Share of the field that still wants a job done. */
  left(op: Op): number { return op === "spray" ? (this.count[PLANTED] - this.clean) / this.total : op === "feed" ? 1 - this.doses / this.total : this.share(BEFORE[op]); }
  /** Is there nothing left of a job but scraps the machines can't reach? */
  done(op: Op): boolean { return this.left(op) <= 0.015; }
  /** Does a square want it? */
  private needs(op: Op, n: number): boolean { return op === "feed" ? !this.dosed[n] : this.state[n] === BEFORE[op] && !(op === "spray" && this.sprayed[n]); }

  // ---- Nitrogen ---------------------------------------------------------------

  /** Pounds an acre, over the whole field. */
  get nitrogen(): number { const fed = this.doses / this.total; return fed * this.fedTo + (1 - fed) * this.lb; }
  /** Pounds an acre a crop would still go without. */
  short(crop: Crop = this.crop): number { return Math.max(0, CROPS[crop].feed - this.nitrogen); }
  /** Pounds an acre the spreader would put on for a crop. */
  dose(crop: Crop): number { const { feed } = CROPS[crop]; return this.doses && feed <= this.fedTo + 1 ? this.fedTo - this.lb : Math.max(0, feed - this.nitrogen); }
  /** Set the spreader for a crop. What's down already stays, and if this one wants more, everywhere gets topped up. */
  feedFor(crop: Crop): void {
    this.closeBook();
    const { feed } = CROPS[crop];
    if (this.doses && feed <= this.fedTo + 1) return;
    if (this.doses) { this.lb = this.nitrogen; this.unspread(); }
    this.fedTo = Math.max(feed, this.lb);
  }
  /** Pounds an acre the spreader is set for. */
  get rate(): number { return Math.max(0, this.fedTo - this.lb); }
  /** Share of the field a spreader would have to go over for a crop. */
  unfed(crop: Crop): number { return this.doses && CROPS[crop].feed <= this.fedTo + 1 ? this.left("feed") : this.short(crop) > ENOUGH ? 1 : 0; }
  /** How much more of a crop there would be with all the nitrogen it wants, as a share of what there is without. */
  gain(crop: Crop = this.crop): number { return 1 / this.feeds(crop) - 1; }
  private unspread(): void { this.dosed.fill(0); this.doses = 0; if (this.op === "feed") for (const s of this.strips) s.done = false; }
  /** Share of a full crop the nitrogen here is good for. */
  feeds(crop: Crop = this.crop): number { const fed = this.doses / this.total, { feed } = CROPS[crop]; return fed * fedYield(this.fedTo / feed) + (1 - fed) * fedYield(this.lb / feed); }
  /** Dollars an acre that a job puts on this field. */
  costOf(op: Op, crop: Crop = this.crop): number { return inputCost(op, crop, op === "feed" ? this.dose(crop) : 0); }

  // ---- The record -------------------------------------------------------------

  /** Note a job done here today, and what it cost. */
  note(op: Op, day: number, dollars = 0): void { this.when[op] = day; this.spent += dollars; }
  /** Note some grain coming off, and what it's worth. */
  reap(bu: number, worth: number, year: number, day: number): void { if (bu <= 0) return; const r = this.reaped ??= { year, day, bushels: 0, worth: 0 }; r.day = day; r.year = year; r.bushels += bu; r.worth += worth; this.closeBook(); }
  /** With the crop off, write down how it went and see what the ground has left. */
  private closeBook(): void {
    const r = this.reaped;
    if (!r || this.count[PLANTED]) return;
    const had = this.nitrogen, { feed } = CROPS[this.crop], now = growth(this.planted, r.day, this.crop);
    this.past.push({ year: r.year, crop: this.crop, planted: Math.round(this.planted), cut: r.day, each: r.bushels / this.field.acres, worth: r.worth, spent: this.spent, fed: Math.min(1, had / feed), weeds: this.weedsTook(now, this.wasClean), rotated: this.after !== this.crop, lost: r.lost ?? false });
    if (this.past.length > MEMORY) this.past.shift();
    this.lb = leftOver(had, feed); this.fedTo = this.spent = 0; this.unspread(); this.when = {}; this.reaped = null;
  }
  /** Share of the crop that had been sprayed when the harvest began. */
  private wasClean = 0;

  /** Turn to a new job: every strip is there to be done again. */
  begin(op: Op): void {
    this.closeBook();
    if (op === "harvest") this.sown = Math.max(this.sown, this.count[PLANTED]);
    if (this.op === op) return;
    this.op = op;
    if (op === "harvest") this.picked = 0;
    for (const s of this.strips) { s.done = false; s.by = null; }
  }
  /** Call the scraps done, too. */
  finish(op: Op): void {
    if (op === "feed" && !this.fedTo) this.feedFor(this.crop);
    this.follow(op);
    for (let n = 0; n < this.state.length; n++) if (this.zone[n] && this.needs(op, n)) this.did(op, n);
    for (const s of this.strips) s.done = false;
    if (op === "harvest") { this.sown = 0; this.closeBook(); }
  }
  /** Keep track of what follows what, just before some ground is planted or cut. */
  private follow(op: Op): void {
    if (op === "harvest") { this.grew = this.crop; if (!this.reaped && this.count[PLANTED]) this.wasClean = this.progress("spray"); } else this.closeBook();
    if (op === "plant" && !this.count[PLANTED]) this.after = this.grew;
  }
  /** Would a crop follow a different one here? */
  rotates(crop: Crop): boolean { return (this.count[PLANTED] ? this.after : this.grew) !== crop; }
  private set(n: number, state: number): void {
    if (this.sprayed[n]) { this.sprayed[n] = 0; this.clean--; this.treated++; }
    this.count[this.state[n]!]!--; this.state[n] = state; this.count[state]!++;
  }
  /** Do a job to a square. */
  private did(op: Op, n: number): void {
    if (op === "feed") { this.dosed[n] = 1; this.doses++; return; }
    if (op === "spray") { this.sprayed[n] = 1; this.clean++; this.treated++; return; }
    this.set(n, AFTER[op]);
    if (AFTER[op] === PLOWED) this.rough += (Number(op === "disc") - this.rough) / this.count[PLOWED];
  }

  /** Everything worth saving about it. */
  pack() { const { op, crop, grew, after, planted, sown, picked, sprayedAt, rough, lb, fedTo, when, spent, past, reaped, wasClean } = this; return { op, crop, grew, after, planted, sown, picked, sprayedAt, rough, lb, fedTo, when: { ...when }, spent, past: past.map((p) => ({ ...p })), reaped: reaped && { ...reaped }, wasClean, dosed: this.dosed.slice(), state: this.state.slice(), sprayed: this.sprayed.slice(), shape: SHAPE }; }
  unpack(s: ReturnType<SoilGrid["pack"]>): void {
    const { op, planted, sown, picked } = s, state = s.shape === SHAPE ? s.state : this.reshaped(s.state, earlierOutline(this.field, s.shape));
    if (state.length !== this.state.length) return;
    Object.assign(this, { op, planted, sown, picked, crop: (s.crop as Crop | undefined) ?? "corn" }); // before there was wheat, it was all corn
    this.state.set(state);
    this.count = [0, 0, 0];
    this.state.forEach((v, n) => { if (this.zone[n]) this.count[v]!++; });
    // Older saves don't say what grew before. Every farm began with corn.
    this.after = (s.after as Crop | undefined) ?? "corn";
    this.grew = (s.grew as Crop | undefined) ?? (this.count[PLANTED] ? "corn" : this.crop);
    // Nor do they know of weeds. Whatever was growing then is clean.
    const kept = s.sprayed as Uint8Array | undefined;
    this.sprayed.set(kept?.length === state.length ? kept : state.map((v) => Number(v === PLANTED)));
    this.clean = this.sprayed.reduce((n, v) => n + v, 0); this.sprayedAt = (s.sprayedAt as number | undefined) ?? 0; this.rough = (s.rough as number | undefined) ?? 0;
    // Before fertilizer was a job of its own it came with the seed, so whatever's growing has had all it wants.
    const spread = s.dosed as Uint8Array | undefined;
    if (spread?.length === state.length) { this.dosed.set(spread); this.doses = this.dosed.reduce((n, v) => n + v, 0); Object.assign(this, { lb: s.lb, fedTo: s.fedTo, when: s.when, spent: s.spent, past: s.past, reaped: s.reaped, wasClean: s.wasClean }); }
    else if (this.count[PLANTED]) this.finish("feed");
    for (const t of this.strips) { t.done = false; t.by = null; }
  }

  /** Carry over what was saved when the field had a different outline. */
  private reshaped(old: Uint8Array, poly: Pt[]): Uint8Array {
    const { center } = this.field, xs = poly.map((p) => p.x), zs = poly.map((p) => p.z), x0 = Math.min(...xs), z0 = Math.min(...zs), cols = Math.ceil((Math.max(...xs) - x0) / CELL);
    if (old.length !== cols * Math.ceil((Math.max(...zs) - z0) / CELL)) return old;
    const was = { ...this.field, poly };
    return this.state.map((_, n) => {
      if (!this.zone[n]) return 0;
      let p = this.cell(n % this.cols, Math.floor(n / this.cols));
      // A little ground was added, too. It's as good as what's next to it.
      while (depthIn(was, p) < CELL) { const d = Math.hypot(center.x - p.x, center.z - p.z); p = { x: p.x + (center.x - p.x) / d, z: p.z + (center.z - p.z) / d }; }
      return old[Math.floor((p.z - z0) / CELL) * cols + Math.floor((p.x - x0) / CELL)]!;
    });
  }

  /** Work out the state of the ground again from the marks machines left on it, oldest first. For a save that lost it. */
  retrace(marks: Marks, day: number): void {
    const D = marks.data, now = new Uint8Array(this.state.length);
    for (let i = 0; i < marks.count; i++) {
      const o = i * STRIDE, kind = D[o + 12]!;
      if (kind < CUT) continue;
      const q = [0, 2, 6, 4].map((k) => ({ x: D[o + k]!, z: D[o + k + 1]! })), xs = q.map((p) => p.x), zs = q.map((p) => p.z), to = kind === CUT || kind === DISCED ? PLOWED : Math.floor(kind) === SOWN ? PLANTED : STUBBLE;
      for (let j = Math.max(0, Math.floor((Math.min(...zs) - this.z0) / CELL)); j <= Math.min(this.rows - 1, (Math.max(...zs) - this.z0) / CELL); j++) for (let c = Math.max(0, Math.floor((Math.min(...xs) - this.x0) / CELL)); c <= Math.min(this.cols - 1, (Math.max(...xs) - this.x0) / CELL); c++) {
        const p = this.cell(c, j), sides = q.map((a, k) => { const b = q[(k + 1) % 4]!; return ((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)) / Math.max(0.01, Math.hypot(b.x - a.x, b.z - a.z)); });
        if (sides.every((v) => v > -0.1) || sides.every((v) => v < 0.1)) now[j * this.cols + c] = to;
      }
    }
    now.forEach((v, n) => { if (this.zone[n] && v) this.set(n, v); });
    // Next to nothing? Then it really was bare, but for a few scraps.
    if (this.share(STUBBLE) > 0.95) { this.finish("harvest"); for (let n = 0; n < this.state.length; n++) if (this.state[n]) this.set(n, STUBBLE); return; }
    for (const op of ["plow", "plant"] as const) if (this.share(BEFORE[op]) < 0.03 && this.share(AFTER[op]) > 0.9) this.finish(op);
    this.planted = day;
    // No telling whether it was sprayed.
    if (this.count[PLANTED]) { this.finish("spray"); this.finish("feed"); }
  }

  /** The crop standing on it, if there is one. */
  stand(day: number): Stand | null { return this.count[PLANTED] ? stand(this.planted, day, this.crop) : null; }
  get ripe(): number | null { return ripeDay(this.planted, this.crop); }
  isRipe(day: number): boolean { return this.count[PLANTED] > 0 && growth(this.planted, day, this.crop) >= 1; }
  /** Bushels an acre, picked today. */
  yield(day: number, fortune: number): number { return bushels(this.planted, day, fortune, this.crop) * (this.rotates(this.crop) ? ROTATION : 1) * this.feeds() * (1 - this.weeds(day)); }
  /** Share of the crop that weeds have taken so far. */
  weeds(day: number): number {
    return this.count[PLANTED] ? this.weedsTook(growth(this.planted, day, this.crop), this.progress("spray")) : 0;
  }
  private weedsTook(now: number, clean: number): number { const lost = (at: number): number => weedLoss(at, this.crop, this.rough); return clean * lost(Math.min(now, this.sprayedAt)) + (1 - clean) * lost(now); }
  /** How far up the weeds are for all to see, from 0 to 1: where nobody has sprayed, and what's left of them where somebody has. */
  growths(day: number): { green: number; dying: number } {
    if (!this.count[PLANTED]) return { green: 0, dying: 0 };
    const now = growth(this.planted, day, this.crop), up = (at: number): number => Math.min(1, weedy(at, this.crop) * (1 + 0.25 * this.rough));
    return { green: up(now), dying: this.clean ? up(this.sprayedAt) * Math.max(0, 1 - Math.max(0, now - this.sprayedAt) / 0.12) : 0 };
  }
  /** Goes up whenever a spot is sprayed, or the crop that was sprayed is gone. */
  treated = 0;
  /** Draw where it's been sprayed: `n` by `n` dots, the first at (x, z), so far apart each way. Only the rows from `j0` up to `j1`. */
  picture(out: Uint8Array, n: number, x: number, z: number, dx: number, dz: number, j0 = 0, j1 = n): void {
    for (let j = j0; j < j1; j++) { const row = Math.floor((z + (j + 0.5) * dz - this.z0) / CELL); for (let i = 0; i < n; i++) { const c = Math.floor((x + (i + 0.5) * dx - this.x0) / CELL); out[j * n + i] = row >= 0 && row < this.rows && c >= 0 && c < this.cols && this.sprayed[row * this.cols + c] ? 255 : 0; } }
  }
  /** Winter takes whatever was still standing, and washes half of any fertilizer nobody used out of the ground. */
  lose(year: number): boolean {
    if (!this.count[PLANTED]) { if (this.doses) { this.lb = leftOver(this.nitrogen, FEED.start); this.fedTo = 0; this.unspread(); delete this.when.feed; } return false; }
    if (!this.reaped) { this.wasClean = this.progress("spray"); this.reaped = { year, day: 365, bushels: 0, worth: 0, lost: true }; }
    this.finish("harvest");
    return true;
  }

  has(x: number, z: number): boolean { const n = this.index(x, z); return n >= 0 && this.zone[n]! > 0; }
  /** Does a spot want a job done? */
  wants(op: Op, x: number, z: number): boolean { const n = this.index(x, z); return n >= 0 && this.zone[n]! > 0 && this.needs(op, n); }
  /** The state of a spot, or -1 off the field. */
  at(x: number, z: number): number { const n = this.index(x, z); return n >= 0 && this.zone[n]! > 0 ? this.state[n]! : -1; }

  /**
   * Work what a tool just crossed: `from` to `to` along heading `h`, `wide`
   * meters toward `side`. Returns acres newly done.
   */
  work(op: Op, from: Pt, to: Pt, h: number, side: number, wide: number): number {
    const cos = Math.cos(h), sin = Math.sin(h), len = (to.x - from.x) * cos + (to.z - from.z) * sin;
    const mx = (from.x + to.x) / 2 - sin * side * wide * 0.5, mz = (from.z + to.z) / 2 + cos * side * wide * 0.5, r = Math.hypot(len, wide) / 2 + CELL;
    const i0 = Math.max(0, Math.floor((mx - r - this.x0) / CELL)), i1 = Math.min(this.cols - 1, Math.floor((mx + r - this.x0) / CELL));
    const j0 = Math.max(0, Math.floor((mz - r - this.z0) / CELL)), j1 = Math.min(this.rows - 1, Math.floor((mz + r - this.z0) / CELL));
    let did = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const n = j * this.cols + i, was = this.state[n]!, slack = 0.02 + 0.3 * len; // in a bend the far side moves faster
      // A plow will turn standing corn under, too, if you steer it there.
      if (!this.zone[n] || !(this.needs(op, n) || (op === "plow" && was === PLANTED))) continue;
      const p = this.cell(i, j), dx = p.x - from.x, dz = p.z - from.z, a = dx * cos + dz * sin, c = (dz * cos - dx * sin) * side;
      if (a < -slack || a > len + slack || c < -0.02 || c > wide + 0.02) continue;
      if (!did) this.follow(op);
      this.did(op, n); did++;
    }
    return (did / this.total) * this.field.acres;
  }
  /** Note the day some seed went in. */
  sow(acres: number, day: number): void { const all = this.share(PLANTED) * this.field.acres; if (all > 0) this.planted += (day - this.planted) * Math.min(1, acres / all); }

  /** Note how far along the crop was where some spray went on. */
  spray(acres: number, day: number): void { const all = (this.clean / this.total) * this.field.acres; if (all > 0) this.sprayedAt += (growth(this.planted, day, this.crop) - this.sprayedAt) * Math.min(1, acres / all); }

  /** The stretch of a strip still to be done, or null. It's measured from the middle of a row, or from the start of a lap, where it may run on past the end and round again. */
  remaining(s: Strip): { lo: number; hi: number } | null {
    if (s.done) return null;
    const half = (s.wide * PLOW_WIDTH) / 2, lap = s.lap, reach = Math.hypot(this.cols, this.rows) * CELL, zone = lap ? 1 : 2, from = lap ? (lap.closed ? 0 : -PAST) : -reach, to = lap ? (lap.closed ? lap.long - CELL / 2 : lap.long + PAST) : reach;
    let lo = Infinity, hi = -Infinity, bare = 0, gap = 0, after = 0;
    // The same again for what's still whole, leaving out scraps missed at the corners.
    let first = Infinity, last = -Infinity, wide = 0, next = 0;
    let start = from, end = to;
    // A straight pass is only worth looking at where it crosses the field.
    if (!lap) for (const [at, way, min, max] of [[s.at.x, Math.cos(s.h), this.x0, this.x0 + this.cols * CELL], [s.at.z, Math.sin(s.h), this.z0, this.z0 + this.rows * CELL]] as const) {
      if (Math.abs(way) < 1e-6) continue;
      const a = (min - half - at) / way, b = (max + half - at) / way;
      start = Math.max(start, Math.min(a, b) - half); end = Math.min(end, Math.max(a, b) + half);
    }
    for (let a = from; a <= end; a += CELL) {
      if (a < start) continue;
      const p = lap ? onLap(lap, a) : { x: s.at.x + Math.cos(s.h) * a, z: s.at.z + Math.sin(s.h) * a, h: s.h }, cos = Math.cos(p.h), sin = Math.sin(p.h);
      let here = 0;
      for (let c = -half + 0.2; c < half; c += CELL) {
        const n = this.index(p.x - sin * c, p.z + cos * c);
        if (n >= 0 && this.zone[n]! >= zone && this.needs(this.op, n)) here++;
      }
      if (here < (lap ? 2 : 1)) continue;
      bare += here;
      if (here >= 5) { if (last > -Infinity && a - last > wide) { wide = a - last; next = a; } first = Math.min(first, a); last = a; }
      if (hi > -Infinity && a - hi > gap) { gap = a - hi; after = a; }
      lo = Math.min(lo, a); hi = Math.max(hi, a);
    }
    if (bare < BOTTOMS * 3 * s.wide) { s.done = true; return null; }
    // Partly done: carry on with what's whole. The scraps come after, on a trip of their own.
    if (lap?.closed && last > -Infinity && Math.max(wide, first + lap.long - last) > 8) { lo = first - 2; hi = last + 2; gap = wide - 4; after = next - 2; }
    // Part of the way round is done: start after the longest such part, and end where it begins.
    if (lap?.closed && gap > lo + lap.long - hi) { hi = after - gap + lap.long; lo = after; }
    return { lo: lo - CELL / 2, hi: hi + CELL / 2 };
  }
}
