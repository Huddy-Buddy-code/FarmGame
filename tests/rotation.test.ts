import { describe, expect, it } from "vitest";
import type { Crop } from "../src/game/crops/crop";
import { CROPS, FEED, ROTATION, bushels, dayOf, dryDay, price } from "../src/game/crops/crop";
import { Farm } from "../src/game/farm";
import type { SoilGrid } from "../src/game/land/soil";
import { farm, runUntil } from "./help/help";

/** A year on a field: in, up, and off again. */
const sow = (s: SoilGrid, crop: Crop): void => { s.begin("plow"); s.finish("plow"); s.crop = crop; s.begin("plant"); s.finish("plant"); s.finish("spray"); s.planted = dayOf(crop === "corn" ? 5 : 4, 1); };
const reap = (s: SoilGrid): void => { s.begin("harvest"); s.finish("harvest"); };
const gain = (s: SoilGrid): number => { const day = Math.ceil(dryDay(s.planted, s.crop)!); return s.yield(day, 1) / bushels(s.planted, day, 1, s.crop) / (1 - s.weeds(day)) / s.feeds(); };

describe("rotation", () => {
  it("pays extra for a different crop, and takes nothing off for the same one", () => {
    const { f } = farm(), s = f.soil("corner"), seen: number[] = [];
    // Every farm starts on corn stubble.
    for (const crop of ["corn", "wheat", "wheat", "corn", "corn", "wheat"] as const) { sow(s, crop); seen.push(gain(s)); reap(s); }
    expect(seen.map((v) => Number(v.toFixed(3)))).toEqual([1, ROTATION, 1, ROTATION, 1, ROTATION]);
  });

  it("makes wheat then corn worth more than corn twice, but not by much", () => {
    const net = (crop: Crop, share: number): number => { const p = dayOf(crop === "corn" ? 5 : 4, 1), day = Math.ceil(dryDay(p, crop)!); return bushels(p, day, 1, crop) * share * price(day, crop) - CROPS[crop].seedPerAcre - (CROPS[crop].feed - FEED.start) * FEED.perLb; };
    const same = net("corn", 1) * 2, turns = net("wheat", ROTATION) + net("corn", ROTATION);
    console.log(`ROTATION two years an acre: corn twice $${same.toFixed(0)}, wheat then corn $${turns.toFixed(0)}`);
    expect(turns).toBeGreaterThan(same);
    expect(turns).toBeLessThan(same * 1.1);
  });

  it("holds steady while it's being cut, and says ahead of time what it would be", () => {
    const { f } = farm(), s = f.soil("corner"), g = f.tractors.find((t) => t.combine)!;
    expect(s.rotates("wheat")).toBe(true); expect(s.rotates("corn")).toBe(false);
    sow(s, "wheat"); f.jump(Math.ceil(dryDay(s.planted, "wheat")!), 480);
    const each = f.yield(s);
    g.give({ kind: "harvest", field: "corner" });
    runUntil(f, () => s.progress("harvest") > 0.05, 4000);
    expect(f.yield(s)).toBeCloseTo(each, 3);
    expect(s.rotates("wheat")).toBe(true);
    reap(s);
    expect(s.rotates("wheat")).toBe(false); expect(s.rotates("corn")).toBe(true);
  });

  it("isn't earned by plowing a crop under before harvest", () => {
    const { f, a } = farm(), s = f.soil("corner");
    f.jump(dayOf(4, 20), 480); sow(s, "wheat");
    const x0 = Math.min(...s.field.poly.map((p) => p.x)), z0 = Math.min(...s.field.poly.map((p) => p.z)), far = 900; for (let z = z0 - 5; z < z0 + far; z += 3) s.work("plow", { x: x0 - 5, z }, { x: x0 + far, z }, 0, 1, 3.1);
    expect(s.share(2)).toBe(0);
    expect(s.rotates("corn")).toBe(false);
    a.give({ kind: "plant", field: "corner", crop: "corn" });
    runUntil(f, () => s.share(2) > 0.01, 4000);
    expect(gain(s)).toBeCloseTo(1, 5);
  });

  it("is saved, and older saves count what's come before as corn", () => {
    const { f } = farm();
    sow(f.soil("corner"), "wheat"); reap(f.soil("corner")); sow(f.soil("corner"), "corn");
    sow(f.soil("front"), "wheat"); sow(f.soil("back"), "wheat"); reap(f.soil("back"));
    const saved = structuredClone(f.pack()), again = new Farm(); again.unpack(saved);
    expect(again.soil("corner").after).toBe("wheat"); expect(gain(again.soil("corner"))).toBeCloseTo(ROTATION, 5);
    const old = structuredClone(f.pack()) as { soils: Record<string, unknown>[] | Record<string, Record<string, unknown>> };
    for (const s of Object.values(old.soils)) { delete s.grew; delete s.after; }
    const then = new Farm(); then.unpack(old as never);
    expect(then.soil("front").rotates("wheat")).toBe(true);
    expect(then.soil("back").rotates("corn")).toBe(true);
    expect(then.soil("middle").rotates("corn")).toBe(false);
  });
});
