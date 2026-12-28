/** What's heard, and how loud. Whether it sounds right is for ears. */
import { expect, it } from "vitest";
import { Farm } from "../src/game/farm";
import { FAINT, LEVELS, answers, engine, from, levels, speaker, thunder, untilMoo, voice, weather } from "../src/sound/hear";

const EAST = { x: 1, z: 0 }, HERE = { x: 0, z: 0 };

it("is loud up close, faint far off or from high up, and comes from the right side", () => {
  const near = from({ x: 5, z: 0 }, HERE, 30, EAST), far = from({ x: 250, z: 0 }, HERE, 30, EAST), high = from({ x: 5, z: 0 }, HERE, 900, EAST);
  expect(near.loud).toBeGreaterThan(0.5);
  expect(far.loud).toBeLessThan(near.loud / 8); expect(far.clear).toBeLessThan(near.clear);
  expect(high.loud).toBeLessThan(FAINT);
  expect(near.side).toBeGreaterThan(0); expect(from({ x: -40, z: 0 }, HERE, 30, EAST).side).toBeLessThan(0);
});

it("revs an engine up for work, and runs a big one slower than a small one", () => {
  const at = (load: number, make: "row" | "quad" = "row", cutting: "plow" | "harvest" | null = null) => engine({ id: 1, make, load, cutting, speed: 0 });
  expect(at(1).rate).toBeGreaterThan(at(0.15).rate * 2); expect(at(1).loud).toBeGreaterThan(at(0.15).loud);
  expect(at(1, "quad").rate).toBeLessThan(at(1).rate);
  expect(at(1).work).toBe(0); expect(at(1, "row", "harvest").work).toBeGreaterThan(at(1, "row", "plow").work);
});

it("is still on a calm day, and thunder is later and quieter from farther off", () => {
  expect(weather({ rain: 0, wind: 0.2, snow: 0 })).toMatchObject({ rain: 0, wind: 0 });
  expect(weather({ rain: 1, wind: 0.9, snow: 0 }).rain).toBeGreaterThan(weather({ rain: 0.3, wind: 0.4, snow: 0 }).rain);
  const close = thunder(() => 0), off = thunder(() => 1);
  expect(off.wait).toBeGreaterThan(close.wait); expect(off.loud).toBeLessThan(close.loud); expect(off.clear).toBeLessThan(close.clear);
});

it("gives calves a higher voice, has mothers answer them, and hungry cattle bawl more", () => {
  const h = new Farm().herd!, calf = h.cows.find((c) => c.mother)!;
  expect(voice(calf)).toBeGreaterThan(voice(calf.mother!) * 1.3);
  expect(answers(h, calf)).toBe(calf.mother); expect(answers(h, calf.mother!)).toBe(calf);
  for (const r of [0, 0.5, 0.999]) expect(h.cows).toContain(speaker(h, () => r));
  const fed = untilMoo(h, 12, () => 0.5); h.hay = 0;
  expect(untilMoo(h, 12, () => 0.5)).toBeLessThan(fed);
  h.cows.length = 0;
  expect(speaker(h, () => 0.5)).toBeNull();
});

it("remembers the volume, and shrugs off a damaged save of it", () => {
  expect(levels(JSON.stringify({ ...LEVELS, all: 0, cattle: 0.25 }))).toEqual({ ...LEVELS, all: 0, cattle: 0.25 });
  for (const bad of [null, "", "nope", "null", '{"all":7,"weather":"loud"}']) expect(levels(bad)).toEqual(LEVELS);
});
