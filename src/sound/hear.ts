/**
 * What there is to hear, and how loud: knows about the farm and where the
 * player is looking, but nothing about playing sounds.
 */
import type { Op } from "../game/config";
import { inRect } from "../game/cattle/herd";
import type { Cow, Herd } from "../game/cattle/herd";
import type { Pt } from "../game/land/land";
import type { Tractor } from "../game/machines/tractor";

/** The volume sliders, 0 to 1. */
export interface Levels { all: number; machines: number; weather: number; cattle: number; jobs: number }
export const LEVELS: Levels = { all: 0.6, machines: 0.8, weather: 0.8, cattle: 0.8, jobs: 0.7 };
/** Saved levels, or the usual ones for anything missing or damaged. */
export function levels(saved: string | null): Levels {
  const out = { ...LEVELS };
  try {
    const q = JSON.parse(saved ?? "{}") as Partial<Record<keyof Levels, unknown>> | null;
    for (const k of Object.keys(out) as (keyof Levels)[]) { const v = q?.[k]; if (typeof v === "number" && v >= 0 && v <= 1) out[k] = v; }
  } catch { /* the usual ones, then */ }
  return out;
}

/** The two notes for a job done, in Hz. They climb with each one in a day, then stay at the top. */
export function chime(count: number): [number, number] { const n = 440 * 2 ** ([0, 2, 4, 7, 9, 12][Math.max(0, Math.min(5, count - 1))]! / 12); return [n, n * 1.5]; }

/** Quieter than this isn't worth playing. */
export const FAINT = 0.012;
/** How loud something is from where the player's looking, 0 to 1, how muffled (in hertz), and which side it's on. `zoom` is meters of ground up the screen, and stands in for how high up you are. */
export function from(at: Pt, focus: Pt, zoom: number, right: Pt): { loud: number; clear: number; side: number } {
  const dx = at.x - focus.x, dz = at.z - focus.z, up = zoom * 0.5, d = Math.hypot(dx, dz, up), across = dx * right.x + dz * right.z;
  return { loud: 1 / (1 + (d / 24) ** 1.7), clear: 700 + 9000 / (1 + d / 40), side: Math.max(-0.8, Math.min(0.8, across / (up + 30))) };
}

/** The recorded engine is a six-cylinder diesel turning this fast. */
const RECORDED = 1534;
/** Idling, flat out in work, and how loud, for each make. A combine runs its threshing drum too. */
const ENGINES = { row: [820, 2050, 0.8], duals: [760, 1850, 1], quad: [720, 1750, 1.1], harvester: [900, 1900, 1.1], pickup: [700, 1500, 0.35] } as const;
/** What each job adds on top of the engine: how loud, and how deep (in hertz). */
const WORK: Record<Op, [number, number]> = { harvest: [0.5, 850], plow: [0.16, 240], disc: [0.22, 420], plant: [0.1, 500], spray: [0.12, 2600], feed: [0.12, 1100] };
/** An engine right now. `rate` is how fast to play the recording. */
export function engine(t: Pick<Tractor, "id" | "make" | "load" | "cutting" | "speed">): { rate: number; loud: number; work: number; tone: number } {
  // From idle (a load of 0.15) to working flat out.
  const [idle, top, loud] = ENGINES[t.make], pull = Math.min(1, Math.max(0, (t.load - 0.15) / 0.85)), rev = Math.max(pull ** 0.7, Math.min(0.75, Math.abs(t.speed) / 9)), [work, tone] = t.cutting ? WORK[t.cutting] : [0, 400];
  // No two run quite alike, so a pair side by side doesn't hum as one.
  const own = 1 + (((t.id * 37) % 11) - 5) * 0.008;
  return { rate: ((idle + (top - idle) * rev) / RECORDED) * own, loud: loud * (0.5 + 0.5 * pull), work, tone };
}

/** How the sky sounds, from how it looks. Snow falls without a sound and hushes the rest. */
export function weather(k: { rain: number; wind: number; snow: number }): { rain: number; bright: number; wind: number } {
  return { rain: 0.75 * k.rain ** 1.4, bright: 1800 + 9000 * k.rain, wind: 0.5 * Math.min(1, Math.max(0, (k.wind - 0.22) / 0.7)) ** 1.3 * (1 - 0.3 * k.snow) };
}

/** Thunder comes after the flash, later and duller the farther off it struck. */
export function thunder(rnd: () => number): { wait: number; loud: number; rate: number; clear: number } {
  const wait = 0.5 + 4.5 * rnd();
  return { wait, loud: 1 / (1 + wait * 0.45), rate: 0.85 - 0.06 * wait + 0.08 * rnd(), clear: 4200 / (1 + wait * 0.7) };
}

/** Seconds until somebody next has something to say. They're quiet at night, and loud when the hay's run out. */
export const untilMoo = (herd: Herd, hour: number, rnd: () => number): number => (6 + 26 * rnd() ** 0.7) * (herd.hay <= 0 ? 0.4 : hour < 5.5 || hour > 21 ? 3 : 1);
/** Who speaks up: seldom anyone lying down or with her mouth full, and most often one being loaded. */
export function speaker(herd: Herd, rnd: () => number): Cow | null {
  const all = [...herd.cows, ...herd.visitors].map((c) => ({ c, w: c.led ? 5 : c.mood === "lie" || c.mood === "drink" ? 0.2 : c.calf ? 1.4 : 1 }));
  let left = rnd() * all.reduce((n, q) => n + q.w, 0);
  for (const { c, w } of all) if ((left -= w) <= 0) return c;
  return all.at(-1)?.c ?? null;
}
/** Who answers: a calf's mother, or a cow's calf, if they're in the same pasture. */
export function answers(herd: Herd, c: Cow): Cow | null {
  const other = c.mother ?? herd.cows.find((q) => q.mother === c) ?? null;
  return other && herd.cows.includes(other) && inRect(herd.land, other.pose.x, other.pose.z) ? other : null;
}
/** Each has a voice of her own: the bigger, the deeper. */
export const voice = (c: Pick<Cow, "id" | "size">): number => Math.min(1.75, 0.92 * c.size ** -0.75) * (1 + (((c.id * 29) % 13) - 6) * 0.012);
