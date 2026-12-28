/**
 * The weather, an hour at a time. A year's weather is worked out from its
 * number alone, so the forecast is never wrong, skipping days lands in the
 * same place as waiting, and a saved farm only has to remember what was
 * called up by hand.
 */
import type { Op } from "../config";
import { YEAR, dayOf } from "./crop";

const HOURS = YEAR * 24;
/** Hours worked through before New Year, so January starts with December's snow. */
const LEAD = 31 * 24;

export type Kind = "clear" | "cloudy" | "rain" | "storm" | "fog" | "snow";
export interface Sky {
  /** Share of the sky covered, 0 to 1. */ cloud: number;
  /** Inches of rain, or of snow, falling each hour. */ rain: number; flakes: number;
  /** 0 to 1. */ fog: number; wind: number; storm: number;
  /** Degrees Fahrenheit. */ temp: number;
  /** Water in the top of the soil: 0 is dusty, 1 is soaked. */ wet: number;
  /** Inches lying on the ground. */ snow: number;
  /** Inches that have come down since the start of last December, plus WINTER for each winter before it. */ fell: number;
}
interface Daily { day: number; kind: Kind; high: number; low: number; rain: number; snow: number; windy: boolean }
/** Weather called up by hand: it takes over from whatever was coming. Hours count from the first New Year. */
interface Called { kind: Kind; at: number; long: number }

/** Something passing over: a front, a storm, or a dull spell. `much` is inches of water. */
interface Spell extends Called { much: number; called?: boolean }

/** Too wet to work above this, and dry enough to start again below the second. */
const LIMIT: Record<Op, [number, number]> = { plow: [0.6, 0.5], disc: [0.57, 0.47], spray: [0.68, 0.58], feed: [0.64, 0.54], plant: [0.54, 0.44], harvest: [0.66, 0.56] };
/** Inches an hour that sends everyone in, and snow too deep to work in. */
const POURING = 0.045, BURIED: Record<Op, number> = { plow: 1.5, disc: 1, plant: 1, spray: 0.3, feed: 0.5, harvest: 4 };
/** Spray washes off in much less rain, and blows about in a strong wind. */
const DAMP = 0.012, GUSTY = 0.47;
/** Ground frozen this hard carries a combine, however wet it was. */
const HARD = 28;
/** Rain corn wants from June through August. */
const IDEAL = 14;

const hash = (n: number): number => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** Smooth noise from 0 to 1. */
const drift = (x: number, seed: number): number => { const i = Math.floor(x), f = x - i, t = f * f * (3 - 2 * f); return hash(i + seed * 5701) * (1 - t) + hash(i + 1 + seed * 5701) * t; };
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const random = (seed: number) => (): number => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** The usual temperature for a day of the year. */
const usual = (day: number): number => 49 - 27 * Math.cos(((day - 20) / YEAR) * Math.PI * 2);
const daylight = (hour: number): number => Math.max(0, Math.sin(((hour - 5.8) / 13.4) * Math.PI));

/** What a year brings, before anything is called up. */
function spells(year: number): Spell[] {
  const rnd = random(year * 7919 + 40), out: Spell[] = [], start = (year - 1) * HOURS;
  // Some summers it hardly rains, and some it hardly stops.
  const sparse = 0.62 + 1.15 * hash(year * 31 + 5);
  for (let t = 24 * rnd() * 4; t < HOURS; ) {
    const day = Math.floor(t / 24) + 1, warm = usual(day), summer = clamp((warm - 50) / 24, 0, 1);
    const r = rnd(), size = rnd() ** 1.6;
    let s: Spell;
    if (warm > 34 && r < 0.14 + 0.36 * summer) { const at = Math.floor(t / 24) * 24 + 13 + rnd() * 9; s = { kind: "storm", at, long: 2 + rnd() * 2.5, much: 0.45 + 1.15 * size }; }
    else if (r > 0.8) s = { kind: "cloudy", at: t, long: 12 + rnd() * 26, much: 0 };
    else s = { kind: warm < 31 + rnd() * 6 ? "snow" : "rain", at: t, long: 5 + rnd() * 11, much: 0.12 + (warm < 34 ? 0.45 : 0.95) * size };
    // Give a brand new farmer a dry week to find their feet.
    if (!(year === 1 && s.at + s.long > dayOf(4, 14) * 24 && s.at < dayOf(4, 23) * 24)) out.push({ ...s, at: s.at + start });
    t = Math.max(t, s.at) + s.long + 24 * Math.min(8, 0.8 + (3.3 - 0.7 * summer) * (1 + (sparse - 1) * summer) * -Math.log(1 - rnd() * 0.97));
  }
  return out;
}

/** Added to `fell` each December, so a track always tells which winter it's from. */
export const WINTER = 1000;
const KEYS = ["cloud", "rain", "flakes", "fog", "wind", "storm", "temp", "wet", "snow", "fell"] as const;
type Table = Record<(typeof KEYS)[number], Float32Array> & { spells: Spell[] };
const FAIR = { cloud: 0.15, rain: 0, flakes: 0, fog: 0, wind: 0.3, storm: 0, wet: 0, snow: 0, fell: 0 };
const NORMAL: Record<Exclude<Kind, "clear" | "cloudy" | "fog">, { much: number; long: number }> = { rain: { much: 0.7, long: 8 }, storm: { much: 1.1, long: 3 }, snow: { much: 0.6, long: 9 } };

export class Weather {
  /** Always fair, for anyone who'd rather just farm. */
  off = false;
  called: Called[] = [];
  private readonly years = new Map<number, Table>();

  /** Bring on some weather. `hour` counts from this New Year, and it's already a while in by then. */
  call(kind: Kind, year: number, hour: number): void {
    const long = kind === "storm" || kind === "rain" || kind === "snow" ? NORMAL[kind].long : kind === "fog" ? 6 : 36, at = (year - 1) * HOURS + hour - long * 0.2;
    this.called = [...this.called.filter((c) => c.at < at && c.at > at - HOURS * 1.2).map((c) => ({ ...c, long: Math.min(c.long, at - c.at) })), { kind, at, long }];
    this.years.clear();
  }
  restore(off: boolean, called: Called[]): void { this.off = off; this.called = called; this.years.clear(); }

  private year(year: number): Table {
    let t = this.years.get(year);
    if (!t) { if (this.years.size > 3) this.years.clear(); this.years.set(year, t = this.work(year)); }
    return t;
  }

  private work(year: number): Table {
    const t = Object.fromEntries(KEYS.map((k) => [k, new Float32Array(HOURS)])) as unknown as Table, start = (year - 1) * HOURS;
    // Whatever was called up pushes aside what was coming just then.
    const mine: Spell[] = this.called.map((c) => ({ ...c, much: c.kind in NORMAL ? NORMAL[c.kind as "rain"].much : 0, called: true }));
    const natural = [...spells(year - 1), ...spells(year)].filter((s) => !this.called.some((c) => s.at < c.at + c.long + 5 && s.at + s.long > c.at));
    const all = t.spells = [...natural, ...mine].sort((a, b) => a.at - b.at);
    let wet = 0.3, snow = 0, fell = 0, first = 0;
    for (let h = -LEAD; h < HOURS; h++) {
      if (h === HOURS - LEAD) fell = 0;
      const a = start + h, day = Math.floor(a / 24), hour = ((a % 24) + 24) % 24, date = (((day % YEAR) + YEAR) % YEAR) + 1;
      while (first < all.length && all[first]!.at + all[first]!.long < a - 40) first++;
      let cloud = clamp(drift(a / 11, 1) * 0.95 - 0.28, 0, 0.6), water = 0, storm = 0, wind = 0.12 + 0.5 * drift(a / 17, 2), cold = 0, forced: Kind | null = null, fog = 0;
      for (let i = first; i < all.length && all[i]!.at < a + 12; i++) {
        const s = all[i]!, u = (a + 0.5 - s.at) / s.long, before = s.at - a, after = a - s.at - s.long, on = u > 0 && u < 1;
        if (s.called && on) forced = s.kind;
        if (s.kind === "clear" || s.kind === "fog") { if (on) { cloud = Math.min(cloud, 0.12); if (s.kind === "fog") fog = Math.max(fog, Math.min(1, 3.5 * Math.min(u, 1 - u) + 0.2)); } continue; }
        // Clouds build ahead of it and break up behind.
        const lead = s.called ? 1 : s.kind === "storm" ? 3 : 9, near = on ? 1 : before >= 0 ? 1 - before / lead : 1 - after / 6;
        cloud = Math.max(cloud, clamp(near * 1.3, 0, 1) * (s.kind === "cloudy" ? 0.88 : 1));
        if (after > 0 && s.kind !== "cloudy") cold = Math.max(cold, 7 * (1 - after / 40));
        if (!on || !s.much) continue;
        water = Math.max(water, ((s.much / s.long) * (Math.sin(u * Math.PI) ** 0.6 * (0.7 + 0.6 * hash(a)))) / 0.75);
        if (s.kind === "storm") { storm = Math.max(storm, Math.sin(u * Math.PI) ** 0.5); wind = Math.max(wind, 0.55 + 0.45 * storm); } else wind = Math.max(wind, 0.4);
      }
      const temp = forced === "snow" ? 25 : usual(date) + (drift(a / 62, 3) - 0.5) * 26 + 8.5 * Math.sin(((hour - 9) / 24) * Math.PI * 2) * (1 - 0.6 * cloud) - cold;
      const frozen = forced === "snow" || (temp < 32.5 && forced !== "rain" && forced !== "storm"), rain = frozen ? 0 : water, flakes = frozen ? water * 9 : 0;
      // Mist on still mornings, when the ground is damp or the nights are getting long.
      const dawn = hash(day + 9000) < 0.1 + 0.35 * clamp((wet - 0.25) * 2, 0, 1) + (date > 240 && date < 310 ? 0.12 : 0) && temp > 28 ? clamp(Math.min(hour - 2.5, 9.2 - hour) / 2, 0, 1) * (0.45 + 0.55 * hash(day + 700)) : 0;
      if (forced === null && wind < 0.45 && !water) fog = Math.max(fog, dawn);
      const melt = temp > 32 ? Math.min(snow, (temp - 32) * 0.013 + rain * 2) : Math.min(snow, 0.002);
      snow = Math.min(16, snow + flakes - melt); fell += flakes;
      const sun = daylight(hour) * (1 - 0.75 * cloud) * (snow > 0.5 ? 0.15 : 1);
      wet = clamp(wet + rain * 0.7 + melt * 0.05 - (0.003 + 0.052 * sun) * clamp((temp - 22) / 48, 0.08, 1.15) * (0.75 + 0.6 * wind) * (0.5 + 0.65 * wet), 0, 1);
      if (h < 0) continue;
      t.cloud[h] = cloud; t.rain[h] = rain; t.flakes[h] = flakes; t.fog[h] = fog; t.wind[h] = wind; t.storm[h] = storm; t.temp[h] = temp; t.wet[h] = wet; t.snow[h] = snow; t.fell[h] = fell + WINTER * (h < HOURS - LEAD ? year - 1 : year);
    }
    return t;
  }

  /** One hour's reading. Hours past the end of a year run on into the next. */
  private read(key: (typeof KEYS)[number], year: number, h: number): number {
    while (h >= HOURS) { h -= HOURS; year++; }
    return this.year(year)[key][Math.max(0, h)]!;
  }

  /** The sky at an hour of the year. */
  at(year: number, hour: number): Sky {
    const h = Math.floor(hour), f = hour - h, day = hour / 24 + 1;
    if (this.off) return { ...FAIR, temp: usual(day) + 8.5 * Math.sin((((hour % 24) - 9) / 24) * Math.PI * 2) };
    const out = {} as Sky;
    for (const k of KEYS) out[k] = this.read(k, year, h) * (1 - f) + this.read(k, year, h + 1) * f;
    if (this.read("fell", year, h + 1) - this.read("fell", year, h) > WINTER / 2) out.fell = this.read("fell", year, h);
    return out;
  }

  /** A day in brief. `day` may run on past the end of the year. */
  daily(year: number, day: number): Daily {
    const from = (day - 1) * 24, sum = { rain: 0, flakes: 0, fog: 0, cloud: 0, storm: 0, wind: 0 };
    let high = -99, low = 199;
    for (let h = from; h < from + 24; h++) {
      const s = this.at(year, h), lit = h - from >= 7 && h - from < 19;
      high = Math.max(high, s.temp); low = Math.min(low, s.temp);
      sum.rain += s.rain; sum.flakes += s.flakes; sum.storm = Math.max(sum.storm, s.storm); sum.wind = Math.max(sum.wind, s.wind);
      if (s.fog > 0.4) sum.fog++;
      if (lit) sum.cloud += s.cloud / 12;
    }
    const kind: Kind = sum.storm > 0.2 && sum.rain > 0.1 ? "storm" : sum.flakes > 0.4 ? "snow" : sum.rain > 0.05 ? "rain" : sum.fog >= 4 ? "fog" : sum.cloud > 0.55 ? "cloudy" : "clear";
    return { day: ((day - 1) % YEAR) + 1, kind, high, low, rain: sum.rain, snow: sum.flakes, windy: sum.wind > 0.62 };
  }

  /** Why a job can't go on this hour, or null. Once `stopped`, it takes a bit drier to start again. */
  tooWet(op: Op, year: number, hour: number, stopped = false): "raining" | "windy" | "wet" | "snow" | null {
    if (this.off) return null;
    const h = Math.floor(hour);
    if (this.read("snow", year, h) > BURIED[op] * (stopped ? 0.6 : 1)) return "snow";
    const most = op === "spray" ? DAMP : POURING;
    if (this.read("rain", year, h) > (stopped ? most * 0.3 : most)) return "raining";
    if (op === "spray" && this.read("wind", year, h) > GUSTY * (stopped ? 0.92 : 1)) return "windy";
    if (op === "harvest" && this.read("temp", year, h) < HARD) return null;
    return this.read("wet", year, h) > LIMIT[op][stopped ? 1 : 0] ? "wet" : null;
  }
  /** Hours until a job can start. */
  waitFor(op: Op, year: number, hour: number, stopped = false): number {
    if (!this.tooWet(op, year, hour, stopped)) return 0;
    let h = Math.floor(hour) + 1;
    while (h < hour + 24 * 120 && this.tooWet(op, year, h, true)) h++;
    return h - hour;
  }
  /** Hours lost to the weather by a job that takes `long` hours, started now. */
  lost(op: Op, year: number, hour: number, long: number, stopped = false): number { return this.held(op, year, hour, long, () => 0, stopped).wet; }
  /** The same, along with the hours lost to nights and lunches. `away` is how long until the driver's back, at any hour. No job in particular works in any weather. */
  held(op: Op | null, year: number, hour: number, long: number, away: (hour: number) => number, stopped = false): { wet: number; dark: number } {
    let h = hour, wet = 0, dark = 0;
    for (let left = long; left > 1e-9 && wet + dark < 24 * 120; ) {
      const a = away(h);
      if (a) { dark += a; h += a; continue; }
      const w = op ? this.waitFor(op, year, h, stopped) : 0;
      stopped = false;
      if (w) { wet += w; h += w; continue; }
      // Nobody starts or stops except on the half hour.
      const go = Math.max(1e-6, Math.min(left, Math.floor(h * 2 + 1e-9) / 2 + 0.5 - h)); left -= go; h += go;
    }
    return { wet, dark };
  }

  /** Inches of rain from June through August: what has fallen so far, and the usual for the rest. */
  summer(year: number, day: number): number {
    const from = dayOf(6, 1), to = dayOf(9, 1), upTo = clamp(day, from, to), t = this.year(year);
    let sum = 0;
    for (let h = (from - 1) * 24; h < (upTo - 1) * 24; h++) sum += t.rain[h]!;
    return sum + ((to - upTo) / (to - from)) * IDEAL;
  }
  /** What the summer did for the corn, as a share of a normal crop. Too dry hurts more than too wet. */
  luck(year: number, day: number): number {
    const off = (this.summer(year, day) - IDEAL) / IDEAL;
    return clamp(1.1 - (off < 0 ? 0.42 * Math.max(0, -off - 0.08) : 0.35 * Math.max(0, off - 0.15)), 0.84, 1.1);
  }
  luckText(year: number, day: number): string {
    const v = this.luck(year, day);
    return v > 1.05 ? "good rains" : v > 1 ? "a fair summer" : this.summer(year, day) < IDEAL ? "a dry summer" : "a soaking summer";
  }

  /** Share of ripe corn that storms have laid flat between two days. */
  flattened(year: number, from: number, to: number): number {
    if (this.off) return 0;
    const start = (year - 1) * HOURS;
    let down = 0;
    for (const s of this.year(year).spells) if (s.kind === "storm" && s.at + s.long / 2 > start + (from - 1) * 24 && s.at + s.long / 2 < start + (to - 1) * 24) down += 0.005 + 0.013 * hash(Math.floor(s.at)) + 0.005 * s.much;
    return Math.min(0.15, down);
  }
}

/** Hours until rain or snow worth knowing about, or null if there's none within `within` hours. */
export function rainIn(w: Weather, year: number, hour: number, within: number): { hours: number; storm: boolean; snow: boolean } | null {
  for (let h = 0; h < within; h++) {
    const s = w.at(year, hour + h);
    if (s.rain > 0.02 || s.flakes > 0.2) return { hours: h, snow: s.flakes > 0.2, storm: [0, 1, 2, 3].some((k) => w.at(year, hour + h + k).storm > 0.4) };
  }
  return null;
}
/** Share of a day a job could be worked. */
export function workable(w: Weather, op: Op, year: number, day: number): number { let n = 0; for (let h = 0; h < 24; h++) if (!w.tooWet(op, year, (day - 1) * 24 + h, true)) n++; return n / 24; }

/** The sky in a word or two. */
export function skyText(s: Sky): string {
  if (s.storm > 0.15 && s.rain > 0.02) return "Thunderstorm";
  if (s.rain > 0.005) return s.rain > 0.07 ? "Heavy rain" : s.rain > 0.025 ? "Rain" : "Light rain";
  if (s.flakes > 0.03) return s.flakes > 0.5 ? "Heavy snow" : "Snow";
  if (s.fog > 0.35) return "Fog";
  return s.cloud > 0.75 ? "Overcast" : s.cloud > 0.45 ? "Mostly cloudy" : s.cloud > 0.2 ? "Partly cloudy" : "Clear";
}
export const groundText = (s: Sky): string => s.snow > 0.3 ? `${s.snow < 1 ? "A dusting" : `${Math.round(s.snow)} inch${s.snow < 1.5 ? "" : "es"}`} of snow` : s.wet > 0.8 ? "Soaked" : s.wet > 0.54 ? "Wet" : s.wet > 0.32 ? "Damp" : s.wet > 0.12 ? "Good going" : "Dry";
