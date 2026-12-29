/** The herd keeps to its pasture and its own hours, and machines keep out. */
import { expect, it } from "vitest";
import { Farm } from "../src/game/farm";
import { BREEDS, inRect } from "../src/game/cattle/herd";
import type { Mood } from "../src/game/cattle/herd";
import { farm } from "./help/help";

/** An hour at a given time of day: the share of it cows spend on each thing, and the least room between any two bodies. */
function watch(f: Farm, hour: number, grass: number): { share: (m: Mood) => number; gap: number; out: number; seen: Set<Mood> } {
  const h = f.herd!, spent = new Map<Mood, number>(); let gap = 9, out = 0, all = 0;
  for (let i = 0; i < 3600 * 20; i++) {
    h.update(1 / 20, hour, grass);
    if (i % 10) continue;
    for (const c of h.cows) { all++; spent.set(c.mood, (spent.get(c.mood) ?? 0) + 1); if (!inRect(h.land, c.pose.x, c.pose.z)) out++; gap = Math.min(gap, h.gap(c, c.pose.x, c.pose.z, c.pose.h)); }
  }
  return { share: (m) => (spent.get(m) ?? 0) / all, gap, out, seen: new Set(spent.keys()) };
}

it("grazes by day and beds down at night, inside the fence and never through each other", () => {
  const f = new Farm(), day = watch(f, 8, 1), night = watch(f, 23, 1);
  expect(day.share("graze")).toBeGreaterThan(0.4);
  expect(night.share("lie")).toBeGreaterThan(0.5);
  expect(night.share("graze")).toBeLessThan(0.1);
  for (const w of [day, night]) { expect(w.out).toBe(0); expect(w.gap).toBeGreaterThan(-0.05); }
  expect(day.seen.has("drink")).toBe(true);
}, 60_000);

it("eats hay when the grass is dead", () => {
  const w = watch(new Farm(), 10, 0);
  expect(w.share("feed")).toBeGreaterThan(0.02);
}, 60_000);

it("holds still while the game is paused", () => {
  const h = new Farm().herd!, was = h.cows.map((c) => ({ ...c.pose }));
  for (let i = 0; i < 100; i++) h.update(0, 9, 1);
  expect(h.cows.map((c) => c.pose)).toEqual(was);
});

it("is driven around, and not built on or parked in", () => {
  const { f, a } = farm(), land = f.herd!.land, mid = { x: (land.x0 + land.x1) / 2, z: (land.z0 + land.z1) / 2 };
  for (const [from, to] of [[{ x: land.x1 + 8, z: mid.z }, { x: land.x0 - 12, z: mid.z }], [{ x: mid.x, z: land.z1 + 12 }, { x: land.x1 + 8, z: land.z0 + 5 }]] as const) {
    Object.assign(a.pose, from, { h: 0 });
    expect(f.route(a, to).filter((p) => inRect(land, p.x, p.z)).length).toBe(0);
  }
  f.money = 1e6;
  expect(f.whyNotHome(a, { ...mid, h: 0 })).toBe("That's the cows' pasture");
  expect(f.whyNotBuild({ kind: "shed", ...mid, h: 0 })).toBe("That's the cows' pasture");
});

it("moves, or stays away, when an older farm already has something there", () => {
  const f = new Farm(), first = f.herd!.land, old = structuredClone(f.pack()), at = (n: number, r: typeof first): void => { Object.assign(old.tractors[n]!.pose, { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 }); };
  expect(first.x0).toBe(-188); delete old.herd;
  at(0, first);
  const g = new Farm(); g.unpack(structuredClone(old));
  expect(g.herd?.land).not.toEqual(first);
  if (g.herd) { at(1, g.herd.land); const k = new Farm(); k.unpack(old); expect(k.herd).toBeNull(); }
});

it("has calves that mostly take after their mothers, and brings home every breed there is", () => {
  const h = new Farm().herd!; let like = 0, born = 0; const calves: typeof h.cows = [];
  for (let year = 1; year < 9; year++) for (let day = 74; day < 136; day++) {
    h.hay = 30;
    for (const c of h.newDay(1, year, day).born) { born++; like += Number(c.breed === c.mother!.breed); expect(BREEDS).toContain(c.breed); if (calves.push(c) > 1) h.part(calves.shift()!); }
  }
  expect(born).toBeGreaterThan(20);
  expect(like / born).toBeGreaterThan(0.55); expect(like / born).toBeLessThan(1);
  expect(new Set(BREEDS).size).toBe(7);
});
