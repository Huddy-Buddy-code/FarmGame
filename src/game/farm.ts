/**
 * The farm: land, buildings, machines, money and time. Knows nothing about
 * graphics: the view reads this every frame, and the tests run it with no
 * screen at all.
 */
import { BAY, KINDS, bayAt, bayPose, depthInBox, into, outOf, overlap, saleStop, spotOf } from "./buildings";
import type { Box, Building, BuildKind, Placed, Service } from "./buildings";
import { DAY_START_MIN, MAKES, OBSTACLES, OPS, PROPS, RIGS, WARES, WEATHERING, YARD, YARD_TREES, goesOver } from "./config";
import type { Make, Op, Pose, ToolKind, Ware } from "./config";
import { CORN, CROPS, WHEAT, YEAR, dateText, dayAt, dayOf, dryDay, fitDay, luck, luckText, season } from "./crops/crop";
import type { Crop } from "./crops/crop";
import { straight } from "./driving/dubins";
import type { PathPoint } from "./driving/dubins";
import { Crew } from "./crew";
import { Herd, inRect, openPasture } from "./cattle/herd";
import { FIELDS, LANDINGS, LINE_UP, REACH, depthIn, depthInRoad, fieldAt, wooded } from "./land/land";
import type { Pt } from "./land/land";
import { CUT, DISCED, Marks, STRIDE } from "./land/marks";
import { Roads } from "./driving/route";
import { CLUTTER, SCENERY, TRUNKS, buildingSolids, clutter, fenced, hits, overlapOf, shapeOf, solid, straightBehind } from "./driving/solid";
import type { Solid } from "./driving/solid";
import { CATTLE } from "./cattle/stock";
import { BEFORE, PLANTED, PLOWED, SoilGrid } from "./land/soil";
import { Tool, Tractor, ahead, isFieldwork } from "./machines/tractor";
import type { Order, Unit } from "./machines/tractor";
import { Weather } from "./crops/weather";
import type { Kind } from "./crops/weather";

export type Tone = "good" | "info" | "warn";
/** A job that got done. `note` is how big it was. */
export interface Finished { op: Op | null; field: string | null; label: string; note: string; year: number; day: number }

type FarmEvent =
  | { type: "notice"; text: string; tone: Tone }
  | { type: "hitched"; tractor: Tractor }
  | { type: "built"; building: Building }
  | { type: "delivered"; unit: Unit }
  | { type: "finished"; job: Finished; by: Tractor; text: string }
  | { type: "newYear" };

/** The turning circle a tractor that bends in the middle takes on the road, where there is room: wider than it could, so it can stay on its line. */
const ROOMY = 9;
const far = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.z - b.z);
/** What you get back for a building you take down. */
export const REFUND = 0.5;
/** The ground something stands on when it's parked: a tool on its own, or a machine without one. */
export function footprint(m: Unit): Box {
  if (m instanceof Tractor) { const w = m.spec.half; return [-m.spec.tail, -w, m.spec.nose, w]; }
  const { tail, half, tongue } = m.rig;
  return tongue ? [m.reach - tail + 0.1, -half, tongue + 0.15, half] : [-tail, -half, 0.3, half];
}

/** What a machine and anything on it fills right now, to the inch. A wagon's tongue is only a bar. */
export function outline(m: Unit, at: Pose = m.pose): Solid[] {
  const box = (p: Pose, b: Box): Solid => solid(p.x, p.z, p.h, b, m.name);
  if (m instanceof Tractor) return [box(at, footprint(m)), ...(m.reach ? [box(at, [m.spec.nose - 1.6, -3.3, m.spec.nose, 3.3])] : []), ...(m.tool && !m.combine ? outline(m.tool, m.tool.trails ? m.tool.pose : m.toolPose) : [])];
  const { tail, half, tongue } = m.rig;
  return tongue ? [box(at, [m.reach - tail + 0.1, -half, m.rig.box[3], half]), box(at, [m.rig.box[3], -0.2, tongue, 0.2])] : [box(at, [-tail, -half, -1.2, half])];
}

/** Goes up when saved farms from before can no longer be opened. */
const VERSION = 1;
export type SavedFarm = ReturnType<Farm["pack"]>;

export class Farm {
  year = 1;
  /** Day of the year, 1 to 365. */
  day = dayOf(4, 18);
  minutes = DAY_START_MIN;
  money = 16000;
  /** Bushels sold so far. */
  sold = 0;
  /** Working time since days were last skipped, in thousands of minutes. Marks on the ground record it. */
  clock = 0;
  /** Days going by in a blur, on the way to a date. */
  passing: { from: number; days: number; done: number; seconds: number } | null = null;

  readonly weather = new Weather();
  /** The weather right now. */
  sky = this.weather.at(this.year, this.hour);

  readonly soils = FIELDS.map((f) => new SoilGrid(f));
  readonly marks = new Marks();
  readonly roads = new Roads();
  readonly tractors: Tractor[] = [
    new Tractor(this, 1, "Bluebell", "Marlow 130, 2009", { x: -52, z: -27, h: 0.25 }, "#2f6f9f", 15, 4812, 0.72, { oil: 0.24, filter: 0.38, tires: 0.55 }),
    new Tractor(this, 2, "Rooster", "Marlow 130, 2012", { x: -46, z: -21, h: 0.1 }, "#a8321f", 31, 3377, 0.45, { oil: 0.6, filter: 0.7, tires: 0.8 }),
    new Tractor(this, 3, "Goldie", "Harlan 4-row, 2008", { x: -9, z: 12, h: Math.PI }, "#e2ae00", 38, 2240, 0.3, { oil: 0.7, filter: 0.6, tires: 0.7 }, "combine"),
  ];
  readonly tools: Tool[] = [
    new Tool(1, "plow", "Old plow", { x: -57, z: -12, h: 0 }, 0.62), new Tool(2, "plow", "Spare plow", { x: -57, z: -5, h: 0 }, 0.8),
    new Tool(3, "planter", "Planter", { x: -9, z: -21, h: Math.PI }), new Tool(4, "wagon", "Red wagon", { x: -3, z: -2, h: Math.PI }), new Tool(5, "wagon", "Grey wagon", { x: -3, z: 4.5, h: Math.PI }),
    // Their numbers leave room for whatever was bought on farms from before they came.
    new Tool(90, "drill", "Old drill", { x: -55.5, z: 0, h: 0 }), new Tool(91, "sprayer", "Old sprayer", { x: -55.5, z: 6, h: 0 }), new Tool(93, "spreader", "Old spreader", { x: -55.5, z: 12, h: 0 }),
    new Tool(92, "stock", "Stock trailer", { x: -67.5, z: 3, h: -Math.PI / 2 }),
  ];
  buildings: Building[] = [
    { id: 1, kind: "shop", x: -38, z: -44, h: Math.PI / 2, fixed: true },
    { id: 2, kind: "fuel", x: -27, z: -20.1, h: Math.PI / 2 },
    { id: 3, kind: "wash", x: -43.5, z: 2.4, h: Math.PI / 2 },
    { id: 4, kind: "bins", x: -18.4, z: -44, h: Math.PI / 2, fixed: true, grain: 0 },
    { id: 5, kind: "elevator", x: 440, z: -90, h: Math.PI / 2, fixed: true },
    { id: 6, kind: "barn", x: -62.5, z: -42.5, h: Math.PI / 2, fixed: true },
    { id: 7, kind: "salebarn", x: -300, z: -29.5, h: -Math.PI / 2, fixed: true },
  ];
  /** The cattle in their pasture, unless there's no open ground for one. */
  herd: Herd | null = null;
  /** Goes up when a building is put up, moved or taken down. */
  built = 0;
  /** You, and whoever works for you. */
  readonly crew = new Crew(this);
  /** The tractor you're driving yourself, if any. */
  driver: Tractor | null = null;
  private lastId = 100;
  private listeners: ((e: FarmEvent) => void)[] = [];

  constructor() {
    const [bluebell, rooster, goldie] = this.tractors as [Tractor, Tractor, Tractor];
    bluebell.log.push(
      { year: -9, day: 1, hours: 2950, text: "Grandpa rebuilt the engine over the winter." },
      { year: -3, day: 1, hours: 4390, text: "Front axle welded after the culvert incident." },
      { year: 0, day: 90, hours: 4812, text: "Handed down to you, with the farm." },
    );
    rooster.log.push({ year: -5, day: 1, hours: 2610, text: "Bought at the Hanson sale. Runs better than it looks." }, { year: 0, day: 90, hours: 3377, text: "Handed down to you, with the farm." });
    goldie.log.push({ year: -2, day: 230, hours: 1980, text: "New chains and snouts on the corn head." }, { year: 0, day: 90, hours: 2240, text: "Handed down to you, with the farm." });
    this.turnOut();
  }

  /** Find the cattle somewhere to be, and let everyone know what to drive around. */
  private turnOut(saved?: ReturnType<Herd["pack"]>): void {
    const land = openPasture(this, saved?.land);
    this.herd = land && (saved ? Herd.unpack(saved, land, this) : new Herd(land, this));
    this.lay();
  }
  /** Which piles of clutter are still there: not where you've built, or given a machine a home. */
  get cluttered(): boolean[] { return CLUTTER.map((c) => !this.buildings.some((b) => !b.fixed && overlap(c, c.box, b, KINDS[b.kind].area)) && !this.units.some((m) => !this.shedAt(m.home) && overlap(c, c.box, m.home, footprint(m)))); }
  /** Everything that stays put, to the inch. Sheds count as their walls. */
  standing: Solid[] = [];
  /** Call when anything that stays put goes up, moves or is cleared away. */
  private lay(): void {
    const rest = [...SCENERY, ...this.cluttered.flatMap((here, i) => here ? [clutter(i)] : []), ...(this.herd ? [fenced(this.herd.land, "pasture"), fenced(this.herd.stack, "hay")] : [])];
    this.standing = [...rest, ...buildingSolids(this.buildings, false)];
    // Nobody plans a way through a shed.
    this.roads.room.set([...rest, ...buildingSolids(this.buildings, true)]);
  }


  on(fn: (e: FarmEvent) => void): void { this.listeners.push(fn); }
  emit(e: FarmEvent): void { for (const fn of this.listeners) fn(e); }
  /** Jobs done today and yesterday, oldest first, for the job board. */
  finished: Finished[] = [];
  /** Check a job off. `text` is the news in full. */
  finish(by: Tractor, label: string, note: string, text: string, op: Op | null = null, field: string | null = null): void {
    const { year, day } = this, job: Finished = { op, field, label, note, year, day };
    this.finished = [...this.finished.filter((q) => this.ago(q) < 2), job];
    this.emit({ type: "finished", job, by, text });
  }
  /** How many days back a job was done. */
  ago(q: Finished): number { return (this.year - q.year) * YEAR + this.day - q.day; }
  notice(text: string, tone: Tone = "info"): void { this.emit({ type: "notice", text, tone }); }

  /** The day, with how much of it has gone by while days are being skipped. */
  get moment(): number { return this.day + (this.passing ? this.passing.done % 1 : 0); }
  /** Hours since New Year. */
  get hour(): number { return (this.day - 1) * 24 + this.minutes / 60; }
  soil(id: string): SoilGrid { return this.soils.find((s) => s.field.id === id)!; }

  // ---- Saving -----------------------------------------------------------------

  /** The whole farm as plain data. Change what's in here and `VERSION` must go up. */
  pack() {
    const { year, day, minutes, sold, clock, lastId, buildings, marks } = this;
    return structuredClone({
      version: VERSION, weather: { off: this.weather.off, called: this.weather.called }, year, day, minutes, sold, clock, lastId, buildings,
      money: this.money + this.tractors.reduce((n, t) => n + t.owed, 0),
      soils: this.soils.map((s) => ({ id: s.field.id, ...s.pack() })),
      tools: this.tools.filter((p) => !p.by).map((p) => p.pack()), tractors: this.tractors.map((t) => t.pack()),
      marks: marks.data.slice(0, marks.count * STRIDE), first: marks.first, herd: this.herd?.pack(), crew: this.crew.pack(), finished: this.finished,
    });
  }

  /** Carry on a saved farm. Only for a new one that nothing has looked at yet. */
  unpack(saved: SavedFarm): void {
    if (saved.version !== VERSION) throw new Error(`Saved by another version of the game (${saved.version})`);
    const s = structuredClone(saved), { year, day, minutes, sold, clock, lastId, buildings, money } = s;
    Object.assign(this, { year, day, minutes, sold, clock, lastId, money });
    // Farms saved before there was weather don't mention it.
    const w = s.weather as typeof s.weather | undefined;
    if (w) this.weather.restore(w.off, w.called);
    this.look();
    // Whatever has come with the farm since it was saved is there now, too.
    this.buildings = [...buildings, ...this.buildings.filter((b) => b.fixed && !buildings.some((q) => q.id === b.id))];
    this.lay();
    this.built++;
    this.marks.load(s.marks, s.first);
    for (const q of s.soils) {
      const soil = this.soils.find((x) => x.field.id === q.id);
      soil?.unpack(q);
      if (!soil || soil.share(0) < 1) continue;
      // Bare all over, but is that what the tracks say? Fields were once lost when they were redrawn.
      const sowed = s.tractors.flatMap((t) => t.log).filter((e) => e.year === year && e.text.startsWith("Planted") && e.text.includes(soil.field.name.toLowerCase())).map((e) => e.day);
      soil.retrace(this.marks, sowed.length ? Math.max(...sowed) : Math.min(day, dayOf(5, 1)));
    }
    this.crew.unpack(s.crew as typeof s.crew | undefined);
    // Farms from before there was a job board have nothing checked off.
    this.finished = (s.finished as Finished[] | undefined) ?? [];
    // Machines bought since the farm began.
    for (const q of s.tractors) if (!this.tractors.some((x) => x.id === q.id)) this.tractors.push(this.newTractor(q.id, q.make as Exclude<Make, "row">, q.name, q.pose));
    for (const q of [...s.tools, ...s.tractors.flatMap((t) => t.tool ?? [])]) if (q.id && !this.tools.some((x) => x.id === q.id)) this.tools.push(new Tool(q.id, (q.kind as ToolKind | undefined) ?? "plow", q.name, q.pose, q.shares, q.bottoms));
    for (const q of s.tools) this.tools.find((x) => x.id === q.id)?.unpack(q);
    for (const q of s.tractors) this.tractors.find((x) => x.id === q.id)?.unpack(q);
    // Things that came with the farm since then may find someone on their spot.
    for (const p of this.tools) if (!s.tools.some((q) => q.id === p.id) && !p.by) { const at = this.clearSpot(p, p.home); if (at) { p.pose = { ...at }; p.home = { ...at }; } }
    // Everyone gets their list before anyone starts, since some jobs need two machines.
    for (const q of s.tractors) {
      const t = this.tractors.find((x) => x.id === q.id), [now, ...later] = q.orders;
      if (!t || !now) continue;
      // Done, and just pulling off the field.
      if (isFieldwork(now) && now.kind !== "harvest" && !this.soil(now.field).left(now.kind)) { t.queue.push(...later); continue; }
      // The field was already cut, and only the last load was left to put away.
      if ((now.kind === "harvest" || now.kind === "haul") && !this.soil(now.field).share(PLANTED)) { if ((t.tool?.grain ?? 0) > 0.5) t.queue.push({ kind: "use", building: this.store(t).id }); } else t.queue.push(now);
      t.queue.push(...later);
    }
    this.turnOut(s.herd);
    for (const t of this.tractors) t.resume();
  }

  // ---- Buying machines ----------------------------------------------------------

  private newTractor(id: number, make: Make, name: string, at: Pose): Tractor {
    const { model, spec, paint } = MAKES[make];
    return new Tractor(this, id, name, model, at, paint, spec.tankGal, 6, 0, { oil: 1, filter: 1, tires: 1 }, make === "harvester" ? "combine" : "tractor", make);
  }
  /** How many of something you have already. */
  owned(w: Ware): number { const tool = WARES[w].tool; return tool ? this.tools.filter((p) => p.rig === RIGS[tool]).length : this.tractors.filter((t) => t.make === w).length; }
  /** Why you can't buy one, or null if you can. */
  whyNotBuy(w: Ware): string | null { const { most } = WARES[w]; return this.owned(w) >= most ? `You have ${most === 1 ? "one" : most} already` : this.money < WARES[w].price ? "Not enough money" : null; }

  /** Buy a machine new. It's dropped off on clear ground in the yard, which is its home until you give it another. */
  buy(w: Ware): Unit | null {
    const no = this.whyNotBuy(w), { price, called, tool } = WARES[w], from = { x: -30, z: 8, h: 0 };
    if (no) { this.notice(`${no}.`, "warn"); return null; }
    const taken = (n: string): boolean => this.units.some((m) => m.name === n), name = called.find((n) => !taken(n)) ?? called[0]!;
    const unit: Unit = tool ? new Tool(Math.max(...this.tools.map((p) => p.id)) + 1, RIGS[tool].kind, name, from, 1, RIGS[tool].does) : this.newTractor(Math.max(...this.tractors.map((t) => t.id)) + 1, w as Make, name, from);
    const at = this.clearSpot(unit, from);
    if (!at) { this.notice("There's no clear ground in the yard to drop it off.", "warn"); return null; }
    unit.pose = { ...at }; unit.home = { ...at }; unit.fade = 0; unit.dirt.clear();
    this.money -= price;
    if (unit instanceof Tractor) { this.tractors.push(unit); unit.write("Delivered new from the dealer."); } else this.tools.push(unit);
    this.lay();
    this.emit({ type: "delivered", unit });
    return unit;
  }
  /** The nearest open ground to a spot, with nothing living or standing on it. */
  private clearSpot(m: Unit, from: Pose): Pose | null {
    // Whoever hitches up needs room to back in, so leave some in front.
    const roomy = (q: Unit): Box => { const [f0, s0, f1, s1] = footprint(q); return [f0 - 1, s0 - 1, f1 + (q instanceof Tool ? 14 : 3), s1 + 1]; };
    const box = roomy(m), here = this.units.filter((q) => q !== m && !(q instanceof Tool && q.by));
    for (let r = 0; r <= 60; r += 3) for (let i = 0; i < (r ? 16 : 1); i++) for (const turn of [0, 1, 2, 3]) {
      const at = { x: from.x + Math.cos((i / 8) * Math.PI) * r, z: from.z + Math.sin((i / 8) * Math.PI) * r, h: from.h + (turn * Math.PI) / 2 };
      if (!this.shedAt(at) && !this.whyNotHome(m, at) && !here.some((q) => overlap(at, box, q.pose, roomy(q)) || overlap(at, box, q.home, roomy(q)))) return at;
    }
    return null;
  }

  // ---- Machines ---------------------------------------------------------------

  /** Everything parked or standing that isn't `t` or on it, and `also` if someone's in the way. */
  others(t: Tractor, also: Tractor | null = null): Solid[] {
    const parked = this.tractors.filter((o) => o !== t && (o === also || (!o.driving && (!o.busy || (!o.path && (o.at !== null || o.rained || o.resting || o.parked || o.calling || (o.combine && o.waiting !== null) || (o.order?.kind === "haul" && o.waiting !== null)))))));
    // Someone about to pull up to a station, or onto a landing to wait, is as good as there.
    const there = (o: Tractor, at: Pose): Solid[] => { const { nose, tail, half } = o.spec; return [solid(at.x, at.z, at.h, [-(o.tool?.trails ? o.tool.tail : tail), -half, nose, half], o.name)]; };
    const soon = this.tractors.flatMap((o) => {
      if (o === t || o === also) return [];
      const end = o.path?.[o.path.length - 1];
      if (end && t.combine && o.order?.kind === "haul" && !o.bound && t.server !== o) return there(o, end);
      return o.bound ? there(o, spotOf(o.bound, o.spout)) : [];
    });
    return [...soon, ...parked.flatMap((o) => outline(o)), ...this.tools.filter((p) => !p.by && p !== t.fetching).flatMap((p) => outline(p))];
  }

  /** Would `at` have it in something it isn't in already? */
  bumps(t: Tractor, at: Pose): boolean {
    const into = (p: Pose): boolean => {
      const me = [solid(p.x, p.z, p.h, footprint(t), t.name), ...(t.tool && !t.combine ? outline(t.tool, t.tool.trails ? t.trailed(p) : p) : [])];
      const near = [...this.standing, ...TRUNKS(), ...this.units.flatMap((m) => m === t || (m instanceof Tool && m.by) ? [] : outline(m))];
      return near.some((o) => me.some((s) => hits(s, o)));
    };
    return into(at) && !into(t.pose);
  }

  route(t: Tractor, to: Pt & { h?: number }, also: Tractor | null = null, from: Pose | null = null): PathPoint[] {
    const way = this.routing(t, to, also, from);
    for (;;) { const r = way.next(); if (r.done) return r.value; }
  }
  /** `route`, a bit at a time. */
  routing(t: Tractor, to: Pt & { h?: number }, also: Tractor | null = null, from: Pose | null = null): Generator<void, PathPoint[], void> {
    // Go round a crop, unless it's being sprayed or fed, and round fresh plowing too, unless there's more work to do on it.
    const kept = this.soils.flatMap((s) => { const mine = t.order !== null && "field" in t.order && t.order.field === s.field.id; return s.share(PLANTED) > 0 && !(mine && goesOver(t.order!.kind) && t.field === s) ? [{ s, state: PLANTED }] : s.share(PLOWED) > 0.98 && !(mine && t.field === s) && !(mine && t.order!.kind === "plant") ? [{ s, state: PLOWED }] : []; });
    this.roads.planted = kept.length ? (x, z) => kept.some(({ s, state }) => s.at(x, z) === state) : null;
    this.roads.working = ({ id }) => this.combineOn(id, true) !== null || (t.order?.kind === "haul" && t.order.field === id);
    const { shape } = t;
    return this.roads.planning(from ?? t.pose, to, this.others(t, also), t.half ? ROOMY : t.radius, from && shape.tow ? { ...shape, tow: { ...shape.tow, now: null } } : shape);
  }
  /** The nearest spot to a point where a machine could stop, clear of any that are parked. */
  openSpot(t: Tractor, x: number, z: number): Pt | null { return this.roads.room.among(this.others(t), () => this.roads.standable(x, z, t.shape)); }

  /** The machine right in front of this one, or right behind if it's backing up. */
  inTheWay(t: Tractor, reverse: boolean): Tractor | null {
    const { x, z, h } = t.pose;
    // A combine swings wide when it turns or backs up, and can't stop short for someone crossing its row. Keep well back, unless already in front of it.
    const c = t.combine || reverse ? undefined : this.tractors.find((o) => {
      if (!o.combine || !o.field || !o.path || (o.server === t && (t.ready || o.calling))) return false;
      const q = ahead(o.pose, 8), next = ahead(o.pose, 16), crossing = Math.abs(Math.sin(o.pose.h - h)) > 0.5, me = ahead(t.pose, 5), dx = x - o.pose.x, dz = z - o.pose.z, on = dx * Math.cos(o.pose.h) + dz * Math.sin(o.pose.h), side = Math.abs(dz * Math.cos(o.pose.h) - dx * Math.sin(o.pose.h));
      if (on > 2 && on < 16 && side < 3.2) return false;
      const by = (p: Pt, near_: number): boolean => far(p, me) < near_ && far(p, me) < far(p, t.pose);
      // Stop short of where it will turn. Already in there, keep going and get out.
      const turn = ahead(o.path[o.path.length - 1]!, 6), turning = o.pass && far(turn, o.pose) < 51 && far(turn, t.pose) > 14;
      const w = o.reach;
      return by(q, 7 + w) || (crossing && (by(next, 17 + w) || (turning && by(turn, 14 + w)))) || (!o.cutting && by(o.pose, 15 + w));
    });
    if (c) return c;
    // Above a crawl, look up to a second further ahead for anyone crossing. Creeping about, that only makes them shy.
    const near = t.around, sooner = (m: Tractor): number => Math.max(0, Math.min(1, (Math.abs(m.speed) - 2) / 4));
    let mine: Solid[] | null = null, tight: Solid[] | null = null, wide: Solid[] | null = null, me: Solid[] | null = null;
    return this.tractors.find((o) => {
      const dx = o.pose.x - x, dz = o.pose.z - z;
      if (o === t || dx * dx + dz * dz > (near + o.around) ** 2) return false;
      // The way was planned to clear anything parked, however closely.
      const close = (o.busy && !o.unmanned && !o.resting) || o.driving ? (mine ??= t.coming(reverse)) : (tight ??= t.coming(reverse, 0));
      me ??= outline(t);
      const it = outline(o), deepest = (a: Solid[], b: Solid[]): number => a.reduce((m, s) => b.reduce((n, q) => Math.max(n, overlapOf(s, q)), m), 0), meets = (a: Solid[], b: Solid[]): boolean => a.some((s) => b.some((q) => hits(s, q)));
      if (meets(close, it)) {
        // Already close, or even touching, it only matters if this would bring them any closer together.
        if (deepest(me, it)) {
          const next = tight ??= t.coming(reverse, 0), here = 1 + Number(!!t.reach) + Number(!reverse && !!t.shape.tow);
          return deepest(next.slice(here), it) > deepest(next.slice(0, here), it) + 0.03;
        }
        return !meets(close.slice(0, t.reach ? 2 : 1), it) || meets(tight ??= t.coming(reverse, 0), it);
      }
      // About to cross: the one at work goes first, or else the first tractor.
      return o.path !== null && Math.abs(o.speed) > (o.yielding ? 0.3 : 0.05) && (Number(o.pass !== null) - Number(t.pass !== null) || t.id - o.id) > 0 && meets(wide ??= t.coming(reverse, 1, sooner(t)), o.coming(o.speed < 0, 1, sooner(o)));
    }) ?? null;
  }

  /** How far to pull over to the right for anyone coming the other way. */
  pullOver(t: Tractor): number {
    const me = t.lane ?? t.pose, cos = Math.cos(me.h), sin = Math.sin(me.h);
    let over = 0;
    for (const o of this.tractors) {
      if (o === t || !o.busy || Math.abs(o.speed) < 0.5) continue;
      const it = o.lane ?? o.pose, dx = it.x - me.x, dz = it.z - me.z, on = dx * cos + dz * sin, side = dz * cos - dx * sin;
      // Each gives half the space they need, or all of it for one working a row.
      const wide = t.shape.half + o.shape.half + 0.9;
      if (Math.cos(it.h - me.h) < -0.5 && on > -10 && on < 55 && Math.abs(side) < wide) over = Math.max(over, (wide + side) * (o.pass ? 1 : 0.5));
    }
    return over;
  }

  /** The best tool of a kind nobody has, or the one asked for, by number, if nobody has that. */
  freeTool(t: Tractor, kind: ToolKind, want?: number): Tool | null {
    return this.tools.filter((p) => p.kind === kind && (want === undefined || p.id === want) && !p.by && t.pulls(p) && !this.tractors.some((o) => o !== t && o.fetching === p)).sort((a, b) => b.bottoms - a.bottoms || far(a.pose, t.pose) - far(b.pose, t.pose))[0] ?? null;
  }

  /** A pickup with nothing to do that could take a machine some fuel. */
  fuelTruck(t: Tractor): Tractor | null { return this.tractors.find((q) => q.truck && (this.crew.spare || t.stalled) && q !== t && !q.busy && !q.driving && !q.stalled && (q.bed > 20 || (this.money > 50 && this.nearest(q, "fuel") !== null))) ?? null; }

  /** Tractors carting grain off a field right now. */
  haulers(field: string): Tractor[] { return this.tractors.filter((t) => t.order?.kind === "haul" && t.order.field === field && !t.stalled && t.manned); }
  /** The combine on a field, or with `soon`, one that has it on its list. */
  combineOn(field: string, soon = false): Tractor | null { return this.combinesOn(field, soon)[0] ?? null; }
  combinesOn(field: string, soon = false): Tractor[] {
    const is = (o: Order | null): boolean => o?.kind === "harvest" && o.field === field;
    return this.tractors.filter((t) => is(t.order) || (soon && t.queue.some(is))).sort((a, b) => Number(is(b.order)) - Number(is(a.order)));
  }
  /** Space left in a bin. None for a crop that would mix with what's in there. */
  roomIn(b: Building, crop?: Crop): number { return crop && b.kind !== "elevator" && (b.grain ?? 0) > 0.5 && (b.crop ?? "corn") !== crop ? 0 : (KINDS[b.kind].room ?? 0) - (b.grain ?? 0); }
  /** The nearest bin with space for what it's carrying, or the elevator if there is none. */
  store(t: Tractor, crop: Crop = t.tool?.crop ?? "corn"): Building {
    const open = this.buildings.filter((b) => KINDS[b.kind].service === "grain" && this.roomIn(b, crop) > 1), bins = open.filter((b) => b.kind !== "elevator");
    return (bins.length ? bins : open).sort((a, b) => far(a, t.pose) - far(b, t.pose))[0]!;
  }
  /** All the grain in store, or just one crop. */
  get stored(): number { return this.buildings.reduce((n, b) => n + (b.grain ?? 0), 0); }
  storedOf(crop: Crop): number { return this.buildings.reduce((n, b) => n + ((b.crop ?? "corn") === crop ? b.grain ?? 0 : 0), 0); }

  /** On the landing by a field's entrance or, if that's taken, off its nearest corner. Clear of where machines turn and of anyone else standing or headed there. */
  waitingSpot(t: Tractor, soil: SoilGrid): (Pt & { h?: number }) | null {
    const { corners, center } = soil.field, taken = this.tractors.filter((o) => o !== t).flatMap((o) => [o.pose, ...(o.tool?.trails ? [o.tool.pose] : []), ...(o.path ? [o.path[o.path.length - 1]!] : [])]);
    const { shape } = t, others = this.others(t);
    // There has to be space for the whole outfit.
    const fits = (p: Pt, h: number): boolean => { const at = ahead({ ...p, h }, 6); return this.roads.slack(shape, at, shape.tow && straightBehind(shape.tow, at)) > 0.2; };
    const landings = LANDINGS[soil.field.id]!, free = this.roads.room.among(others, () => landings.filter((p) => !taken.some((q) => far(q, p) < 11) && (fits(p, 0) || fits(p, Math.PI))));
    // Leave it to the wagons if any are using it: there's no room to get past.
    if (free[0] && (t.tool?.kind === "wagon" || free.length === landings.length)) {
      // Face whichever way is quicker to pull into.
      const ways = [0, Math.PI].map((h) => ahead({ ...free[0]!, h }, 6)), long = (p: Pose): number => { const r = this.route(t, ahead(p, -LINE_UP)); return r[r.length - 1]!.s; };
      return long(ways[0]!) <= long(ways[1]!) ? ways[0]! : ways[1]!;
    }
    for (const p of [...corners].sort((a, b) => far(a, t.pose) - far(b, t.pose))) for (const out of t.tool?.kind === "wagon" ? [28, 36, 44] : [20, 30, 40]) {
      const d = far(p, center), ok = this.roads.standable(p.x + ((p.x - center.x) / d) * out, p.z + ((p.z - center.z) / d) * out);
      if (ok && !fieldAt(ok.x, ok.z) && depthIn(soil.field, ok) < (t.tool?.kind === "wagon" ? -19 : -13) && depthInRoad(ok) < -2 && !taken.some((q) => far(q, ok) < 11)) return ok;
    }
    return null;
  }

  /** The nearest building offering a service, a free one if possible. */
  nearest(t: Tractor, s: Service): Building | null {
    const cost = (b: Building): number => far(b, t.pose) + (this.tractors.some((o) => o !== t && (o.at === b || o.bound === b)) ? 150 : 0);
    return this.buildings.filter((b) => KINDS[b.kind].service === s).sort((a, b) => cost(a) - cost(b))[0] ?? null;
  }

  // ---- Homes ------------------------------------------------------------------

  /** Everything with a spot of its own. */
  get units(): Unit[] { return [...this.tractors, ...this.tools]; }
  /** Whose bay it is, if it's been given to anyone. */
  bayOwner(b: Building, bay: number): Unit | null { return this.units.find((m) => this.shedAt(m.home) === b && bayAt(b, m.home) === bay) ?? null; }
  /** Where a machine's home is, in a few words. */
  homeName(m: Unit): string {
    const { x, z } = m.home, b = this.shedAt(m.home);
    return b ? `${KINDS[b.kind].name}${KINDS[b.kind].bays > 1 ? `, bay ${bayAt(b, m.home) + 1}` : ""}` : x > YARD.x0 && x < YARD.x1 && z > YARD.z0 && z < YARD.z1 ? "A spot in the yard" : "A spot out on the land";
  }
  atHome(m: Unit): boolean { return !(m instanceof Tool && m.by) && far(m.pose, m.home) < 1.5; }

  /** Is anything else standing on a spot? */
  private taken(p: Pt, m: Unit, by: Tractor): boolean {
    return this.tools.some((q) => q !== m && !q.by && far(q.pose, p) < 3) || this.tractors.some((t) => t !== m && t !== by && (!t.busy || t.unmanned || t.resting) && (far(t.pose, p) < 5 || (t.tool?.trails && far(t.tool.pose, p) < 4)));
  }
  /** Where to put a machine away: its home, or the nearest clear ground if something's in the way. Null if there's none. */
  spotFor(m: Unit, by: Tractor): Pose | null {
    if (!this.taken(m.home, m, by)) return m.home;
    const shed = this.shedAt(m.home), from = shed ? { ...outOf(shed, KINDS[shed.kind].d / 2 + 12, 0), h: shed.h } : m.home;
    this.notice(`Something's on the spot where ${m instanceof Tool ? `the ${m.name.toLowerCase()}` : m.name} lives.`, "warn");
    for (let r = shed ? 0 : 6; r <= 40; r += 4) for (let i = 0; i < 12; i++) {
      const at = { x: from.x + Math.cos((i / 6) * Math.PI) * r, z: from.z + Math.sin((i / 6) * Math.PI) * r, h: from.h };
      if (!this.taken(at, m, by) && !this.shedAt(at) && !this.whyNotHome(m, at)) return at;
    }
    return null;
  }

  /** Why a machine can't live here, or null if it can. */
  whyNotHome(m: Unit, at: Pose): string | null {
    const shed = this.shedAt(at);
    if (shed && !m.fits) return `${m instanceof Tool ? `The ${m.name.toLowerCase()}` : m.name} won't fit under a roof`;
    if (shed) { const owner = this.bayOwner(shed, bayAt(shed, at)); return owner && owner !== m ? `That's ${owner.name}'s bay` : null; }
    const box = footprint(m), [f0, s0, f1, s1] = box;
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 4; j++) {
      const { x, z } = outOf(at, f0 + ((f1 - f0) * i) / 6, s0 + ((s1 - s0) * j) / 4);
      if (x < REACH.x0 + 4 || x > REACH.x1 - 4 || z < REACH.z0 + 4 || z > REACH.z1 - 4) return "Off your land";
      if (fieldAt(x, z)) return "That's crop ground";
      if (depthInRoad({ x, z }) > -0.5) return "That's in the road";
      if (wooded(x, z)) return "Trees in the way";
      if (this.herd && inRect(this.herd.land, x, z, 1)) return "That's the cows' pasture";
      if (this.herd && inRect(this.herd.stack, x, z, 1)) return "That's where the hay goes";
      if ([...OBSTACLES, ...PROPS].some((o) => x > o.x0 - 0.3 && x < o.x1 + 0.3 && z > o.z0 - 0.3 && z < o.z1 + 0.3)) return "Something's already there";
    }
    if (YARD_TREES.some(([x, z]) => depthInBox(at, box, x, z) > -1)) return "Trees in the way";
    const here = solid(at.x, at.z, at.h, box, "");
    if (SCENERY.some((o) => hits(here, o))) return "Something's already there";
    // Clear of the ground in front of buildings, too, where others pull up.
    const b = this.buildings.find((q) => overlap(at, box, q, KINDS[q.kind].area));
    if (b) return `Too close to the ${KINDS[b.kind].name.toLowerCase()}`;
    // Nor where they line up for a pump, a bin or the shop.
    const lane = this.buildings.find((q) => KINDS[q.kind].service && overlap(at, box, spotOf(q), [-11, -4.2, 6.5, 4.2]));
    if (lane) return `In the way of the ${KINDS[lane.kind].name.toLowerCase()}`;
    const o = this.units.find((q) => q !== m && !this.shedAt(q.home) && overlap(at, box, q.home, footprint(q)));
    if (o) return `That's ${o.name}'s spot`;
    // Whatever hitches up to it needs to get in there and out again.
    const puller = shapeOf(m instanceof Tractor ? m.spec : MAKES[m.big ? "quad" : m.rig.truck ? "pickup" : "row"].spec, null), start = m instanceof Tool ? ahead(at, m.trails ? m.reach : 0) : at;
    return this.roads.fits(puller, straight(start, 5), 0) ? null : "No room to pull out in front";
  }

  /** The bay a pointer is over, as a home, or null outdoors. */
  bayFor(m: Unit, p: Pt): Pose | null { const b = this.shedAt(p); return b && bayPose(b, bayAt(b, p), m.deep); }

  /** Give a machine a spot of its own. It goes there when it's sent home or put away. */
  setHome(m: Unit, at: Pose): boolean {
    const no = this.whyNotHome(m, at);
    if (no) { this.notice(`${no}.`, "warn"); return false; }
    m.home = { x: at.x, z: at.z, h: at.h };
    this.lay();
    return true;
  }

  /** What stands in a bay. */
  inBay(b: Building, bay: number): { tractor: Tractor | null; tool: Tool | null } {
    const here = (p: Pose): boolean => { const { f, s } = into(b, p.x, p.z); return Math.abs(f) < KINDS[b.kind].d / 2 && Math.abs(s - (bay - (KINDS[b.kind].bays - 1) / 2) * BAY.w) < BAY.w / 2; };
    const tractor = this.tractors.find((t) => here(t.pose)) ?? null;
    return { tractor, tool: tractor?.towing ?? this.tools.find((p) => !p.by && here(p.pose)) ?? null };
  }
  bayFree(b: Building, bay: number, t: Tractor): boolean {
    const { tractor, tool } = this.inBay(b, bay), owner = this.bayOwner(b, bay);
    return (!owner || owner === t) && (!tractor || tractor === t) && (!tool || tool.by === t) && !this.tractors.some((o) => o !== t && o.berth?.building === b.id && o.berth.bay === bay);
  }
  freeBay(b: Building, t: Tractor): number | null {
    if (!t.fits) return null;
    const free = Array.from({ length: KINDS[b.kind].bays }, (_, i) => i).filter((i) => this.bayFree(b, i, t));
    return free.sort((i, j) => far(bayPose(b, i, t.deep), t.pose) - far(bayPose(b, j, t.deep), t.pose))[0] ?? null;
  }

  /** The shed over a spot, if there is one. */
  shedAt(p: Pt): Building | null { return this.buildings.find((b) => KINDS[b.kind].bays > 0 && depthInBox(b, KINDS[b.kind].solid[0]!, p.x, p.z) > 0) ?? null; }

  /** Where an order will take a tractor, for drawing it. */
  whereTo(o: Order, t: Tractor): Pt | null {
    if (o.kind === "move") return o;
    if ("field" in o) return this.soil(o.field).field.center;
    if (o.kind === "hitch") return this.tools.find((p) => p.id === o.tool)?.hitch ?? null;
    if (o.kind === "fix" || o.kind === "paint" || o.kind === "swap") { const s = this.buildings.find((b) => b.kind === "shop"); return s ? outOf(s, 10.6, 1.5) : null; }
    if (o.kind === "home") return t.home;
    if (o.kind === "cattle") return this.gateFor(o.sell && t.tool?.stock.length ? true : !o.sell && !t.tool?.stock.length);
    if (o.kind === "refill") return this.tractors.find((q) => q.id === o.who)?.pose ?? null;
    if (o.kind === "stow") return t.towing?.home ?? null;
    if (o.kind === "drop") return null;
    const b = this.buildings.find((q) => q.id === (o.kind === "sell" ? o.from : o.building)), k = b && KINDS[b.kind];
    return b && k ? outOf(b, k.spot?.f ?? k.d / 2 + 5, k.spot?.s ?? 0) : null;
  }

  /** Where a trailer loads and unloads: at the sale barn, or the pasture. */
  gateFor(sale: boolean): Pose | null { const b = this.buildings.find((q) => q.kind === "salebarn"), { tail } = RIGS.stock; return sale ? b ? saleStop(b, tail).spot : null : this.herd?.stop(tail).spot ?? null; }

  // ---- Cattle -------------------------------------------------------------------

  /** Why more hay can't be brought, or null. */
  whyNotHay(): string | null { const h = this.herd; return !h ? "There's no pasture" : h.hay > CATTLE.room - CATTLE.load ? "The stack's full" : this.money < CATTLE.loadPrice ? "Not enough money" : null; }
  buyHay(): boolean {
    const no = this.whyNotHay();
    if (no) { this.notice(`${no}.`, "warn"); return false; }
    this.money -= CATTLE.loadPrice; this.herd!.hay += CATTLE.load;
    return true;
  }
  /** Cattle on their way from the sale barn: aboard a trailer, or asked for. */
  get coming(): number { return this.tractors.reduce((n, t) => { const o = [t.order, ...t.queue].reduce((m, q) => m + (q?.kind === "cattle" && !q.sell ? q.want.cow + q.want.calf : 0), 0); return n + o; }, 0) + this.tools.reduce((n, p) => n + p.stock.filter((c) => c.bought).length, 0); }
  private feed(): void {
    const h = this.herd;
    if (!h) return;
    const { green } = season(this.day);
    if (h.auto && h.needs(green) > 0 && h.hay < 2.5 && !this.whyNotHay() && this.buyHay()) this.notice(`${CATTLE.load} bales of hay came for the cattle, $${CATTLE.loadPrice}.`);
    const { born, fed } = h.newDay(green, this.year, this.day);
    if (born.length) this.notice(born.length > 1 ? `${born.length} calves were born overnight.` : "One of the cows has a new calf.", "good");
    if (fed < 0.98 && !this.passing) this.notice("The cattle are out of hay and losing weight.", "warn");
  }

  // ---- Building -----------------------------------------------------------------

  /** Why something can't go here, or null if it can. `moving` is ignored, being on its way out. */
  whyNotBuild(p: Placed, moving?: Building): string | null {
    const k = KINDS[p.kind], [f0, s0, f1, s1] = k.area;
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
      const { x, z } = outOf(p, f0 + ((f1 - f0) * i) / 8, s0 + ((s1 - s0) * j) / 8);
      if (x < REACH.x0 + 4 || x > REACH.x1 - 4 || z < REACH.z0 + 4 || z > REACH.z1 - 4) return "Off your land";
      if (fieldAt(x, z)) return "That's crop ground";
      if (depthInRoad({ x, z }) > -1) return "Too close to the road";
      if (wooded(x, z)) return "Trees in the way";
      if (this.herd && inRect(this.herd.land, x, z, 1)) return "That's the cows' pasture";
      if (this.herd && inRect(this.herd.stack, x, z, 1)) return "That's where the hay goes";
      if ([...OBSTACLES, ...PROPS].some((o) => x > o.x0 - 0.6 && x < o.x1 + 0.6 && z > o.z0 - 0.6 && z < o.z1 + 0.6)) return "Something's already there";
    }
    if (YARD_TREES.some(([x, z]) => depthInBox(p, k.area, x, z) > -1.5)) return "Trees in the way";
    const here = solid(p.x, p.z, p.h, k.area, "");
    if (SCENERY.some((o) => hits(here, o))) return "Something's already there";
    for (const b of this.buildings) {
      if (b === moving) continue;
      const q = KINDS[b.kind];
      if (k.solid.some((s) => overlap(p, s, b, q.area)) || q.solid.some((s) => overlap(p, k.area, b, s))) return `Too close to the ${q.name.toLowerCase()}`;
    }
    const near = (m: Pose, nose: number, tail: number): boolean => k.solid.some((s) => overlap(p, s, m, [-tail, -1.8, nose, 1.8])), on = (q: Tool): boolean => k.solid.some((s) => overlap(p, s, q.pose, footprint(q)));
    if (this.tractors.some((t) => near(t.pose, t.spec.nose, t.towing && !t.towing.trails ? t.towing.tail : t.spec.tail) || (t.tool?.trails && on(t.tool))) || this.tools.some((q) => !q.by && on(q))) return "A machine is parked there";
    const home = this.units.find((m) => !(moving && this.shedAt(m.home) === moving) && k.solid.some((s) => overlap(p, s, m.home, footprint(m))));
    if (home) return `That's ${home.name}'s spot`;
    return null;
  }

  build(kind: BuildKind, at: Pose): Building | null {
    const no = this.money < KINDS[kind].price ? "Not enough money" : this.whyNotBuild({ kind, ...at });
    if (no) { this.notice(`${no}.`, "warn"); return null; }
    this.money -= KINDS[kind].price;
    const b: Building = { id: ++this.lastId, kind, x: at.x, z: at.z, h: at.h };
    if (KINDS[kind].room) b.grain = 0;
    this.buildings.push(b);
    this.changed(b);
    return b;
  }

  /** Why a building can't be moved or taken down, or null. */
  whyNotMove(b: Building): string | null {
    if (b.fixed) return "That's been there longer than you have";
    if (this.tractors.some((t) => t.at === b || t.bound === b || t.berth?.building === b.id)) return "It's in use";
    for (let i = 0; i < KINDS[b.kind].bays; i++) { const { tractor, tool } = this.inBay(b, i); if (tractor || tool) return "Clear it out first"; }
    if ((b.grain ?? 0) > 1) return "Empty the grain out first";
    return null;
  }

  move(b: Building, at: Pose): boolean {
    const no = this.whyNotMove(b) ?? this.whyNotBuild({ kind: b.kind, ...at }, b);
    if (no) { this.notice(`${no}.`, "warn"); return false; }
    // Whoever lives in it moves with it.
    const inside = this.units.filter((m) => this.shedAt(m.home) === b).map((m) => ({ m, ...into(b, m.home.x, m.home.z) }));
    b.x = at.x; b.z = at.z; b.h = at.h;
    for (const { m, f, s } of inside) m.home = { ...outOf(b, f, s), h: b.h };
    this.changed(b);
    return true;
  }

  remove(b: Building): boolean {
    const no = this.whyNotMove(b);
    if (no) { this.notice(`${no}.`, "warn"); return false; }
    this.buildings = this.buildings.filter((q) => q !== b);
    this.money += Math.round(KINDS[b.kind].price * REFUND);
    this.changed();
    return true;
  }

  private changed(b?: Building): void {
    this.lay();
    this.built++;
    if (b) this.emit({ type: "built", building: b });
  }

  // ---- Fields ---------------------------------------------------------------------

  /** Why a job can't be done on a field today, or null if it can. */
  whyNot(op: Op, s: SoilGrid, crop: Crop = this.cropFor(s)): string | null {
    const up = s.stand(this.day), { tooWet } = CROPS[s.crop];
    if (op === "harvest") {
      if (!up) return "Nothing to harvest";
      if (!s.isRipe(this.day)) return s.ripe ? `Not ripe until ${dateText(s.ripe + 1)}` : "It won't ripen before winter";
      return up.moisture > tooWet ? `Too wet to cut until ${dateText(fitDay(s.ripe!, s.crop))}` : null;
    }
    if (op === "plow" || op === "disc") return up ? `There's ${s.crop} growing` : this.outOfSeason(op) ?? (s.share(BEFORE.plow) <= 0 ? "Already worked up" : null);
    if (op === "spray") return !up ? "Nothing's growing" : s.next !== "harvest" ? "Finish planting it first" : s.done("spray") ? "Already sprayed" : this.outOfSeason(op, s.crop, s);
    if (op === "feed") return up && s.next !== "harvest" ? "Finish planting it first" : s.unfed(crop) <= 0.015 ? "It has all it needs" : this.outOfSeason(op, crop, s);
    if (s.next !== "plant") return up ? "Already planted" : "Plow it first";
    return this.outOfSeason(op, crop);
  }
  /** Why it's the wrong time of year for a job, or null. */
  outOfSeason(op: Op, crop: Crop = "corn", s?: SoilGrid): string | null {
    if (op === "spray" && s) { const { from, to } = this.sprayDays(s); return this.day < from ? `No weeds up until ${dateText(from)}` : this.day > to ? `The ${s.crop} is too tall to spray` : null; }
    // A spreader can't get over a crop any later than a sprayer can.
    if (op === "feed" && s?.stand(this.day) && this.day > this.sprayDays(s).to) return `The ${s.crop} is too tall to drive over`;
    if (op === "plow" || op === "disc" || op === "feed") return this.day < dayOf(3, 10) || this.day > dayOf(12, 8) ? "The ground is frozen" : null;
    const { plantFrom, plantTo } = CROPS[crop];
    if (op === "plant") return this.day < plantFrom ? `Too cold for ${crop} until ${dateText(plantFrom)}` : this.day > plantTo ? `Too late for ${crop} this year` : null;
    return null;
  }
  /** The first and last day a crop can be sprayed: once weeds are up, and before it's too tall to drive over. */
  sprayDays(s: SoilGrid): { from: number; to: number } {
    const { from, to } = CROPS[s.crop].spray, day = (p: number): number => dayAt(s.planted, s.crop, p) ?? 0;
    return { from: Math.ceil(day(from)), to: Math.floor(day(to)) };
  }
  /** What to plant on a field unless told otherwise: more of the same if it's been started, or else corn, or wheat before it's warm enough for that. */
  cropFor(s: SoilGrid): Crop { return s.share(PLANTED) > 0 ? s.crop : this.day < CORN.plantFrom ? "wheat" : "corn"; }

  /** Dry bushels an acre on a field if it were picked today, or on some later `day`, after what the summer and any storms have done to it so far. */
  yield(s: SoilGrid, day = this.day): number { return s.yield(day, this.weather.off ? luck(this.year) : this.weather.luck(this.year, s.crop === "wheat" ? Math.min(this.day, s.ripe ?? this.day) : this.day)) * (1 - this.flattened(s)); }
  /** The same for a crop that's still growing, once it has ripened and dried as things stand now. */
  onCourse(s: SoilGrid): number { return this.yield(s, Math.min(dryDay(s.planted, s.crop) ?? YEAR, CROPS[s.crop].fallsFrom)); }
  /** Share of a field's ripe crop that storms have laid flat. */
  flattened(s: SoilGrid): number { const c = s.stand(this.day); return c && c.progress >= 1 && s.ripe ? this.weather.flattened(this.year, s.ripe, this.hour / 24 + 1) : 0; }

  /** Why the weather won't let a job go on, or null. Once `stopped`, it has to dry out a bit more to start again. */
  tooWet(op: Op, stopped = false): string | null {
    const why = this.weather.tooWet(op, this.year, this.hour, stopped);
    return why && { raining: "It's raining too hard", snow: "It's under snow", windy: "Too windy to spray", wet: `Too wet to ${op === "harvest" ? "get a combine on" : OPS[op].name.toLowerCase()}` }[why];
  }
  /** When a job can start again, in words. */
  dryBy(op: Op, stopped = false): string {
    const at = this.hour + this.weather.waitFor(op, this.year, this.hour, stopped), days = Math.floor(at / 24) + 1 - this.day, h = Math.floor(at) % 24;
    return `${days > 1 ? dateText(this.day + days) : `${days ? "tomorrow " : ""}around ${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`}`;
  }

  /** The job a field is ready for, or will be next. */
  jobFor(s: SoilGrid): Op { return s.isRipe(this.day) ? "harvest" : this.whyNot("spray", s) ? s.next : "spray"; }

  // ---- The year -------------------------------------------------------------------

  /** Dates worth skipping to, soonest first. `days` is how many away. */
  get dates(): { label: string; note: string; days: number; warn?: boolean }[] {
    const out: { label: string; note: string; days: number; warn?: boolean }[] = [], until = (d: number): number => Math.ceil(d) - this.day;
    const add = (label: string, days: number, note = dateText(this.day + days), warn = false): void => { if (days > 0) out.push({ label, note, days, warn }); };
    add("Tomorrow", 1); add("Next week", 7);
    // The first morning the ground will carry a machine.
    if (this.tooWet("plant", true)) add("When the ground is dry", Math.ceil((this.hour + this.weather.waitFor("plant", this.year, this.hour, true) - DAY_START_MIN / 60) / 24) + 1 - this.day);
    const up = this.soils.filter((s) => s.stand(this.day)), weedy = up.filter((s) => s.next === "harvest" && !s.done("spray")).map((s) => this.sprayDays(s).from);
    if (weedy.length) add("When weeds are up", until(Math.max(...weedy)), `${dateText(Math.max(...weedy))}, time to spray`);
    for (const { name, plantFrom, fallsFrom, peakDay } of [WHEAT, CORN]) {
      const mine = up.filter((s) => s.crop === name), ripe = mine.flatMap((s) => s.ripe ?? []), dry = Math.min(Math.max(...mine.flatMap((s) => dryDay(s.planted, name) ?? [])), fallsFrom), fit = fitDay(Math.max(...ripe), name);
      if (up.length < this.soils.length && this.day < plantFrom) add(`Time to plant ${name}`, until(plantFrom));
      if (ripe.length) { add(`When the ${name} is ripe`, until(fit), `${dateText(fit)}, still wet`); add(`When the ${name} is dry`, until(dry), `${dateText(dry)}, full weight`); }
      const late = up.length > 0 && this.day > peakDay;
      if (this.storedOf(name) > 1 && this.day !== peakDay) add(`When ${name} sells highest`, (peakDay - this.day + YEAR) % YEAR, `${dateText(peakDay)}${late ? ", loses what's standing" : ""}`, late);
    }
    add("Next spring", YEAR - this.day + dayOf(4, 10), up.length ? "Loses what's still standing" : dateText(dayOf(4, 10)), up.length > 0);
    return out.sort((a, b) => a.days - b.days);
  }

  /** Let days go by. They take a few seconds, so you can watch things grow. Anyone working holds still, then carries on. */
  skip(days: number): boolean {
    if (this.passing) return false;
    this.passing = { from: this.minutes, days, done: 0, seconds: Math.min(16, 1.4 + days * 0.11) };
    return true;
  }
  /** For trying things out: be on any day of this year, at any time, at once. Nothing wears or weathers, and crops are as they would be that day. */
  jump(day: number, minutes = this.minutes): void {
    // Soil that was turned before then has had time to dry.
    if (day > this.day) this.clock = Math.max(this.clock, this.marks.newest + 3);
    this.passing = null; this.day = day; this.minutes = minutes;
    this.look();
  }
  /** Bring some weather on right now. */
  callUp(kind: Kind): void { this.weather.call(kind, this.year, this.hour); this.look(); }
  /** Switch the weather off for good, or back on. */
  setWeather(on: boolean): void { this.weather.off = !on; this.look(); }
  private look(): void { this.sky = this.weather.at(this.year, this.hour); }

  /** Carry the skipping on by some real seconds. */
  pass(real: number): void {
    const p = this.passing;
    if (!p) return;
    const was = Math.floor(p.done);
    p.done = Math.min(p.days, p.done + (real / p.seconds) * p.days);
    for (let i = was; i < Math.floor(p.done); i++) this.newDay();
    this.clock += (real / p.seconds) * 3; // plowed ground dries out
    // Stay in daylight rather than flash day and night, and end on a morning.
    const f = p.done / p.days;
    this.minutes = p.from + (DAY_START_MIN - p.from) * f + 330 * Math.sin(Math.PI * f) * Math.max(0, 1 - Math.abs(p.from - 600) / 900);
    this.look();
    if (p.done < p.days) return;
    this.minutes = DAY_START_MIN;
    this.passing = null;
    this.settle();
  }

  /** Wind the marks' clock back to zero, so their times stay small. */
  private settle(): void {
    for (const t of this.tractors) t.liftTracks();
    this.marks.rewind(this.clock);
    this.clock = 0;
  }

  private newDay(): void {
    this.fadePaint((0.12 / 180) * (1 + 1.5 * (this.weather.off ? 0 : this.weather.daily(this.year, this.day).rain)));
    this.day++;
    if (this.day <= YEAR) { this.feed(); return; }
    this.day = 1;
    this.year++;
    this.feed();
    for (const s of this.soils) if (s.lose(this.year - 1)) this.notice(`Winter took the ${s.crop} on the ${s.field.name.toLowerCase()}.`, "warn");
    // Snow and frost wipe the ground clean, except where it's been worked up.
    for (const t of this.tractors) t.liftTracks();
    this.marks.keep((kind, x, z) => (kind === CUT || kind === DISCED) && fieldAt(x, z) !== null && this.soils.some((s) => s.field === fieldAt(x, z) && !s.share(BEFORE.plow)));
    this.emit({ type: "newYear" });
  }

  /** A line on how the crop is doing, for the panels. */
  outlook(s: SoilGrid): string | null {
    const c = s.stand(this.day);
    if (!c) return null;
    if (c.progress >= 1) return `Ripe, ${c.moisture.toFixed(0)}% water. About ${Math.round(this.yield(s))} bushels an acre${this.flattened(s) > 0.01 ? `, after storms laid ${Math.round(this.flattened(s) * 100)}% of it flat` : ""}.`;
    const what = c.height < 0.05 ? "Not up yet" : c.height < 1 ? `${s.crop === "corn" ? "Knee-high at " : ""}${Math.round(c.height * 39.4)} inches${s.crop === "corn" ? "" : " tall"}` : `${(c.height * 3.28).toFixed(0)} feet tall`;
    return `${c.height < 0.45 && c.height >= 0.05 ? `Up ${Math.round(c.height * 39.4)} inches` : what}. ${s.ripe ? `Ripe about ${dateText(s.ripe + 1)}${this.day > 200 ? `, after ${this.weather.off ? luckText(this.year) : this.weather.luckText(this.year, this.day)}` : ""}.` : "It went in too late to ripen."}`;
  }

  /** Advance by `seconds` of farm time (already scaled by the speed buttons). */
  update(seconds: number): void {
    if (seconds <= 0) return;
    if (this.passing) return;
    // With nobody moving there's no need to go carefully.
    const calm = (): boolean => this.tractors.every((t) => !t.driving && (!t.busy || t.rainedOff));
    let still = calm(), steps = Math.max(1, Math.ceil(still ? seconds / 2 : seconds * 30)), dt = seconds / steps;
    this.look();
    for (let i = 0; i < steps; i++) {
      for (const t of this.tractors) t.step(dt);
      this.herd?.walk(dt);
      this.minutes += dt / 60;
      this.clock += dt / 60000;
      if (this.minutes >= 1440) { this.minutes -= 1440; this.newDay(); }
      // Someone's back at work, so take the rest of it carefully.
      if (still && i < steps - 1 && !calm()) { const left = dt * (steps - 1 - i); still = false; steps = Math.ceil(left * 30); dt = left / steps; i = -1; }
    }
    // Rain is harder on paint than sun.
    this.fadePaint(((WEATHERING * seconds) / 3600) * (this.sky.rain > 0.01 || this.sky.flakes > 0.05 ? 3 : 0.85));
  }

  /** Sun and rain on anything not under a roof. */
  private fadePaint(amount: number): void {
    for (const m of [...this.tractors, ...this.tools]) if (!this.shedAt(m instanceof Tool && m.by ? m.by.pose : m.pose)) m.fade = Math.min(1, m.fade + amount);
  }
}
