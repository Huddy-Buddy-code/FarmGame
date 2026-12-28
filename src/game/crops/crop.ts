/**
 * The calendar and the crops: when things grow, ripen, dry and sell. All plain
 * sums on the day of the year, so skipping ahead lands in the same place as
 * waiting.
 */
import type { Op } from "../config";

export const YEAR = 365;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Day of the year (1 is January 1st) for a month (1 to 12) and a day in it. */
export const dayOf = (month: number, date: number): number => LENGTHS.slice(0, month - 1).reduce((a, b) => a + b, 0) + date;
export function dateText(day: number): string {
  let d = ((Math.round(day) - 1 + YEAR * 10) % YEAR) + 1, m = 0;
  while (d > LENGTHS[m]!) d -= LENGTHS[m++]!;
  return `${MONTHS[m]} ${d}`;
}
export const seasonName = (day: number): string => day < 60 || day >= 335 ? "Winter" : day < 152 ? "Spring" : day < 244 ? "Summer" : "Fall";

export type Crop = "corn" | "wheat";
interface Rules {
  name: Crop; /** What a combine wears to cut it. */ head: string;
  seedPerAcre: number; bushelsPerAcre: number; plantFrom: number; bestFrom: number; bestTo: number; plantTo: number; latePerDay: number;
  wet: number; dryPerDay: number; dry: number; tooWet: number; shrink: number; fallsFrom: number; fallsPerDay: number;
  /** Weeds: how far along the crop is when they're up and when it's too tall to drive over, what spraying costs an acre, and the most they can take. */
  spray: { from: number; to: number; cost: number; worst: number };
  /** Pounds of nitrogen an acre it takes to do its best. */
  feed: number;
  price: number; peak: number; peakDay: number; /** Growing weather it takes to ripen, and meters tall. */ need: number; tall: number;
}
export const CORN: Rules = {
  name: "corn", head: "corn header", need: 110, tall: 2.65,
  /** Seed, for each acre planted. */
  seedPerAcre: 140, feed: 180,
  bushelsPerAcre: 200,
  /** The soil is warm enough from here, and past the end it won't ripen before winter. */
  plantFrom: dayOf(4, 15), bestFrom: dayOf(4, 20), bestTo: dayOf(5, 10), plantTo: dayOf(6, 5),
  /** Share of the crop lost for each day planted too late. */
  latePerDay: 0.012,
  /** Water in ripe corn, how fast it dries on the stalk, and what the elevator wants. */
  wet: 35, dryPerDay: 0.55, dry: 15, tooWet: 30,
  /** Share of the weight lost for each point of water over that. */
  shrink: 0.02,
  /** Stalks start going down after this. */
  fallsFrom: dayOf(11, 5), fallsPerDay: 0.012,
  spray: { from: 0.05, to: 0.33, cost: 19, worst: 0.2 },
  /** A bushel at harvest. It climbs through winter to a peak in early July. */
  price: 4.4, peak: 0.12, peakDay: dayOf(7, 5),
};
/** Spring wheat. It goes in while it's still cold and comes off in early August. It costs less to grow than corn, and brings in less. */
export const WHEAT: Rules = {
  name: "wheat", head: "grain header", need: 88, tall: 0.92,
  seedPerAcre: 80, feed: 110, bushelsPerAcre: 80,
  plantFrom: dayOf(3, 20), bestFrom: dayOf(3, 25), bestTo: dayOf(4, 25), plantTo: dayOf(5, 15), latePerDay: 0.012,
  wet: 24, dryPerDay: 1, dry: 13.5, tooWet: 20, shrink: 0.02,
  /** Left too long, the heads shatter and spill. */
  fallsFrom: dayOf(8, 31), fallsPerDay: 0.012,
  spray: { from: 0.05, to: 0.5, cost: 12, worst: 0.14 },
  price: 6.4, peak: 0.12, peakDay: dayOf(2, 10),
};
export const CROPS: Record<Crop, Rules> = { corn: CORN, wheat: WHEAT };

/** Growing weather runs from mid-March to late October, warmest in early July. */
const FIRST = 75, SPAN = 225;
const angle = (day: number): number => (Math.PI * Math.min(SPAN, Math.max(0, day - FIRST))) / SPAN;

/** How far along a crop is: 0 when planted, 1 when ripe. */
export const growth = (planted: number, day: number, crop: Crop = "corn"): number => day <= planted ? 0 : ((Math.cos(angle(planted)) - Math.cos(angle(day))) * SPAN) / Math.PI / CROPS[crop].need;

/** The day it gets so far along, or null if winter comes first. */
export function dayAt(planted: number, crop: Crop, progress: number): number | null {
  const c = Math.cos(angle(planted)) - (progress * CROPS[crop].need * Math.PI) / SPAN;
  return c < -1 ? null : FIRST + (Math.acos(c) * SPAN) / Math.PI;
}
/** The day it ripens, or null if winter comes first. */
export const ripeDay = (planted: number, crop: Crop = "corn"): number | null => dayAt(planted, crop, 1);
/** The day it's dry enough to sell without losing any. */
export const dryDay = (planted: number, crop: Crop = "corn"): number | null => { const r = ripeDay(planted, crop), c = CROPS[crop]; return r && r + (c.wet - c.dry) / c.dryPerDay; };
/** The day after it ripens that it's fit to cut. */
export const fitDay = (ripe: number, crop: Crop): number => { const c = CROPS[crop]; return ripe + (c.wet - c.tooWet) / c.dryPerDay + 1; };

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export interface Stand {
  /** 0 to 1, then on past 1 once it's ripe. */
  progress: number;
  /** Meters tall, and how far it has turned from green to tan. */
  height: number; tan: number;
  /** Percent water. */
  moisture: number;
}
export function stand(planted: number, day: number, crop: Crop = "corn"): Stand {
  const c = CROPS[crop], progress = growth(planted, day, crop), ripe = ripeDay(planted, crop), after = ripe === null ? -99 : day - ripe;
  const cold = smooth(290, 315, day); // frost kills it, ripe or not
  return {
    progress, height: c.tall * smooth(0.045, 0.66, progress) ** 1.25,
    // Wheat is gold by the time it's ripe. Corn takes another month.
    tan: Math.max(cold, crop === "wheat" ? smooth(0.78, 1.02, progress) : 0.3 * smooth(0.86, 1, progress) + 0.7 * smooth(0, 26, after)),
    moisture: Math.max(c.dry - 1, c.wet - Math.max(0, after) * c.dryPerDay),
  };
}

/** How a year turns out when the weather is switched off, as a share of a normal crop. The same year always gets the same luck. */
export const luck = (year: number): number => { const r = Math.abs(Math.sin(year * 12.9898 + 4.1) * 43758.5453) % 1; return 0.86 + 0.26 * r; };
export const luckText = (year: number): string => { const v = luck(year); return v < 0.92 ? "a dry summer" : v < 1.04 ? "a fair summer" : "good rains"; };

/** Share of a full crop, from when it was planted. */
export const timely = (planted: number, crop: Crop = "corn"): number => { const c = CROPS[crop]; return Math.max(0.4, 1 - Math.max(0, planted - c.bestTo) * c.latePerDay - Math.max(0, c.bestFrom - planted) * 0.01); };
/** Share still on the stalk this late in the year. */
export const upright = (day: number, crop: Crop = "corn"): number => Math.max(0.3, 1 - Math.max(0, day - CROPS[crop].fallsFrom) * CROPS[crop].fallsPerDay);
/** Share of the weight that's worth anything after drying. */
const afterDrying = (moisture: number, crop: Crop = "corn"): number => 1 - Math.max(0, moisture - CROPS[crop].dry) * CROPS[crop].shrink;

/** Dry bushels an acre, picked on this day. `fortune` is what the year's weather did for it, as a share of a normal crop. */
export const bushels = (planted: number, day: number, fortune: number, crop: Crop = "corn"): number => CROPS[crop].bushelsPerAcre * timely(planted, crop) * fortune * upright(day, crop) * afterDrying(stand(planted, day, crop).moisture, crop);

/**
 * Nitrogen, in pounds an acre. A field has `start` of its own each spring, less
 * if last year's crop went hungry, and some of what was left over.
 */
export const FEED = { start: 55, least: 30, most: 180, perLb: 0.72 };
/** Share of a full crop from so much of the nitrogen it wants. The first pounds do the most good. */
export const fedYield = (share: number): number => 1 - 0.5 * (1 - Math.min(1, Math.max(0, share))) ** 2;
/** What's in the ground for the next crop. */
export const leftOver = (had: number, wanted: number): number => Math.min(FEED.most, FEED.least + (FEED.start - FEED.least) * Math.min(1, had / wanted) + 0.5 * Math.max(0, had - wanted));

/** What a job puts on the ground, in dollars an acre: seed, spray, or so many pounds of fertilizer. */
export const inputCost = (op: Op, crop: Crop, pounds: number): number => op === "plant" ? CROPS[crop].seedPerAcre : op === "spray" ? CROPS[crop].spray.cost : op === "feed" ? pounds * FEED.perLb : 0;
/** How thick weeds stand in a crop this far along, 0 to 1, if nobody sprays them. */
export const weedy = (progress: number, crop: Crop): number => { const { from, to } = CROPS[crop].spray; return smooth(from * 0.6, to * 1.15, progress); };
/** Share of a crop that weeds have taken by the time it's this far along. Early on they do little harm. `rough` is how much of the ground was disced, which leaves more of them. */
export const weedLoss = (progress: number, crop: Crop, rough: number): number => { const { to, worst } = CROPS[crop].spray; return worst * (1 + 0.6 * rough) * smooth(to * 0.45, to * 1.9, progress); };

/** What a crop yields when it follows a different one, as a share of what it would after itself. */
export const ROTATION = 1.2;

/** Dollars a bushel. */
export function price(day: number, crop: Crop = "corn"): number {
  const c = CROPS[crop], gap = Math.abs(((day - c.peakDay + YEAR * 1.5) % YEAR) - YEAR / 2);
  return c.price * (1 + c.peak * (1 - smooth(10, 95, gap)));
}

interface Season {
  /** How green the grass and trees are, 0 to 1. */
  green: number;
  /** Share of leaves on the trees, and how far they've turned. */
  leaves: number; turned: number;
}
export const season = (day: number): Season => ({
  green: smooth(62, 142, day) * (1 - smooth(238, 296, day)),
  leaves: smooth(92, 140, day) * (1 - 0.93 * smooth(288, 325, day)),
  turned: smooth(255, 288, day),
});
