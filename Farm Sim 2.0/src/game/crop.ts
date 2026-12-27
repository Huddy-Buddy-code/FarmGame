/**
 * The calendar and the corn: when things grow, ripen, dry and sell. All plain
 * sums on the day of the year, so skipping ahead lands in the same place as
 * waiting.
 */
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

export const CORN = {
  /** Seed and fertilizer, for each acre planted. */
  seedPerAcre: 230,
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
  /** A bushel at harvest. It climbs through winter to a peak in early July. */
  price: 4.4, peak: 0.12, peakDay: dayOf(7, 5),
};

/** Growing weather runs from mid-March to late October, warmest in early July. */
const FIRST = 75, SPAN = 225, NEED = 110;
const angle = (day: number): number => (Math.PI * Math.min(SPAN, Math.max(0, day - FIRST))) / SPAN;

/** How far along corn is: 0 when planted, 1 when ripe. */
export const growth = (planted: number, day: number): number => day <= planted ? 0 : ((Math.cos(angle(planted)) - Math.cos(angle(day))) * SPAN) / Math.PI / NEED;

/** The day it ripens, or null if winter comes first. */
export function ripeDay(planted: number): number | null {
  const c = Math.cos(angle(planted)) - (NEED * Math.PI) / SPAN;
  return c < -1 ? null : FIRST + (Math.acos(c) * SPAN) / Math.PI;
}
/** The day it's dry enough to sell without losing any. */
export const dryDay = (planted: number): number | null => { const r = ripeDay(planted); return r && r + (CORN.wet - CORN.dry) / CORN.dryPerDay; };

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export interface Stand {
  /** 0 to 1, then on past 1 once it's ripe. */
  progress: number;
  /** Meters tall, and how far it has turned from green to tan. */
  height: number; tan: number;
  /** Percent water. */
  moisture: number;
}
export function stand(planted: number, day: number): Stand {
  const progress = growth(planted, day), ripe = ripeDay(planted), after = ripe === null ? -99 : day - ripe;
  const cold = smooth(290, 315, day); // frost kills it, ripe or not
  return {
    progress, height: 2.65 * smooth(0.045, 0.66, progress) ** 1.25,
    tan: Math.max(cold, 0.3 * smooth(0.86, 1, progress) + 0.7 * smooth(0, 26, after)),
    moisture: Math.max(CORN.dry - 1, CORN.wet - Math.max(0, after) * CORN.dryPerDay),
  };
}

/** How a year turns out when the weather is switched off, as a share of a normal crop. The same year always gets the same luck. */
export const luck = (year: number): number => { const r = Math.abs(Math.sin(year * 12.9898 + 4.1) * 43758.5453) % 1; return 0.86 + 0.26 * r; };
export const luckText = (year: number): string => { const v = luck(year); return v < 0.92 ? "a dry summer" : v < 1.04 ? "a fair summer" : "good rains"; };

/** Share of a full crop, from when it was planted. */
export const timely = (planted: number): number => Math.max(0.4, 1 - Math.max(0, planted - CORN.bestTo) * CORN.latePerDay - Math.max(0, CORN.bestFrom - planted) * 0.01);
/** Share still on the stalk this late in the year. */
export const upright = (day: number): number => Math.max(0.3, 1 - Math.max(0, day - CORN.fallsFrom) * CORN.fallsPerDay);
/** Share of the weight that's worth anything after drying. */
export const afterDrying = (moisture: number): number => 1 - Math.max(0, moisture - CORN.dry) * CORN.shrink;

/** Dry bushels an acre, picked on this day. `fortune` is what the year's weather did for it, as a share of a normal crop. */
export const bushels = (planted: number, day: number, fortune: number): number => CORN.bushelsPerAcre * timely(planted) * fortune * upright(day) * afterDrying(stand(planted, day).moisture);

/** Dollars a bushel. */
export function price(day: number): number {
  const gap = Math.abs(((day - CORN.peakDay + YEAR * 1.5) % YEAR) - YEAR / 2);
  return CORN.price * (1 + CORN.peak * (1 - smooth(10, 95, gap)));
}

export interface Season {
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
