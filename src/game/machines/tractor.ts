/**
 * A machine and its driver: a tractor with whatever it's pulling, or the
 * combine. Give it orders and it works through them one at a time: driving
 * there, hitching up, field work, hauling, refueling, washing, parking.
 */
import { KINDS, bayAt, bayPose, into, saleStop, spotOf, wayOut } from "../buildings";
import type { Building, Service } from "../buildings";
import {
  AUGER, BED_TANK, BIG_AUGER, BIG_BOTTOMS, BIG_HEAD, BIG_ROWS, BOTTOMS, COMBINE, COMBINE_TIRES, CUT_WIDTH, FOLD_SECONDS, FURROW, HEADLAND_STRIPS, JOBS, LIFT_SECONDS, MAKES, OPS, PART_IDS, PART_INFO, PLOW_WIDTH, PRICES, ROLLING, SERVICE, TOOLS, TRACTOR, WAGON_TIRES, WEAR_PER_HOUR, bottomAt, rigOf, toolFor, workOf, goesOver
} from "../config";
import { BEND_RATE, bendFor, bendsAlong, chase, chaseSteering, locksAlong, rollOn } from "../driving/articulate";
import type { Rolled } from "../driving/articulate";
import type { Auger, Make, Op, PartId, Pose, Rig, Tire, ToolKind, Work } from "../config";
import { CROPS, FEED, price } from "../crops/crop";
import type { Crop } from "../crops/crop";
import { byDay, hurry, keeps, offFor, paceOf, thirst, wearOf } from "../crew";
import type { Hand } from "../crew";
import { Dirt } from "./dirt";
import { STEP, dubinsLength, dubinsPaths, guiding, joinPaths, straight, wrapPi } from "../driving/dubins";
import type { PathPoint } from "../driving/dubins";
import { BREEDS, Cow, packCow, unpackCow } from "../cattle/herd";
import type { Stop } from "../cattle/herd";
import { CATTLE, GROUPS, LOTS, buys, sells } from "../cattle/stock";
import type { Count, Group } from "../cattle/stock";
import { shapeOf, solid, straightBehind, towed } from "../driving/solid";
import type { Shape, Solid } from "../driving/solid";
import { turnRound } from "../driving/turns";
import type { Farm } from "../farm";
import { LAP_START, LINE_UP, depthIn } from "../land/land";
import type { Pt } from "../land/land";
import { CUT, DISCED, FLATTENS, NARROW, REAPED, SOWN, TIRE_FRONT, TIRE_REAR, track } from "../land/marks";
import type { Track } from "../land/marks";
import { PLANTED, PLOWED, onLap } from "../land/soil";
import type { Lap, SoilGrid, Strip } from "../land/soil";

/** `by` is who should do it, by number, if it matters. */
export type Order = { by?: number } & (
  | { kind: "move"; x: number; z: number }
  /** Work a whole field. To plant, it says what with. It's corn if it doesn't. */
  /** `tool` is the number of the one to do it with, if it matters. */
  | { kind: Op; field: string; crop?: Crop; tool?: number }
  /** Cart grain from the combine in a field to a bin or the elevator. */
  | { kind: "haul"; field: string; to: number; tool?: number }
  /** Cart grain from a bin to the elevator until it's empty. */
  | { kind: "sell"; from: number }
  /** Buy cattle at the sale barn and bring them home, or take some there to sell. What's aboard already goes first, and with none wanted that's all. */
  | { kind: "cattle"; sell: boolean; want: Count }
  /** Go to a fuel tank, wash pad, workshop or grain bin and be served. */
  | { kind: "use"; building: number }
  | { kind: "fix"; parts: PartId[] }
  | { kind: "paint"; color: string }
  /** Go to the shop and have the other header put on. */
  | { kind: "swap"; head: Crop }
  /** Take fuel out to another machine. Only a pickup can. */
  | { kind: "refill"; who: number }
  /** Back into a shed. */
  | { kind: "park"; building: number; bay?: number }
  | { kind: "hitch"; tool: number }
  /** Leave the tool right here, or take it home. */
  | { kind: "drop" }
  | { kind: "stow" }
  /** Put the tool away, then go to its own spot. */
  | { kind: "home" });
export type FieldOrder = Extract<Order, { kind: Op }>;
/** How far onto the grass a machine may swing to turn round in one go, in meters. */
const ROUND_OUT = 7;
export const isFieldwork = (o: Order | null): o is FieldOrder => o !== null && o.kind in OPS;

interface LogEntry { year: number; day: number; hours: number; text: string }
export type Parts = Record<PartId, number>;
type Job = Generator<void, void, number>;
interface Pass { strip: Strip; path: PathPoint[]; start: Pose; length: number }
/** A row the combine will unload on as it goes. Along it from the start: where the wagon waits, `side` meters off, and where it has to have stopped. */
interface Meet { strip: Strip; start: Pose; hold: number; side: number; stop: number }

/** What each pass runs beyond the row itself. */
export const passExtra = (op: Op, rig?: Rig | null): number => { const w = workOf(op, rig); return w.lead + w.trail + w.runout; };
const HITCH_APPROACH = 7.5;
/** Below this share of a tank, the driver heads for fuel between passes. */
export const LOW = 0.1;

export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
export const ahead = (p: Pose, d: number): Pose => ({ x: p.x + Math.cos(p.h) * d, z: p.z + Math.sin(p.h) * d, h: p.h });
const apart = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.z - b.z);

/** How far off the left side of a line through `p` a spot is. */
const leftOf = (p: Pose, q: Pt): number => (q.x - p.x) * Math.sin(p.h) - (q.z - p.z) * Math.cos(p.h);
/** Bushels of room a wagon needs to be worth calling over. */
const WORTHWHILE = 120;

const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
/** So many cows, yearlings and calves, in words. */
export function herdText(n: Count): string {
  const some = (["cow", "yearling", "calf"] as Group[]).filter((g) => n[g]).map((g) => `${n[g]} ${n[g] > 1 ? GROUPS[g].many : GROUPS[g].one}`);
  return some.length > 1 ? `${some.slice(0, -1).join(", ")} and ${some[some.length - 1]}` : some[0] ?? "no cattle";
}
const head = (all: Cow[]): string => { const n: Count = { cow: 0, yearling: 0, calf: 0 }; for (const c of all) n[c.group]++; return herdText(n); };

/** The spot off a machine's left side, `f` ahead of its axle. */
export const beside = (p: Pose, f: number, left: number): Pose => ({ x: p.x + Math.cos(p.h) * f + Math.sin(p.h) * left, z: p.z + Math.sin(p.h) * f - Math.cos(p.h) * left, h: p.h });

/** Anything with a place of its own to park. */
export type Unit = Tractor | Tool;

/** Anything a tractor pulls. The combine's header is one too. It only comes off in the shop. */
export class Tool {
  by: Tractor | null = null;
  /** 1 is fully raised, 0 is at work in the ground. */
  lift = 0;
  wantDown = true;
  /** Which set of bottoms faces down. A plow rolls over at the end of each pass. */
  side = 0;
  fade = 0.5;
  /** Bushels aboard: in the wagon, or the combine's tank. */
  grain = 0;
  /** What kind, or the seed a planter's filled with. */
  crop: Crop = "corn";
  /** What a combine's header is made to cut. */
  cuts: Crop = "corn";
  /** Where it goes when it's put away. For one in a shed, that's in its bay. */
  home: Pose;
  readonly dirt: Dirt;
  readonly wheels: Track[];
  /** Cattle aboard, and whether the back door is open. */
  stock: Cow[] = [];
  door = false;
  /** Big tools fold up for the road: 0 is folded, 1 is open to work. */
  open = 0;
  wantOpen = false;
  /** Some swing on a pin: where the middle is, and which way it points, while it's hitched. */
  frame: Pose | null = null;
  readonly rig: Rig;
  constructor(readonly id: number, readonly kind: ToolKind, readonly name: string, public pose: Pose, public shares = 1, /** How much it does at once: a plow's bottoms, or rows. For a wagon, which kind it is. */ readonly bottoms = TOOLS[kind].does) {
    this.rig = rigOf(kind, bottoms);
    this.home = { ...pose };
    if (kind === "drill") this.crop = "wheat";
    const [x0, y0, z0, x1, y1, z1] = this.rig.box;
    this.dirt = new Dirt({ x0, y0, z0, x1, y1, z1 }, x1 - x0 > 5 ? 0.5 : 0.3);
    this.wheels = this.trails ? WAGON_TIRES[bottoms]!.map(() => track(TIRE_REAR)) : [];
  }
  pack() { const { id, kind, name, bottoms, pose, home, shares, lift, wantDown, side, fade, grain, crop, cuts, open } = this; return { id, kind, name, bottoms, open, pose, home, shares, lift, wantDown, side, fade, grain, crop, cuts, dirt: this.dirt.cells, stock: this.stock.length ? this.stock.map(packCow) : undefined }; }
  unpack({ id: _, kind: _k, name: _n, bottoms: _b, dirt, stock, ...rest }: ReturnType<Tool["pack"]>): void { Object.assign(this, rest); this.stock = (stock ?? []).map(unpackCow); if (this.kind === "planter" || this.kind === "drill") this.crop = this.kind === "drill" ? "wheat" : "corn"; this.dirt.load(dirt); }
  /** What to call it mid-sentence. */
  get called(): string { return this.kind === "head" ? CROPS[this.cuts].head : this.rig.name; }
  /** Take on another crop, once the last one's out. */
  switchTo(crop: Crop): void { if (this.crop !== crop) { this.crop = crop; if (this.room) this.grain = 0; } }
  get room(): number { return this.rig.room ?? 0; }
  /** Will it go under a roof? */
  get fits(): boolean { return this.rig.fits ?? false; }
  /** Does it take a big tractor? */
  get big(): boolean { return this.rig.heavy ?? false; }
  /** Does it follow along on wheels of its own? */
  get trails(): boolean { return this.rig.tongue !== undefined; }
  /** Does it reach well back behind the tractor? */
  get long(): boolean { return !this.trails && this.tail > 6; }
  /** How far behind the tractor's axle it reaches. */
  get tail(): number { return this.rig.tail; }
  /** How far ahead of `pose` its middle is. */
  get middle(): number { return this.trails ? (this.rig.box[0] + this.rig.box[3]) / 2 : -(this.rig.tail / 2 + 0.3); }
  /** Half its length. */
  get half(): number { return this.trails ? (this.rig.box[3] - this.rig.box[0]) / 2 + 0.6 : this.rig.tail / 2; }
  /** How far behind the tractor's axle the pin is that it swings on, if it does. */
  get pin(): number { return this.trails ? 0 : this.rig.pin ?? 0; }
  /** From the tractor's axle to the middle of a wagon, when it's straight behind. */
  get reach(): number { return this.rig.tongue ? this.rig.pin! + this.rig.tongue : 0; }
  /** In a shed, a wagon goes in as deep as it can. */
  get deep(): boolean { return this.trails; }
  /** Where a tractor stands to hook on. */
  get hitch(): Pose { return this.trails ? ahead(this.pose, this.reach) : this.pose; }
}

export class Tractor {
  pose: Pose;
  speed = 0;
  steer = 0;
  /** How hard the engine is working, 0 to 1. Drives smoke and dust. */
  load = 0;
  acres = 0;
  readonly dirt: Dirt;
  readonly spec: typeof TRACTOR;
  readonly log: LogEntry[] = [];
  tool: Tool | null = null;
  /** Where it parks when it's told to go home. */
  home: Pose;

  order: Order | null = null;
  readonly queue: Order[] = [];
  /** Goes up whenever the orders change. */
  version = 0;
  /** The leg being driven now, and how far along it. */
  path: PathPoint[] | null = null;
  along = 0;
  /** The service it's stopped at, and the one it's on its way to. */
  at: Building | null = null;
  bound: Building | null = null;
  /** The bay it's heading for or parked in. */
  berth: { building: number; bay: number } | null = null;
  fetching: Tool | null = null;
  /** The spot on its path it would be at, had it not pulled over to pass someone. */
  lane: Pose | null = null;
  /** The tool it is backing up to right now. */
  hitching: Tool | null = null;
  /** Something being done to it, with progress from 0 to 1 and the seconds left. */
  work: { kind: Service | "paint" | "stock"; label: string; done: number; left: number } | null = null;
  waiting: string | null = null;
  /** The machine it's waiting on, if it's one. */
  private whom: Tractor | null = null;
  get waitsOn(): Tractor | null { return this.waiting === null ? null : this.whom; }
  private wait(text: string, on: Tractor | null = null): void { this.waiting = text; this.whom = on; }
  /** Whoever's right in its way, and seconds it has stood there for them. */
  private blocker: Tractor | null = null;
  private stood = 0;
  /** Whoever it has stopped for out on the road or in a row, once it's more than a moment. */
  get stoppedFor(): Tractor | null { return this.waiting === null && this.stood > 3 ? this.blocker : null; }
  /** Standing by until a field is dry enough to go on, or until the driver's back in the morning. */
  rained = false;
  resting = false;
  /** Who's in the seat, and the number of whoever was last. */
  hand: Hand | null = null;
  last: number | null = null;
  /** Seconds it has stood waiting for something. */
  idled = 0;
  /** The field it's working, and the job it's doing there. */
  field: SoilGrid | null = null;
  op: Op = "plow";
  /** The job it's doing to the ground on this very step. */
  cutting: Op | null = null;
  /** The combine: stopped and wanting a wagon, and the tractor that's answering. */
  calling = false;
  server: Tractor | null = null;
  /** The next row it means to unload on without stopping. */
  meet: Meet | null = null;
  /** A tractor that's in place for that, or alongside. */
  ready = false;
  /** Its tank is brim full, so it's standing in the row. */
  private full = false;
  /** Grain is falling from its auger right now. */
  pouring = false;
  /** The pickup on its way over with fuel, and whether this is standing still for it. */
  fueler: Tractor | null = null;
  holding = false;
  /** Gallons in a pickup's bed tank. */
  bed = 0;
  readonly input = { throttle: 0, steer: 0 };
  /** How a tractor really rolls along behind the driving, for drawing it and its tracks. */
  rolled: Rolled | null = null;
  /** The bend or lock each point of the path it's on calls for, the one it called for a step ago, and where it was then. */
  private bends: { path: PathPoint[]; at: Float32Array } | null = null;
  private wanted = 0;
  /** Is the path it's on done backing up? */
  private backing = false;
  private before: Pose | null = null;

  private job: Job | null = null;
  pass: Strip | null = null;
  /** Working in from the far side, because someone else has the near one. */
  private far = false;
  private nextSide = 0;
  private held = 0;
  private barge = 0;
  /** Seconds it's been stuck behind someone without getting anywhere, and where. Finding another way doesn't start it over. */
  private jam = { for: 0, at: { x: 0, z: 0 } as Pt };
  private mud = 0;
  private toolMud = 0;
  private warnedFuel = false;
  /** Out of rows on its field, though it may still be unloading. */
  through = false;
  private jobAcres = 0;
  /** Acres of a job done before the game was closed. */
  private carried = 0;
  private handAcres = 0;
  /** Paid at the shop for work that isn't finished yet. */
  owed = 0;
  private readonly tires: Tire[];
  private readonly wheels: Track[];
  private readonly bottoms = Array.from({ length: BIG_BOTTOMS }, () => track(CUT));
  /** Each four rows of a planter or corn head, and the meters to go before they count as out of the corn. */
  private readonly swaths: { track: Track; left: number }[];

  constructor(readonly farm: Farm, readonly id: number, public name: string, readonly model: string, pose: Pose, public paint: string,
    public fuel: number, public hours: number, /** 0 is fresh paint, 1 is faded and rusting. */ public fade: number, readonly parts: Record<Exclude<PartId, "shares">, number>, readonly kind: "tractor" | "combine" = "tractor", readonly make: Make = "row") {
    this.pose = { ...pose };
    this.home = { ...pose };
    const old = kind === "combine" && make === "row";
    this.spec = old ? COMBINE : MAKES[make].spec;
    this.tires = old ? COMBINE_TIRES : MAKES[make].tires;
    this.wheels = this.tires.map((t) => track(t.rear ? TIRE_REAR : TIRE_FRONT));
    this.swaths = Array.from({ length: BIG_ROWS / BOTTOMS }, () => ({ track: track(kind === "combine" ? REAPED : SOWN), left: 0 }));
    this.dirt = new Dirt(make === "harvester" ? { x0: -6, y0: 0, z0: -1.9, x1: 3.6, y1: 3.8, z1: 1.9 } : kind === "combine" ? { x0: -4.6, y0: 0, z0: -1.4, x1: 3.4, y1: 3.2, z1: 1.4 } : make === "row" ? { x0: -1.4, y0: 0, z0: -1.25, x1: 2.9, y1: 2.3, z1: 1.25 } : make === "pickup" ? { x0: -1.7, y0: 0, z0: -1.6, x1: 6.1, y1: 2.7, z1: 1.6 } : { x0: -1.4, y0: 0, z0: -1.7, x1: 4.6, y1: 2.9, z1: 1.7 }, 0.42);
    if (kind === "combine") { this.tool = new Tool(0, "head", "Header", this.pose, 1, old ? BOTTOMS : BIG_HEAD); this.tool.by = this; this.tool.wantDown = false; this.tool.lift = 1; }
  }

  /** Everything worth saving about it. Orders are kept, not how far through one it was: it picks up from where it stands. */
  pack() {
    const { id, make, name, pose, home, paint, fuel, bed, hours, fade, acres, parts, log, order, queue, tool, at, hand, last } = this;
    return { hand: hand?.id ?? null, last, bed, id, make, name, pose, home, paint, fuel, hours, fade, acres, parts, log, orders: order ? [order, ...queue] : [...queue], did: this.field ? acres - this.jobAcres : this.carried, tool: tool?.pack() ?? null, at: at?.id ?? null, dirt: this.dirt.cells };
  }
  unpack(s: ReturnType<Tractor["pack"]>): void {
    const { name, pose, paint, fuel, hours, fade, acres } = s;
    Object.assign(this, { name, pose, paint, fuel, hours, fade, acres, carried: s.did, bed: (s.bed as number | undefined) ?? 0 });
    if (s.home) this.home = s.home; // farms saved before machines had homes keep the usual spots
    Object.assign(this.parts, s.parts);
    this.log.splice(0, this.log.length, ...s.log);
    this.dirt.load(s.dirt);
    if (s.tool) { if (!this.combine) this.tool = this.farm.tools.find((p) => p.id === s.tool!.id) ?? null; if (this.tool) { this.tool.unpack(s.tool); this.tool.by = this; } }
    this.at = this.farm.buildings.find((b) => b.id === s.at) ?? null;
    this.hand = this.farm.crew.hand(s.hand as number | null | undefined); this.last = (s.last as number | null | undefined) ?? null;
  }
  /** Get back to work after a farm is loaded. */
  resume(): void { if (this.queue.length) this.next(); else this.hand = null; }

  write(text: string): void { this.log.push({ year: this.farm.year, day: this.farm.day, hours: this.hours, text }); }

  get driving(): boolean { return this.farm.driver === this; }
  /** Is there someone to drive it? */
  get manned(): boolean { return this.farm.crew.free || this.hand !== null; }
  /** Has it a job, and nobody to do it? */
  get unmanned(): boolean { return this.order !== null && !this.manned && !this.shifting; }
  /** Just standing there, with nothing to do or nobody to do it, so it can be asked to move over. */
  get parked(): boolean { return !this.driving && !this.shifting && (!this.busy || this.unmanned); }
  private shifting = false;
  /** Shut down for the weather or the night, its own job or that of the combine it hauls for, or for want of a driver. */
  get rainedOff(): boolean { const c = this.waiting !== null && this.order?.kind === "haul" ? this.farm.combineOn(this.order.field) : null; return this.rained || this.resting || this.unmanned || (c !== null && (c.rained || c.resting)); }
  get engineOn(): boolean { return !this.rainedOff && (this.driving || (this.job !== null && (!this.work || this.path !== null))) && this.fuel > 0; }
  get stalled(): boolean { return this.fuel <= 0; }
  /** Stopped to let someone by. */
  get yielding(): boolean { return this.held > 0; }
  get combine(): boolean { return this.kind === "combine"; }
  /** The plow, if that's what's on the back. */
  get plow(): Tool | null { return this.tool?.kind === "plow" ? this.tool : null; }
  /** Is it one of the big ones? */
  get large(): boolean { return this.make !== "row" && !this.truck; }
  /** Is it a pickup? */
  get truck(): boolean { return this.make === "pickup"; }
  /** Is it a tractor that can do field work? */
  get works(): boolean { return !this.combine && !this.truck; }
  /** Has it the power for a tool? */
  pulls(p: Tool): boolean { return !this.combine && (p.rig.any || (p.rig.truck ?? false) === this.truck) && (this.large || !p.big); }
  /** Meters its tool covers at once. */
  get width(): number { return ((this.tool?.bottoms || BOTTOMS) / BOTTOMS) * PLOW_WIDTH; }
  /** Will it go under a roof? */
  get fits(): boolean { return this.make !== "harvester"; }
  /** In a shed, it goes in deep enough to keep its nose out of the rain. */
  get deep(): boolean { return this.truck; }
  /** How much farther out to each side a big harvester's head reaches than an ordinary one, while it's open. */
  get reach(): number { return this.combine && this.large && this.tool!.open > 0.3 ? 1.6 : 0; }
  /** Where a combine's spout is, and the bushels a second that come out of it. */
  get auger(): Auger | null { return !this.combine ? null : this.large ? BIG_AUGER : AUGER; }
  get spout(): Auger | null { return this.auger ?? this.tool?.rig.spout ?? null; }
  get pours(): number { return this.large ? SERVICE.bigUnload : SERVICE.unload; }
  /** What the job it's on takes, with the tool it has. */
  get how(): Work { return workOf(this.op, this.tool?.rig); }
  /** Meters a second at a job, doing so many at once, before wear. */
  pace(op: Op, rig?: Rig | null, by = this.hand): number { return workOf(op, rig).speed * this.tug(op, rig) * paceOf(by, op); }
  /** Meters a second on the road. */
  get road(): number { return this.spec.roadSpeed * hurry(this.hand); }
  /** Heavy tillage goes faster behind more horsepower, and burns more. */
  tug(op: Op, rig?: Rig | null): number { return (op === "plow" || op === "disc") && rig?.heavy ? this.spec.grunt : 1; }
  /** Where a tractor would be, going the way its tool points. Some swing. */
  get toolPose(): Pose { const p = this.tool; return p?.frame ? ahead(p.frame, 2 * p.pin) : this.pose; }
  /** Something it can take off: not the combine's head. */
  get towing(): Tool | null { return this.combine ? null : this.tool; }
  /** Is it on turned ground? */
  get onPlowed(): boolean { return this.farm.soils.some((s) => s.at(this.pose.x, this.pose.z) === PLOWED); }
  /** Tightest turn it takes on a route. A wagon needs more room. */
  /** What a route has to leave room for. */
  get shape(): Shape {
    const tool = this.combine ? null : this.tool;
    if (!this.cut || this.cut.tool !== tool) { const s = shapeOf(this.spec, tool); this.cut = { tool, shape: s, size: Math.max(this.spec.nose, this.spec.tail, tool ? tool.rig.tail : 0, s.tow ? s.tow.pin + s.tow.tongue + Math.max(...s.tow.body.at.map(Math.abs)) + s.tow.body.r : 0) + 1.5 }; }
    const { shape } = this.cut;
    if (this.reach) return { ...shape, half: 3.3 };
    return shape.tow && tool ? { ...shape, tow: { ...shape.tow, now: tool.trails ? tool.pose : tool.frame } } : shape;
  }
  private cut: { tool: Tool | null; shape: Shape; size: number } | null = null;
  /** Meters around it that it could be in within the time it takes to stop. */
  get around(): number { const v = Math.abs(this.speed); if (!this.cut) void this.shape; return this.cut!.size + 4 + v * 1.4 + (v * v) / (4.8 * this.spec.accel); }
  /** Where it's about to be along its path: as far as it would take to stop, and a bit. The first is where it is. `ease` leaves some space around it, and `sooner` looks that many seconds further. */
  coming(reverse: boolean, ease = 1, sooner = 0): Solid[] {
    const { path, spec: { nose, tail }, reach } = this, half = Math.max(this.spec.half, this.combine || !this.tool || this.tool.trails || this.tool.rig.pin ? 0 : this.tool.rig.half), v = Math.abs(this.speed), far = this.along + 1.5 + v * (0.4 + sooner) + (v * v) / (4.8 * this.spec.accel), back = this.tool && !this.tool.trails && !this.tool.rig.pin && !this.combine ? this.tool.tail : tail, out: Solid[] = [];
    if (!path) return out;
    const { tow } = this.shape;
    let at = tow?.now ?? null, from: Pt = this.pose;
    const { lane, pose } = this, over = lane ? (pose.z - lane.z) * Math.cos(lane.h) - (pose.x - lane.x) * Math.sin(lane.h) : 0;
    for (let i = 0, next = this.along, n = path.length - 1; i <= n && next <= far; i++) if (path[i]!.s >= next || i === n) {
      // Off to one side of its path if it's pulled over.
      const q = path[i]!, p = { x: q.x - Math.sin(q.h) * over, z: q.z + Math.cos(q.h) * over, h: q.h };
      out.push(solid(p.x, p.z, p.h, [-back - (reverse ? 0.4 * ease : 0), -half - 0.15 * ease, nose + (reverse ? 0 : 0.4 * ease), half + 0.15 * ease], ""));
      if (reach) out.push(solid(p.x, p.z, p.h, [nose - 1.6, -3.3 - 0.1 * ease, nose + 0.4 * ease, 3.3 + 0.1 * ease], ""));
      next += out.length < 3 ? 0.5 : 0.9;
      if (tow && at && !reverse) {
        at = towed(tow, at, p, apart(p, from)); from = p;
        out.push(solid(at.x, at.z, at.h, tow.eases ? [2 * tow.pin - this.tool!.rig.tail, -this.tool!.rig.half, 2 * tow.pin - 1.2, this.tool!.rig.half] : [this.tool!.reach - this.tool!.rig.tail + 0.1, -this.tool!.rig.half, this.tool!.rig.box[3], this.tool!.rig.half], ""));
      }
    }
    return out;
  }
  /** Where a wagon would be with the machine in another pose close by. */
  trailed(p: Pose): Pose { const { tow } = this.shape; return tow?.now ? towed(tow, tow.now, p, apart(p, this.pose)) : this.tool!.pose; }
  /** Is a straight line clear for `d` meters, with whatever it has on? */
  private clearLine(from: Pose, d: number): boolean { const { farm, shape } = this; return farm.roads.room.among(farm.others(this), () => farm.roads.fits(shape, straight(from, d), -0.05, shape.tow && straightBehind(shape.tow, from))); }
  get radius(): number { return Math.max(this.tool?.rig.turn ?? 0, this.spec.turnRadius); }
  /** The combine wants a wagon, or has one under the spout: its beacons turn. */
  get signaling(): boolean { return this.calling || this.pouring || this.meet !== null; }
  get busy(): boolean { return this.job !== null; }
  /** How good a part is, 0 to 1. Null if it isn't here: shares belong to the plow. */
  condition(p: PartId): number | null { return p === "shares" ? this.plow?.shares ?? null : this.parts[p]; }

  /** Pulling power, 0 to 1, after wear. */
  get power(): number { return this.pull(this.cutting); }
  /** The same for any job, or none, and any set of parts. */
  pull(cutting: Op | null, p: Parts = { ...this.parts, shares: this.plow?.shares ?? 1 }): number {
    let v = 0.68 + 0.32 * Math.min(1, p.filter / 0.5);
    if (p.oil <= 0) v *= 0.45;
    if (p.tires < 0.3) v *= 0.9;
    if (cutting === "plow") v *= 0.7 + 0.3 * Math.min(1, p.shares / 0.5);
    return v;
  }

  get fuelPerHour(): number {
    const base = !this.engineOn ? 0 : this.cutting ? workOf(this.cutting, this.tool?.rig).fuel * this.tug(this.cutting, this.tool?.rig) : Math.abs(this.speed) > 0.3 ? this.spec.fuelRoad : this.spec.fuelIdle;
    return this.burn(base);
  }
  /** A rate of fuel use, made worse by old oil. */
  burn(rate: number, oil = this.parts.oil): number { return rate * (1 + 0.45 * (1 - oil) ** 2) * thirst(this.hand); }

  // ---- Taking orders --------------------------------------------------------

  /** Is this machine made for it? */
  can(o: Order): boolean {
    if (o.kind === "hitch") { const p = this.farm.tools.find((q) => q.id === o.tool); return p ? this.pulls(p) : !this.combine; }
    if (this.combine) return o.kind === "harvest" || (!isFieldwork(o) && !["haul", "sell", "cattle", "refill", "hitch", "drop", "stow"].includes(o.kind));
    return !["harvest", "swap", this.truck ? "haul" : "refill"].includes(o.kind) && !(this.truck && isFieldwork(o));
  }

  /** Do this now, or after everything else if `later`. */
  give(o: Order, later = false): void {
    if (!this.can(o)) return;
    if (this.driving) this.letGo();
    if (!later) {
      // Already on it? Carry on rather than start over.
      const was = this.order;
      if (was && was.kind === o.kind && "field" in o && "field" in was && o.field === was.field && !((o.kind === "plant" || o.kind === "feed") && o.crop !== (was as FieldOrder).crop) && !(o.kind === "haul" && was.kind === "haul" && o.to !== was.to) && (o.tool === undefined || o.tool === (was.tool ?? this.tool?.id))) { this.queue.length = 0; this.version++; return; }
      this.stop();
    }
    this.queue.push(o);
    this.version++;
    if (!this.job) this.next();
  }

  /** Do this first, then go back to the list. */
  detour(o: Order): void {
    const rest = [...(this.order ? [this.order] : []), ...this.queue].filter((q) => JSON.stringify(q) !== JSON.stringify(o));
    this.give(o);
    this.queue.push(...rest);
    this.version++;
    if (!this.job) this.next();
  }
  /** Is a job like this on its list, or under way? */
  has(is: (o: Order) => boolean): boolean { return (this.order !== null && is(this.order)) || this.queue.some(is); }

  /** Take a job off the list before it starts. */
  forget(i: number): void { if (this.queue.splice(i, 1).length) this.version++; }

  private next(): void {
    const did = this.order, { crew } = this.farm;
    let o = this.queue.shift() ?? null;
    // Some put things away without being told.
    if (!o && did && byDay(did.kind) && this.hand?.habit === "tidy") o = { kind: "home" };
    this.reset();
    this.order = o;
    this.version++;
    if (!o) { this.hand = null; return; }
    if (this.tool) this.tool.wantDown = false;
    this.job = this.carryOut(o);
    // Someone else was asked for, so whoever's in it gets out, unless the other one can't come.
    if (this.hand && o.by && o.by !== this.hand.id) { const was = this.hand; this.hand = null; if (!crew.pick(this, o) && crew.hand(o.by) && crew.seat(crew.hand(o.by)!)?.order?.kind === "haul") this.hand = was; }
    if (!this.staffed()) return;
    this.advance(0); // run to the first wait
    if (this.stalled && this.order) this.farm.notice(`${this.name} is out of fuel.`, "warn");
  }

  /** Is there someone to carry it out? If not, look for someone. Just moving out of the way takes nobody. */
  private staffed(): boolean {
    if (!this.unmanned) return true;
    const got = this.farm.crew.board(this);
    if (got) this.waiting = null; else this.wait("Waiting for a driver");
    return got;
  }
  /** The driver's gone. Leave the machine where it stands, with its list to be picked up by the next one. */
  startAgain(): void {
    const rest = [...(this.order ? [this.order] : []), ...this.queue], did = this.field ? this.acres - this.jobAcres : this.carried;
    this.queue.length = 0;
    if (this.tool) this.tool.wantDown = false;
    this.reset();
    this.hand = null; this.speed = 0; this.carried = did;
    this.queue.push(...rest);
    this.next();
  }

  private advance(dt: number): void { if (this.job?.next(dt).done) this.next(); }

  private reset(): void {
    if (this.order?.kind === "cattle" || this.tool?.door) { this.farm.herd?.letGo(); if (this.tool) this.tool.door = false; }
    if (this.pass) this.pass.by = null;
    this.job = null; this.order = null; this.path = null; this.thinking = null; this.field = null; this.pass = null; this.work = null; this.waiting = null; this.bound = null; this.fetching = null; this.hitching = null; this.berth = null; this.lane = null;
    this.held = this.barge = this.stood = 0; this.blocker = this.whom = null;
    this.farm.money += this.owed; this.owed = 0; // not done, so not charged
    this.calling = this.pouring = this.ready = this.full = this.rained = this.resting = this.shifting = false; this.idled = 0; this.server = this.meet = null;
    this.holding = false;
    for (const t of this.farm.tractors) {
      if (t.server === this) { t.server = null; t.pouring = false; t.work = null; }
      if (t.fueler === this) { t.fueler = null; t.holding = false; t.work = null; }
    }
  }

  /** Drop everything and stand still. */
  stop(): void {
    this.queue.length = 0;
    this.version++;
    if (!this.job) return;
    if (this.tool) this.tool.wantDown = false;
    if (this.field) this.noteWork(this.field);
    this.reset();
    this.hand = null;
    this.speed = 0;
  }

  takeWheel(): void {
    if (this.driving) return;
    this.farm.driver?.letGo();
    this.stop();
    this.at = null;
    this.farm.driver = this;
    this.farm.crew.tookWheel();
    this.handAcres = this.acres;
    this.input.throttle = this.input.steer = 0;
  }

  letGo(): void {
    if (!this.driving) return;
    this.farm.driver = null;
    this.speed = 0;
    if (this.tool) this.tool.wantDown = false;
    const turned = this.acres - this.handAcres;
    if (turned > 0.1) this.write(`Worked ${turned.toFixed(1)} acres by hand.`);
  }

  toggleTool(): void { if (this.driving && this.tool && !this.tool.trails) this.tool.wantDown = !this.tool.wantDown; }

  /** A tool close enough, and lined up well enough, to hook on by hand. */
  get toolHere(): Tool | null {
    if (this.tool || Math.abs(this.speed) > 1.2) return null;
    return this.farm.tools.find((p) => !p.by && this.pulls(p) && apart(p.hitch, this.pose) < 1.5 && Math.abs(wrapPi(this.pose.h - p.pose.h)) < 0.4) ?? null;
  }
  /** The service a hand-driven tractor has pulled up to. */
  get beside(): Building | null {
    if (!this.driving || Math.abs(this.speed) > 0.6) return null;
    return this.farm.buildings.find((b) => KINDS[b.kind].spot && apart(spotOf(b, this.spout), this.pose) < 5) ?? null;
  }

  attach(p: Tool): void {
    this.tool = p;
    p.by = this; p.frame = null;
    p.wantDown = false;
    this.farm.emit({ type: "hitched", tractor: this });
  }

  /** Set the tool down right here. */
  private unhook(): void {
    const p = this.towing;
    if (!p) return;
    if (!p.trails) p.pose = { ...this.pose };
    p.by = null; p.frame = null;
    p.wantDown = true;
    this.tool = null;
  }

  // ---- Jobs: each `yield` waits for the next tick ---------------------------

  private *carryOut(o: Order): Job {
    const farm = this.farm, building = "building" in o ? farm.buildings.find((b) => b.id === o.building) : undefined;
    if ("building" in o && !building) return;
    if (o.kind !== "fix" && o.kind !== "paint" && o.kind !== "swap" && !(o.kind === "use" && building === this.at)) this.at = null;
    switch (o.kind) {
      case "move":
        // Roll straight through to the next stop, if there is one.
        yield* this.travel(o, this.queue[0]?.kind === "move");
        break;
      case "plow": case "disc": case "feed": case "plant": case "spray": case "harvest": yield* this.fieldwork(o.kind, farm.soil(o.field), o.crop, o.tool); break;
      case "haul": yield* this.haul(farm.soil(o.field), o.to); yield* this.leavePit(); break;
      case "sell": { const b = farm.buildings.find((q) => q.id === o.from); if (b) yield* this.sellFrom(b); yield* this.leavePit(); break; }
      case "cattle": yield* this.cattle(o); if (!this.queue.length) yield* this.pullAhead(16); break;
      case "use":
        yield* this.goTo(building!);
        yield* this.serve(building!);
        if (!this.queue.length && KINDS[building!.kind].service !== "shop") yield* this.pullAhead(this.tool?.trails ? 20 : 14);
        break;
      case "refill": { const t = farm.tractors.find((q) => q.id === o.who); if (t && t !== this) yield* this.refill(t); if (!this.queue.length) yield* this.goHome(); break; }
      case "fix": if (yield* this.toShop()) yield* this.repair(o.parts); break;
      case "paint": if (yield* this.toShop()) yield* this.repaint(o.color); break;
      case "swap": yield* this.swapHead(o.head); break;
      case "park": yield* this.park(building!, o.bay); break;
      case "hitch": { const p = farm.tools.find((q) => q.id === o.tool); if (p && p !== this.tool) yield* this.backOnto(p); break; }
      case "drop": yield* this.fold(); this.unhook(); yield* this.comeOut(); if (!this.queue.length) yield* this.pullAhead(10); break;
      case "stow": yield* this.empty(); yield* this.putAway(); yield* this.comeOut(); if (!this.queue.length) yield* this.pullAhead(10); break;
      case "home": yield* this.empty(); yield* this.putAway(); yield* this.goHome(); break;
    }
  }

  /** Is there room to drive a path from here, with whatever it has on? */
  private canGo(path: PathPoint[]): boolean {
    const { farm, shape } = this, { roads } = farm;
    return roads.room.among(farm.others(this), () => roads.fits(shape, path, Math.min(0.2, roads.slack(shape, this.pose) - 0.05)));
  }

  /** Work at a route, a bit each step. */
  private *think(to: Pt, way: Generator<void, PathPoint[], void>): Generator<void, PathPoint[], number> {
    for (;;) {
      const r = way.next();
      this.thinking = r.done ? null : to;
      if (r.done) return r.value;
      yield;
    }
  }
  /** Where it's working out how to get to, if that's taking a moment. */
  thinking: Pt | null = null;

  /** Work out a route, or wait a while for one to open up. Null if there's no way there. */
  private *findWay(to: Pt & { h?: number }, only = false): Generator<void, PathPoint[] | null, number> {
    const { farm } = this, { roads } = farm;
    for (let tries = 0; ; tries++) {
      const path = yield* this.think(to, farm.routing(this, to));
      if (!roads.forced || tries > 4) { this.waiting = null; return path; }
      if (only) return null;
      const idle = farm.tractors.filter((o) => o !== this && o.parked && !o.stalled && !farm.shedAt(o.pose) && Math.min(apart(o.pose, this.pose), apart(o.pose, to)) < 25);
      if ((this.order?.kind === "move" || this.order?.kind === "home") && (!idle.length || tries > 1)) { this.waiting = null; farm.notice(`${this.name} can't find a way there.`, "warn"); return null; }
      if (tries === 1) farm.notice(`${this.name} can't get through. Something's in the way.`, "warn");
      this.wait("Looking for a way through");
      for (const o of idle) o.clearOff();
      for (let t = 0; t < 10 * (tries + 1); ) t += yield;
    }
  }

  private *travel(to: Pt & { h?: number }, coast = false, vmax: number = this.road, until?: () => boolean): Job {
    yield* this.comeOut();
    // Fold up to leave a field, or to go anywhere else.
    const soil = this.field;
    if (!soil || depthIn(soil.field, this.pose) < -12 || depthIn(soil.field, to) < -12) yield* this.fold();
    for (let tries = 0, by: Tractor | null = null; ; tries++) {
      // There may be no way round whoever that was, and then there's only waiting.
      let path: PathPoint[] | null = by && (yield* this.think(to, this.farm.routing(this, to, by)));
      const round: boolean = !by || !this.farm.roads.forced;
      // Each stuck behind the other, one of them has to back off and let the other by. If that one's boxed in, it's up to the other.
      // Whoever has no row to work goes first: the other can't leave its own.
      if (by && !round && tries > 1 && (tries > 4 || (!this.pass && (by.pass !== null || this.id > by.id))) && [false, true].some((back) => this.farm.inTheWay(by!, back) === this)) {
        yield* this.moveAside(by);
        for (let t = 0; t < 12; ) t += yield;
        by = null;
        continue;
      }
      // Too close to something parked to get round it: back up a little and have another go.
      if (by && by.parked && tries > 1 && !this.tool?.trails && this.clearLine(this.pose, -4)) {
        yield* this.follow(straight(this.pose, -4), this.spec.reverseSpeed, { reverse: true, patience: 5 });
        path = null;
      }
      if (!path || !round) path = yield* this.findWay(to, until !== undefined);
      if (!path) return;
      by = null;
      // Others may be finding their way meanwhile, so note now how this one went.
      const forced = this.farm.roads.forced;
      // Where it changes between going ahead and backing up, it stops first.
      for (let i = 0; !by && i < path.length - 1; ) {
        const back: boolean = path[i + 1]!.back ?? false;
        let j = i + 1;
        while (j < path.length - 1 && (path[j + 1]!.back ?? false) === back) j++;
        const leg: PathPoint[] = i || j < path.length - 1 ? path.slice(i, j + 1).map((p) => ({ ...p, s: p.s - path[i]!.s })) : path;
        by = yield* this.follow(leg, back ? this.spec.reverseSpeed : vmax, { reverse: back, coast: coast && j === path.length - 1, until, patience: forced ? Infinity : 5 + Math.min(tries, 8) * 4 });
        if (until?.()) return;
        i = j;
      }
      if (!by) return;
    }
  }

  /** Stand still while a wide tool folds up for the road, or with `out`, opens up to work. */
  private *fold(out = false): Job {
    const p = this.tool;
    if (!p?.rig.folds) return;
    p.wantOpen = out; p.wantDown = false;
    while (p.open !== Number(out)) { this.wait(`${out ? "Unfolding" : "Folding up"} the ${p.called}`); yield; }
    this.waiting = null;
  }

  /** Get clear of a shed, or of a tool just set down, before turning. */
  private *comeOut(): Job {
    const p = this.pose, shed = this.farm.buildings.find((b) => { if (!KINDS[b.kind].bays) return false; const { f, s } = into(b, p.x, p.z), k = KINDS[b.kind]; return Math.abs(s) < k.w / 2 && f > -k.d / 2 && f < k.d / 2 + 2; });
    if (shed) {
      const far = wayOut(shed, p) + (this.tool?.reach ? this.tool.reach + 1 : 0), facing = Math.cos(p.h - shed.h);
      if (facing > 0.7) yield* this.follow(straight(p, far), this.spec.turnSpeed);
      else if (facing < -0.7) yield* this.follow(straight(p, -far), this.spec.reverseSpeed, { reverse: true });
    } else if (!this.tool && this.farm.tools.some((q) => !q.by && apart(q.hitch, p) < 2)) yield* this.pullAhead(7);
  }

  /** Done for now, so make room at the bins or the elevator for the next wagon. */
  private *leavePit(): Job {
    if (!this.queue.length && this.farm.buildings.some((b) => KINDS[b.kind].service === "grain" && apart(spotOf(b), this.pose) < 6)) yield* this.pullAhead(20);
  }

  private *pullAhead(d: number): Job {
    for (; d > 2; d -= 3) {
      const path = straight(this.pose, d);
      if (!this.canGo(path)) continue;
      this.at = null;
      yield* this.follow(path, this.spec.turnSpeed, { patience: 6 });
      return;
    }
  }

  /** Get a kind of tool on the back, or one in particular, putting away whatever's there. False if there isn't one to be had. */
  private *fetch(kind: ToolKind, want?: number): Generator<void, boolean, number> {
    const farm = this.farm;
    if (!farm.tools.some((q) => q.id === want && q.kind === kind && this.pulls(q))) want = undefined;
    const right = (q: Tool | null): boolean => q?.kind === kind && (want === undefined || q.id === want);
    if (right(this.tool)) return true;
    let p = farm.freeTool(this, kind, want);
    if (!farm.tools.some((q) => q.kind === kind && this.pulls(q))) { farm.notice(`There's no ${TOOLS[kind].name} here that ${this.name} can pull.`, "warn"); return false; }
    if (!p) {
      // Put down what we have, so two tractors never wait on each other.
      yield* this.putAway();
      while (!(p = farm.freeTool(this, kind, want))) {
        // Someone just sitting there with one gives it up. Otherwise wait for them to finish.
        farm.tractors.find((o) => o !== this && right(o.tool) && this.pulls(o.tool!) && !o.busy && !o.driving && !o.stalled)?.give({ kind: "drop" });
        // Whoever has one, or is on the way to get one. Someone at work with it will be done sooner than someone who isn't.
        const has = farm.tractors.filter((o) => o !== this && ((right(o.tool) && this.pulls(o.tool!)) || (right(o.fetching) && this.pulls(o.fetching!)))).sort((q, o) => Number(o.busy && !o.unmanned) - Number(q.busy && !q.unmanned))[0] ?? null;
        this.wait(want === undefined ? `Waiting for a ${TOOLS[kind].name}` : `Waiting for the ${farm.tools.find((q) => q.id === want)!.name.toLowerCase()}`, has);
        yield;
      }
      this.waiting = null;
    }
    yield* this.backOnto(p);
    return this.tool === p;
  }

  private *backOnto(p: Tool): Job {
    this.fetching = p;
    yield* this.putAway();
    if (p.by) { this.fetching = null; this.farm.notice(`${p.by.name} already has that ${p.rig.name}.`, "warn"); return; }
    // One at a time where tools stand side by side.
    for (let o; (o = this.farm.tractors.find((q) => q !== this && q.hitching && apart(q.hitching.pose, p.pose) < 14)); ) { this.wait(`Waiting for ${o.name} to hitch up`, o); yield; }
    this.waiting = null;
    this.hitching = p;
    const shed = this.farm.shedAt(p.pose);
    yield* this.backTo(p.hitch, shed ? wayOut(shed, p.hitch) : HITCH_APPROACH);
    this.fetching = null;
    if (p.by) { this.hitching = null; return; }
    this.attach(p);
    for (let t = 0; t < 0.9; ) t += yield;
    if (p.trails) { if (shed) yield* this.comeOut(); else yield* this.pullAhead(14); }
    this.hitching = null;
  }

  /** Pull up in front of a spot, then back onto it. */
  private *backTo(spot: Pose, room: number): Job {
    // From as far out as there's room for. A shed's own front is always kept clear, but whatever's on the back has to swing in front of it.
    const most = room, { roads } = this.farm;
    if (this.farm.shedAt(spot)) roads.room.among(this.farm.others(this), () => { for (let d = 4; d >= 0 && room === most; d--) if (roads.slack(this.shape, ahead(spot, most + d), null) > 0.8) room = most + d; });
    else while (room > most * 0.6 && !this.clearLine(spot, room)) room -= 1;
    const front = ahead(spot, room);
    yield* this.travel(front);
    yield* this.follow(straight(front, -room), this.spec.reverseSpeed, { reverse: true });
  }

  /** Grain aboard goes to a bin, and cattle to the pasture, before anything's put away. */
  private *empty(): Job { if (this.tool?.stock.length) yield* this.letOut(false); while ((this.tool?.grain ?? 0) > 0.5) yield* this.deliver(this.farm.store(this)); }

  /** Park on its own spot, or close by if someone else is on it. */
  private *goHome(): Job {
    const farm = this.farm, spot = farm.spotFor(this, this);
    if (!spot || (apart(this.pose, spot) < 0.5 && Math.cos(this.pose.h - spot.h) > 0.99)) return;
    const shed = farm.shedAt(spot);
    if (shed) { this.berth = { building: shed.id, bay: bayAt(shed, spot) }; yield* this.backTo(spot, wayOut(shed, spot)); }
    else yield* this.travel(spot);
  }

  /** Take the tool back where it lives, or near there if something's on its spot. */
  private *putAway(): Job {
    const p = this.towing;
    if (!p) return;
    const farm = this.farm, home = farm.spotFor(p, this);
    if (home) {
      const wagon = p.trails, spot = wagon ? ahead(home, p.reach) : home, shed = farm.shedAt(home), from = ahead(spot, -14);
      // Wagons are easier to pull through to their place than to back there, if there's a way in from behind.
      if (wagon && !shed && this.clearLine(from, 14)) { yield* this.travel(from); yield* this.follow(straight(from, 14), this.spec.turnSpeed); }
      else yield* this.backTo(spot, (shed ? wayOut(shed, spot) : HITCH_APPROACH) + (wagon ? p.reach + 1 : 0));
    }
    this.unhook();
    for (let t = 0; t < 0.6; ) t += yield;
  }

  /** Wait your turn, then pull up. */
  private *goTo(b: Building, load = false): Job {
    if (this.at === b) return;
    // To load up, the middle of the wagon goes under the spout. To unload, its own spout goes over the hopper.
    const farm = this.farm, spot = spotOf(b, load ? { ahead: -this.tool!.reach, side: 1.75 } : this.spout);
    let t = 0;
    for (;;) {
      const o = farm.tractors.find((q) => q !== this && (q.at === b || q.bound === b));
      if (!o) break;
      // Drive over and wait there, not wherever it happens to be.
      if (!t && apart(this.pose, spot) > 60) {
        const taken = farm.tractors.filter((q) => q !== this).flatMap((q) => [q.pose, ...(q.path ? [q.path[q.path.length - 1]!] : [])]);
        const line = [30, 44].map((d) => ahead(spot, -d)).map((p) => farm.roads.standable(p.x, p.z)).find((p) => p && !taken.some((q) => apart(q, p) < 10));
        if (line) { yield* this.travel(line); t = 0.01; continue; }
      }
      this.wait(`Waiting for ${o.name} at the ${KINDS[b.kind].name.toLowerCase()}`, o);
      // Nobody's in that seat: move it along.
      if (o.at === b && o.parked && t > 2) o.clearOff();
      t += yield;
    }
    this.waiting = null;
    this.bound = b;
    const run = (this.tool?.reach ?? 0) > 7 ? 16 : 9, from = ahead(spot, -run);
    // Grain spots want a straight run in, so the wagon ends up square to the hopper.
    if (KINDS[b.kind].service === "grain" && this.clearLine(from, run)) { yield* this.travel(from); yield* this.follow(straight(from, run), this.spec.turnSpeed); }
    else yield* this.travel(spot);
    this.bound = null;
    this.at = b;
  }

  clearOff(): void { this.at = null; this.job = this.order ? this.shift(this.order) : this.moveAside(); this.shifting = true; this.advance(0); }
  /** Move over, with a job still waiting for a driver, and then wait some more. */
  private *shift(o: Order): Job { yield* this.moveAside(); this.shifting = false; yield; yield* this.carryOut(o); }

  /** Make room for someone: straight ahead if that's open, or else to the nearest spot it can get to. */
  private *moveAside(by: Tractor | null = null): Job {
    const from = { ...this.pose };
    if (!by) yield* this.pullAhead(16);
    if (apart(this.pose, from) > 6) return;
    let tries = 0;
    for (const d of [12, 18, 26]) for (let i = 0; i < 8; i++) {
      // Off to the sides first, then ahead and behind.
      const h = from.h + (Math.PI / 4) * [2, 6, 1, 7, 3, 5, 0, 4][i]!, at = ahead({ x: from.x, z: from.z, h }, d), to = this.farm.openSpot(this, at.x, at.z);
      if (!to || apart(to, at) > 3 || (by && apart(to, by.pose) < 12)) continue;
      const path = yield* this.think(to, this.farm.routing(this, to));
      if (!this.farm.roads.forced) { yield* this.travel(to, false, this.spec.turnSpeed, () => false); return; }
      if (!path.length || ++tries > 3) return;
    }
  }

  private *toShop(): Generator<void, boolean, number> {
    const b = this.at?.kind === "shop" ? this.at : this.farm.nearest(this, "shop");
    if (!b) return false;
    yield* this.goTo(b);
    return true;
  }

  private *serve(b: Building): Job {
    const s = KINDS[b.kind].service;
    if (s === "fuel") yield* this.refuel();
    if (s === "wash") yield* this.wash();
    if (s === "grain") { const p = this.tool; if ((p?.grain ?? 0) < 0.5) this.farm.notice(`${this.name} has no grain to unload.`); else if (this.farm.roomIn(b, p!.crop) > 0.01 || (b.crop ?? "corn") === p!.crop) yield* this.dump(b); else this.farm.notice(`The ${KINDS[b.kind].name.toLowerCase()} ${b.kind === "bins" ? "have" : "has"} ${b.crop ?? "corn"} in ${b.kind === "bins" ? "them" : "it"}. Take the ${p!.crop} somewhere else.`, "warn"); }
    if (s === "shop") this.farm.notice(`${this.name} is in the shop. Pick what to fix.`);
  }

  private *refuel(): Job {
    const farm = this.farm, start = this.fuel + this.bed, full = this.spec.tankGal + (this.truck ? BED_TANK : 0), room = full - start;
    if (room < 0.3) return;
    if (farm.money <= 0) { farm.notice("No money for fuel.", "warn"); return; }
    while (this.fuel + this.bed < full - 0.001 && farm.money > 0.01) {
      const own = this.fuel < this.spec.tankGal - 0.001, left = full - this.fuel - this.bed;
      this.work = { kind: "fuel", label: own ? "Refueling" : "Filling the bed tank", done: 1 - left / room, left: left / SERVICE.gallonsPerSecond };
      const gal = Math.min(SERVICE.gallonsPerSecond * (yield), own ? this.spec.tankGal - this.fuel : BED_TANK - this.bed, farm.money / PRICES.fuelPerGal);
      if (own) this.fuel += gal; else this.bed += gal;
      farm.money -= gal * PRICES.fuelPerGal;
    }
    this.work = null;
    this.warnedFuel = false;
    this.write(`Took on ${(this.fuel + this.bed - start).toFixed(1)} gallons.`);
    farm.notice(`${this.name} is fueled up.`, "good");
  }

  /** Drive fuel out to another machine, wait for it to stop, and fill it up where it stands. */
  private *refill(to: Tractor): Job {
    const farm = this.farm, still = (): boolean => Math.abs(to.speed) < 0.05 && (to.holding || to.stalled || !to.busy || to.unmanned), short = (): number => to.spec.tankGal - to.fuel;
    if (this.tool) { yield* this.empty(); yield* this.putAway(); }
    if (short() < 1) { farm.notice(`${to.name} has plenty of fuel.`); return; }
    if (this.bed < Math.min(BED_TANK - 1, short())) { const tank = farm.nearest(this, "fuel"); if (tank) { yield* this.goTo(tank); yield* this.refuel(); this.at = null; } }
    if (this.bed < 1) { farm.notice(`${this.name} has no fuel to bring.`, "warn"); return; }
    if (!still() && to.field) { const p = farm.waitingSpot(this, to.field); if (p) yield* this.travel(p); }
    to.fueler = this;
    while (!still()) { this.wait(`Waiting for ${to.name} to stop`, to); yield; }
    this.waiting = null;
    // Come alongside from the front, clear of whatever's folded out behind a tractor. A combine's wide end is the front.
    const wide = to.spec.half + this.spec.half + 1, spots = [1, -1].map((s): Pose => to.combine ? beside(to.pose, -3, s * wide) : { ...beside(to.pose, 5, s * wide), h: to.pose.h + Math.PI });
    const cost = (p: Pose): number => apart(p, this.pose) + (farm.roads.poseBlocked(p) ? 1e4 : 0) + ([0, 5, -9].some((d) => { const q = ahead(p, d); return farm.soils.some((g) => g.at(q.x, q.z) === PLANTED); }) ? 1e3 : 0);
    const spot = cost(spots[0]!) < cost(spots[1]!) ? spots[0]! : spots[1]!;
    if (cost(spot) >= 1e4) { farm.notice(`${this.name} can't get alongside ${to.name}.`, "warn"); return; }
    yield* this.travel(ahead(spot, -9)); yield* this.follow(straight(ahead(spot, -9), 9), this.spec.turnSpeed);
    const need = Math.min(this.bed, short());
    let did = 0;
    to.holding = true;
    while (did < need - 0.01 && still() && this.bed > 0.01) {
      const left = (need - did) / SERVICE.gallonsPerSecond, done = did / need;
      this.work = { kind: "fuel", label: `Filling up ${to.name}`, done, left }; to.work = { kind: "fuel", label: "Refueling", done, left };
      const gal = Math.min(SERVICE.gallonsPerSecond * (yield), need - did, this.bed, short());
      if (gal <= 0) break;
      this.bed -= gal; to.fuel += gal; did += gal;
    }
    this.work = to.work = null; to.fueler = null; to.holding = to.warnedFuel = false;
    if (did > 1) { to.write(`Took on ${did.toFixed(1)} gallons from ${this.name}.`); farm.notice(`${this.name} filled up ${to.name}.`, "good"); }
    yield* this.pullAhead(12);
  }

  /** Stand still while the pickup comes over and fills it up. */
  private *holdFor(truck: Tractor): Job {
    let met = this.fueler !== null;
    this.holding = true;
    while (truck.order?.kind === "refill" && truck.order.who === this.id && !truck.stalled && !(met && !this.fueler)) { met ||= this.fueler !== null; if (this.work) this.waiting = null; else this.wait(`Waiting for ${truck.name} to bring fuel`, truck); yield; }
    this.holding = false; this.waiting = null;
  }

  private *wash(): Job {
    const plow = this.towing, level = this.dirt.level, total = SERVICE.washBase + SERVICE.washPerDirt * Math.max(level, plow?.dirt.level ?? 0), split = plow ? 0.62 : 1;
    if (Math.max(level, plow?.dirt.level ?? 0) < 0.02) return;
    for (let t = 0; t < total; t += yield) {
      const done = t / total;
      this.work = { kind: "wash", label: "Washing", done, left: total - t };
      if (done < split) this.dirt.rinse(1 - (done / split) * 1.05);
      else plow?.dirt.rinse(1 - ((done - split) / (1 - split)) * 1.05);
    }
    this.work = null;
    this.dirt.clear();
    plow?.dirt.clear();
    this.write("Washed down to the paint.");
    this.farm.notice(`${this.name} is spotless.`, "good");
  }

  /** Why a part can't be replaced, or null if it can. */
  whyNotFix(p: PartId): string | null {
    const c = this.condition(p);
    if (c === null) return "Bring the plow along to change its shares.";
    if (c > 0.95) return "Good as new.";
    return this.farm.money < PART_INFO[p].price ? "Not enough money." : null;
  }

  private *repair(parts: PartId[]): Job {
    const fixed: string[] = [];
    for (const [i, p] of parts.entries()) {
      const no = this.whyNotFix(p), info = PART_INFO[p];
      if (no) { if (this.farm.money < info.price) this.farm.notice(`${info.name}: ${no}`, "warn"); continue; }
      this.farm.money -= this.owed = info.price;
      for (let t = 0; t < info.seconds; t += yield) this.work = { kind: "shop", label: info.doing + (parts.length > 1 ? ` (${i + 1} of ${parts.length})` : ""), done: t / info.seconds, left: info.seconds - t };
      this.work = null; this.owed = 0;
      if (p === "shares") this.plow!.shares = 1; else this.parts[p] = 1;
      this.write(`${info.job}.`);
      fixed.push(info.name.toLowerCase());
    }
    if (fixed.length) this.farm.finish(this, `Repair ${this.name}`, `${fixed.length} part${fixed.length > 1 ? "s" : ""}`, `${this.name}: ${fixed.join(", ")} good as new.`);
  }

  /** Take the header off and put the other one on. */
  private *swapHead(want: Crop): Job {
    const p = this.tool!, { head } = CROPS[want], farm = this.farm;
    if (p.cuts === want || !(yield* this.toShop())) return;
    yield* this.fold();
    for (let t = 0; t < SERVICE.swap; t += yield) {
      this.work = { kind: "shop", label: `Fitting the ${head}`, done: t / SERVICE.swap, left: SERVICE.swap - t };
      if (t > SERVICE.swap / 2) p.cuts = want;
    }
    this.work = null;
    this.write(`Fitted the ${head}.`);
    farm.notice(`${this.name} has the ${head} on.`, "good");
  }

  private *repaint(color: string): Job {
    if (this.farm.money < PRICES.paint) { this.farm.notice("Not enough money for paint.", "warn"); return; }
    this.farm.money -= this.owed = PRICES.paint;
    for (let t = 0; t < SERVICE.paint; t += yield) this.work = { kind: "paint", label: "Sanding and painting", done: t / SERVICE.paint, left: SERVICE.paint - t };
    this.work = null; this.owed = 0;
    this.paint = color;
    this.fade = 0;
    this.dirt.clear();
    this.write("Stripped, primed and repainted.");
    this.farm.notice(`Fresh paint on ${this.name}.`, "good");
  }

  private *park(b: Building, want: number | undefined): Job {
    if (!this.fits) { this.farm.notice(`${this.name} is too big for a bay.`, "warn"); return; }
    if (this.tool && (this.tool.trails || !this.tool.fits)) yield* this.putAway();
    const bay = want !== undefined && this.farm.bayFree(b, want, this) ? want : this.farm.freeBay(b, this);
    if (bay === null) { this.farm.notice(`The ${KINDS[b.kind].name.toLowerCase()} is full.`, "warn"); return; }
    const spot = bayPose(b, bay, this.deep);
    if (apart(this.pose, spot) < 1) return;
    this.berth = { building: b.id, bay };
    yield* this.backTo(spot, wayOut(b, spot));
  }

  // ---- Field work -------------------------------------------------------------

  private *fieldwork(op: Op, soil: SoilGrid, want: Crop = this.farm.cropFor(soil), tool?: number): Job {
    const farm = this.farm, name = soil.field.name.toLowerCase();
    // Planting waits for whoever has the plowing on their list. Any other job of ours can go first.
    for (let o; op === "plant" && soil.next === "plow" && (o = this.plowing(soil)); ) {
      const other = this.queue.findIndex((q) => !(q.kind === "plant" && this.farm.soil(q.field).next === "plow" && this.plowing(this.farm.soil(q.field))));
      if (other >= 0) { this.queue.splice(other + 1, 0, this.order!); return; }
      this.wait(`Waiting for ${o.name} to plow the ${name}`, o); yield;
    }
    this.waiting = null;
    // Someone may still be finishing the job before this one.
    for (let o; (o = farm.tractors.find((q) => q !== this && q.field === soil && q.op !== op)); ) { this.wait(`Waiting for ${o.name} to finish ${OPS[o.op].doing.toLowerCase()}`, o); yield; }
    this.waiting = null;
    // Better to wait here than out in the mud.
    // Whatever's in the ground already, there'll be more of the same.
    const crop = (op === "plant" || op === "feed") && !soil.share(PLANTED) && !farm.tractors.some((o) => o !== this && o.field === soil) ? want : soil.crop;
    if (!farm.whyNot(op, soil, crop)) yield* this.standBy(op, soil, crop);
    const no = farm.whyNot(op, soil, crop);
    if (no) { farm.notice(`${soil.field.name}: ${no[0]!.toLowerCase()}${no.slice(1)}.`, "warn"); return; }
    if (!(yield* this.fetch(toolFor(op, crop), tool))) return;
    if (op === "harvest") {
      if (this.tool!.crop !== crop) { yield* this.empty(); this.tool!.switchTo(crop); }
      if (this.tool!.cuts !== crop) { yield* this.swapHead(crop); this.at = null; }
    } else if (op === "plant") { soil.crop = crop; this.tool!.switchTo(crop); }
    else if (op === "feed" && !farm.tractors.some((o) => o !== this && o.field === soil)) soil.feedFor(crop);
    this.field = soil; this.op = op; this.through = false;
    soil.begin(op);
    this.far = farm.tractors.some((o) => o !== this && o.field === soil && o.op === op && !o.far);
    this.jobAcres = this.acres - this.carried; this.carried = 0;
    for (;;) {
      yield* this.standBy(op, soil, crop);
      // Days may have been skipped since the last row.
      const late = farm.outOfSeason(op, crop, soil);
      if (late) { farm.notice(`${soil.field.name}: ${late[0]!.toLowerCase()}${late.slice(1)}.`, "warn"); this.noteWork(soil); return; }
      yield* this.topUp();
      let next = this.nextPass(soil);
      if (!next) break;
      const acres = (next.length * this.width) / 4046.86;
      if (farm.money < acres * soil.costOf(op, crop)) { farm.notice(`Not enough money for ${op === "spray" ? "spray" : op === "feed" ? "fertilizer" : "seed"}. The ${name} is ${Math.round(soil.progress(op) * 100)}% ${OPS[op].past}.`, "warn"); this.noteWork(soil); return; }
      if (op === "harvest") {
        if (this.meet?.strip !== next.strip) this.meet = this.callAhead(soil, next);
      }
      if (op === "harvest" && this.shouldUnload(soil, next, acres)) { this.meet = null; yield* this.unloadCorn(soil); next = this.nextPass(soil); if (!next) break; }
      this.pass = next.strip;
      next.strip.by = this.id;
      this.nextSide = op === "plow" ? this.throwSide(soil, next) : 0;
      yield* this.lineUp(soil, next);
      yield* this.follow(next.path, this.pace(op, this.tool?.rig), { down: { from: op === "harvest" ? 0 : 0.9, to: next.length - this.how.runout } });
      next.strip.by = null;
      this.pass = null;
      if (this.full) { this.full = this.calling = false; this.waiting = null; }
      if (this.meet?.strip === next.strip) this.meet = null;
    }
    this.noteWork(soil);
    this.through = true;
    // Whoever is last calls it finished. Someone may still have a strip to do.
    const acres = soil.field.acres.toFixed(0), last = !farm.tractors.some((o) => o !== this && o.field === soil && o.op === op && !o.through);
    if (op === "harvest") {
      const picked = soil.picked;
      if (soil.done(op) && last) { soil.finish(op); farm.finish(this, `Harvest the ${name}`, `${Math.round(picked).toLocaleString("en-US")} bushels`, `${soil.field.name} is in: ${Math.round(picked).toLocaleString("en-US")} bushels, ${Math.round(picked / soil.field.acres)} an acre.`, op, soil.field.id); }
      yield* this.unloadCorn(soil);
    } else if (soil.done(op) && last) { soil.finish(op); farm.finish(this, op === "plant" ? `Plant ${crop}, ${name}` : `${OPS[op].name} the ${name}`, `${acres} acres`, `${soil.field.name} is ${OPS[op].past}. ${acres} acres${op === "plant" || op === "spray" ? ` of ${crop}` : op === "feed" ? ` for ${crop}` : ""}.`, op, soil.field.id); }
    yield* this.clearField(soil);
  }

  /** Another machine that still has a field to plow, or disc. */
  private plowing(soil: SoilGrid): Tractor | undefined { return this.farm.tractors.find((q) => q !== this && !q.stalled && q.has((o) => (o.kind === "plow" || o.kind === "disc") && o.field === soil.field.id)); }

  /** Wait for daylight and dry ground, whichever comes last. */
  private *standBy(op: Op, soil: SoilGrid, crop: Crop): Job { do { yield* this.knockOff(); yield* this.sitOut(op, soil, crop); } while (this.off); }
  /** Hours until the driver's back at it. */
  private get off(): number { return this.farm.crew.free ? 0 : offFor(this.hand, this.farm.hour); }
  /** Stop for the night, or for lunch, right where it is. */
  private *knockOff(): Job {
    if (!this.off) return;
    this.resting = true;
    for (let h; (h = this.off); ) { const at = Math.round((this.farm.hour + h) * 2) / 2 % 24; this.wait(h < 1.01 && at === 13 ? "At lunch until 1 PM" : `Stopped for the night. Back around ${Math.floor(at)}${at % 1 ? ":30" : ""} AM`); yield; }
    this.resting = false; this.waiting = null;
  }

  /** Wait for a field to dry out, if it needs to. */
  private *sitOut(op: Op, soil: SoilGrid, crop: Crop): Job {
    const farm = this.farm;
    let why = farm.tooWet(op);
    if (!why) return;
    farm.notice(`${soil.field.name}: ${why[0]!.toLowerCase()}${why.slice(1)}. ${this.name} will ${this.field ? "carry on" : "start"} ${farm.dryBy(op, true)}.`);
    this.rained = true;
    while ((why = farm.tooWet(op, true)) && !farm.outOfSeason(op, crop, soil) && (op !== "harvest" || soil.stand(farm.day))) { this.wait(`${why}. ${this.field ? "Carries on" : "Starts"} ${farm.dryBy(op, true)}`); yield; }
    this.rained = false; this.waiting = null;
  }

  /**
   * Get to the start of a pass. From the one before, that's one round turn at
   * the end of the field, a little way onto the grass if need be. Where there's
   * no room for it, or the machine's too big, it backs up to make the turn.
   */
  private *lineUp(soil: SoilGrid, next: Pass): Job {
    const { roads } = this.farm, { wheelbase, turnSpeed, reverseSpeed } = this.spec, near = apart(this.pose, next.start) < 45 && depthIn(soil.field, this.pose) > -6;
    if (near) yield* this.fold(true);
    // Of the ways round, take the short one that keeps off what's just been planted.
    const seed = (path: PathPoint[]): number => this.op === "plant" ? path.reduce((n, p, i) => n + (i && soil.at(p.x, p.z) === PLANTED ? p.s - path[i - 1]!.s : 0), 0) : 0;
    const { shape } = this, clear = (p: Pose): boolean => roads.slack(shape, p, null) > 0.1 && (!this.reach || roads.room.at(p.x + Math.cos(p.h) * 4.7, p.z + Math.sin(p.h) * 4.7) > 3.4);
    const [round, legs] = roads.room.among(near ? this.farm.others(this) : [], () => {
      const round = near && dubinsPaths(this.pose, next.start, this.radius).map((path) => ({ path, cost: path[path.length - 1]!.s + seed(path) * 4 })).sort((p, q) => p.cost - q.cost).map(({ path }) => path).find((path) => path.every((p) => {
        const nose = ahead(p, wheelbase);
        return clear(p) && depthIn(soil.field, p) > -ROUND_OUT && !(this.op === "harvest" && soil.at(nose.x, nose.z) === PLANTED);
      }));
      return [round, near && !round ? turnRound(this.pose, next.start, this.radius, (p) => {
        if (!clear(p)) return Infinity;
        // The combine steers with the wheels behind, and carries its head in front.
        const deep = Math.min(depthIn(soil.field, p), depthIn(soil.field, ahead(p, this.combine ? -wheelbase : wheelbase))), nose = ahead(p, wheelbase), corn = this.op === "harvest" && soil.at(nose.x, nose.z) === PLANTED;
        return (deep < 1 ? 2 + (1 - deep) * 3 : 0) + (corn ? 8 : 0);
      }) : null];
    });
    if (round) { yield* this.follow(round, turnSpeed + 1, { coast: true }); return; }
    if (!legs) { yield* this.travel(next.start, true, soil.has(this.pose.x, this.pose.z) ? turnSpeed + 1 : this.road); yield* this.fold(true); return; }
    for (const { path, reverse } of legs) yield* this.follow(path, reverse ? reverseSpeed : turnSpeed + 1, { reverse, coast: path === legs[legs.length - 1]!.path });
  }

  /** Go for fuel if it's getting low. */
  private *topUp(): Job {
    const farm = this.farm;
    if (this.fueler) yield* this.holdFor(this.fueler);
    if (this.fuel < this.spec.tankGal * LOW && farm.fuelTruck(this)) {
      const truck = farm.fuelTruck(this)!;
      farm.notice(`${truck.name} is bringing ${this.name} fuel.`);
      truck.give({ kind: "refill", who: this.id });
      yield* this.holdFor(truck);
    }
    const tank = farm.nearest(this, "fuel");
    if (!tank || this.fuel >= this.spec.tankGal * LOW || this.fuel <= 0 || farm.money <= PRICES.fuelPerGal * 5) return;
    farm.notice(`${this.name} is going for fuel.`);
    yield* this.goTo(tank); yield* this.refuel();
    this.at = null;
  }

  /** With nothing else to do, get off the field so nobody has to work around it. */
  private *clearField(soil: SoilGrid): Job {
    this.field = null;
    if (this.queue.length || depthIn(soil.field, this.pose) < -12) return;
    // A wagon with the last load goes first. They'd only get tangled up leaving together.
    for (let t = 0, o; t < 60 && (o = this.farm.tractors.find((q) => q !== this && q.path !== null && q.tool?.kind === "wagon" && apart(q.pose, this.pose) < 45)); t += yield) this.wait(`Letting ${o.name} go first`, o);
    this.waiting = null;
    const p = this.farm.waitingSpot(this, soil);
    if (p) yield* this.travel(p);
  }

  /** Roll the soil onto ground that's already turned, into the last open furrow. */
  private throwSide(soil: SoilGrid, { path }: Pass): number {
    const mid = path[path.length >> 1]!, wide = (this.plow!.bottoms / BOTTOMS) * PLOW_WIDTH, dx = -Math.sin(mid.h) * wide, dz = Math.cos(mid.h) * wide;
    if (soil.at(mid.x + dx, mid.z + dz) === PLOWED) return 0;
    if (soil.at(mid.x - dx, mid.z - dz) === PLOWED) return 1;
    return dx + dz < 0 !== this.far ? 0 : 1; // first pass: away from where the work is headed
  }

  private noteWork(soil: SoilGrid): void {
    const did = this.acres - this.jobAcres, w = OPS[this.op].past;
    if (did > 0.1) this.write(`${w[0]!.toUpperCase()}${w.slice(1)} ${did.toFixed(1)} acres of the ${soil.field.name.toLowerCase()}.`);
    this.jobAcres = this.acres;
  }

  /**
   * Long rows in order, then laps of the turning ground, nearest first. Harvest
   * goes the other way about: the edges come off first, to make room to turn.
   * Laps all go the same way round, with the combine's auger to the outside.
   */
  private nextPass(soil: SoilGrid, from = this.pose, but: Strip | null = null): Pass | null {
    const { back, lead, trail, runout } = this.how, reap = this.op === "harvest";
    let best: { strip: Strip; start: Pose; length: number; from: number } | null = null, bestCost = Infinity;
    const busy = this.farm.tractors.filter((o) => o !== this && o.field === soil);
    // Coming in to harvest, start by the landing rather than at the nearest corner.
    if (reap && depthIn(soil.field, from) < -2) from = { ...from, ...LAP_START[soil.field.id]! };
    const rankOf = (strip: Strip): number => strip.lap ? (reap ? HEADLAND_STRIPS - strip.rank : 10 + strip.rank) * 1e6 : (reap ? 1e7 : 0) + (this.far ? 900 - strip.rank : strip.rank) * 1e4;
    // Likeliest first: measuring up a pass takes a moment, and most needn't be once a good one turns up.
    const open = soil.passesFor(this.tool?.bottoms ?? BOTTOMS).filter((s) => !s.done && s !== but && (s.by === null || s.by === this.id)).sort((a, b) => rankOf(a) - rankOf(b));
    for (const strip of open) {
      const rank = rankOf(strip);
      if (rank >= bestCost) break;
      const left = soil.remaining(strip);
      if (!left) continue;
      const length = left.hi - left.lo + lead + trail + runout;
      if (strip.lap) {
        // With the whole way round to do, start wherever's handy, but not in someone's way.
        const lap = strip.lap, all = lap.closed && left.hi - left.lo > lap.long - 4;
        // The last rows can cover some of the first lap. Going over that again beats driving back across it to where the lap picks up.
        const gap = Math.max(0, lap.long - (left.hi - left.lo)), again = lap.closed && !all && !reap && gap < lap.long * 0.4;
        for (let s = 0; s < (all || again ? lap.long : 1); s += 8) {
          const from_ = all ? s : left.lo - s, start = onLap(lap, from_ - lead + back), cost = rank + dubinsLength(from, start, this.radius) + (all ? 0 : Math.min(s, gap) / 2) + (busy.some((o) => apart(o.pose, start) < 25) ? 300 : 0);
          if (cost < bestCost) { bestCost = cost; best = { strip, start, length: all ? length : length + Math.min(s, gap), from: from_ }; }
        }
        continue;
      }
      for (const dir of [1, -1] as const) {
        const enter = dir === 1 ? left.lo + back - lead : left.hi - back + lead;
        const start: Pose = { x: strip.at.x + Math.cos(strip.h) * enter, z: strip.at.z + Math.sin(strip.h) * enter, h: dir === 1 ? strip.h : strip.h + Math.PI };
        const cost = rank + dubinsLength(from, start, this.radius);
        if (cost < bestCost) { bestCost = cost; best = { strip, start, length, from: 0 }; }
      }
    }
    if (!best) return null;
    const { strip, start, length } = best, path = strip.lap ? this.lapPath(strip.lap, best.from, length) : straight(start, length);
    return { strip, path, start: path[0]!, length: path[path.length - 1]!.s };
  }

  /** The way to drive so the middle of the tool runs true along a lap, from its run-up to its runout. */
  private lapPath(lap: Lap, from: number, length: number): PathPoint[] {
    const { back, lead, trail } = this.how, n = Math.ceil(length / STEP);
    // Something that swings on a pin comes round in the tractor's own track.
    if (this.tool?.pin) return guiding(Array.from({ length: n + 1 }, (_, i) => onLap(lap, from - lead + back + (length * i) / n)), 0);
    return guiding(Array.from({ length: n + 1 }, (_, i) => onLap(lap, from - lead - trail / 2 + (length * i) / n)), back + trail / 2);
  }

  // ---- Corn -------------------------------------------------------------------

  /** Is there room beside the combine for a wagon, with no corn in the way? */
  private openLeft(soil: SoilGrid): boolean { return [-4, -9, -14, -19].every((f) => { const p = beside(this.pose, f, this.auger!.side); return soil.at(p.x, p.z) !== PLANTED; }); }

  /** Empty the tank before a pass it can't finish, or sooner if this end of the row is the good one for it. */
  private shouldUnload(soil: SoilGrid, next: Pass, acres: number): boolean {
    const have = this.tool!.grain, room = this.tool!.room * 0.98, pass = acres * this.farm.yield(soil);
    // The wagon's in place for this row, so there's no need to stop.
    if (this.meet?.strip === next.strip && this.server?.ready && have < room) return false;
    return have > 5 && (have + pass > room || (have + pass * 2 > room && !this.meet && this.openLeft(soil)));
  }

  /**
   * Is it time to call a wagon to unload on the row after this one? Every other
   * row has the auger over cut ground. It calls at about three quarters full, or
   * sooner if the rows are so long that the tank wouldn't last until the chance after.
   */
  private callAhead(soil: SoilGrid, now: Pass): Meet | null {
    const farm = this.farm, { lead, trail, runout, back } = this.how, side_ = this.auger!.side, tank = this.tool!, per = (this.width / 4046.86) * farm.yield(soil);
    if (now.strip.lap || !farm.haulers(soil.field.id).some((t) => t.tool?.kind === "wagon" && t.tool.room - t.tool.grain >= WORTHWHILE)) return null;
    const next = this.nextPass(soil, ahead(now.start, now.length), now.strip);
    if (!next || next.strip.lap) return null;
    const fill = tank.grain + now.length * per;
    if (fill < tank.room * ROLLING.call && fill + 2 * next.length * per < tank.room * 0.98) return null;
    // Meters along the row for the combine's axle: the corn runs from `first` to `last`.
    const first = lead - back, last = next.length - runout - trail - back, hold = first + ROLLING.start + Math.max(...farm.haulers(soil.field.id).map((t) => t.tool?.tail ?? 0)), stop = last - ROLLING.end - this.farm.tractors[0]!.spec.nose;
    if (stop - hold < 50) return null;
    const spot = (s: number, left: number): Pose => beside(ahead(next.start, s), 0, left), lane = leftOf(next.start, now.start), side = Math.max(side_ + 5.4, lane + this.width / 2 + 5.4);
    const corn = (s: number, left: number): boolean => { const p = spot(s, left); return Math.abs(left - lane) > this.width / 2 + 0.2 && soil.at(p.x, p.z) === PLANTED; };
    // The wagon needs cut ground all the way along, except what's coming off on this very row.
    for (let s = first; s < last; s += 5) if ([-2.2, -0.6, 1, 1.8].some((off) => corn(s, side_ + off))) return null;
    for (const s of [hold + 4, hold - 4, hold - 12]) if (corn(s, side) || corn(s, side - 2) || farm.roads.poseBlocked(spot(s, side))) return null;
    return { strip: next.strip, start: next.start, hold, side, stop };
  }

  /** The tank's full and nobody's alongside: stand in the row and call. True once there's no one left to call. */
  private brimming(): boolean {
    const tank = this.tool!, riding = this.server?.ready ?? false;
    if (tank.grain >= tank.room - 0.4) this.full = true; else if (tank.grain < tank.room * (riding ? 0.95 : 0.04)) this.full = false;
    this.calling = this.full && !riding;
    if (this.calling) this.wait("Full, and waiting for a wagon", this.server ?? this.carter); else this.waiting = null;
    return this.full && !this.farm.haulers(this.field!.field.id).length;
  }

  /** The closest of those hauling off its field: the one most likely to come. */
  private get carter(): Tractor | null { return this.field && (this.farm.haulers(this.field.field.id).sort((p, q) => apart(p.pose, this.pose) - apart(q.pose, this.pose))[0] ?? null); }

  /** Get the tank emptied: into a wagon if anyone's hauling, or drive it to a bin. */
  private *unloadCorn(soil: SoilGrid): Job {
    const farm = this.farm, tank = this.tool!, hauling = (): boolean => farm.haulers(soil.field.id).length > 0;
    if (tank.grain < 0.5) return;
    if (hauling()) {
      // Back up the row just cut, so the wagon has room to pull through.
      if (soil.at(this.pose.x, this.pose.z) !== PLANTED) yield* this.follow(straight(this.pose, -11), this.spec.reverseSpeed, { reverse: true });
      this.calling = true;
      let by: Tractor | null = null;
      while (tank.grain > 0.5 && hauling()) { by = this.server ?? by; if (this.server?.stalled || this.server?.unmanned) this.server = null; if (this.work) this.waiting = null; else this.wait(this.server ? `Waiting for ${this.server.name}` : "Waiting for a wagon", this.server ?? this.carter); yield; }
      this.calling = false; this.server = null;
      // Turning while the wagon's still alongside would clip it.
      for (let t = 0; by && t < 40 && ((t < 25 && apart(by.pose, this.pose) < 18) || by.comingBy(this.pose)); t += yield) this.wait(`Letting ${by.name} pull clear`, by);
      this.waiting = null;
    }
    while (tank.grain > 0.5) yield* this.deliver(farm.store(this));
  }

  /** Is it about to pass close to here on its way? */
  private comingBy(p: Pt): boolean { return this.path?.some((q) => q.s > this.along && q.s < this.along + 60 && apart(q, p) < 8) ?? false; }

  /** Take what's aboard to a bin or the elevator, or the next best if that's full. */
  private *deliver(to: Building | null): Job {
    const b = to && this.farm.roomIn(to, this.tool!.crop) > 1 ? to : this.farm.store(this);
    yield* this.goTo(b);
    yield* this.dump(b);
    this.at = null;
  }

  /** Pour the load out: stored in a bin, sold at the elevator. */
  private *dump(b: Building): Job {
    const farm = this.farm, tool = this.tool!, start = tool.grain, { crop } = tool, sells = KINDS[b.kind].room === Infinity, rate = this.combine ? this.pours : tool.rig.dump!;
    let paid = 0;
    if (!sells && (b.crop ?? "corn") !== crop && (b.grain ?? 0) <= 0.5) { b.grain = 0; b.crop = crop; }
    while (tool.grain > 0.01 && farm.roomIn(b, crop) > 0.01) {
      const aim = Math.min(tool.grain, farm.roomIn(b));
      this.work = { kind: "grain", label: sells ? "Selling" : "Unloading", done: 1 - tool.grain / start, left: aim / rate };
      this.pouring = true;
      const bu = Math.min(rate * (yield), aim);
      tool.grain -= bu;
      if (sells) { const cash = bu * price(farm.day, crop); farm.money += cash; paid += cash; farm.sold += bu; } else b.grain = (b.grain ?? 0) + bu;
    }
    this.work = null; this.pouring = false;
    if (sells && paid > 1) farm.notice(`${this.name} sold ${Math.round(start - tool.grain)} bushels of ${crop} for $${Math.round(paid).toLocaleString("en-US")}.`, "good");
    else if (!sells && farm.roomIn(b) < 1) farm.notice(`The ${KINDS[b.kind].name.toLowerCase()} ${b.kind === "bins" ? "are" : "is"} full.`, "warn");
  }

  /** Follow the combine about: load up beside it, run to the bin, come back. */
  private *haul(soil: SoilGrid, to: number): Job {
    const farm = this.farm, dest = (): Building | null => farm.buildings.find((b) => b.id === to) ?? null, id = soil.field.id;
    if (!farm.combineOn(id, true)) { farm.notice(`Nobody is harvesting the ${soil.field.name.toLowerCase()} yet.`, "warn"); return; }
    yield* this.knockOff();
    if (!(yield* this.fetch("wagon"))) return;
    const wagon = this.tool!;
    let staged = false;
    for (;;) {
      // Once the corn's all in the wagons, the last load can go.
      const all = farm.combinesOn(id, true).filter((q) => q.tool!.grain > 0.5 || soil.share(PLANTED) > 0), wants = (q: Tractor): boolean => (q.calling || q.meet !== null) && !q.server && q.order !== null && "field" in q.order && q.order.field === id;
      const c = all.find((q) => q.server === this) ?? all.find((q) => q.calling && wants(q)) ?? all.find(wants) ?? all[0] ?? null;
      if (c?.server !== this) yield* this.topUp();
      if (wagon.grain <= 0.5) wagon.switchTo(soil.crop);
      if (wagon.crop !== soil.crop || wagon.grain > wagon.room - (c?.calling ? 40 : WORTHWHILE) || (!c && wagon.grain > 0.5)) { yield* this.deliver(dest()); staged = false; continue; }
      if (!c) break;
      if (wants(c)) {
        c.server = this;
        this.waiting = null;
        if (c.calling) yield* this.loadFrom(c, wagon); else yield* this.rideAlong(c, wagon, c.meet!);
        c.server = null;
        staged = false;
        continue;
      }
      if (!staged) { staged = true; const p = farm.waitingSpot(this, soil); const wanted = (): boolean => all.some(wants);
        // Line up first, so the wagon's straight behind and clear of the field.
        if (p?.h !== undefined) yield* this.travel(ahead({ ...p, h: p.h }, -LINE_UP), false, undefined, wanted);
        if (p && !wanted()) yield* this.travel(p, false, undefined, wanted);
        continue;
      }
      this.wait(`Waiting for ${c.name} to fill up`, c);
      yield;
      this.waiting = null;
    }
  }

  private *loadFrom(c: Tractor, wagon: Tool): Job {
    // Put the wagon's middle under the auger, coming in straight from behind.
    const auger = c.auger!, spot = beside(c.pose, auger.ahead + wagon.reach, auger.side), from = ahead(spot, -20);
    yield* this.travel(from);
    yield* this.follow(straight(from, 20), this.spec.turnSpeed);
    const tank = c.tool!, start = tank.grain;
    while (c.calling && tank.grain > 0.01 && wagon.grain < wagon.room - 0.01) {
      const left = Math.min(tank.grain, wagon.room - wagon.grain) / c.pours;
      c.work = { kind: "grain", label: "Unloading", done: 1 - tank.grain / start, left };
      this.work = { kind: "grain", label: "Loading", done: wagon.grain / wagon.room, left };
      c.pouring = true;
      const bu = Math.min(c.pours * (yield), tank.grain, wagon.room - wagon.grain);
      tank.grain -= bu; wagon.grain += bu;
    }
    c.pouring = false; c.work = this.work = null;
    yield* this.pullAhead(8);
  }

  /**
   * Unload the combine without stopping it. Wait well into the cut ground, clear
   * of where it turns, until it comes past on the row. Pull in beside it, match
   * its speed, and break off long before the end. Then stay put until it has
   * turned and started the next row.
   */
  private *rideAlong(c: Tractor, wagon: Tool, m: Meet): Job {
    const job = c.order, tank = c.tool!, auger = c.auger!, cos = Math.cos(m.start.h), sin = Math.sin(m.start.h), reach = auger.ahead + wagon.reach;
    const along = (p: Pt): number => (p.x - m.start.x) * cos + (p.z - m.start.z) * sin, spot = (s: number, left: number): Pose => beside(ahead(m.start, s), 0, left), on = (): boolean => c.meet === m && c.order === job;
    yield* this.travel(spot(m.hold - 8, m.side), false, 6, () => !on());
    if (on()) yield* this.follow(straight(this.pose, 8), this.spec.turnSpeed);
    this.ready = on();
    while (on() && !(c.pass === m.strip && c.cutting && along(c.pose) > along(this.pose) - reach - 8)) { this.wait(`Waiting for ${c.name} to come past`, c); yield; }
    this.waiting = null;
    if (!on()) { this.ready = false; return; }
    const join = along(this.pose) + 24;
    if (m.stop - Math.max(join, along(c.pose) + reach) > 30) {
      let poured = 0;
      const line = spot(join, auger.side);
      yield* this.follow(joinPaths(dubinsPaths(this.pose, line, this.radius)[0]!, straight(line, m.stop - join)), 5, { pace: (dt) => {
        const off = along(c.pose) + reach - along(this.pose), room = wagon.room - wagon.grain;
        if (!on() || c.pass !== m.strip || room < 0.01 || (poured > 20 && tank.grain < 1)) return null;
        // Only pour once the spout is over the wagon.
        c.pouring = Math.abs(off) < 1.3 && Math.abs(leftOf(m.start, this.pose) - auger.side) < 0.4 && Math.abs(leftOf(m.start, wagon.pose) - auger.side) < 0.6;
        if (c.pouring) {
          const bu = Math.min(c.pours * dt, tank.grain, room);
          tank.grain -= bu; wagon.grain += bu; poured += bu;
          const left = Math.min(tank.grain, room) / c.pours;
          c.work = { kind: "grain", label: "Unloading on the go", done: poured / (poured + tank.grain), left };
          this.work = { kind: "grain", label: "Loading", done: wagon.grain / wagon.room, left };
        } else c.work = this.work = null;
        // It filled up and stopped before the wagon was straight behind the tractor, or once it was too far ahead. Neither can move, so come round again.
        if (c.full && c.speed < 0.05 && this.speed < 0.05 && !c.pouring && off < 0.5) return null;
        return Math.max(0, c.speed + off * 0.6);
      } });
    }
    c.pouring = this.ready = false; c.work = this.work = null;
    // Let it finish the row, turn, and get past on the next one.
    const gone = (): boolean => c.pass !== null && c.pass !== m.strip && c.cutting !== null && (Math.cos(c.pose.h - m.start.h) > 0 || along(c.pose) < along(this.pose) - 16);
    for (let t = 0; t < 420 && c.order === job && c.field && !c.calling && !c.bound && !gone(); t += yield) this.wait(`Giving ${c.name} room to turn`, c);
    this.waiting = null;
  }

  /** Empty a bin, a wagon at a time. */
  private *sellFrom(b: Building): Job {
    const farm = this.farm;
    yield* this.knockOff();
    if (!(yield* this.fetch("wagon"))) return;
    const wagon = this.tool!, crop = b.crop ?? "corn";
    let sold = 0;
    for (;;) {
      yield* this.knockOff();
      yield* this.topUp();
      if (wagon.grain < 0.5) {
        if ((b.grain ?? 0) < 0.5 || !farm.buildings.includes(b)) break;
        wagon.switchTo(b.crop ?? "corn");
        yield* this.goTo(b, true);
        while (wagon.grain < wagon.room - 0.01 && (b.grain ?? 0) > 0.01) {
          const most = Math.min(wagon.room - wagon.grain, b.grain!);
          this.work = { kind: "grain", label: "Loading", done: wagon.grain / wagon.room, left: most / SERVICE.dump };
          this.pouring = true;
          const bu = Math.min(SERVICE.dump * (yield), most);
          b.grain! -= bu; wagon.grain += bu; sold += bu;
        }
        this.work = null; this.pouring = false; this.at = null;
      }
      yield* this.deliver(farm.buildings.find((q) => q.kind === "elevator") ?? null);
    }
    const what = KINDS[b.kind].name.toLowerCase();
    if (!sold) { farm.notice(`The ${what} ${b.kind === "bins" ? "are" : "is"} empty.`); return; }
    farm.finish(this, `Sell the ${crop} in the ${what}`, `${Math.round(sold).toLocaleString("en-US")} bushels`, `The ${what} ${b.kind === "bins" ? "are" : "is"} empty.`);
  }

  // ---- Cattle -------------------------------------------------------------------

  /** Pull up so the trailer's back door is by a gate, straight along the fence. */
  private *pullUpTo({ spot }: Stop): Job {
    if (apart(this.pose, spot) < 0.6 && Math.cos(this.pose.h - spot.h) > 0.99) return;
    yield* this.topUp();
    const from = ahead(spot, -20);
    yield* this.travel(from);
    yield* this.follow(straight(from, 20), this.spec.turnSpeed);
  }
  private stopAt(sale: boolean): Stop | null {
    const b = this.farm.buildings.find((q) => q.kind === "salebarn"), { tail } = TOOLS.stock;
    return sale ? b ? saleStop(b, tail) : null : this.farm.herd?.stop(tail) ?? null;
  }
  /** Just behind the trailer's back door. */
  private get ramp(): Pose { const p = this.tool!; return ahead(p.pose, -(p.tail - p.reach) - 0.5); }

  /** Everything on `want` one way or the other, a trailer load at a time. */
  private *cattle(o: Extract<Order, { kind: "cattle" }>): Job {
    const farm = this.farm, { herd } = farm;
    if (!herd) { farm.notice("There's no open ground for a pasture.", "warn"); return; }
    yield* this.knockOff();
    if (!(yield* this.fetch("stock"))) return;
    const trailer = this.tool!, { want } = o, left = (): number => want.cow + want.yearling + want.calf;
    if (trailer.stock.length) yield* this.letOut(o.sell && !trailer.stock.some((c) => c.bought));
    while (left() > 0) {
      const was = left();
      if (o.sell) yield* this.loadUp(want); else yield* this.buyUp(want);
      if (trailer.stock.length) yield* this.letOut(o.sell);
      if (left() === was) return;
    }
  }

  /** Open the gate, and walk as many of them aboard as fit. */
  private *board(at: Stop, load: Cow[], on: (c: Cow) => boolean): Job {
    const trailer = this.tool!, herd = this.farm.herd!, all = load.length;
    let done = 0;
    trailer.door = true;
    for (const c of load) herd.lead(c, [at.inside, at.turn, this.ramp], () => { done++; if (on(c)) trailer.stock.push(c); });
    while (done < all) { this.work = { kind: "stock", label: "Loading cattle", done: done / all, left: (all - done) * 7 }; yield; }
    this.work = null; trailer.door = false; herd.gate.open = false;
  }
  private *loadUp(want: Count): Job {
    const farm = this.farm, herd = farm.herd!, at = this.stopAt(false)!, load: Cow[] = [];
    yield* this.pullUpTo(at);
    for (const g of ["cow", "yearling", "calf"] as Group[]) {
      const some = herd.choose(g, Math.min(want[g], CATTLE.aboard - load.length));
      load.push(...some);
      if (some.length < want[g] && load.length < CATTLE.aboard) want[g] = some.length; // that's all there are
    }
    if (!load.length) { farm.notice("There's nobody left to take to the sale.", "warn"); return; }
    herd.gate.open = true;
    yield* this.board(at, load, (c) => { want[c.group]--; herd.part(c); return true; });
  }
  private *buyUp(want: Count): Job {
    const farm = this.farm, herd = farm.herd!, at = this.stopAt(true)!, load: Cow[] = [];
    yield* this.pullUpTo(at);
    for (const g of ["cow", "calf"] as const) for (let i = 0; i < want[g] && load.length < CATTLE.aboard && herd.cows.length + load.length < CATTLE.most; i++) {
      const id = herd.fresh(load), c = new Cow(id, BREEDS[id % BREEDS.length]!, { ...at.inside, z: at.inside.z, h: at.spot.h + Math.PI / 2 }, LOTS[g]! * (0.96 + (id % 7) * 0.013));
      c.bought = true; load.push(c);
    }
    if (!load.length) { want.cow = want.calf = 0; farm.notice("The pasture's full.", "warn"); return; }
    // They come out of the pens one behind the other.
    const back = at.spot.h + Math.PI / 2; load.forEach((c, i) => { c.pose.x -= Math.cos(back) * i * 0.4; c.pose.z -= Math.sin(back) * i * 0.4; });
    herd.visitors.push(...load);
    let paid = 0, short = false;
    yield* this.board(at, load, (c) => {
      const cost = buys(c.group, farm.year, farm.day);
      herd.visitors = herd.visitors.filter((q) => q !== c);
      if (farm.money < cost) { short = true; return false; }
      want[c.group]--; farm.money -= cost; paid += cost;
      return true;
    });
    if (paid) farm.notice(`${this.name} picked up ${head(this.tool!.stock)} for $${paid.toLocaleString("en-US")}.`, "good");
    if (short) { want.cow = want.calf = 0; farm.notice("There isn't the money for the rest.", "warn"); }
  }
  /** Take whoever's aboard to the sale barn, or home to the pasture, and let them off. */
  private *letOut(sale: boolean): Job {
    const farm = this.farm, herd = farm.herd, at = this.stopAt(sale), trailer = this.tool!;
    if (!herd || !at) return;
    yield* this.pullUpTo(at);
    const all = trailer.stock.length, who = head(trailer.stock);
    let made = 0;
    trailer.door = true; if (!sale) herd.gate.open = true;
    while (trailer.stock.length || [...herd.visitors, ...herd.cows].some((c) => c.led)) {
      const c = trailer.stock[trailer.stock.length - 1], door = this.ramp;
      if (c && ![...herd.visitors, ...herd.cows].some((q) => q.led && apart(q.pose, door) < 2.8)) {
        trailer.stock.pop();
        Object.assign(c.pose, door, { h: door.h + Math.PI });
        if (sale) {
          const paid = sells(c.group, c.weight, farm.year, farm.day);
          farm.money += paid; made += paid; c.bought = false;
          herd.visitors.push(c); herd.lead(c, [at.turn, at.inside], () => { herd.visitors = herd.visitors.filter((q) => q !== c); });
        } else { c.bought = false; herd.cows.push(c); herd.lead(c, [at.turn, at.inside, herd.somewhere(c)], () => undefined); }
      }
      this.work = { kind: "stock", label: "Unloading cattle", done: 1 - trailer.stock.length / all, left: trailer.stock.length * 3 + 6 };
      yield;
    }
    this.work = null; trailer.door = false; herd.gate.open = false;
    if (made) farm.notice(`${this.name} sold ${who} for $${Math.round(made).toLocaleString("en-US")}.`, "good");
    else farm.notice(`${cap(who)} ${all > 1 ? "are" : "is"} out in the pasture.`, "good");
  }

  /** Drive along a path. `pace` sets the speed as it goes, to keep up with someone, and ends it early by returning null. So does `until`, once it's true. */
  private *follow(path: PathPoint[], vmax: number, { reverse = false, down, coast = false, pace, until, patience = Infinity }: { reverse?: boolean; down?: { from: number; to: number }; coast?: boolean; pace?: (dt: number) => number | null; until?: () => boolean; patience?: number } = {}): Generator<void, Tractor | null, number> {
    const total = path[path.length - 1]!.s;
    let i = 0, other: Tractor | null, shy = 0, drift = 0, over = false;
    this.path = path;
    this.along = 0;
    this.backing = reverse;
    while (this.along < total - 0.01) {
      const dt: number = yield, s = this.along;
      if (down && this.tool) this.tool.wantDown = s >= down.from && s < down.to;
      const here = path[i]!, cap = Math.abs(here.k) > 0.05 ? Math.min(vmax, this.spec.turnSpeed) : vmax;
      // Ease off for the end of the path, except between passes, which flow. Slow for bends before reaching them, too.
      const bend = path[Math.min(path.length - 1, i + 36)]!.k, brake = Math.sqrt(2 * this.spec.accel * (total - s)) + 0.4;
      let want = this.stalled || this.holding ? 0 : Math.min((Math.abs(bend) > 0.05 ? Math.min(cap, 5) : cap) * this.power, down || coast ? cap : brake);
      // It turns its wheels, or its joint, before it sets off.
      if (Math.abs(this.speed) < 1 && this.rolled && this.along < 0.3 && Math.abs(this.wanted - this.rolled.bend) > 0.1 && this.bends?.path === path) want = 0;
      if (pace && !over) { const v = pace(dt); if (v === null) over = true; else want = Math.min(want, v); }
      if (until?.()) over = true;
      if (over) { want = 0; if (Math.abs(this.speed) < 0.05) break; }
      if (down && this.combine) { if (this.brimming()) break; if (this.full) want = 0; }
      if (this.barge > 0) this.barge -= dt;
      else if (want > 0 && (other = this.farm.inTheWay(this, reverse))) {
        // Let them by, or move them along if they're only parked in the row. If nobody gives way for a while, find another way.
        want = 0; this.blocker = other;
        // A combine on the move will be out of the way soon enough.
        if (!other.combine || Math.abs(other.speed) < 0.3) { this.held += dt; if (apart(this.jam.at, this.pose) > 3) this.jam = { for: 0, at: { x: this.pose.x, z: this.pose.z } }; this.jam.for += dt; }
        if (down && this.held > 2 && other.parked && !other.stalled) other.clearOff();
        if (this.held > patience + (other.yielding && this.id < other.id ? 4 : 0) && Math.abs(this.speed) < 0.05) { this.held = 0; this.path = this.lane = null; return other; }
        // Nobody can move at all: better past than stuck there for good. Sooner if each is waiting for the other in their rows, where neither can go round.
        const { jam } = this, faced = down && jam.for > 20 && other.pass !== null && other.held > 10 && this.farm.inTheWay(other, other.backing) === this;
        if (jam.for > 90 || faced) { this.held = jam.for = 0; this.barge = 12; }
      } else { this.held = 0; this.blocker = null; }
      const v = Math.abs(this.speed);
      const nv = v < want ? Math.min(want, v + this.spec.accel * dt) : Math.max(want, v - this.spec.accel * 2.4 * dt);
      this.speed = reverse ? -nv : nv;
      const to = this.along = Math.min(total, s + nv * dt);
      while (i < path.length - 2 && path[i + 1]!.s <= to) i++;
      const a = path[i]!, b = path[Math.min(i + 1, path.length - 1)]!;
      const f = b.s > a.s ? clamp((to - a.s) / (b.s - a.s), 0, 1) : 1;
      this.pose = { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, h: a.h + wrapPi(b.h - a.h) * f };
      this.lane = this.pose;
      // Keep right to pass, and be back in the middle by the end.
      const aim = !down && !reverse && !pace && to > 12 && total - to > 25 ? this.farm.pullOver(this) : 0;
      if (!aim && shy < 0.01) shy = drift = 0; else {
        drift += (clamp((aim - shy) * 1.5, -1.2, 1.2) * Math.min(1, nv / 3) - drift) * Math.min(1, dt * 3);
        const { x, z, h } = this.pose, aside = (d: number): Pose => ({ x: x - Math.sin(h) * d, z: z + Math.cos(h) * d, h: h + Math.atan2(drift, Math.max(nv, 3)) }), was = shy;
        shy = clamp(shy + drift * dt, 0, (total - to) / 6);
        if (aim > 0 && shy > was && this.farm.bumps(this, aside(shy + 0.4))) { shy = Math.max(0, was - 3 * dt); drift = 0; }
        this.pose = aside(shy);
      }
      const steer = Math.atan(this.spec.wheelbase * b.k);
      this.steer += clamp(steer - this.steer, -this.spec.steerRate * 1.6 * dt, this.spec.steerRate * 1.6 * dt);
    }
    this.path = this.lane = null;
    return null;
  }

  // ---- Every tick -------------------------------------------------------------

  step(dt: number): void {
    if (this.job && this.staffed()) this.advance(dt);
    else if (this.driving) this.driveByHand(dt);
    // Not on the move: being served, waiting its turn, hitching up, or parked.
    if (!this.path && !this.driving) this.speed = 0;
    this.stood = this.blocker && Math.abs(this.speed) < 0.05 ? this.stood + dt : 0;
    this.idled = this.waiting !== null && !this.path ? this.idled + dt : 0;
    if (this.hand && this.order && !this.rainedOff) this.farm.crew.worked(this.hand, dt / 3600, this.cutting);

    // Tool up and down. A plow rolls over at the top, ready for the next pass.
    this.rollAlong(dt);
    const p = this.tool;
    if (p?.trails) this.trail(p, dt);
    else if (p) {
      if (p.pin) this.swing(p, dt);
      const wasUp = p.lift >= 1;
      if (p.rig.folds) {
        // Driving by hand, it opens up when you want it down, and folds once you're off the field.
        if (this.driving) p.wantOpen = p.wantDown || (p.open > 0 && this.farm.soils.some((s) => depthIn(s.field, this.pose) > -12));
        if (wasUp) p.open = clamp(p.open + (p.wantOpen ? dt : -dt) / FOLD_SECONDS, 0, 1);
      }
      p.lift = clamp(p.lift + (p.wantDown && (!p.rig.folds || p.open >= 1) ? -dt : dt) / LIFT_SECONDS, 0, 1);
      if (p.lift >= 1) {
        if (this.field) p.side = this.nextSide;
        else if (!wasUp && this.driving) p.side = 1 - p.side;
      }
    }
    this.leaveMarks();
    this.wearAndTear(dt);
  }

  /** Where its back axle really is: a little off the line it's driving, in a turn. */
  get stance(): Pose { return this.rolled ?? this.pose; }
  /** From the joint to either axle, on one that bends in the middle. 0 on the rest. */
  get half(): number { return this.make === "quad" ? this.spec.wheelbase / 2 : 0; }

  /** Roll a tractor along after its pose, with no tire sliding sideways. */
  private rollAlong(dt: number): void {
    const { half, pose, before, path } = this;
    this.before = pose;
    if (this.driving && this.rolled && before) return; // by hand it's driven that way to begin with
    if (path && this.bends?.path !== path) this.bends = { path, at: half ? bendsAlong(path, this.backing, half, this.rolled?.bend ?? 0) : locksAlong(path, this.spec.wheelbase, this.spec.maxSteer) };
    if (!path) this.bends = null;
    let want = this.rolled?.bend ?? 0;
    if (path && this.bends) {
      const n = path.length, i = clamp(Math.floor((this.along / (path[n - 1]!.s || 1)) * (n - 1)), 0, n - 1);
      let a = i; while (a > 0 && path[a]!.s > this.along) a--; while (a < n - 2 && path[a + 1]!.s <= this.along) a++;
      const b = Math.min(a + 1, n - 1), gap = path[b]!.s - path[a]!.s, f = gap > 0 ? clamp((this.along - path[a]!.s) / gap, 0, 1) : 0;
      want = this.bends.at[a]! + (this.bends.at[b]! - this.bends.at[a]!) * f;
    }
    // Set down somewhere else, or just loaded.
    if (!this.rolled || !before || apart(this.rolled, pose) > 6 || Math.cos(this.rolled.h - pose.h) < 0.5) this.rolled = { ...pose, bend: want };
    else {
      const ds = (pose.x - before.x) * Math.cos(pose.h) + (pose.z - before.z) * Math.sin(pose.h);
      this.rolled = !half ? chaseSteering(this.rolled, pose, ds, want, this.spec.wheelbase, this.spec.maxSteer, dt) : chase(this.rolled, pose, ds, want, Math.abs(want - this.wanted) > 0.15 ? want : this.wanted, half, dt);
    }
    this.wanted = want;
  }

  /** A wagon's axle follows its pin, always turning to face it. */
  private trail(w: Tool, dt: number): void {
    const { stance } = this, pin = ahead(stance, -w.rig.pin!), bend = clamp(wrapPi(Math.atan2(pin.z - w.pose.z, pin.x - w.pose.x) - stance.h), -1.25, 1.25);
    // Backing up would fold it, but a driver who knows how keeps it straight.
    const h = stance.h + bend * (this.speed < 0 && !this.driving ? Math.exp((this.speed * dt) / 2) : 1);
    w.pose = { ...ahead({ ...pin, h }, -w.rig.tongue!) };
  }

  /** Other tools on a pin follow it the same way. Off the ground, the driver straightens them up on the go. */
  private swing(p: Tool, dt: number): void {
    const { stance } = this, pin = ahead(stance, -p.pin), was = p.frame ?? ahead(pin, -p.pin), bend = clamp(wrapPi(Math.atan2(pin.z - was.z, pin.x - was.x) - stance.h), -0.9, 0.9);
    p.frame = ahead({ ...pin, h: stance.h + bend * (p.lift > 0.3 || this.speed < 0 ? Math.exp((-Math.abs(this.speed) * dt) / 2) : 1) }, -p.pin);
  }

  /** Tires press the ground, and the tool works it, but only while it's down and moving ahead. */
  private leaveMarks(): void {
    const { marks, soils, clock: time } = this.farm, p = this.tool;
    const snowy = this.farm.sky.snow > 0.15, up = goesOver(this.order?.kind) || (this.driving && p !== null && goesOver(JOBS[p.kind] ?? "")) ? [] : soils.filter((g) => g.next === "harvest" && this.farm.day > g.planted + 14);
    const roll = (tr: Track, ax: number, az: number, bx: number, bz: number): void => {
      // Sprayers and spreaders run their wheels between the rows.
      const kind = Math.floor(tr.kind) + (up.some((g) => g.at((ax + bx) / 2, (az + bz) / 2) === PLANTED) ? FLATTENS : 0);
      if (kind !== tr.kind) { tr.kind = kind; tr.open = -1; }
      // A tire has no use for its seed, so in snow it says how much had fallen: anything after that covers the track.
      if (snowy ? Math.abs(tr.seed + 1 + this.farm.sky.fell) > 0.15 : tr.seed < 0) { tr.seed = snowy ? -1 - this.farm.sky.fell : 0; tr.open = -1; }
      marks.lay(tr, ax, az, bx, bz, time);
    };
    // The tires that steer roll where they're pointed, or where the front half is. A combine's are at the back, and turn the other way.
    const { half, rolled } = this, base = this.stance, at = (w: Tire, dz: number): [number, number] => {
      let q: Pose = base, dx = w.dx;
      if (half && rolled && dx > half) { q = { ...ahead(rolled, half), h: rolled.h + rolled.bend }; dx -= half; }
      const c = Math.cos(q.h), n = Math.sin(q.h);
      const hub = !half && rolled && Math.abs(dx) > 1 ? w.dz : 0;
      if (hub) { const a = q.h + Math.sign(dx) * rolled!.bend, off = dz - hub; return [q.x + c * dx - n * hub - Math.sin(a) * off, q.z + n * dx + c * hub + Math.cos(a) * off]; }
      return [q.x + c * dx - n * dz, q.z + n * dx + c * dz];
    };
    this.tires.forEach((w, i) => roll(this.wheels[i]!, ...at(w, w.dz - w.w / 2), ...at(w, w.dz + w.w / 2)));
    if (p?.trails) {
      const q = p.pose, c = Math.cos(q.h), n = Math.sin(q.h);
      WAGON_TIRES[p.bottoms]!.forEach((w, i) => { const a = w.dz - w.w / 2, b = w.dz + w.w / 2, x = q.x + c * w.dx, z = q.z + n * w.dx; roll(p.wheels[i]!, x - n * a, z + c * a, x - n * b, z + c * b); });
    }

    const down = p !== null && p.lift < 0.35 && this.speed > 0.1, s = p?.side ? -1 : 1;
    // In a bend the back bottoms swing wider than the front ones, so each one's slice has to reach a bit further.
    const spread = 4 * Math.abs(Math.tan(this.steer) / this.spec.wheelbase);
    this.cutting = null;
    const count = this.plow?.bottoms ?? 0, q = this.toolPose, qc = Math.cos(q.h), qs = Math.sin(q.h);
    this.bottoms.forEach((b, i) => {
      if (i >= count) { marks.lift(b); return; }
      const x = (dx: number, dz: number): number => q.x + qc * dx - qs * dz, z = (dx: number, dz: number): number => q.z + qs * dx + qc * dz;
      const { back, wall } = bottomAt(i, count), mid = (wall + 0.4) * s;
      // Once it's cutting it may skim just past the edge, as the last one does in a bend, or the furrow would come out in pieces.
      const soil = down && p.kind === "plow" ? soils.find((g) => g.has(x(-back, mid), z(-back, mid)) || (b.last && depthIn(g.field, { x: x(-back, mid), z: z(-back, mid) }) > -0.5)) : undefined;
      if (!soil) { marks.lift(b); return; }
      this.cutting = "plow";
      const was = b.last, ax = x(-back, wall * s), az = z(-back, wall * s), far = (wall + CUT_WIDTH) * s;
      marks.lay(b, ax, az, x(-back, far), z(-back, far), time);
      if (!was || b.last === was) return;
      const did = soil.work("plow", { x: was[0], z: was[1] }, { x: ax, z: az }, q.h, s, FURROW + spread);
      this.acres += did;
      if (did) soil.note("plow", this.farm.day);
    });
    const op = p && JOBS[p.kind];
    if (op && op !== "plow") this.sweep(op, down, q);
  }

  /** Everything but plowing. Each four rows work on their own, and shut off where there's nothing to do. */
  private sweep(op: Op, down: boolean, q: Pose): void {
    const farm = this.farm, tool = this.tool!, on = -workOf(op, tool.rig).back, half = PLOW_WIDTH / 2, look = op === "harvest" ? 0.35 : 0, many = tool.bottoms / BOTTOMS, cos = Math.cos(q.h), sin = Math.sin(q.h);
    const x = (dx: number, dz: number): number => q.x + cos * dx - sin * dz, z = (dx: number, dz: number): number => q.z + sin * dx + cos * dz;
    this.swaths.forEach((b, i) => {
      if (i >= many) return;
      const mid = (i - (many - 1) / 2) * PLOW_WIDTH, over = (dz: number): SoilGrid | undefined => farm.soils.find((g) => g.has(x(on, mid + dz), z(on, mid + dz))), soil = down ? over(0) ?? over(half - 0.3) ?? over(0.3 - half) : undefined;
      // Seed goes in with more of the same. Nothing's cut with the wrong header, or on top of another crop.
      if (op === "plant" && soil && !soil.share(PLANTED)) soil.crop = tool.crop;
      if (op === "feed" && soil && this.driving) soil.feedFor(farm.cropFor(soil));
      const fits = op !== "harvest" || !soil || (tool.cuts === soil.crop && (tool.crop === soil.crop || tool.grain <= 0.5)), ready = soil !== undefined && fits && (op === "plant" ? farm.money > 0 : op === "harvest" ? soil.isRipe(farm.day) : op === "spray" ? farm.money > 0 && soil.next === "harvest" && !farm.outOfSeason(op, soil.crop, soil) : op === "feed" ? farm.money > 0 && !farm.outOfSeason(op, soil.crop, soil) : true), kind = op === "plant" ? SOWN + (soil?.crop === "wheat" ? NARROW : 0) : op === "disc" ? DISCED : REAPED;
      if (!fits && this.driving && !i && soil.wants(op, x(on + look, mid), z(on + look, mid))) { tool.wantDown = false; farm.notice(tool.cuts === soil.crop ? `Empty the ${tool.crop} out of the tank first.` : `That's ${soil.crop}. Have the ${CROPS[soil.crop].head} put on in the shop first.`, "warn"); }
      if (b.track.kind !== kind) { farm.marks.lift(b.track); b.track.kind = kind; }
      if (ready && [-1.4, -0.7, 0, 0.7, 1.4].some((dz) => soil.wants(op, x(on + look, mid + dz), z(on + look, mid + dz)))) b.left = 0.7;
      if (!ready || b.left <= 0) { farm.marks.lift(b.track); return; }
      if (tool.grain >= tool.room && op === "harvest") { tool.wantDown = false; farm.marks.lift(b.track); if (this.driving && !i) farm.notice("The tank is full. Unload at a bin, or give the combine back to its driver."); return; }
      // A wide head sits skewed in a bend, so its end snouts reach out a little to miss nothing.
      const reach = op === "harvest" && tool.big ? 0.3 : 0, l = mid - half - (i ? 0 : reach), r = mid + half + (i < many - 1 ? 0 : reach), was = b.track.last, ax = x(on, l), az = z(on, l);
      // Spray and fertilizer leave nothing on the ground to see, so only keep track of how far it's gone.
      if (!goesOver(op)) farm.marks.lay(b.track, ax, az, x(on, r), z(on, r), farm.clock);
      else if (!was || Math.hypot(ax - was[0], az - was[1]) > 0.4) b.track.last = [ax, az, x(on, r), z(on, r), farm.clock];
      this.cutting = op;
      if (!was || b.track.last === was) return;
      b.left -= Math.hypot(ax - was[0], az - was[1]);
      const acres = soil.work(op, { x: was[0], z: was[1] }, { x: ax, z: az }, q.h, 1, r - l);
      this.acres += acres;
      const cost = acres * (op === "feed" ? soil.rate * FEED.perLb : soil.costOf(op));
      farm.money = Math.max(0, farm.money - cost);
      if (acres) soil.note(op, farm.day, cost);
      if (op === "plant") soil.sow(acres, farm.day);
      if (op === "spray") soil.spray(acres, farm.day);
      if (op !== "harvest") return;
      tool.switchTo(soil.crop);
      const bu = acres * farm.yield(soil) * keeps(this.hand);
      tool.grain = Math.min(tool.room, tool.grain + bu);
      soil.picked += bu;
      soil.reap(bu, bu * price(farm.day, soil.crop), farm.year, farm.day);
    });
  }

  /** Start fresh tracks, once the old ones are wiped away. */
  liftTracks(): void { for (const t of [...this.wheels, ...this.bottoms, ...this.swaths.map((s) => s.track), ...(this.tool?.wheels ?? [])]) this.farm.marks.lift(t); }

  private driveByHand(dt: number): void {
    const p = this.tool, down = p !== null && !p.trails && p.wantDown, op: Op = (p && JOBS[p.kind]) ?? "plow";
    let want = 0;
    if (!this.stalled) {
      if (this.input.throttle > 0) want = (down ? this.pace(op, this.tool?.rig) : this.spec.roadSpeed) * this.power * this.input.throttle;
      else if (this.input.throttle < 0) {
        // Backing up with a tool in the ground would bend it.
        if (down) p.wantDown = false;
        want = this.spec.reverseSpeed * 1.4 * this.input.throttle;
      }
    }
    const braking = want === 0 || Math.sign(want) !== Math.sign(this.speed);
    const rate = this.spec.accel * (braking ? 2.6 : 1.3) * dt;
    this.speed += clamp(want - this.speed, -rate, rate);

    // Steering lightens with speed, and a tool in the ground holds you straight.
    const limit = down ? 0.22 : this.spec.maxSteer * (1 - 0.6 * clamp(Math.abs(this.speed) / this.spec.roadSpeed, 0, 1));
    this.steer += clamp(this.input.steer * limit - this.steer, -this.spec.steerRate * dt, this.spec.steerRate * dt);

    if (this.half) { this.bendByHand(dt); return; }
    if (this.rolled && apart(this.rolled, this.pose) < 3) this.pose = { x: this.rolled.x, z: this.rolled.z, h: this.rolled.h };
    const h = this.pose.h + ((this.speed * Math.tan(this.steer)) / this.spec.wheelbase) * dt;
    const next = { x: this.pose.x + Math.cos(h) * this.speed * dt, z: this.pose.z + Math.sin(h) * this.speed * dt, h };
    if (this.farm.bumps(this, next)) { this.speed = 0; return; }
    this.pose = next;
    this.rolled = { ...next, bend: this.steer };
  }

  /** The wheel turns the joint, and the joint turns both halves. */
  private bendByHand(dt: number): void {
    const { half } = this, now: Rolled = this.rolled && apart(this.rolled, this.pose) < 3 ? this.rolled : { ...this.pose, bend: 0 };
    const turn = clamp(bendFor(Math.tan(this.steer) / this.spec.wheelbase, half) - now.bend, -BEND_RATE * dt, BEND_RATE * dt);
    const next = rollOn(now, this.speed * dt, turn, half);
    if (this.farm.bumps(this, next)) { this.speed = 0; return; }
    this.rolled = next; this.pose = { x: next.x, z: next.z, h: next.h };
  }

  private wearAndTear(dt: number): void {
    const hours = dt / 3600, moving = Math.abs(this.speed) > 0.2;
    const load = !this.engineOn ? 0 : this.cutting ? 1 : moving ? 0.45 : 0.15;
    this.load += (load - this.load) * Math.min(1, dt * 4);
    if (!this.engineOn) return;

    this.hours += hours;
    const before = this.fuel;
    this.fuel = Math.max(0, before - this.fuelPerHour * hours);
    if (this.fuel < this.spec.tankGal * 0.12 && !this.warnedFuel && !this.field) { this.warnedFuel = true; this.farm.notice(`${this.name} is low on fuel.`, "warn"); }
    if (before > 0 && this.fuel === 0) {
      this.farm.notice(`${this.name} ran out of fuel.`, "warn");
      this.farm.fuelTruck(this)?.give({ kind: "refill", who: this.id });
    }

    const strain = this.cutting ? 1 : moving ? 0.2 : 0.05;
    for (const id of PART_IDS) {
      if (id === "shares" && (this.cutting !== "plow" || !this.plow)) continue;
      const was = this.condition(id)!, now = Math.max(0, was - WEAR_PER_HOUR[id] * strain * hours * wearOf(this.hand));
      if (id === "shares") this.plow!.shares = now; else this.parts[id] = now;
      if (was >= 0.15 && now < 0.15) this.farm.notice(`${this.name}: ${PART_INFO[id].name.toLowerCase()} ${id === "tires" || id === "shares" ? "need" : "needs"} attention.`, "warn");
    }
    if (!moving) return;
    // Wet ground sticks to everything.
    const wet = this.farm.sky.wet;
    this.mud += (this.cutting === "harvest" ? 0.12 : this.cutting ? 0.3 : this.onPlowed ? 0.2 : 0.03 + 0.12 * wet) * (1 + 2.2 * wet) * hours;
    if (this.cutting && this.towing) this.toolMud += 0.5 * (1 + 1.4 * wet) * hours;
    if (this.mud > 0.002) { this.dirt.add(this.mud); this.mud = 0; }
    if (this.toolMud > 0.002 && this.tool) { this.tool.dirt.add(this.toolMud); this.toolMud = 0; }
  }

  /** Out of fuel: someone walks out with a can. Never refused, or a broke farmer would be stuck. */
  rescue(): void {
    if (!this.stalled) return;
    this.farm.money = Math.max(0, this.farm.money - PRICES.fuelCan);
    this.fuel = PRICES.fuelCanGal;
    this.warnedFuel = true;
    this.write("Ran dry. Walked a can of fuel out.");
  }
}

