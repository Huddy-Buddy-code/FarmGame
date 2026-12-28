import { describe, expect, it } from "vitest";
import { forecast } from "../src/game/machines/forecast";
import type { Order } from "../src/game/machines/tractor";
import { OPEN, farm, idle, run, runUntil } from "./help/help";

describe("time estimates", () => {
  it("nothing to do takes no time", () => {
    const { a } = farm();
    expect(forecast(a)).toMatchObject({ legs: [], seconds: 0, gallons: 0, cost: 0 });
  });

  it("a mixed list comes out close, and counts down to nothing", () => {
    const { f, a } = farm(), shed = f.build("shed", OPEN)!;
    a.fuel = 12;
    const jobs: Order[] = [{ kind: "use", building: 2 }, { kind: "use", building: 3 }, { kind: "fix", parts: ["oil", "filter"] }, { kind: "move", x: 200, z: -150 }, { kind: "hitch", tool: 1 }, { kind: "park", building: shed.id }];
    const asked = forecast(a, jobs);
    jobs.forEach((o, i) => a.give(o, i > 0));
    const guess = forecast(a);
    expect(guess.legs.length).toBe(6);
    expect(guess.seconds).toBeCloseTo(asked.seconds, -1.5);
    let t = 0, worst = 0;
    const seen: [number, number][] = [];
    while (a.busy && t < 3000) { run(f, 5); t += 5; seen.push([t, forecast(a).seconds]); }
    for (const [at, left] of seen) worst = Math.max(worst, Math.abs(left - (t - at)));
    console.log(`list: guessed ${guess.seconds.toFixed(0)} s, took ${t} s, worst off by ${worst.toFixed(0)} s along the way`);
    expect(guess.seconds / t).toBeGreaterThan(0.85);
    expect(guess.seconds / t).toBeLessThan(1.15);
    expect(worst).toBeLessThan(t * 0.17);
  });

  it("two on one field is about half the time each", () => {
    const { f, a, b } = farm(), alone = forecast(a, [{ kind: "plow", field: "middle" }]).seconds;
    for (const t of [a, b]) t.give({ kind: "plow", field: "middle" });
    const both = Math.max(forecast(a).seconds, forecast(b).seconds), took = runUntil(f, () => !a.busy && !b.busy, 20000);
    console.log(`shared: guessed ${(both / took * 100).toFixed(0)}% of the time`);
    expect(both).toBeLessThan(alone * 0.7);
    expect(both / took).toBeGreaterThan(0.85);
    expect(both / took).toBeLessThan(1.15);
  });

  it("warns when a part won't last the job, unless it's being replaced first", () => {
    const { a } = farm(), plow: Order = { kind: "plow", field: "back" };
    a.parts.filter = 0.1;
    expect(forecast(a, [plow]).wearsOut).toBe("filter");
    expect(forecast(a, [{ kind: "fix", parts: ["filter"] }, plow]).wearsOut).toBeNull();
  });

  it("a job can be taken off the list", () => {
    const { a } = farm();
    a.give({ kind: "move", x: 60, z: -150 });
    a.give({ kind: "use", building: 2 }, true);
    a.give({ kind: "use", building: 3 }, true);
    a.forget(0);
    expect(a.queue).toEqual([{ kind: "use", building: 3 }]);
    expect(a.order?.kind).toBe("move");
  });

  it("stands still while it's being served, waiting or hitching", () => {
    const { f, a, b } = farm();
    a.fuel = b.fuel = 10;
    a.give({ kind: "use", building: 2 });
    b.give({ kind: "use", building: 2 });
    a.give({ kind: "use", building: 3 }, true);
    a.give({ kind: "hitch", tool: 1 }, true);
    let still = 0;
    runUntil(f, () => { for (const t of [a, b]) if (t.work || t.waiting) { still++; expect(t.speed).toBe(0); } return idle(a)() && idle(b)(); }, 600);
    expect(still).toBeGreaterThan(500);
  });
});
