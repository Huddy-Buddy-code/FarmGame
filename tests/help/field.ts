import { expect, it } from "vitest";
import { FIELDS, REACH } from "../../src/game/land/land";
import { forecast } from "../../src/game/machines/forecast";
import { farm, plowed, runUntil } from "./help";

/** One file per field uses this, so they can all run at once. */
export function plowsWhole(id: string): void {
  it(`one order turns all of the ${id} field, refueling on the way`, () => {
    const { f, a } = farm();
    a.fuel = 12;
    a.give({ kind: "plow", field: id });
    const guess = forecast(a);
    let worst = Infinity, hits = 0, used = 0, last = a.fuel, fills = 0, filling = false;
    const secs = runUntil(f, () => {
      const p = a.pose;
      if (a.fuel < last) used += last - a.fuel;
      if (a.work && !filling) fills++;
      filling = a.work !== null;
      last = a.fuel;
      worst = Math.min(worst, p.x - REACH.x0, REACH.x1 - p.x, p.z - REACH.z0, REACH.z1 - p.z);
      if (f.roads.poseBlocked(p, 1.2)) hits++;
      return !a.busy;
    }, 30000);
    const acres = FIELDS.find((q) => q.id === id)!.acres;
    console.log(`${id}: guessed ${(guess.seconds / secs * 100).toFixed(0)}% of the time, ${(guess.gallons / used * 100).toFixed(0)}% of the fuel, ${guess.legs[0]!.stops} stops`);
    console.log(`${id}: ${acres.toFixed(1)} acres in ${(secs / 60).toFixed(0)} min, ${(acres / secs * 3600).toFixed(1)} acres/h, ${(used / acres).toFixed(2)} gal/acre, ${fills} fills, ${(plowed(f, id) * 100).toFixed(1)}% turned, ${f.marks.count} marks, wear ${JSON.stringify(a.parts)} ${a.plow?.shares.toFixed(2)}`);
    expect(plowed(f, id)).toBeGreaterThan(0.985);
    expect(f.soils.filter((x) => x.share(1) > 0).length).toBe(1);
    expect(a.stalled).toBe(false);
    expect(fills).toBeGreaterThan(0);
    expect(fills).toBeLessThan(4);
    expect(worst).toBeGreaterThan(2);
    expect(hits).toBe(0);
    expect(guess.seconds / secs).toBeGreaterThan(0.9);
    expect(guess.seconds / secs).toBeLessThan(1.1);
    expect(guess.gallons / used).toBeGreaterThan(0.88);
    expect(guess.gallons / used).toBeLessThan(1.12);
    expect(guess.legs[0]!.stops).toBe(fills);
    expect(a.log.at(-1)!.text).toContain("Plowed");
  });
}
