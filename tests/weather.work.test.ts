import { describe, expect, it } from "vitest";
import { dayOf } from "../src/game/crops/crop";
import type { Farm } from "../src/game/farm";
import { forecast } from "../src/game/machines/forecast";
import { PLOWED } from "../src/game/land/soil";
import { farm, gap, idle, plantNow, run, runReal, runUntil } from "./help/help";

/** Pass the time quickly while everyone is only waiting for the weather. */
const until = (f: Farm, done: () => boolean, limit: number): number => { let t = 0; while (!done() && t < limit) { const dt = f.tractors.some((q) => q.busy && !q.rainedOff) ? 1 / 20 : 20; f.update(dt); t += dt; } return t; };

describe("working around it", () => {
  it("a tractor sits out a storm with its engine off, then finishes the field, about when it said it would", () => {
    const { f, a } = farm(), s = f.soil("corner");
    f.setWeather(true); f.jump(dayOf(4, 18), 450);
    a.give({ kind: "plow", field: "corner" });
    runUntil(f, () => s.share(1) > 0.3, 9000);
    f.callUp("storm");
    const plan = forecast(a), soon = until(f, () => a.rained, 9000), fuel = a.fuel;
    expect(a.rained).toBe(true);
    expect(plan.legs[0]!.wet).toBeGreaterThan(3600 * 5);
    expect(a.waiting).toContain("Carries on");
    const waited = until(f, () => !a.rained, 400000);
    expect(fuel - a.fuel).toBeLessThan(0.1);
    const took = soon + waited + until(f, idle(a), 400000);
    console.log(`storm: held up ${(waited / 3600).toFixed(1)} h, guessed ${(plan.seconds / took * 100).toFixed(0)}% of ${(took / 3600).toFixed(1)} h`);
    expect(s.share(1)).toBe(1);
    expect(plan.seconds / took).toBeGreaterThan(0.9); expect(plan.seconds / took).toBeLessThan(1.1);
  });

  it("a job given in the wet waits in the yard, and skipping days gets it going", () => {
    const { f, a } = farm(), at = { ...a.pose };
    f.setWeather(true); f.callUp("rain"); f.jump(f.day, f.minutes + 360);
    expect(f.tooWet("plow")).not.toBeNull();
    a.give({ kind: "plow", field: "corner" });
    run(f, 30);
    expect(gap(a.pose, at)).toBeLessThan(0.1);
    const dry = f.dates.find((d) => d.label.includes("dry"))!;
    f.skip(dry.days); runReal(f, 6);
    expect(f.tooWet("plow", true)).toBeNull();
    run(f, 30);
    expect(gap(a.pose, at)).toBeGreaterThan(5);
  });

  it("a harvest caught by rain, wagons and all, still gets every bushel in", () => {
    const { f, a, b } = farm(), g = f.tractors[2]!, s = f.soil("corner");
    plantNow(f, "corner", dayOf(5, 1)); f.setWeather(true); f.weather.called = [{ kind: "clear", at: dayOf(10, 1) * 24, long: 24 * 60 }]; f.jump(dayOf(10, 20), 600);
    g.give({ kind: "harvest", field: "corner" });
    for (const t of [a, b]) t.give({ kind: "haul", field: "corner", to: 4 });
    runUntil(f, () => s.progress("harvest") > 0.4, 9000);
    f.callUp("rain");
    until(f, () => g.rained, 9000);
    expect(g.rained).toBe(true);
    until(f, () => f.tractors.every((t) => !t.busy), 600000);
    expect(f.tractors.some((t) => t.busy)).toBe(false);
    expect(s.share(2)).toBe(0);
    expect(f.stored).toBeCloseTo(s.picked, 0);
  });

  it("a storm lays some ripe corn flat, mud builds up faster in the wet, and paint fades faster in the rain", () => {
    const { f, a } = farm();
    plantNow(f, "corner", dayOf(5, 1)); f.setWeather(true); f.jump(dayOf(10, 5), 600);
    const s = f.soil("corner"), before = f.flattened(s);
    f.callUp("storm"); f.jump(f.day + 1);
    const lost = f.flattened(s) - before, down = f.yield(s);
    expect(lost).toBeGreaterThan(0.005); expect(lost).toBeLessThan(0.05);
    f.flattened = () => before; expect(down).toBeLessThan(f.yield(s));
    const muddied = (kind: "clear" | "rain"): number => { const { f: q, a: t } = farm(); q.setWeather(true); q.callUp(kind); q.jump(q.day, q.minutes + 300); t.dirt.clear(); t.give({ kind: "move", x: 60, z: -150 }); const fade = q.tractors[1]!.fade; run(q, 120); expect(q.tractors[1]!.fade).toBeGreaterThan(fade); return t.dirt.level; };
    expect(muddied("rain")).toBeGreaterThan(muddied("clear") * 2);
    expect(a.busy).toBe(false);
  });

  it("nobody drives across a field that's just been plowed on the way out", () => {
    {
      const id = "corner", { f, a } = farm(), s = f.soil(id);
      a.give({ kind: "plow", field: id });
      runUntil(f, () => s.share(1) > 0.999 && a.field === null, 20000);
      let over = 0, was = { ...a.pose };
      runUntil(f, () => { if (s.at(a.pose.x, a.pose.z) === PLOWED) over += gap(a.pose, was); was = { ...a.pose }; return !a.busy; }, 1500);
      console.log(`leaving the ${id} field: ${over.toFixed(0)} m over plowed ground`);
      expect(over).toBeLessThan(20);
    }
  });
});
