/** What cattle weigh, eat and sell for. */
import { YEAR } from "../crops/crop";

/** Three kinds, by weight. A calf is one still small enough to be with its mother. */
export type Group = "cow" | "yearling" | "calf";
export const GROUPS: Record<Group, { one: string; many: string }> = { cow: { one: "cow", many: "cows" }, yearling: { one: "yearling", many: "yearlings" }, calf: { one: "calf", many: "calves" } };
export type Count = Record<Group, number>;

/** Weights are in pounds. */
export const CATTLE = {
  /** The most the pasture will take, and how many grown cattle its grass feeds while it's green. */
  most: 24, grass: 12,
  birth: 80, weaned: 550, grown: 1100, usual: 1250,
  /** Put on in a day: with its mother, and on its own. And lost in a day with nothing to eat. */
  milk: 2.2, gain: 1.6, lose: 1.5,
  /** What a grown one eats in a day, and what a round bale weighs. */
  eats: 28, bale: 1200,
  /** Hay comes ten bales at a time, and there's room for this many. */
  load: 10, loadPrice: 480, room: 30,
  /** How many fit in the trailer. */
  aboard: 6,
};

export const groupOf = (weight: number, grown: boolean): Group => (grown ? "cow" : weight < CATTLE.weaned ? "calf" : "yearling");
/** How big one is next to an ordinary cow. */
export const sizeOf = (w: number): number => (w < CATTLE.weaned ? 0.5 + ((w - CATTLE.birth) / (CATTLE.weaned - CATTLE.birth)) * 0.3 : 0.8 + ((w - CATTLE.weaned) / (CATTLE.usual - CATTLE.weaned)) * 0.2);

/** 0 to 1, always the same for the same two numbers. */
export const chance = (a: number, b: number): number => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/** How the market stands: a little up or down every week, best in spring, and worst in fall when everyone sells. */
const market = (year: number, day: number): number => 1 + 0.06 * Math.cos(((day - 105) / YEAR) * Math.PI * 2) + (chance(year, Math.floor(day / 7)) - 0.5) * 0.08;

/** What one brings at the sale barn. Lighter ones bring more for every pound. */
export function sells(group: Group, weight: number, year: number, day: number): number {
  return weight * (group === "cow" ? 1.35 : 2.7 - 0.0009 * (weight - 400)) * market(year, day);
}
/** What one costs there: a cow due to calve, or a weaned calf. */
export const LOTS: Partial<Record<Group, number>> = { cow: 1250, calf: 500 };
export const buys = (group: Group, year: number, day: number): number => Math.round((group === "cow" ? 1950 * market(year, day) : sells(group, LOTS[group]!, year, day) * 1.06) / 5) * 5;

/** The day of the year a cow has her calf: sometime from mid-March to mid-May. */
export const dueDay = (id: number, year: number): number => 74 + Math.floor(chance(id, year) * 62);
