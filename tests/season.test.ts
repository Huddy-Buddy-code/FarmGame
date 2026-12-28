import { describe, expect, it } from "vitest";
import { COMBINE, PRICES } from "../src/game/config";
import { CORN, bushels, dateText, dayOf, growth, price, ripeDay, season, stand } from "../src/game/crops/crop";
import { forecast } from "../src/game/machines/forecast";
import type { Farm } from "../src/game/farm";
import { FLATTENS, SOWN, STRIDE } from "../src/game/land/marks";
import type { Tractor } from "../src/game/machines/tractor";
import { farm, gap, idle, plantNow, run, runReal, runUntil } from "./help/help";

const combine = (f: Farm): Tractor => f.tractors.find((t) => t.combine)!;
/** All the corn there is, wherever it's got to. */
const corn = (f: Farm): number => f.stored + f.sold + f.tractors.reduce((n, t) => n + (t.combine ? t.tool!.grain : 0), 0) + f.tools.reduce((n, p) => n + p.grain, 0);
const skipTo = (f: Farm, day: number): void => { expect(f.skip((day - f.day + 365) % 365)).toBe(true); runReal(f, 20); expect(f.day).toBe(day); };

describe("the corn itself", () => {
  it("is knocked down by tires once it stands, but not while it's seed", () => {
    for (const [days, flat] of [[3, false], [70, true]] as const) {
      const { f, a } = farm(), at = f.soil("corner").field.center;
      plantNow(f, "corner", f.day - days);
      a.pose = { x: at.x, z: at.z, h: 0 }; f.driver = a; a.input.throttle = 1;
      run(f, 4);
      const kinds = Array.from({ length: f.marks.count }, (_, i) => f.marks.data[i * STRIDE + 12]!).filter((k) => k < SOWN);
      expect(kinds.length).toBeGreaterThan(0);
      expect(kinds.every((k) => (k % 1 === FLATTENS) === flat)).toBe(true);
    }
  });

  it("planted around May 1st it ripens in early September, and dries after that", () => {
    const planted = dayOf(5, 1), ripe = ripeDay(planted)!;
    expect(ripe).toBeGreaterThan(dayOf(8, 25));
    expect(ripe).toBeLessThan(dayOf(9, 12));
    expect(growth(planted, ripe)).toBeCloseTo(1, 3);
    let last = 0;
    for (let d = planted; d < 330; d++) { const s = stand(planted, d); expect(s.height).toBeGreaterThanOrEqual(last); last = s.height; }
    expect(last).toBeGreaterThan(2.4);
    expect(stand(planted, dayOf(6, 1)).height).toBeLessThan(0.4);
    expect(stand(planted, dayOf(7, 20)).height).toBeGreaterThan(1.8);
    expect(stand(planted, ripe).moisture).toBeCloseTo(35, 0);
    expect(stand(planted, dayOf(10, 20)).moisture).toBeLessThan(15);
    console.log(`ripe ${dateText(ripe)}; knee high: ${[...Array(120).keys()].map((i) => i + planted).filter((d) => stand(planted, d).height < 0.5).map(dateText).at(-1)}`);
    expect(ripeDay(dayOf(6, 25))).toBeNull();
  });

  it("pays to plant on time, to let it dry, and to get it in before winter", () => {
    const best = dayOf(5, 1);
    expect(bushels(best, dayOf(10, 25), 1)).toBeGreaterThan(bushels(dayOf(6, 3), dayOf(10, 25), 1) * 1.15);
    expect(bushels(best, dayOf(10, 20), 1)).toBeGreaterThan(bushels(best, dayOf(9, 14), 1) * 1.2);
    expect(bushels(best, dayOf(12, 10), 1)).toBeLessThan(bushels(best, dayOf(10, 25), 1) * 0.75);
    expect(price(CORN.peakDay)).toBeGreaterThan(price(dayOf(10, 20)) * 1.1);
    expect(price(1)).toBeCloseTo(price(365), 1);
    expect(season(dayOf(7, 1)).green).toBe(1);
    expect(season(dayOf(1, 10)).green).toBe(0);
  });
});

describe("a season", () => {
  it("plow, plant, grow, pick and sell the corner field, with every bushel accounted for", () => {
    const { f, a, b } = farm(), g = combine(f), s = f.soil("corner"), money = f.money;
    expect(f.whyNot("plant", s)).toContain("Plow");
    a.give({ kind: "plow", field: "corner" });
    a.give({ kind: "plant", field: "corner" }, true);
    const guess = forecast(a), took = runUntil(f, idle(a), 20000);
    console.log(`plow+plant: guessed ${(guess.seconds / took * 100).toFixed(0)}% of ${(took / 60).toFixed(0)} min; planted ${dateText(s.planted)}`);
    expect(s.share(2)).toBe(1);
    expect(a.tool!.kind).toBe("planter");
    expect(money - f.money).toBeGreaterThan(s.field.acres * CORN.seedPerAcre * 0.95);
    expect(money - f.money).toBeLessThan(s.field.acres * CORN.seedPerAcre * 1.05 + 80 * PRICES.fuelPerGal);
    expect(guess.cost / (money - f.money)).toBeGreaterThan(0.9);
    expect(guess.cost / (money - f.money)).toBeLessThan(1.1);
    expect(f.whyNot("harvest", s)).toContain("Not ripe");
    expect(f.whyNot("plow", s)).toContain("corn");

    skipTo(f, dayOf(10, 20));
    expect(f.whyNot("harvest", s)).toBeNull();
    const due = f.yield(s) * s.field.acres;
    g.give({ kind: "harvest", field: "corner" });
    for (const t of [a, b]) t.give({ kind: "haul", field: "corner", to: 4 });
    const cut = forecast(g), haul = forecast(a), t0 = took;
    let hits = 0;
    const secs = runUntil(f, () => { for (const t of f.tractors) if (f.roads.poseBlocked(t.pose, 1.2)) hits++; return !a.busy && !b.busy && !g.busy; }, 30000);
    console.log(`harvest: guessed ${(cut.seconds / secs * 100).toFixed(0)}%, haul ${(haul.seconds / secs * 100).toFixed(0)}% of ${(secs / 60).toFixed(0)} min; ${corn(f).toFixed(0)} of ${due.toFixed(0)} bu, stored ${f.stored.toFixed(0)}; plowing ${(t0 / 60).toFixed(0)}`);
    expect(hits).toBe(0);
    expect(secs).toBeLessThan(30000);
    expect(s.share(2)).toBe(0);
    expect(s.next).toBe("plow");
    expect(corn(f) / due).toBeGreaterThan(0.96);
    expect(corn(f) / due).toBeLessThan(1.001);
    expect(f.stored).toBeCloseTo(corn(f), 0);

    const before = f.money, stored = f.stored;
    a.fuel = a.spec.tankGal; // or a fill-up on the way comes out of it
    a.give({ kind: "sell", from: 4 });
    const plan = forecast(a), sold = runUntil(f, idle(a), 20000);
    console.log(`sell: guessed ${(plan.seconds / sold * 100).toFixed(0)}% of ${(sold / 60).toFixed(0)} min`);
    expect(f.stored).toBeCloseTo(0, 1);
    expect(f.money - before).toBeCloseTo(stored * price(f.day), -1);
  });

  it("days can be skipped any time, whoever's working carries on, and winter takes standing corn", () => {
    const { f, a } = farm();
    plantNow(f, "front", dayOf(5, 1));
    a.give({ kind: "move", x: 60, z: -150 });
    run(f, 5);
    const day = f.day, where = { ...a.pose };
    expect(f.skip(1)).toBe(true);
    expect(f.skip(1)).toBe(false); // one skip at a time
    runReal(f, 3);
    expect(a.pose).toEqual(where);
    expect(f.day).toBe(day + 1);
    expect(f.minutes).toBeCloseTo(450, 0);
    runUntil(f, idle(a), 200);
    expect(gap(a.pose, { x: 60, z: -150 })).toBeLessThan(1);
    skipTo(f, dayOf(4, 10));
    expect(f.year).toBe(2);
    expect(f.soil("front").share(2)).toBe(0);
    expect(f.whyNot("plant", f.soil("front"))).toContain("Plow");
  });

  it("a field job stops when its season is skipped past, and jumping about the year only grows the corn and dries the soil", () => {
    const { f, a } = farm(), s = f.soil("middle");
    a.give({ kind: "plow", field: "middle" });
    runUntil(f, () => s.share(1) > 0.05, 3000);
    f.jump(dayOf(1, 20));
    runUntil(f, idle(a), 1200);
    expect(a.busy).toBe(false);
    expect(s.share(1)).toBeLessThan(0.2);
    plantNow(f, "front", dayOf(5, 1));
    const seen = [dayOf(7, 10), dayOf(10, 20), dayOf(6, 1), dayOf(7, 10)].map((d) => { f.jump(d, 720); return f.soil("front").stand(f.day)!.height; });
    expect(seen[0]).toBe(seen[3]);
    expect(seen[2]).toBeLessThan(seen[0]!);
    expect(f.minutes).toBe(720);
    // Turned soil dries on the way, once.
    const dry = f.clock;
    expect(dry - f.marks.newest).toBeCloseTo(3, 5);
    f.jump(dayOf(8, 1)); f.jump(dayOf(9, 1));
    expect(f.clock).toBe(dry);
  });

  it("a wagon follows its tractor round corners without jackknifing", () => {
    const { f, a } = farm();
    a.give({ kind: "hitch", tool: 4 });
    runUntil(f, idle(a), 300);
    expect(a.tool!.name).toBe("Red wagon");
    a.give({ kind: "move", x: 200, z: -120 });
    a.give({ kind: "use", building: 5 }, true);
    a.give({ kind: "move", x: -30, z: 0 }, true);
    let worst = 0;
    runUntil(f, () => { const w = a.tool!; worst = Math.max(worst, Math.abs(gap(w.pose, a.pose) - 6.3)); return !a.busy; }, 1500);
    expect(worst).toBeLessThan(3);
    expect(gap(a.pose, { x: -30, z: 0 })).toBeLessThan(1);
  });

  it("the combine fits in a shed", () => {
    const { f } = farm(), g = combine(f), shed = f.build("shed", { x: -25, z: 24, h: Math.PI / 2 })!;
    g.give({ kind: "park", building: shed.id });
    runUntil(f, idle(g), 600);
    expect(f.shedAt(g.pose)).toBe(shed);
    expect(COMBINE.nose + COMBINE.tail).toBeLessThan(12);
  });
});
