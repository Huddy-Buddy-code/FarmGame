/**
 * The cattle, and what goes through their heads: graze along with the others,
 * wander off for a drink, lie down and chew it over. Also what they eat, how
 * they grow and when they calve. Knows nothing about graphics.
 */
import { depthInBox } from "../buildings";
import type { Pose, Rect } from "../config";
import type { Farm } from "../farm";
import { FIELDS, depthInRoad, wooded } from "../land/land";
import type { Pt } from "../land/land";
import { CATTLE, chance, dueDay, groupOf, sizeOf } from "./stock";
import type { Count, Group } from "./stock";

/** Where a pasture could go, the better spot first: west of the house, or south of the yard. */
const PLACES: Rect[] = [{ x0: -188, z0: -42, x1: -94, z1: 54 }, { x0: -98, z0: 64, x1: -8, z1: 152 }];
export const inRect = (r: Rect, x: number, z: number, pad = 0): boolean => x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad;

/** The first place with nothing built, parked or living on it. */
export function openPasture(farm: Farm, now?: Rect): Rect | null {
  // Where it was before, if it had one.
  const was = now && PLACES.find((r) => r.x0 === now.x0 && r.z0 === now.z0);
  return was ?? PLACES.find((r) => {
    const mid = { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, h: 0 }, half = { x: (r.x1 - r.x0) / 2, z: (r.z1 - r.z0) / 2 };
    const free = (p: Pt, room: number): boolean => depthInBox(mid, [-half.x, -half.z, half.x, half.z], p.x, p.z) < -room;
    return farm.buildings.every((b) => free(b, 14)) && farm.units.every((m) => free(m.pose, 9) && free(m.home, 9)) && FIELDS.every((f) => f.poly.every((p) => free(p, 6)))
      && [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]].every(([x, z]) => !wooded(x!, z!) && depthInRoad({ x: x!, z: z! }) < -3);
  }) ?? null;
}

export type Breed = "angus" | "red" | "hereford" | "baldy" | "simmental" | "charolais" | "shorthorn";
/** Every breed there is, the commonest ones around here more than once. */
export const BREEDS: readonly Breed[] = ["angus", "baldy", "charolais", "red", "hereford", "simmental", "angus", "shorthorn", "baldy"];
/** What a calf looks like: mostly like its mother, but sometimes like the bull. */
const calfOf = (mother: Cow, id: number): Breed => (chance(id, 31) < 0.7 ? mother.breed : BREEDS[Math.floor(chance(id, 32) * BREEDS.length)]!);
export type Mood = "graze" | "stand" | "walk" | "lie" | "drink" | "feed";
/** Something round they walk around, and eat or drink at. */
interface Trough extends Pt { r: number; kind: "drink" | "feed" | "salt" }

export class Cow {
  mood: Mood = "graze";
  /** Meters a second, and how fast she's turning. */
  speed = 0; turn = 0;
  /** 0 on her feet, 1 lying down. */
  low = 0;
  /** Seconds until she thinks of something else. */
  next = 0;
  /** Where she's headed, and which way she wants to face once there. */
  goal: (Pt & { h?: number }) | null = null;
  /** What she'll do when she gets there. */
  then: Mood = "graze";
  /** Seconds she's been held up by someone in her way. */
  stuck = 0;
  /** Being walked on or off a trailer: the way there, and what happens then. */
  led: { path: Pt[]; done: () => void } | null = null;
  /** Bought, and not home yet. */
  bought = false;
  constructor(readonly id: number, readonly breed: Breed, readonly pose: Pose, /** In pounds. */ public weight: number, public mother: Cow | null = null, /** Old enough to have calves. */ public grown = weight >= CATTLE.grown) {}
  /** 1 is an ordinary cow. */
  get size(): number { return sizeOf(this.weight); }
  get calf(): boolean { return this.weight < CATTLE.weaned; }
  get group(): Group { return groupOf(this.weight, this.grown); }
  /** What she weighs once she's done growing. */
  get full(): number { return 1170 + chance(this.id, 5) * 180; }
}
type SavedCow = ReturnType<typeof packCow>;
export const packCow = (c: Cow) => ({ id: c.id, breed: c.breed, x: c.pose.x, z: c.pose.z, h: c.pose.h, weight: c.weight, grown: c.grown, mother: c.mother?.id ?? 0, bought: c.bought });
export function unpackCow(q: SavedCow): Cow { const c = new Cow(q.id, q.breed, { x: q.x, z: q.z, h: q.h }, q.weight, null, q.grown); c.bought = q.bought; return c; }

/** Where a trailer stands to load: the tractor's place, just inside the gate, and where they turn toward the trailer. */
export interface Stop { spot: Pose; inside: Pt; turn: Pt }
/** From a gate, how far out the middle of the trailer is, and how far along its back door is. */
export const CHUTE = { out: 2.6, along: 2.65 };

const TAU = Math.PI * 2, wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const far = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.z - b.z);
/** Getting down takes longer than you'd think, and getting up not much less. */
const DOWN = 4.2, UP = 3.2;
/** How far in front of her middle a cow's nose is when she's drinking. */
const NOSE = 1.42;
/** Her outline from above as a row of circles, tail to nose: how far ahead of her middle, and how wide. */
const SHAPE = [[-0.7, 0.36], [-0.2, 0.4], [0.35, 0.38], [1.05, 0.2]] as const;

export class Herd {
  readonly cows: Cow[] = [];
  readonly troughs: Trough[];
  /** On the side toward the yard. */
  readonly gate: { z: number; wide: number; open: boolean };
  /** The spare hay is stacked here, outside the fence. */
  readonly stack: Rect;
  /** Cattle that aren't part of the herd, walking to or from the trailer at the sale barn. */
  visitors: Cow[] = [];
  /** Bales on hand, the one in the feeder included. */
  hay = 6;
  /** Have more brought when it runs low. */
  auto = true;
  /** Ground their hooves have worn bare: lines, with how far it reaches to each side. */
  readonly worn: { a: Pt; b: Pt; half: number }[];
  /** Where the herd as a whole has drifted to, and which way most of them face. */
  private readonly middle: Pt;
  private flow: number;
  private drift = 0;

  constructor(readonly land: Rect, today: { year: number; day: number }, private readonly rnd: () => number = Math.random) {
    const { x0, z0, x1, z1 } = land;
    this.troughs = [{ x: x1 - 9, z: z0 + 24, r: 1.25, kind: "drink" }, { x: x1 - 17, z: z0 + 44, r: 1.3, kind: "feed" }, { x: x1 - 27, z: z0 + 29, r: 0.35, kind: "salt" }];
    this.gate = { z: z0 + 33, wide: 4.9, open: false };
    this.stack = { x0: x1 + 0.6, z0: z0 + 57, x1: x1 + 3.8, z1: z0 + 74 };
    const [tank, hay] = this.troughs as [Trough, Trough], way = { x: x1 - 1, z: this.gate.z };
    this.worn = [{ a: tank, b: tank, half: 3.4 }, { a: hay, b: hay, half: 4.4 }, { a: { x: x1 + 1.5, z: way.z }, b: { x: x1 - 3, z: way.z }, half: 1.9 }, { a: tank, b: hay, half: 0.55 }, { a: way, b: hay, half: 0.5 }];
    this.middle = { x: x0 + (x1 - x0) * 0.68, z: z0 + (z1 - z0) * 0.45 }; this.flow = rnd() * TAU;
    const breeds: Breed[] = ["angus", "hereford", "baldy", "simmental", "red", "hereford", "charolais", "shorthorn"];
    for (const [i, breed] of breeds.entries()) this.add(new Cow(i + 1, breed, this.open(this.middle, 15), 1170 + rnd() * 170));
    for (const [i, m] of [this.cows[0]!, this.cows[2]!, this.cows[5]!].entries()) this.add(new Cow(20 + i, i === 1 ? "angus" : m.breed, this.open(m.pose, 4), Math.max(170, CATTLE.birth + (today.day - 70) * CATTLE.milk) + rnd() * 60, m));
  }
  pack() { return { land: this.land, hay: this.hay, auto: this.auto, cows: this.cows.map(packCow) }; }
  static unpack(q: ReturnType<Herd["pack"]>, land: Rect, today: { year: number; day: number }): Herd {
    const h = new Herd(land, today), moved = q.land.x0 !== land.x0;
    h.cows.length = 0; h.hay = q.hay; h.auto = q.auto;
    for (const c of q.cows) h.add(unpackCow(c));
    q.cows.forEach((c, i) => { if (c.mother) h.cows[i]!.mother = h.cows.find((o) => o.id === c.mother) ?? null; });
    for (const c of h.cows) if (moved || !inRect(land, c.pose.x, c.pose.z, -1.9)) Object.assign(c.pose, h.open(h.middle, 15, c));
    return h;
  }

  // ---- Upkeep -------------------------------------------------------------------

  count(): Count { const n: Count = { cow: 0, yearling: 0, calf: 0 }; for (const c of this.cows) n[c.group]++; return n; }
  /** A number nobody has had before. */
  fresh(also: Cow[] = []): number { return Math.max(100, ...[...this.cows, ...this.visitors, ...also].map((c) => c.id)) + 1; }
  /** Pounds of hay they'd eat in a day, after what the grass gives them. */
  needs(green: number): number { return Math.max(0, this.cows.reduce((n, c) => n + c.weight / CATTLE.usual, 0) - CATTLE.grass * green) * CATTLE.eats; }

  /** A day of eating and growing. Says who was born, and how well they were fed, 0 to 1. */
  newDay(green: number, year: number, day: number): { born: Cow[]; fed: number } {
    const need = this.needs(green), fed = need > 0 ? Math.min(1, (this.hay * CATTLE.bale) / need) : 1, born: Cow[] = [];
    this.hay = Math.max(0, this.hay - need / CATTLE.bale);
    for (const c of this.cows) {
      // Short of feed they lose weight, but only so far.
      if (c.mother) c.weight += CATTLE.milk * (0.5 + fed / 2);
      else if (fed > 0.98) c.weight = Math.max(c.weight, Math.min(c.full, c.weight + CATTLE.gain));
      else c.weight = Math.max(Math.min(c.weight, c.grown ? c.full * 0.78 : 450), c.weight + CATTLE.gain * fed - CATTLE.lose * (1 - fed));
      if (c.weight >= CATTLE.weaned) c.mother = null;
      if (c.weight >= CATTLE.grown) c.grown = true;
    }
    for (const c of [...this.cows]) if (c.grown && day === dueDay(c.id, year) && c.weight > c.full * 0.84 && this.cows.length < CATTLE.most && !this.cows.some((o) => o.mother === c)) {
      const id = this.fresh(), calf = new Cow(id, calfOf(c, id), this.open(c.pose, 3, c), CATTLE.birth, c);
      this.add(calf); born.push(calf);
    }
    return { born, fed };
  }

  /** Who would go to market: the heaviest, but cows without a calf first. */
  choose(group: Group, n: number): Cow[] {
    const milking = (c: Cow): number => Number(this.cows.some((o) => o.mother === c));
    return this.cows.filter((c) => c.group === group && !c.led).sort((a, b) => milking(a) - milking(b) || b.weight - a.weight).slice(0, n);
  }
  /** Take one out of the herd. A calf left behind makes do on its own. */
  part(c: Cow): void { this.cows.splice(this.cows.indexOf(c), 1); for (const o of this.cows) if (o.mother === c) o.mother = null; c.mother = null; }

  // ---- Walking on and off a trailer -----------------------------------------------

  /** The trailer pulls up along the fence with its back door just past the open gate. `tail` is how far behind the tractor's axle that is. */
  stop(tail: number): Stop {
    const { x1 } = this.land, { z } = this.gate;
    return { spot: { x: x1 + CHUTE.out, z: z - CHUTE.along - tail, h: -Math.PI / 2 }, inside: { x: x1 - 3, z }, turn: { x: x1 + CHUTE.out - 0.3, z: z + 0.4 } };
  }
  /** Walk one somewhere, by way of each point. */
  lead(c: Cow, path: Pt[], done: () => void): void { c.led = { path: [...path], done }; c.goal = null; c.speed = Math.max(c.speed, 0.2); c.stuck = 0; }
  /** Somewhere open in the near half of the pasture, to send a new arrival. */
  somewhere(c: Cow): Pt { const { x, z } = this.open({ x: this.land.x1 - 22, z: this.gate.z + 4 }, 12, c); return { x, z }; }
  /** Nobody's leading them any more. Whoever's outside goes back in. */
  letGo(): void {
    this.gate.open = false;
    for (const c of this.cows) if (c.led) { c.led = null; c.mood = "stand"; c.next = 1; if (!inRect(this.land, c.pose.x, c.pose.z)) { this.gate.open = true; const { z } = this.gate, { x1 } = this.land; this.lead(c, [{ x: x1 + 1.5, z }, { x: x1 - 4, z }], () => { this.gate.open = false; }); } }
    this.visitors = this.visitors.filter((c) => !c.bought);
  }
  /** Everyone being led takes a step, at a brisk walk. Unlike the rest, they keep up with the farm's clock. */
  walk(dt: number): void {
    const all = [...this.cows, ...this.visitors].filter((c) => c.led), to = (c: Cow): number => { let d = 0, p: Pt = c.pose; for (const q of c.led!.path) { d += far(p, q); p = q; } return d; };
    for (const c of all) {
      const { led } = c, p = c.pose, next = led?.path[0];
      if (!led) continue;
      if (c.low > 0) { c.low = Math.max(0, c.low - dt / UP); c.speed = c.turn = 0; continue; }
      c.mood = "walk";
      if (!next) { c.led = null; c.speed = 0; c.mood = "stand"; c.next = 1 + this.rnd() * 3; led.done(); continue; }
      const d = Math.hypot(next.x - p.x, next.z - p.z);
      if (d < 0.45) { led.path.shift(); continue; }
      const h = this.veer(c, Math.atan2(next.z - p.z, next.x - p.x), d), off = wrap(h - p.h), mine = to(c);
      // In single file.
      const held = all.some((o) => o !== c && o.led && to(o) < mine && (far(o.pose, p) < 1.9 || (far(o.pose, p) < 2.5 * c.size + 0.3 && Math.abs(wrap(Math.atan2(o.pose.z - p.z, o.pose.x - p.x) - p.h)) < 1)));
      c.stuck = held ? c.stuck + dt : 0;
      const v = held && c.stuck < 8 ? 0 : 1.5 * Math.max(0.12, Math.cos(off));
      c.speed += (v - c.speed) * Math.min(1, dt * 3); c.turn = Math.max(-1.5, Math.min(1.5, off * 3));
      p.h = wrap(p.h + c.turn * dt); p.x += Math.cos(p.h) * c.speed * dt; p.z += Math.sin(p.h) * c.speed * dt;
    }
  }
  /** Swing wide of whatever's ahead, on the way `d` meters toward heading `h`. */
  private veer(c: Cow, h: number, d: number): number {
    const p = c.pose;
    for (const [q, room] of [...this.cows.filter((o) => o !== c && !(c.led && o.led)).map((o) => [o.pose, 2.2] as const), ...this.troughs.map((t) => [t, t.r + 1.5] as const)]) {
      const ox = q.x - p.x, oz = q.z - p.z, on = Math.hypot(ox, oz);
      if (on > room + 1.6 || on > d + 0.4 || on < 0.01) continue;
      const side = wrap(Math.atan2(oz, ox) - h);
      if (Math.abs(side) < 1.2) h -= (side >= 0 ? 1 : -1) * (1.2 - Math.abs(side)) * Math.min(1, (room + 1.6 - on) / 1.6);
    }
    return h;
  }

  // ---- Their own time -------------------------------------------------------------

  private add(c: Cow): void { this.cows.push(c); c.next = this.rnd() * 6; if (!c.calf && this.rnd() < 0.3) { c.mood = "lie"; c.low = 1; c.next = 40 + this.rnd() * 60; } }

  /** A clear spot near another, out of everyone's way. */
  private open(near: Pt, within: number, me?: Cow): Pose {
    const { x0, z0, x1, z1 } = this.land;
    let p: Pose = { x: near.x, z: near.z, h: 0 };
    for (let i = 0; i < 40; i++) {
      const a = this.rnd() * TAU, d = within * Math.sqrt(this.rnd()) * (1 + i / 40);
      p = { x: Math.min(x1 - 3, Math.max(x0 + 3, near.x + Math.cos(a) * d)), z: Math.min(z1 - 3, Math.max(z0 + 3, near.z + Math.sin(a) * d)), h: this.flow + (this.rnd() - 0.5) * 2 };
      if (this.troughs.every((t) => far(t, p) > t.r + 3) && this.cows.every((c) => c === me || (far(c.pose, p) > 2.9 && (!c.goal || far(c.goal, p) > 2.9)))) return p;
    }
    return p;
  }

  /** A free place at the tank or the hay, facing it. */
  private place(kind: Trough["kind"], me: Cow): (Pt & { h: number }) | null {
    const t = this.troughs.find((q) => q.kind === kind)!, d = t.r + NOSE * me.size - 0.28, from = Math.atan2(me.pose.z - t.z, me.pose.x - t.x);
    for (let i = 0; i < 12; i++) {
      const a = from + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (TAU / 12), p = { x: t.x + Math.cos(a) * d, z: t.z + Math.sin(a) * d, h: wrap(a + Math.PI) };
      if (this.cows.every((c) => c === me || (far(c.goal ?? c.pose, p) > 1.5 && far(c.pose, p) > 1.5))) return p;
    }
    return null;
  }

  /** `dt` is their own time: they don't rush about when the farm's clock is sped up. `grass` is how green it is, 0 to 1. */
  update(dt: number, hour: number, grass: number): void {
    if (dt <= 0) return;
    if ((this.drift -= dt) <= 0 && hour > 5 && hour < 21) {
      // By day, every few minutes the herd moves along to fresh grass.
      const { x0, z0, x1, z1 } = this.land;
      this.drift = 150 + this.rnd() * 200; this.flow = wrap(this.flow + (this.rnd() - 0.5) * 2.4);
      this.middle.x = Math.min(x1 - 20, Math.max(x0 + 20, this.middle.x + Math.cos(this.flow) * 16)); this.middle.z = Math.min(z1 - 20, Math.max(z0 + 20, this.middle.z + Math.sin(this.flow) * 16));
    }
    for (const c of this.cows) if (!c.led) this.live(c, dt, hour, grass);
  }

  private live(c: Cow, dt: number, hour: number, grass: number): void {
    const want = c.mood === "lie" ? 1 : 0;
    c.next -= dt;
    if (c.low !== want) { c.low = Math.min(1, Math.max(0, c.low + (want ? dt / DOWN : -dt / UP))); c.speed = c.turn = 0; return; }
    if (c.next <= 0) this.decide(c, hour, grass);
    this.move(c, dt);
  }

  private go(c: Cow, to: Pt & { h?: number }, then: Mood): void { c.goal = to; c.then = then; c.mood = "walk"; c.next = 90; c.stuck = 0; }

  private decide(c: Cow, hour: number, grass: number): void {
    const r = this.rnd(), night = hour < 5 || hour > 21, hot = hour > 11 && hour < 15.5, home = c.mother ? c.mother.pose : this.middle, reach = c.mother ? 5 : 17;
    c.goal = null;
    if (c.mood === "walk") { c.mood = c.then === "walk" ? "stand" : c.then; c.next = 5; return; }
    if (far(c.pose, home) > reach * 1.35) return this.go(c, this.open(home, reach * 0.7, c), "graze");
    // Up from lying down, she stretches a moment first.
    if (c.mood === "lie") { c.mood = "stand"; c.next = 5 + this.rnd() * 6; return; }
    if (r < (night ? 0.45 : hot ? 0.07 : 0.013) * (c.calf ? 1.5 : 1)) { c.mood = "lie"; c.next = 70 + this.rnd() * 160; return; }
    const kind = this.rnd() < 0.35 || grass > 0.3 || this.hay <= 0 ? "drink" as const : "feed" as const;
    if (!c.mother && r > (grass > 0.3 ? 0.975 : 0.8)) { const p = this.place(kind, c); if (p) return this.go(c, p, kind); }
    if (r > 0.94) return this.go(c, this.open(home, reach, c), "graze");
    if (r > 0.84 || night) { c.mood = "stand"; c.next = 6 + this.rnd() * 14; return; }
    // A few bites here, then a step or two along, more or less the way everyone's going.
    c.mood = "graze"; c.next = 5 + this.rnd() * 9;
    if (this.rnd() < 0.7) { const h = c.pose.h + wrap(this.flow - c.pose.h) * 0.25 + (this.rnd() - 0.5) * 0.9, d = 0.5 + this.rnd() * 1.1; c.goal = { x: c.pose.x + Math.cos(h) * d, z: c.pose.z + Math.sin(h) * d }; }
  }

  private move(c: Cow, dt: number): void {
    const p = c.pose, { x0, z0, x1, z1 } = this.land;
    let v = 0, w = 0;
    if (c.goal) {
      const dx = c.goal.x - p.x, dz = c.goal.z - p.z, d = Math.hypot(dx, dz), slow = c.mood === "graze", there = d < (slow ? 0.12 : 0.2) || (c.goal.h === undefined && d < 0.5 && !slow);
      let h = Math.atan2(dz, dx);
      if (there) { if (c.goal.h === undefined) this.arrive(c); else { h = c.goal.h; if (Math.abs(wrap(h - p.h)) < 0.06) this.arrive(c); } }
      else h = this.veer(c, h, d);
      const off = wrap(h - p.h), pace = slow ? 0.32 : c.calf ? (d > 12 ? 2.1 : 1.15) : 1.0;
      w = Math.max(-1, Math.min(1, off * 1.8)) * (slow ? 0.32 : c.calf ? 1.1 : 0.62);
      v = there ? 0 : pace * Math.max(Math.abs(off) > 1.3 ? 0 : 0.25, Math.cos(off)) * Math.min(1, 0.25 + d * 0.9);
    }
    c.speed += (v - c.speed) * Math.min(1, dt * 2.2); c.turn += (w - c.turn) * Math.min(1, dt * 3);
    if (c.speed < 0.01 && !v) c.speed = 0;
    if (Math.abs(c.turn) < 0.004 && !w) c.turn = 0;
    const h = wrap(p.h + c.turn * dt), x = Math.min(x1 - 1.9, Math.max(x0 + 1.9, p.x + Math.cos(h) * c.speed * dt)), z = Math.min(z1 - 1.9, Math.max(z0 + 1.9, p.z + Math.sin(h) * c.speed * dt));
    // Nobody walks through anybody. Hemmed in, she'll turn, or shuffle back or to one side, and if that takes too long think of something else.
    const now = this.gap(c, p.x, p.z, p.h), free = (a: number, b: number, q: number): boolean => { const g = this.gap(c, a, b, q); return g > 0 || g > now; };
    if (free(x, z, h)) { p.x = x; p.z = z; p.h = h; c.stuck = Math.max(0, c.stuck - dt * 0.5); return; }
    c.speed = 0; c.stuck += dt;
    if (free(p.x, p.z, h)) p.h = h;
    else {
      c.turn = 0;
      for (const way of [Math.PI, w > 0 ? Math.PI / 2 : -Math.PI / 2, w > 0 ? -Math.PI / 2 : Math.PI / 2]) {
        const a = p.x + Math.cos(p.h + way) * 0.22 * dt, b = p.z + Math.sin(p.h + way) * 0.22 * dt;
        if (inRect(this.land, a, b, -1.9) && free(a, b, p.h)) { p.x = a; p.z = b; break; }
      }
    }
    if (c.stuck > 6) { c.stuck = 0; c.goal = null; c.mood = "stand"; c.next = 2 + this.rnd() * 5; }
  }
  private arrive(c: Cow): void { c.goal = null; if (c.mood !== "walk") return; c.mood = c.then; c.next = c.then === "drink" ? 16 + this.rnd() * 14 : c.then === "feed" ? 40 + this.rnd() * 80 : 3 + this.rnd() * 6; }

  /** Daylight between her and the nearest thing, if she stood there. Negative when they touch. */
  gap(c: Cow, x: number, z: number, h: number): number {
    let least = 9;
    // Each is a row of circles: body, shoulders, and a smaller one for the head.
    const at = (p: Pt, a: number, s: number): Pt => ({ x: p.x + Math.cos(a) * s, z: p.z + Math.sin(a) * s });
    for (const [s, r] of SHAPE) {
      const me = at({ x, z }, h, s * c.size), mine = r * c.size;
      if (s < 1) for (const t of this.troughs) least = Math.min(least, far(t, me) - t.r - mine);
      for (const o of this.cows) if (o !== c && far(o.pose, me) < 3) for (const [q, w] of SHAPE) least = Math.min(least, far(at(o.pose, o.pose.h, q * o.size), me) - mine - w * o.size);
    }
    return least;
  }
}
