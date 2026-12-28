import { describe, expect, it } from "vitest";
import { WORKDAY, offFor } from "../src/game/crew";
import { dayOf } from "../src/game/crops/crop";
import { Farm } from "../src/game/farm";
import { forecast } from "../src/game/machines/forecast";
import type { Stage } from "../src/view/stage";
import { Controls } from "../src/ui/controls";
import { farm, idle, plantNow, run, runUntil } from "./help/help";

/** A fair-weather farm where every machine needs someone in the seat. */
const manned = (): ReturnType<typeof farm> => { const all = farm(); all.f.crew.free = false; return all; };
const stage = { structures: {}, ghost: { show: () => undefined }, overlay: { ping: () => undefined } } as unknown as Stage;
const reopen = (f: Farm): Farm => { const g = new Farm(); g.unpack(f.pack()); return g; };
/** Run on in big steps when everyone's stopped, as the game does. */
const playUntil = (f: Farm, done: () => boolean, days: number): void => { const end = f.year * 365 + f.day + days; while (!done() && f.year * 365 + f.day < end) f.update(f.tractors.some((t) => t.busy && !t.rainedOff) ? 0.5 : 60); };

describe("hired hands", () => {
  it("a machine waits for a driver, and gets one when somebody's done", () => {
    const { f, a, b } = manned(), g = f.tractors[2]!;
    for (const t of [a, b, g]) t.give({ kind: "move", x: t.pose.x, z: t.pose.z + 30 });
    expect([a, b, g].filter((t) => t.manned).length).toBe(2);
    expect(g.unmanned).toBe(true);
    expect(g.engineOn).toBe(false);
    run(f, 1);
    expect(g.speed).toBe(0);
    runUntil(f, () => f.tractors.every((t) => !t.busy), 600);
    expect(f.tractors.every((t) => !t.busy && !t.hand)).toBe(true);
  });

  it("they stop at dark, stay put all night, and finish the field the next day", () => {
    const { f, a } = manned(), s = f.soil("corner"), day = f.day;
    f.minutes = 18 * 60;
    a.give({ kind: "plow", field: "corner" });
    playUntil(f, () => a.resting, 1);
    expect(f.minutes / 60).toBeGreaterThanOrEqual(WORKDAY.to);
    expect(f.minutes / 60).toBeLessThan(WORKDAY.to + 0.25);
    const at = { ...a.pose }, turned = s.share(1), { fuel } = a, { money } = f;
    expect(turned).toBeGreaterThan(0.1);
    playUntil(f, () => f.day > day && f.minutes > WORKDAY.from * 60 - 5, 2);
    expect(a.pose).toEqual(at);
    expect([s.share(1), a.fuel, f.money]).toEqual([turned, fuel, money]);
    playUntil(f, idle(a), 2);
    expect(f.day).toBe(day + 1);
    expect(s.share(0)).toBe(0);
  });

  it("the time left counts the night, and the wages", () => {
    const { f, a } = manned();
    f.minutes = 18 * 60;
    f.crew.hands[0]!.rides = 2; f.crew.hands[1]!.rides = 1;
    a.give({ kind: "plow", field: "corner" });
    const guess = forecast(a), dale = f.crew.hands[1]!, start = f.hour;
    expect(a.hand).toBe(dale);
    expect(guess.legs[0]!.dark).toBeCloseTo((24 - WORKDAY.to + WORKDAY.from) * 3600, -2);
    playUntil(f, idle(a), 3);
    const took = (f.hour - start) * 3600;
    expect(guess.seconds / took).toBeGreaterThan(0.93);
    expect(guess.seconds / took).toBeLessThan(1.07);
    expect(guess.wages / dale.paid).toBeGreaterThan(0.85);
    expect(guess.wages / dale.paid).toBeLessThan(1.15);
  });

  it("two people get a harvest in with three machines, without waiting on each other forever", () => {
    const { f, a, b } = manned(), g = f.tractors[2]!;
    plantNow(f, "corner", dayOf(5, 1));
    f.day = dayOf(10, 20);
    // The wagons first, so they'd take every driver if they could.
    for (const t of [a, b]) t.give({ kind: "harvest", field: "corner" });
    b.queue.push({ kind: "haul", field: "corner", to: 4 }); b.resume();
    g.give({ kind: "harvest", field: "corner" });
    a.give({ kind: "haul", field: "corner", to: 4 });
    expect(g.manned).toBe(true);
    playUntil(f, () => f.tractors.every((t) => !t.busy), 6);
    expect(f.soil("corner").share(2)).toBe(0);
    expect(f.tractors.every((t) => !t.busy)).toBe(true);
    expect(f.tools.every((p) => p.grain < 0.5)).toBe(true);
  }, 60_000);

  it("one person alone can always finish: whoever waits on a tool hops over to the machine that has it", () => {
    const { f, a, b } = manned();
    f.crew.letGo(f.crew.hands[1]!);
    b.give({ kind: "hitch", tool: 3 });
    playUntil(f, idle(b), 1);
    a.give({ kind: "plow", field: "corner" }); a.give({ kind: "plant", field: "corner" }, true);
    b.give({ kind: "plow", field: "middle" });
    f.day = dayOf(4, 25);
    playUntil(f, () => !a.busy && !b.busy, 8);
    expect(a.busy || b.busy).toBe(false);
    expect(f.soil("corner").share(2)).toBeGreaterThan(0.98);
    expect(f.soil("middle").share(0)).toBe(0);
  }, 60_000);

  it("skill and habits show: a good hand is quicker, wears a machine less, and a slow one spills", () => {
    const { f, a } = manned(), dale = f.crew.hands[1]!, pace = (n: number): number => { dale.skills.field = n; return a.pace("plow", null, dale); };
    expect(pace(5)).toBeGreaterThan(pace(3) * 1.1);
    expect(pace(3)).toBe(a.pace("plow", null, null));
    expect([offFor(dale, 12.5), offFor({ ...dale, habit: "tidy" }, 12.5)]).toEqual([0.5, 0]);
    expect(offFor({ ...dale, habit: "owl" }, 19.5)).toBe(0);
    expect(offFor({ ...dale, habit: "early" }, 5.75)).toBe(0);
    expect(offFor(dale, 5.75)).toBeCloseTo(0.75);
  });

  it("a tidy hand puts everything away without being told", () => {
    const { f, a } = manned(), dale = f.crew.hands[1]!;
    dale.habit = "tidy"; dale.rides = a.id; f.crew.hands[0]!.rides = 2;
    a.give({ kind: "plow", field: "corner" });
    playUntil(f, idle(a), 3);
    expect(f.atHome(a)).toBe(true);
    expect(a.tool).toBe(null);
  });

  it("hiring costs something up front, and letting someone go leaves the job for the next one", () => {
    const { f, a } = manned(), new_ = f.crew.looking[0]!, before = f.money;
    expect(f.crew.looking.map((h) => h.name)).toEqual(f.crew.looking.map((h) => h.name));
    const h = f.crew.hire(new_.from!)!;
    expect(f.money).toBe(before - f.crew.fee(new_));
    expect(f.crew.looking.some((q) => q.name === h.name)).toBe(false);
    a.give({ kind: "plow", field: "corner", by: h.id });
    expect(a.hand).toBe(h);
    run(f, 900);
    f.crew.letGo(h);
    expect(a.order?.kind).toBe("plow");
    expect(a.hand).not.toBe(h);
    expect(a.manned).toBe(true);
    f.money = 0;
    expect(f.crew.hire(f.crew.looking[0]!.from!)).toBe(null);
  });

  it("taking a wheel yourself leaves your own machine standing until you're back", () => {
    const { f, a, b } = manned(), [you, dale] = f.crew.hands;
    you!.rides = a.id; dale!.rides = 3;
    a.give({ kind: "move", x: a.pose.x, z: a.pose.z + 60 });
    f.tractors[2]!.give({ kind: "move", x: 0, z: 40 });
    expect(a.hand).toBe(you);
    b.takeWheel();
    expect(a.unmanned).toBe(true);
    b.letGo(); run(f, 1);
    expect(a.manned).toBe(true);
  });

  it("the crew is saved with the farm, seats and all, and farms from before there was one still open", () => {
    const { f, a, b } = manned();
    f.crew.hire(f.crew.looking[0]!.from!);
    a.give({ kind: "plow", field: "corner" }); b.give({ kind: "plow", field: "middle" });
    run(f, 300);
    const g = reopen(f);
    expect(g.crew.pack()).toEqual(f.crew.pack());
    expect(g.tractors.map((t) => t.hand?.name)).toEqual(f.tractors.map((t) => t.hand?.name));
    const old = f.pack() as Partial<ReturnType<Farm["pack"]>>;
    delete old.crew;
    for (const t of old.tractors!) { delete (t as Partial<typeof t>).hand; delete (t as Partial<typeof t>).last; }
    const h = new Farm(); h.unpack(old as ReturnType<Farm["pack"]>);
    expect(h.crew.hands.map((q) => q.name)).toEqual(["You", "Dale"]);
    expect(h.tractors.filter((t) => t.busy && t.manned).length).toBe(2);
  });

  it("next day: work stops at dark and is under way again by morning", () => {
    const { f, a } = manned(), c = new Controls(f, stage), day = f.day;
    for (const id of ["corner", "middle", "back", "front"]) a.give({ kind: "plow", field: id }, true);
    a.fuel = a.spec.tankGal;
    c.nextDay();
    while (c.rushing) c.rush();
    expect(f.day).toBe(day + 1);
    expect(a.busy && !a.resting).toBe(true);
    expect(a.hand!.hours).toBeGreaterThan(11);
    expect(a.hand!.hours).toBeLessThan(13.5);
  }, 60_000);
});
