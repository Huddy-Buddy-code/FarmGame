/**
 * Who's in the seat. You and the people you hire: what each is good at, their
 * habits, what they cost, and who gets sent to which machine. A machine with a
 * job waits until somebody can drive it, and work out on the land stops at dark.
 */
import type { Op } from "./config";
import type { Farm } from "./farm";
import type { Order, Tractor } from "./machines/tractor";

export type Skill = "field" | "harvest" | "care";
export const SKILLS: Record<Skill, { name: string; note: string }> = {
  field: { name: "Field work", note: "How fast they plow, plant, fertilize and spray" },
  harvest: { name: "Harvest", note: "How fast they run a combine, and how little grain they lose" },
  care: { name: "Care", note: "How gently they treat a machine. Parts last longer" },
};
export const SKILL_IDS = Object.keys(SKILLS) as Skill[];

export type Habit = "early" | "owl" | "lead" | "easy" | "lunch" | "tidy";
/** `worth` is what it adds to an hour's pay. */
export const HABITS: Record<Habit, { name: string; note: string; worth: number }> = {
  early: { name: "Early bird", note: "Starts an hour before everyone else", worth: 1.5 },
  owl: { name: "Night owl", note: "Works an hour and a half past dark", worth: 2 },
  lead: { name: "Lead foot", note: "Quicker on the road, burns 10% more fuel", worth: 0 },
  easy: { name: "Easy on the throttle", note: "Burns 10% less fuel", worth: 1 },
  lunch: { name: "Long lunch", note: "Gone from noon to 1 PM", worth: -2.5 },
  tidy: { name: "Tidy", note: "Puts everything away when the work's done", worth: 0.5 },
};
const HABIT_IDS = Object.keys(HABITS) as Habit[];

export interface Hand {
  id: number; name: string;
  /** From 1 to 5. At 3, everything goes at its ordinary pace. They grow with practice. */
  skills: Record<Skill, number>;
  habit: Habit | null;
  /** Dollars an hour, for the hours they're at work. Yours is nothing. */
  wage: number;
  /** Hours worked, and dollars paid for them. */
  hours: number; paid: number;
  /** The machine they'd rather drive, by number. */
  rides?: number;
  /** Which month's list they were hired off. */
  from?: string;
}

/** When work starts and stops, in hours. It's getting light, and then it's dark. */
export const WORKDAY = { from: 6.5, to: 19 };
/** People you can have working for you, and hours of pay it takes to bring one on. */
export const MOST_HANDS = 6;
const UP_FRONT = 20;
/** What a skill gains from an hour of doing it. */
const PRACTICE = 0.015;
/** Seconds someone sits waiting before they'd hop over to a machine that needs a driver. */
const BORED = 90;
const YOU = 1;

const NAMES = ["Arlo", "Casey", "Wren", "Hank", "Rosa", "Marcus", "Inez", "Toby", "Gus", "Nell", "Ray", "Opal", "Lupe", "Vern", "Jo", "Emmett", "Tess", "Boone"];
const chance = (seed: number) => (): number => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** The skill a job calls on. */
export const skillFor = (kind: Order["kind"]): Skill => kind === "harvest" ? "harvest" : ["plow", "disc", "feed", "plant", "spray"].includes(kind) ? "field" : "care";
/** Work that waits for daylight. Running to the tank or the shop, or putting things away, doesn't. */
export const byDay = (kind: Order["kind"]): boolean => skillFor(kind) !== "care" || kind === "haul" || kind === "sell" || kind === "cattle";
/** How good someone is, in a word. */
export const howGood = (v: number): string => v < 2 ? "Green" : v < 3 ? "Fair" : v < 4 ? "Steady" : v < 4.7 ? "Good" : "Expert";

// ---- What it comes to in the seat. Nobody in particular does everything at the ordinary pace.

/** How fast they work a field, next to the ordinary. */
export const paceOf = (h: Hand | null, op: Op): number => h ? 1 + (h.skills[skillFor(op)] - 3) * 0.06 : 1;
/** Share of the grain that ends up in the tank. */
export const keeps = (h: Hand | null): number => h ? 1 - Math.max(0, 3 - h.skills.harvest) * 0.015 : 1;
/** How fast parts wear, next to the ordinary. */
export const wearOf = (h: Hand | null): number => h ? 1 + (3 - h.skills.care) * 0.2 : 1;
export const thirst = (h: Hand | null): number => h?.habit === "lead" ? 1.1 : h?.habit === "easy" ? 0.9 : 1;
export const hurry = (h: Hand | null): number => h?.habit === "lead" ? 1.15 : 1;

/** Hours until someone's back at work, at this hour of the day. 0 if they're working. */
export function offFor(h: Hand | null, hour: number): number {
  const at = ((hour % 24) + 24) % 24, from = WORKDAY.from - (h?.habit === "early" ? 1 : 0), to = WORKDAY.to + (h?.habit === "owl" ? 1.5 : 0);
  const wait = at >= to ? 24 + from - at : at < from ? from - at : h?.habit === "lunch" && at >= 12 && at < 13 ? 13 - at : 0;
  return wait < 1e-6 ? 0 : wait;
}

export class Crew {
  readonly hands: Hand[] = [
    { id: YOU, name: "You", skills: { field: 3, harvest: 3, care: 3 }, habit: null, wage: 0, hours: 0, paid: 0 },
    // Dale came with the farm.
    { id: 2, name: "Dale", skills: { field: 3.2, harvest: 2.4, care: 3.4 }, habit: "lunch", wage: 20, hours: 0, paid: 0 },
  ];
  /** For the tests: every machine drives itself, day and night, for nothing. */
  free = false;
  private lastId = 2;
  constructor(private readonly farm: Farm) {}

  pack() { const { hands, free, lastId } = this; return { hands, free, lastId }; }
  /** Farms from before there were hands keep the two everyone starts with. */
  unpack(s: ReturnType<Crew["pack"]> | undefined): void { if (!s) return; this.hands.splice(0, this.hands.length, ...s.hands); this.free = s.free; this.lastId = s.lastId; }

  hand(id: number | undefined | null): Hand | null { return this.hands.find((h) => h.id === id) ?? null; }
  isYou(h: Hand): boolean { return h.id === YOU; }
  /** The machine someone's in. */
  seat(h: Hand): Tractor | null { return this.farm.tractors.find((t) => t.hand === h) ?? (this.isYou(h) ? this.farm.driver : null); }

  // ---- Hiring -----------------------------------------------------------------

  /** What it costs to bring someone on. */
  fee(h: Hand): number { return Math.round((h.wage * UP_FRONT) / 10) * 10; }
  /** Who's looking for work. New faces every month. */
  get looking(): Hand[] {
    const { year, day } = this.farm, month = Math.min(11, Math.floor((day - 1) / 30.42)), rnd = chance(year * 977 + month * 131 + 7), names = [...NAMES], out: Hand[] = [];
    for (let i = 0; i < 4; i++) {
      // Some are handy all round, and most are better at one thing than the rest.
      const base = 1.2 + rnd() * 2.4, one = SKILL_IDS[Math.floor(rnd() * 3)]!, skills = Object.fromEntries(SKILL_IDS.map((k) => [k, Math.round(Math.min(5, Math.max(1, base + rnd() * 0.9 + (k === one ? 1 : 0))) * 10) / 10])) as Record<Skill, number>;
      const habit = HABIT_IDS[Math.floor(rnd() * HABIT_IDS.length)]!, name = names.splice(Math.floor(rnd() * names.length), 1)[0]!;
      const wage = Math.round((9 + 1.5 * SKILL_IDS.reduce((n, k) => n + skills[k], 0) + HABITS[habit].worth) * 2) / 2;
      out.push({ id: 0, name, skills, habit, wage, hours: 0, paid: 0, from: `${year}-${month}-${i}` });
    }
    return out.filter((h) => !this.hands.some((q) => q.name === h.name));
  }
  whyNotHire(h: Hand): string | null { return this.hands.length > MOST_HANDS ? "You have a full crew" : this.farm.money < this.fee(h) ? "Not enough money" : null; }
  hire(from: string): Hand | null {
    const h = this.looking.find((q) => q.from === from), no = h && this.whyNotHire(h);
    if (!h) return null;
    if (no) { this.farm.notice(`${no}.`, "warn"); return null; }
    this.farm.money -= this.fee(h);
    h.id = ++this.lastId;
    this.hands.push(h);
    return h;
  }
  /** Send someone on their way. Whatever they were doing waits for another driver. */
  letGo(h: Hand): boolean {
    if (this.isYou(h) || !this.hands.includes(h)) return false;
    const t = this.seat(h);
    this.hands.splice(this.hands.indexOf(h), 1);
    t?.startAgain();
    return true;
  }

  // ---- Who drives what ----------------------------------------------------------

  /** Can't be paid, or you're already at a wheel. */
  private out(h: Hand): boolean { return this.isYou(h) ? this.farm.driver !== null : this.farm.money <= 0; }
  /** The one a job asks for, if they're still here and can be paid. */
  private asked(o: Order): Hand | null { const h = this.hand(o.by); return h && !(this.out(h) && !this.isYou(h)) ? h : null; }
  /** Could they leave the machine they're in, since it's going nowhere for now? */
  private loose(h: Hand, on: Tractor, o: Order): boolean {
    if (on.stalled) return true;
    // No sense hopping over to something that can't be worked right now either.
    const { farm } = this, op = o.kind === "haul" ? "harvest" : skillFor(o.kind) === "care" ? null : o.kind as Op;
    if ((byDay(o.kind) && offFor(h, farm.hour)) || (op && farm.tooWet(op, true))) return false;
    if (on.rainedOff) return on.idled > BORED;
    // A wagon waiting on a combine is doing its job, and so is a combine that's calling for one.
    return on.idled > BORED && !on.calling && !(on.order?.kind === "haul" && farm.combinesOn(on.order.field, true).some((c) => c.manned));
  }
  private score(h: Hand, t: Tractor, o: Order): number { return h.skills[skillFor(o.kind)] + (h.rides === t.id ? 6 : h.rides ? -2 : 0) + (t.last === h.id ? 0.7 : 0) - (this.seat(h) ? 20 : 0); }

  /** Who should drive a machine for a job, of those who could right now. */
  pick(t: Tractor, o: Order): Hand | null {
    const { farm } = this, asked = this.asked(o);
    if (t.stalled) return null;
    // Whoever hauls has to have someone cutting, or they'd sit in the wagon seat the combine is waiting for.
    if (o.kind === "haul") { const c = farm.combinesOn(o.field, true); if (c.length && !c.some((q) => q.manned)) return null; }
    const could = this.hands.filter((h) => { const on = this.seat(h); return !this.out(h) && (!on || on === t || this.loose(h, on, o)); });
    // Wait for the one that was asked for, unless they're hauling: that might be for this very machine.
    if (asked && (could.includes(asked) || this.seat(asked)?.order?.kind !== "haul")) return could.includes(asked) ? asked : null;
    return could.sort((a, b) => this.score(b, t, o) - this.score(a, t, o))[0] ?? null;
  }
  /** Who a job would most likely fall to, for working out how long it will take. */
  likely(t: Tractor, o: Order): Hand | null { return this.free ? null : this.asked(o) ?? t.hand ?? [...this.hands].sort((a, b) => this.score(b, t, o) - this.score(a, t, o))[0] ?? null; }
  /** Put someone in the seat, if there's anyone. They leave whatever they were in for later. */
  board(t: Tractor): boolean {
    const h = t.order && this.pick(t, t.order), on = h && this.seat(h);
    if (!h) return false;
    t.hand = h; t.last = h.id;
    if (on && on !== t) on.startAgain();
    return true;
  }
  /** Why there's nobody to drive a machine for a job, in a sentence or two. */
  whyNobody(t: Tractor, o: Order): string {
    const { farm } = this, asked = this.asked(o), c = o.kind === "haul" ? farm.combinesOn(o.field, true) : [];
    if (c.length && !c.some((q) => q.manned)) return `${c[0]!.name} needs a driver first, or there'd be nothing to haul.`;
    const doing = (h: Hand): string => { const on = this.seat(h), who = this.isYou(h) ? "You're" : `${h.name} is`; return !on ? `${who} free` : on.driving ? `${who} driving ${on.name}` : `${who} on ${on.name}`; };
    if (asked && this.seat(asked) !== t) return `This job is for ${this.isYou(asked) ? "you" : asked.name}. ${doing(asked)}.`;
    if (farm.money <= 0 && this.hands.length > 1) return `There's no money to pay anyone. ${doing(this.hands.find((h) => this.isYou(h))!)}.`;
    const all = this.hands.filter((h) => this.seat(h));
    return `${all.slice(0, 3).map(doing).join(", ")}${all.length > 3 ? `, and ${all.length - 3} more are busy` : ""}.${this.hands.length > MOST_HANDS ? "" : " You can hire more people under Buy, Crew."}`;
  }
  /** Is there someone with nothing to do? */
  get spare(): boolean { return this.free || this.hands.some((h) => !this.out(h) && !this.seat(h)); }
  /** You've taken a wheel, so whatever you were on has to do without you. */
  tookWheel(): void { for (const t of this.farm.tractors) if (t.hand && this.isYou(t.hand)) t.startAgain(); }

  /** Some time at work: pay for it, and get better at it. */
  worked(h: Hand, hours: number, cutting: Op | null): void {
    h.hours += hours;
    if (h.wage) { const pay = Math.min(this.farm.money, h.wage * hours); this.farm.money -= pay; h.paid += pay; }
    const k = cutting ? skillFor(cutting) : "care";
    h.skills[k] = Math.min(5, h.skills[k] + PRACTICE * hours * (cutting ? 1 : 0.4));
  }
}
