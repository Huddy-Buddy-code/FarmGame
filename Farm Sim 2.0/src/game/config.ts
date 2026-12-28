/**
 * Every number that shapes the game: the land, the machine, the money.
 *
 * Distances are meters. x runs right, z runs toward the viewer, and a heading
 * of 0 points along +x (heading h points along (cos h, sin h) in x/z).
 *
 * The land is true size, and so is time: at 1x a tractor covers ground and
 * burns fuel at the rate a real one would. The speed buttons do the rest.
 */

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
/** The big plow has twice the bottoms, so it does two strips at a time. */
export const BIG_BOTTOMS = 2 * BOTTOMS;
/** Strips left along every edge for turning on, plowed last. Four is room for a tractor to swing right round in one go. */
export const HEADLAND_STRIPS = 4;

export const DAY_START_MIN = 7.5 * 60;

/** Corn rows are this far apart, so a pass of any tool is four of them. */
export const ROW = 0.8;

export type Op = "plow" | "plant" | "harvest";
export type ToolKind = "plow" | "planter" | "wagon" | "head";
/** Field work: what it needs, how fast it goes and what it burns. */
export const OPS: Record<Op, {
  tool: ToolKind; name: string; doing: string; past: string;
  speed: number; fuel: number;
  /** How far behind the axle the work happens (ahead, if negative), and how much later the last part of it is. */
  back: number; trail: number;
  /** Run-up before a row, so the tool is down by the time it starts, and the run past the end, so it's clear before the turn. */
  lead: number; runout: number;
}> = {
  plow: { tool: "plow", name: "Plow", doing: "Plowing", past: "plowed", speed: 2.7, fuel: 9, back: 3, trail: 0.65 * (BOTTOMS - 1), lead: 2.6, runout: 1.3 },
  plant: { tool: "planter", name: "Plant", doing: "Planting", past: "planted", speed: 2.6, fuel: 6, back: 3.3, trail: 0, lead: 2.6, runout: 1.3 },
  harvest: { tool: "head", name: "Harvest", doing: "Harvesting", past: "harvested", speed: 2.1, fuel: 9, back: -3.9, trail: 0, lead: 1, runout: 5.9 },
};
/** The same for the big plow, which only the big tractors can pull. */
const BIG_PLOW: (typeof OPS)["plow"] = { ...OPS.plow, speed: 3, fuel: 24, trail: 0.65 * (BIG_BOTTOMS - 1), lead: 3.4 };
export const workOf = (op: Op, bottoms = BOTTOMS): (typeof OPS)["plow"] => op === "plow" && bottoms > BOTTOMS ? BIG_PLOW : OPS[op];
/** Grain room in bushels, and how far a tool reaches behind the tractor's axle. */
export const TOOLS: Record<ToolKind, { name: string; room: number; tail: number }> = {
  plow: { name: "plow", room: 0, tail: 5 }, planter: { name: "planter", room: 0, tail: 4.6 }, wagon: { name: "wagon", room: 480, tail: 9.2 }, head: { name: "corn head", room: 240, tail: 5.8 },
};
/** The wagon trails from a pin: how far behind the tractor's axle that is, and from there to its own axle. */
export const WAGON = { pin: 1.45, tongue: 4.85 };
export const WAGON_REACH = WAGON.pin + WAGON.tongue;
/**
 * The big plow swings on a pin, this far behind the axle, and its middle is as
 * far behind that. Being equal, it runs right in the tractor's track in a bend.
 */
export const PLOW_PIN = (PLOW_BACK + BIG_PLOW.trail / 2) / 2;
/** Where the combine's auger lets grain fall: ahead of its axle, and off its left side. */
export const AUGER = { ahead: -0.9, side: 4.6 };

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
  turnRadius: 3.2,
  maxSteer: 0.8,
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
  /** Half its width, how many bottoms it can pull, and how much faster than usual it pulls the big plow. */
  half: 1.3, bottoms: BOTTOMS, grunt: 1,
};

/** A four-row combine of the same age. Its axle is up front under the cab, and it steers from the back. */
export const COMBINE: typeof TRACTOR = {
  ...TRACTOR, wheelbase: 4.2, turnRadius: 4.6, maxSteer: 0.75, accel: 1.2, roadSpeed: 6, reverseSpeed: 1.8, turnSpeed: 2.6, tankGal: 70, fuelIdle: 1.4, fuelRoad: 6, nose: 5, tail: 5.8, half: 1.9, bottoms: 0,
};
/** 380 horsepower, on dual rear tires. */
const DUALS: typeof TRACTOR = { ...TRACTOR, wheelbase: 3.5, turnRadius: 4.6, maxSteer: 0.72, steerRate: 1.5, accel: 1.8, roadSpeed: 9.5, tankGal: 150, fuelIdle: 1.7, fuelRoad: 9, nose: 5.2, tail: 1.6, half: 2.1, bottoms: BIG_BOTTOMS };
/** 640 horsepower on eight tires. It bends in the middle to steer. */
const QUAD: typeof TRACTOR = { ...DUALS, wheelbase: 4.2, turnRadius: 5.2, steerRate: 1.1, tankGal: 260, fuelIdle: 2.6, fuelRoad: 14, nose: 6.5, tail: 1.9, half: 2.25, grunt: 1.3 };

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
export const TIRES: { dx: number; dz: number; w: number; rear: boolean }[] = [1, -1].flatMap((s) => [{ dx: 2.99, dz: s * 0.806, w: 0.26, rear: false }, { dx: 0, dz: s * 0.962, w: 0.6, rear: true }]);

export type Tire = (typeof TIRES)[number];
/** Two tires side by side on each end of an axle. */
const pairs = (dx: number, w: number, rear: boolean): Tire[] => [1, -1].flatMap((s) => [1.03, 1.79].map((z) => ({ dx, dz: s * z, w, rear })));

/** The tractors there are. The first came with the farm. */
export type Make = "row" | "duals" | "quad";
export const MAKES: Record<Make, { model: string; spec: typeof TRACTOR; tires: Tire[]; paint: string }> = {
  row: { model: "Marlow 130", spec: TRACTOR, tires: TIRES, paint: "#2f6f9f" },
  duals: { model: "Marlow 380 Dually", spec: DUALS, tires: [...[1, -1].map((s) => ({ dx: 3.5, dz: s * 1.05, w: 0.5, rear: false })), ...pairs(0, 0.62, true)], paint: "#2b3238" },
  quad: { model: "Marlow 640 Quad", spec: QUAD, tires: [...pairs(4.2, 0.66, true), ...pairs(0, 0.66, true)], paint: "#c2410c" },
};
/** Machines you can buy new, up to `LIMIT` of each. */
export type Ware = "duals" | "quad" | "bigplow";
export const LIMIT = 2;
export const WARES: Record<Ware, { name: string; blurb: string; price: number; called: string[] }> = {
  duals: { name: "380 Dually", blurb: "380 horsepower on dual rear tires. Pulls the big plow.", price: 68000, called: ["Brutus", "Duke"] },
  quad: { name: "640 Quad", blurb: "640 horsepower on eight tires. Pulls it faster still.", price: 115000, called: ["Goliath", "Titan"] },
  bigplow: { name: "8-bottom plow", blurb: "Turns twice the ground on every pass. Needs a big tractor.", price: 26000, called: ["Big plow", "Second big plow"] },
};
export const COMBINE_TIRES: Tire[] = [1, -1].flatMap((s) => [{ dx: 0, dz: s * 1.33, w: 0.74, rear: true }, { dx: -4.2, dz: s * 1.05, w: 0.36, rear: false }]);
export const WAGON_TIRES: Tire[] = [1, -1].map((s) => ({ dx: 0, dz: s * 0.98, w: 0.34, rear: false }));

/** Seconds each service takes at 1x. */
export const SERVICE = { gallonsPerSecond: 0.8, washBase: 20, washPerDirt: 80, paint: 150,
  /** Bushels a second: combine to wagon, and wagon to bin or back. */
  unload: 2.5, dump: 4 };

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
