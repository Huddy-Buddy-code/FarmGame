/**
 * Every number that shapes the game: the land, the machine, the money.
 *
 * Distances are meters. x runs right, z runs toward the viewer, and a heading
 * of 0 points along +x (heading h points along (cos h, sin h) in x/z).
 *
 * The land is true size, and so is time: at 1x a tractor covers ground and
 * burns fuel at the rate a real one would. The speed buttons do the rest.
 */

import type { Crop } from "./crops/crop";

export interface Rect { x0: number; z0: number; x1: number; z1: number }
export interface Pose { x: number; z: number; h: number }

/** The farmyard, which is ours to lay out. Everything past it is a real place. */
export const YARD: Rect = { x0: -84, z0: -62, x1: 8, z1: 50 };

/** The plow has four bottoms, each cutting a furrow this wide. */
export const BOTTOMS = 4, FURROW = 0.8;
export const PLOW_WIDTH = BOTTOMS * FURROW;
/** How far behind the rear axle the first bottom does its work. */
export const PLOW_BACK = 3;
/** A furrow plus the slice thrown over beside it. */
export const CUT_WIDTH = 1.58;
/** How far behind the axle bottom `i` turns the soil, and where its clean wall is. */
export const bottomAt = (i: number, of = BOTTOMS): { back: number; wall: number } => ({ back: PLOW_BACK + 0.65 * i, wall: FURROW * (of / 2 - 1 - i) });
/**
 * Every ordinary tool does four at once, bottoms or rows, and that's one strip.
 * The big ones do several strips side by side.
 */
export const BIG_BOTTOMS = 2 * BOTTOMS, BIG_ROWS = 4 * BOTTOMS, BIG_HEAD = 2 * BOTTOMS;
/** Strips left along every edge for turning on, plowed last. Four is room for a tractor to swing right round in one go. */
export const HEADLAND_STRIPS = 4;

export const DAY_START_MIN = 7.5 * 60;

/** Corn rows are this far apart, so a pass of any tool is four of them. */
export const ROW = 0.8;

/** Jobs on a field. A disc works stubble up in one shallow pass, instead of plowing it. */
export type Op = "plow" | "disc" | "feed" | "plant" | "spray" | "harvest";
/** Jobs that go over whatever is there and leave it standing: fertilizing and spraying. */
export const goesOver = (op: string | undefined): boolean => op === "feed" || op === "spray";
export type ToolKind = "plow" | "disc" | "spreader" | "planter" | "drill" | "sprayer" | "wagon" | "stock" | "head";
/** How fast a job goes and what it burns, with one kind of tool. */
export interface Work {
  speed: number; fuel: number;
  /** How far behind the axle the work happens (ahead, if negative), and how much later the last part of it is. */
  back: number; trail: number;
  /** Run-up before a row, so the tool is down by the time it starts, and the run past the end, so it's clear before the turn. */
  lead: number; runout: number;
}
export const OPS: Record<Op, { name: string; doing: string; past: string }> = {
  plow: { name: "Plow", doing: "Plowing", past: "plowed" },
  disc: { name: "Disc", doing: "Discing", past: "disced" },
  feed: { name: "Fertilize", doing: "Fertilizing", past: "fertilized" },
  plant: { name: "Plant", doing: "Planting", past: "planted" },
  spray: { name: "Spray", doing: "Spraying", past: "sprayed" },
  harvest: { name: "Harvest", doing: "Harvesting", past: "harvested" },
};
/** The job each kind of tool does. */
export const JOBS: Record<ToolKind, Op | null> = { plow: "plow", disc: "disc", spreader: "feed", planter: "plant", drill: "plant", sprayer: "spray", head: "harvest", wagon: null, stock: null };

export type RigId = "plow" | "bigplow" | "disc" | "spreader" | "bigspreader" | "planter" | "bigplanter" | "drill" | "airdrill" | "sprayer" | "bigsprayer" | "wagon" | "cart" | "trailer" | "stock" | "head" | "bighead";
/** Something a tractor pulls, or a combine's header: how big it is and how it behaves. */
export interface Rig {
  kind: ToolKind; name: string;
  /** Bottoms or rows at once, 0.8 m each. Every ordinary tool does four, and that's one strip. For wagons, it's just which one. */
  does: number;
  /** How far behind the tractor's axle it reaches, and half its width on the road. */
  tail: number; half: number;
  /** Takes a big tractor to pull, or the pickup. */
  heavy?: boolean; truck?: boolean;
  /** Goes behind anything with a hitch. */
  any?: boolean;
  /** Folds up for the road, and goes under a roof. */
  folds?: boolean; fits?: boolean;
  /**
   * Swings on a pin this far behind the tractor's axle, rather than riding on
   * the back. For tools, the middle is as far behind that: being equal, they
   * run right in the tractor's track in a bend. Wagons say how far to their own axle.
   */
  pin?: number; tongue?: number;
  /** Bushels it holds, where they come out, measured from the tractor's axle, how many a second, and the tightest turn it takes. */
  room?: number; spout?: Auger; dump?: number; turn?: number;
  /** The box it gets dirty in: along, up and out. */
  box: [number, number, number, number, number, number];
  work?: Work;
}
const row = { back: 3.3, trail: 0, lead: 2.6, runout: 1.3 }, WIDE = { trail: 0, lead: 3.4, runout: 1.3 };
export const RIGS: Record<RigId, Rig> = {
  plow: { kind: "plow", name: "plow", does: BOTTOMS, tail: 5, half: 1.8, fits: true, box: [-3.8, -0.2, -1.4, -0.7, 2.2, 1.4], work: { ...row, speed: 2.7, fuel: 9, back: PLOW_BACK, trail: 0.65 * (BOTTOMS - 1) } },
  bigplow: { kind: "plow", name: "plow", does: BIG_BOTTOMS, tail: 11, half: 2.5, heavy: true, folds: true, pin: (PLOW_BACK + (0.65 * (BIG_BOTTOMS - 1)) / 2) / 2, box: [-8.6, -0.2, -2.8, -0.7, 2.6, 2.8], work: { ...WIDE, speed: 3, fuel: 24, back: PLOW_BACK, trail: 0.65 * (BIG_BOTTOMS - 1) } },
  disc: { kind: "disc", name: "disc", does: 8, tail: 8.2, half: 2.2, heavy: true, folds: true, pin: 2.7, box: [-8, -0.2, -2.2, -0.7, 2.6, 2.2], work: { ...WIDE, speed: 3.4, fuel: 17, back: 5.4 } },
  planter: { kind: "planter", name: "planter", does: BOTTOMS, tail: 4.6, half: 1.8, fits: true, box: [-3.8, -0.2, -1.4, -0.7, 2.2, 1.4], work: { ...row, speed: 2.6, fuel: 6 } },
  bigplanter: { kind: "planter", name: "planter", does: BIG_ROWS, tail: 8.2, half: 2.5, heavy: true, folds: true, pin: 2.7, box: [-6, -0.2, -2.4, -0.7, 3.6, 2.4], work: { ...WIDE, speed: 2.9, fuel: 16, back: 5.4 } },
  drill: { kind: "drill", name: "drill", does: BOTTOMS, tail: 4.5, half: 1.8, fits: true, box: [-3.8, -0.2, -1.4, -0.7, 2, 1.4], work: { ...row, speed: 2.7, fuel: 5.5, back: 3.1 } },
  airdrill: { kind: "drill", name: "drill", does: BIG_ROWS, tail: 8.8, half: 2.3, heavy: true, folds: true, pin: 2.9, box: [-8.6, -0.2, -2.2, -0.7, 3.8, 2.2], work: { ...WIDE, speed: 3.2, fuel: 17, back: 5.8 } },
  spreader: { kind: "spreader", name: "spreader", does: 8, tail: 3.2, half: 1.4, fits: true, box: [-2.6, -0.2, -1.2, -0.7, 2, 1.2], work: { ...row, speed: 3.3, fuel: 5 } },
  bigspreader: { kind: "spreader", name: "spreader", does: 16, tail: 7, half: 1.7, pin: 2.7, box: [-6.8, -0.2, -1.6, -0.7, 2.9, 1.6], work: { ...WIDE, speed: 4.5, fuel: 8, back: 5.4 } },
  sprayer: { kind: "sprayer", name: "sprayer", does: 8, tail: 3.6, half: 1.8, folds: true, fits: true, box: [-2.8, -0.2, -1.4, -0.7, 2.4, 1.4], work: { ...row, speed: 3.4, fuel: 5, back: 2.9 } },
  bigsprayer: { kind: "sprayer", name: "sprayer", does: 16, tail: 7.8, half: 1.8, folds: true, pin: 2.9, box: [-7.4, -0.2, -1.7, -0.7, 3.2, 1.7], work: { ...WIDE, speed: 4.6, fuel: 8, back: 5.8 } },
  wagon: { kind: "wagon", name: "wagon", does: 0, tail: 9.2, half: 1.3, fits: true, pin: 1.45, tongue: 4.85, room: 480, spout: { ahead: -6.3, side: 1.75 }, dump: 4, turn: 5, box: [-2, 0, -1.2, 2, 2.4, 1.2] },
  cart: { kind: "wagon", name: "grain cart", does: 1, tail: 11, half: 1.85, heavy: true, pin: 1.6, tongue: 6, room: 1000, spout: { ahead: -4.6, side: 3.5 }, dump: 9, turn: 6, box: [-3, 0, -1.7, 3, 3, 1.7] },
  trailer: { kind: "wagon", name: "grain trailer", does: 2, tail: 11, half: 1.3, truck: true, pin: -0.1, tongue: 7.4, room: 460, spout: { ahead: -6.4, side: 1.75 }, dump: 5, turn: 7, box: [-3.2, 0, -1.2, 5, 2.8, 1.2] },
  stock: { kind: "stock", name: "stock trailer", does: 3, tail: 8.85, half: 1.25, any: true, fits: true, pin: 1.45, tongue: 4.5, turn: 5, box: [-2.9, 0, -1.05, 3.2, 2.4, 1.05] },
  head: { kind: "head", name: "header", does: BOTTOMS, tail: 5.8, half: 1.8, fits: true, room: 240, box: [-3.8, -0.2, -1.4, -0.7, 2.2, 1.4], work: { speed: 2.1, fuel: 9, back: -3.9, trail: 0, lead: 1, runout: 5.9 } },
  bighead: { kind: "head", name: "header", does: BIG_HEAD, tail: 5.8, half: 2.5, heavy: true, folds: true, room: 420, box: [-8.6, -0.2, -2.8, -0.7, 2.6, 2.8], work: { speed: 2.4, fuel: 18, back: -4.6, trail: 0, lead: 1.8, runout: 6.6 } },
};
export const rigOf = (kind: ToolKind, does: number): Rig => Object.values(RIGS).find((r) => r.kind === kind && r.does === does)!;
/** What a job needs on the back. Wheat goes in with a drill. */
export const toolFor = (op: Op, crop: Crop = "corn"): ToolKind => op === "harvest" ? "head" : op === "spray" ? "sprayer" : op === "feed" ? "spreader" : op === "plant" ? (crop === "wheat" ? "drill" : "planter") : op;
/** What a job takes with a tool, or with the ordinary one for it. */
export const workOf = (op: Op, rig: Rig | null = null): Work => (rig && JOBS[rig.kind] === op ? rig : RIGS[toolFor(op) as RigId]).work!;
/** Seconds a big tool takes to fold up for the road, or out again. */
export const FOLD_SECONDS = 9;
/** Tools by kind: what to call one, and how far the ordinary one reaches. */
export const TOOLS = Object.fromEntries((["plow", "disc", "spreader", "planter", "drill", "sprayer", "wagon", "stock", "head"] as const).map((k) => [k, RIGS[k]])) as Record<ToolKind, Rig>;
/** From the tractor's axle to the middle of the ordinary wagon. */
export const PLOW_PIN = RIGS.bigplow.pin!, PLANTER_PIN = RIGS.bigplanter.pin!;
/** Where the combine's auger lets grain fall: ahead of its axle, and off its left side. */
export interface Auger { ahead: number; side: number }
export const AUGER: Auger = { ahead: -0.9, side: 4.6 };
/** The big harvester's reaches out past its wider head, and pours faster. */
export const BIG_AUGER: Auger = { ahead: -1.2, side: 6.4 };

/**
 * Unloading while the combine keeps picking. It calls once its tank will be
 * this full by the end of the row, and the wagon keeps this many meters clear
 * of each end, so there's always room to turn.
 */
export const ROLLING = { call: 0.75, start: 25, end: 30 };

export const SPEEDS = [0, 1, 5, 20, 60];

/** Sized and geared like a 130-horsepower row-crop tractor. */
export const TRACTOR = {
  wheelbase: 3,
  /** Tightest turn the driver takes when following a route. */
  turnRadius: 3.4,
  /** As far as the front tires turn without meeting the hood. */
  maxSteer: 0.78,
  steerRate: 1.9,
  accel: 1.6,
  /** Meters a second: 18 mph on the road, 6 mph in a field. */
  roadSpeed: 8,
  reverseSpeed: 1.7,
  turnSpeed: 3,
  tankGal: 46,
  /** Gallons an hour. */
  fuelIdle: 0.8,
  fuelRoad: 4.5,
  /** How far the machine reaches ahead of and behind the rear axle. */
  nose: 3.8, tail: 1.3,
  /** Half its width, and how much faster than usual it pulls the big plow. */
  half: 1.3, grunt: 1,
};

/** A four-row combine of the same age. Its axle is up front under the cab, and it steers from the back. */
export const COMBINE: typeof TRACTOR = {
  ...TRACTOR, wheelbase: 4.2, turnRadius: 4.6, maxSteer: 0.8, accel: 1.2, roadSpeed: 6, reverseSpeed: 1.8, turnSpeed: 2.6, tankGal: 70, fuelIdle: 1.4, fuelRoad: 6, nose: 5, tail: 5.8, half: 1.9,
};
/** A one-ton pickup, on dual rear tires. It's the quickest thing on the farm, and can't pull anything but its trailer. */
const PICKUP: typeof TRACTOR = { ...TRACTOR, wheelbase: 4.8, turnRadius: 6.6, maxSteer: 0.66, steerRate: 2.4, accel: 2.6, roadSpeed: 15, reverseSpeed: 2.4, turnSpeed: 3.6, tankGal: 40, fuelIdle: 0.5, fuelRoad: 3.4, nose: 6.05, tail: 1.65, half: 1.55 };
/** Gallons in the fuel tank in the pickup's bed, for filling up tractors out in the field. */
export const BED_TANK = 110;
/** An eight-row one, on dual front tires. */
const HARVESTER: typeof TRACTOR = { ...COMBINE, wheelbase: 4.7, turnRadius: 5.4, maxSteer: 0.78, accel: 1.3, roadSpeed: 7, turnSpeed: 2.8, tankGal: 220, fuelIdle: 2.6, fuelRoad: 12, nose: 5.9, tail: 6.6, half: 2.3 };
/** 380 horsepower, on dual rear tires. */
const DUALS: typeof TRACTOR = { ...TRACTOR, wheelbase: 3.5, turnRadius: 5, maxSteer: 0.68, steerRate: 1.5, accel: 1.8, roadSpeed: 9.5, tankGal: 150, fuelIdle: 1.7, fuelRoad: 9, nose: 5.2, tail: 1.6, half: 2.1 };
/** 640 horsepower on eight tires. It bends in the middle to steer. */
const QUAD: typeof TRACTOR = { ...DUALS, wheelbase: 4.2, turnRadius: 6.6, steerRate: 1.1, tankGal: 260, fuelIdle: 2.6, fuelRoad: 14, nose: 6.5, tail: 1.9, half: 2.25, grunt: 1.3 };

/** Seconds to raise or lower the plow. */
export const LIFT_SECONDS = 0.7;

export const PRICES = {
  fuelPerGal: 3.6,
  fuelCan: 25,
  fuelCanGal: 5,
  oil: 85,
  filter: 45,
  tires: 640,
  shares: 180,
  paint: 350,
};

/** Tires, as offsets from the middle of the rear axle. */
const TIRES: { dx: number; dz: number; w: number; rear: boolean }[] = [1, -1].flatMap((s) => [{ dx: 2.99, dz: s * 0.936, w: 0.26, rear: false }, { dx: 0, dz: s * 0.962, w: 0.6, rear: true }]);

export type Tire = (typeof TIRES)[number];
/** Two tires side by side on each end of an axle. */
const pairs = (dx: number, w: number, rear: boolean): Tire[] => [1, -1].flatMap((s) => [1.03, 1.79].map((z) => ({ dx, dz: s * z, w, rear })));

/** The tractors there are. The first came with the farm. */
export type Make = "row" | "duals" | "quad" | "harvester" | "pickup";
export const MAKES: Record<Make, { model: string; spec: typeof TRACTOR; tires: Tire[]; paint: string }> = {
  row: { model: "Marlow 130", spec: TRACTOR, tires: TIRES, paint: "#2f6f9f" },
  duals: { model: "Marlow 380 Dually", spec: DUALS, tires: [...[1, -1].map((s) => ({ dx: 3.5, dz: s * 1.118, w: 0.5, rear: false })), ...pairs(0, 0.62, true)], paint: "#2b3238" },
  quad: { model: "Marlow 640 Quad", spec: QUAD, tires: [...pairs(4.2, 0.66, true), ...pairs(0, 0.66, true)], paint: "#c2410c" },
  pickup: { model: "Colter One-Ton Dually", spec: PICKUP, tires: [...[1, -1].map((s) => ({ dx: 4.8, dz: s * 1.12, w: 0.32, rear: false })), ...[1, -1].flatMap((s) => [1.06, 1.41].map((z) => ({ dx: 0, dz: s * z, w: 0.3, rear: false })))], paint: "#b4231c" },
  harvester: { model: "Harlan 880 8-row", spec: HARVESTER, tires: [...[1, -1].flatMap((s) => [1.22, 1.98].map((z) => ({ dx: 0, dz: s * z, w: 0.6, rear: true }))), ...[1, -1].map((s) => ({ dx: -4.7, dz: s * 1.25, w: 0.5, rear: false }))], paint: "#e2a100" },
};
/** Machines you can buy new, up to `most` of each. */
export type Ware = "pickup" | "duals" | "quad" | "harvester" | "disc" | "bigplow" | "bigplanter" | "airdrill" | "bigspreader" | "bigsprayer" | "cart" | "trailer";
export const WARES: Record<Ware, { name: string; blurb: string; price: number; most: number; called: string[]; /** What it is, if it's a tool. */ tool?: RigId }> = {
  pickup: { name: "One-ton pickup", blurb: "Takes fuel out to tractors in the field, and pulls the grain trailer.", price: 39000, most: 2, called: ["Buck", "Dusty"] },
  duals: { name: "380 Dually", blurb: "380 horsepower on dual rear tires. Pulls the big tools.", price: 68000, most: 2, called: ["Brutus", "Duke"] },
  quad: { name: "640 Quad", blurb: "640 horsepower on eight tires. Pulls tillage faster still.", price: 115000, most: 2, called: ["Goliath", "Titan"] },
  harvester: { name: "880 Harvester", blurb: "Eight-row corn head that folds for the road, on dual front tires.", price: 142000, most: 1, called: ["Magnus"] },
  disc: { name: "21-foot disc", blurb: "Works stubble up in one quick pass. Leaves more weeds than plowing. Needs a big tractor.", price: 24000, most: 2, called: ["Disc", "Second disc"], tool: "disc" },
  bigplow: { name: "8-bottom plow", blurb: "Turns twice the ground on every pass. Needs a big tractor.", price: 26000, most: 2, called: ["Big plow", "Second big plow"], tool: "bigplow" },
  bigplanter: { name: "16-row planter", blurb: "Plants four times the corn on every pass. Needs a big tractor.", price: 58000, most: 2, called: ["Big planter", "Second big planter"], tool: "bigplanter" },
  airdrill: { name: "42-foot air drill", blurb: "Drills four times the wheat on every pass. Needs a big tractor.", price: 54000, most: 2, called: ["Air drill", "Second air drill"], tool: "airdrill" },
  bigspreader: { name: "5-ton spreader", blurb: "Throws fertilizer twice as wide, and faster. Any tractor can pull it.", price: 17500, most: 2, called: ["Big spreader", "Second big spreader"], tool: "bigspreader" },
  bigsprayer: { name: "42-foot sprayer", blurb: "Covers twice the crop, and faster. Any tractor can pull it.", price: 21000, most: 2, called: ["Big sprayer", "Second big sprayer"], tool: "bigsprayer" },
  cart: { name: "Grain cart", blurb: "Holds 1,000 bushels and empties itself fast. Needs a big tractor.", price: 36000, most: 2, called: ["Grain cart", "Second cart"], tool: "cart" },
  trailer: { name: "Gooseneck grain trailer", blurb: "Hauls 460 bushels to the elevator behind the pickup, at road speed.", price: 14500, most: 2, called: ["Gooseneck", "Second gooseneck"], tool: "trailer" },
};
export const COMBINE_TIRES: Tire[] = [1, -1].flatMap((s) => [{ dx: 0, dz: s * 1.33, w: 0.74, rear: true }, { dx: -4.2, dz: s * 1.05, w: 0.36, rear: false }]);
const under = (dx: number[], dz: number, w: number): Tire[] => [1, -1].flatMap((s) => dx.map((x) => ({ dx: x, dz: s * dz, w, rear: false })));
/** The same for what they pull, from the middle of a wagon or, for tools, the middle of the tool. */
export const WAGON_TIRES: Tire[][] = [under([0], 0.98, 0.34), under([0], 1.36, 0.86), under([-0.5, 0.5], 1.06, 0.26), under([-0.46, 0.46], 1.08, 0.22)];

/** Seconds each service takes at 1x. */
export const SERVICE = { gallonsPerSecond: 0.8, washBase: 20, washPerDirt: 80, paint: 150, /** Taking one header off a combine and putting on the other. */ swap: 120,
  /** Bushels a second: combine to wagon, and wagon to bin or back. */
  unload: 2.5, bigUnload: 4.5, dump: 4 };

export type PartId = "oil" | "filter" | "tires" | "shares";
export const PART_INFO: Record<PartId, { name: string; job: string; doing: string; price: number; seconds: number; effect: string }> = {
  oil: { name: "Engine oil", job: "Change the oil", doing: "Changing the oil", price: PRICES.oil, seconds: 90, effect: "Old oil burns more fuel and smokes. Run it to zero and the engine barely pulls." },
  filter: { name: "Air filter", job: "Swap the air filter", doing: "Swapping the air filter", price: PRICES.filter, seconds: 40, effect: "A clogged filter robs power." },
  tires: { name: "Tires", job: "Fit new tires", doing: "Fitting new tires", price: PRICES.tires, seconds: 150, effect: "Worn tires slip." },
  shares: { name: "Plow shares", job: "Bolt on new shares", doing: "Bolting on new shares", price: PRICES.shares, seconds: 100, effect: "Dull shares drag and slow the plow." },
};
export const PART_IDS = Object.keys(PART_INFO) as PartId[];

/** Wear per hour of field work. Road driving wears a fifth as fast. */
export const WEAR_PER_HOUR: Record<PartId, number> = { oil: 0.039, filter: 0.065, tires: 0.026, shares: 0.073 };
/** Paint lost per hour out in the weather. None under a roof. */
export const WEATHERING = 0.004;

/** Old farm buildings that stay put. Drivers route around these and you can't drive through them. */
export const OBSTACLES: Rect[] = [
  { x0: -45.5, z0: -48.5, x1: -30.5, z1: -39.5 }, // workshop
  { x0: -25.5, z0: -50, x1: -12, z1: -38 }, // grain bins
  { x0: -73, z0: 16, x1: -60, z1: 28 }, // farmhouse
  { x0: -78, z0: -16, x1: -72, z1: -10 }, // windmill
  { x0: -50, z0: 26, x1: -46, z1: 30 }, // oak
  { x0: -65.4, z0: 6.8, x1: -59.8, z1: 9.6 }, // the truck
];

/** Smaller things in the yard. You can brush past them, but not build on them. */
export const PROPS: Rect[] = [
  { x0: 9, z0: -51, x1: 20, z1: -45 }, // hay bales
  { x0: -82, z0: -52.5, x1: -54, z1: -51.5 }, { x0: -44, z0: -52.5, x1: -6, z1: -51.5 }, // roadside fence
  { x0: -79, z0: 29.5, x1: -53.5, z1: 34.5 }, // garden fence
  { x0: -61, z0: 16, x1: -57, z1: 17.5 }, // woodpile
  { x0: -78, z0: -10, x1: -74, z1: -6.5 }, // stock tank
];

export type TreeKind = "maple" | "gold" | "oak" | "fir";
/** Trees around the yard: x, z, height, kind. */
export const YARD_TREES: [number, number, number, TreeKind][] = [
  [-48, 28, 12.5, "oak"], [-78, 12, 8, "maple"], [-77, 27, 9, "gold"], [-60, 39, 8.5, "maple"], [-70, 43, 9, "oak"], [-26, 48, 7, "maple"],
  [-80, -30, 9, "maple"], [-79, -45, 8, "oak"], [-7, 40, 8.5, "maple"], [-14, 45, 9, "oak"], [-4, 22, 7.5, "gold"], [-3, -38, 8, "oak"],
  [-81, -20, 10, "fir"], [-81, 3, 9, "fir"], [-81, 41, 11, "fir"], [-4, 33, 8, "fir"],
];
