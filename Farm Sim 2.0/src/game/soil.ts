/** What state the ground is in, stubble, plowed or planted: a 0.4 m grid over each field. */
import { BOTTOMS, HEADLAND_STRIPS, PLOW_WIDTH, ROW } from "./config";
import type { Op } from "./config";
import { bushels, growth, ripeDay, stand } from "./crop";
import type { Stand } from "./crop";
import { depthIn } from "./land";
import type { Field, Pt } from "./land";

const CELL = 0.4;
export const STUBBLE = 0, PLOWED = 1, PLANTED = 2;
/** The ground each job works on, and what it leaves. */
export const BEFORE: Record<Op, number> = { plow: STUBBLE, plant: PLOWED, harvest: PLANTED }, AFTER: Record<Op, number> = { plow: PLOWED, plant: PLANTED, harvest: STUBBLE };

/** One pass across the field: a line through `at` heading `h`, covering cells of one group. */
export interface Strip {
  at: Pt; h: number; headland: boolean; rank: number;
  /** Nothing left to do here. */
  done: boolean;
  /** The tractor working it, so two never take the same one. */
  by: number | null;
}

interface Plan { x0: number; z0: number; cols: number; rows: number; zone: Uint8Array; total: number; passes: number; length: number; edge: number; strips: Pick<Strip, "at" | "h" | "headland" | "rank">[] }
/** Working out a field's shape takes a moment and never changes, so it's kept. */
const plans = new Map<string, Plan>();

export class SoilGrid {
  readonly field: Field;
  readonly strips: Strip[];
  private readonly x0: number;
  private readonly z0: number;
  private readonly cols: number;
  private readonly rows: number;
  /** 0 outside, 1 turning ground round the edge, 2 the middle. */
  private readonly zone: Uint8Array;
  private readonly state: Uint8Array;
  private readonly total: number;
  /** Squares in each state. */
  private count: [number, number, number];
  /** The job the strips are being ticked off for. */
  private op: Op = "plow";
  /** The day the corn went in, on average. */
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
    this.count = [this.total, 0, 0];
    this.strips = p.strips.map((s) => ({ ...s, done: false, by: null }));
    if (!p.passes) for (const s of this.strips) { const r = this.remaining(s); if (r) { p.passes++; p.length += r.hi - r.lo; } }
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
      strips.push({ at: { x: nx * v + nz * along, z: nz * v - nx * along }, h: field.rows, headland: false, rank: r });
    }
    field.poly.forEach((a, i) => {
      const b = field.poly[(i + 1) % field.poly.length]!, h = Math.atan2(b.z - a.z, b.x - a.x), mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      const s = depthIn(field, { x: mid.x - Math.sin(h) * 0.5, z: mid.z + Math.cos(h) * 0.5 }) > 0 ? 1 : -1;
      for (let lap = 0; lap < HEADLAND_STRIPS; lap++) {
        const off = (lap + 0.5) * PLOW_WIDTH * s;
        strips.push({ at: { x: mid.x - Math.sin(h) * off, z: mid.z + Math.cos(h) * off }, h, headland: true, rank: HEADLAND_STRIPS - lap });
      }
    });
    return { x0, z0, cols, rows, zone, total, passes: 0, length: 0, edge: zone.reduce((n, v) => n + Number(v === 1), 0) / total, strips };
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
    if (op === "harvest") return this.count[PLANTED] ? 1 - this.count[PLANTED] / Math.max(this.sown, this.count[PLANTED]) : 1;
    const left = this.count[BEFORE[op]]!, did = this.count[AFTER[op]]!;
    return left ? did / (left + did) : 1;
  }
  /** Is there nothing left of a job but scraps the machines can't reach? */
  done(op: Op): boolean { return this.share(BEFORE[op]) <= 0.015; }

  /** Turn to a new job: every strip is there to be done again. */
  begin(op: Op): void {
    if (op === "harvest") this.sown = Math.max(this.sown, this.count[PLANTED]);
    if (this.op === op) return;
    this.op = op;
    if (op === "harvest") this.picked = 0;
    for (const s of this.strips) { s.done = false; s.by = null; }
  }
  /** Call the scraps done, too. */
  finish(op: Op): void {
    for (let n = 0; n < this.state.length; n++) if (this.zone[n] && this.state[n] === BEFORE[op]) this.set(n, AFTER[op]);
    for (const s of this.strips) s.done = false;
    if (op === "harvest") this.sown = 0;
  }
  private set(n: number, state: number): void { this.count[this.state[n]!]!--; this.state[n] = state; this.count[state]!++; }

  /** Everything worth saving about it. */
  pack() { const { op, planted, sown, picked } = this; return { op, planted, sown, picked, state: this.state.slice() }; }
  unpack(s: ReturnType<SoilGrid["pack"]>): void {
    if (s.state.length !== this.state.length) return; // the field has been redrawn since
    const { op, planted, sown, picked } = s;
    Object.assign(this, { op, planted, sown, picked });
    this.state.set(s.state);
    this.count = [0, 0, 0];
    this.state.forEach((v, n) => { if (this.zone[n]) this.count[v]!++; });
    for (const t of this.strips) { t.done = false; t.by = null; }
  }

  /** The corn on it, if there is any. */
  corn(day: number): Stand | null { return this.count[PLANTED] ? stand(this.planted, day) : null; }
  get ripe(): number | null { return ripeDay(this.planted); }
  isRipe(day: number): boolean { return this.count[PLANTED] > 0 && growth(this.planted, day) >= 1; }
  /** Bushels an acre, picked today. */
  yield(day: number, year: number): number { return bushels(this.planted, day, year); }
  /** Winter took whatever was still standing. */
  lose(): boolean { if (!this.count[PLANTED]) return false; this.finish("harvest"); return true; }

  has(x: number, z: number): boolean { const n = this.index(x, z); return n >= 0 && this.zone[n]! > 0; }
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
      const n = j * this.cols + i, was = this.state[n]!;
      // A plow will turn standing corn under, too, if you steer it there.
      if (!this.zone[n] || !(was === BEFORE[op] || (op === "plow" && was === PLANTED))) continue;
      const p = this.cell(i, j), dx = p.x - from.x, dz = p.z - from.z, a = dx * cos + dz * sin, c = (dz * cos - dx * sin) * side;
      if (a < -0.02 || a > len + 0.02 || c < -0.02 || c > wide + 0.02) continue;
      this.set(n, AFTER[op]); did++;
    }
    return (did / this.total) * this.field.acres;
  }
  /** Note the day some corn went in. */
  sow(acres: number, day: number): void { const all = this.share(PLANTED) * this.field.acres; if (all > 0) this.planted += (day - this.planted) * Math.min(1, acres / all); }

  /** The stretch of a strip still to be done, measured from its middle, or null. */
  remaining(s: Strip): { lo: number; hi: number } | null {
    if (s.done) return null;
    const cos = Math.cos(s.h), sin = Math.sin(s.h), reach = Math.hypot(this.cols, this.rows) * CELL, zone = s.headland ? 1 : 2;
    let lo = Infinity, hi = -Infinity, bare = 0;
    for (let a = -reach; a <= reach; a += CELL) {
      let here = 0;
      for (let c = -PLOW_WIDTH / 2 + 0.2; c < PLOW_WIDTH / 2; c += CELL) {
        const n = this.index(s.at.x + cos * a - sin * c, s.at.z + sin * a + cos * c);
        if (n >= 0 && this.zone[n]! >= zone && this.state[n] === BEFORE[this.op]) here++;
      }
      if (here < (s.headland ? 2 : 1)) continue;
      bare += here;
      lo = Math.min(lo, a); hi = Math.max(hi, a);
    }
    if (bare < BOTTOMS * 3) { s.done = true; return null; }
    return { lo: lo - CELL / 2, hi: hi + CELL / 2 };
  }
}
