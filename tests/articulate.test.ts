import { describe, expect, it } from "vitest";
import { MOST_BEND, rollOn } from "../src/game/driving/articulate";
import type { Rolled } from "../src/game/driving/articulate";
import type { Tractor } from "../src/game/machines/tractor";
import { dayOf } from "../src/game/crops/crop";
import { farm, gap, plantNow } from "./help/help";

const HALF = 2.1;
/** Both axles: where each is, and which way its tires point. */
const axles = (p: Rolled): { x: number; z: number; h: number }[] => { const h = p.h + p.bend; return [p, { x: p.x + (Math.cos(p.h) + Math.cos(h)) * HALF, z: p.z + (Math.sin(p.h) + Math.sin(h)) * HALF, h }]; };
/** How far an axle rolled between two moments, and how far it slid sideways. */
const moved = (a: { x: number; z: number; h: number }, b: { x: number; z: number; h: number }): [number, number] => { const h = (a.h + b.h) / 2, dx = b.x - a.x, dz = b.z - a.z; return [Math.abs(dx * Math.cos(h) + dz * Math.sin(h)), Math.abs(dz * Math.cos(h) - dx * Math.sin(h))]; };

describe("a tractor that bends in the middle", () => {
  it("turns both halves about the joint, opposite ways, when it's standing still", () => {
    let p: Rolled = { x: 0, z: 0, h: 0, bend: 0 };
    for (let i = 0; i < 40; i++) p = rollOn(p, 0, 0.01, HALF);
    expect(p.h).toBeCloseTo(-0.2, 2);
    expect(p.h + p.bend).toBeCloseTo(0.2, 2);
  });

  it.each([["plow", "bigplow"], ["disc", "disc"]] as const)("works a field with a %s without its tires sliding, and keeps to its line", (kind, ware) => {
    const { f } = farm(); f.money = 1e6; f.buy(ware);
    const t = f.buy("quad") as Tractor, roll = [0, 0], slid = [0, 0];
    t.give({ kind, field: "corner" });
    let was: Rolled | null = null, most = 0, working = 0, sharp = 0;
    for (let s = 0; s < 900; s += 1 / 30) {
      f.update(1 / 30);
      const now = t.rolled!, off = gap(now, t.pose);
      if (was) { const [a, b] = [axles(was), axles(now)]; for (const i of [0, 1]) { const [on, side] = moved(a[i]!, b[i]!); roll[i]! += on; slid[i]! += side; if (side > 0.12 * on + 1e-3) sharp++; } }
      expect(Math.abs(now.bend)).toBeLessThanOrEqual(MOST_BEND + 1e-9);
      most = Math.max(most, off); if (t.cutting) working = Math.max(working, off);
      was = now;
    }
    expect(roll[0]).toBeGreaterThan(2000);
    for (const i of [0, 1]) expect(slid[i]! / roll[i]!).toBeLessThan(0.002);
    expect(sharp).toBe(0);
    expect(most).toBeLessThan(2.5);
    expect(working).toBeLessThan(0.4);
  });

  it("drives by hand the same way", () => {
    const { f } = farm(); f.money = 1e6;
    const t = f.buy("quad") as Tractor, at = f.soil("corner").field.center;
    t.pose = { x: at.x, z: at.z, h: 0 }; f.driver = t; t.input.throttle = 0.4; t.input.steer = 1;
    let was: Rolled | null = null, side = 0, on = 0;
    for (let s = 0; s < 8; s += 1 / 30) { f.update(1 / 30); const now = t.rolled!; if (was) { const [a, b] = [axles(was)[1]!, axles(now)[1]!], [r, l] = moved(a, b); on += r; side += l; } was = now; }
    expect(on).toBeGreaterThan(8);
    expect(side / on).toBeLessThan(0.01);
    expect(t.rolled!.bend).toBeGreaterThan(0.3);
    expect(gap(t.rolled!, t.pose)).toBeLessThan(1e-6);
  });
});

describe("tractors that steer with their front wheels", () => {
  /** The back axle, and the front one with the way its wheels point. */
  const both = (p: Rolled, base: number): { x: number; z: number; h: number }[] => [p, { x: p.x + Math.cos(p.h) * base, z: p.z + Math.sin(p.h) * base, h: p.h + p.bend }];

  it.each(["row", "duals"] as const)("%s: plows without its tires sliding, and keeps to its line", (make) => {
    const { f, a } = farm(); f.money = 1e6;
    if (make === "duals") f.buy("bigplow");
    const t = make === "row" ? a : f.buy("duals") as Tractor, base = t.spec.wheelbase, roll = [0, 0], slid = [0, 0];
    t.give({ kind: "plow", field: "corner" });
    let was: Rolled | null = null, most = 0, working = 0, sharp = 0;
    for (let s = 0; s < 900; s += 1 / 30) {
      f.update(1 / 30);
      const now = t.rolled!, off = gap(now, t.pose);
      if (was) { const [p, q] = [both(was, base), both(now, base)]; for (const i of [0, 1]) { const [on, side] = moved(p[i]!, q[i]!); roll[i]! += on; slid[i]! += side; if (side > 0.12 * on + 1e-3) sharp++; } }
      expect(Math.abs(now.bend)).toBeLessThanOrEqual(t.spec.maxSteer + 1e-6);
      most = Math.max(most, off); if (t.cutting) working = Math.max(working, off);
      was = now;
    }
    expect(roll[0]).toBeGreaterThan(1500);
    for (const i of [0, 1]) expect(slid[i]! / roll[i]!).toBeLessThan(0.002);
    expect(sharp).toBe(0);
    expect(most).toBeLessThan(1);
    expect(working).toBeLessThan(0.3);
  });

  it.each(["row", "harvester"] as const)("%s combine: harvests without its tires sliding, steering from the back", (make) => {
    const { f } = farm(); f.money = 1e6;
    plantNow(f, "corner", dayOf(5, 1)); f.day = dayOf(10, 20);
    const t = make === "row" ? f.tractors.find((q) => q.combine)! : f.buy("harvester") as Tractor, base = -t.spec.wheelbase, roll = [0, 0], slid = [0, 0];
    t.fuel = t.spec.tankGal; t.give({ kind: "harvest", field: "corner" });
    let was: Rolled | null = null, most = 0, working = 0;
    for (let s = 0; s < 700; s += 1 / 30) {
      f.update(1 / 30);
      const now = t.rolled!, off = gap(now, t.pose), at = (p: Rolled) => both({ ...p, bend: -p.bend }, base);
      if (was) { const [p, q] = [at(was), at(now)]; for (const i of [0, 1]) { const [on, side] = moved(p[i]!, q[i]!); roll[i]! += on; slid[i]! += side; } }
      most = Math.max(most, off); if (t.cutting) working = Math.max(working, off);
      was = now;
    }
    expect(roll[0]).toBeGreaterThan(500);
    for (const i of [0, 1]) expect(slid[i]! / roll[i]!).toBeLessThan(0.002);
    expect(most).toBeLessThan(1);
    expect(working).toBeLessThan(0.3);
  });
});
