import { describe, expect, it } from "vitest";
import { DAY_START_MIN } from "../src/game/config";
import type { Stage } from "../src/view/stage";
import { Controls } from "../src/ui/controls";
import { farm } from "./help/help";

/** Just enough of a scene to take orders in. */
const stage = { structures: {}, ghost: { show: () => undefined }, overlay: { ping: () => undefined } } as unknown as Stage;
const playOut = (c: Controls): void => { while (c.rushing) c.rush(); };

describe("next day", () => {
  it("everyone works through it, and it stops in the morning with the rest of the job still to do", () => {
    const { f } = farm(), c = new Controls(f, stage), t = f.tractors[0]!, s = f.soil("corner"), day = f.day;
    t.fuel = t.spec.tankGal;
    t.give({ kind: "plow", field: "corner" });
    t.give({ kind: "plow", field: "back" }, true);
    c.nextDay();
    expect(c.toMorning).toBe(true);
    playOut(c);
    expect(f.day).toBe(day + 1);
    expect(Math.abs(f.minutes - DAY_START_MIN)).toBeLessThan(2);
    expect(s.share(0)).toBe(0);
  });

  it("with nobody working the day just goes by, and pressing it again stops one that's playing out", () => {
    const { f } = farm(), c = new Controls(f, stage), day = f.day;
    c.nextDay();
    expect(c.rushing).toBe(false);
    while (f.passing) f.pass(0.1);
    expect(f.day).toBe(day + 1);
    f.tractors[0]!.give({ kind: "plow", field: "corner" });
    c.nextDay(); c.rush(); c.nextDay();
    expect(c.rushing).toBe(false);
    expect(f.day).toBe(day + 1);
  });

  it("is offered to nobody who's driving, and a machine too tall for a roof is never offered a bay", () => {
    const { f } = farm(), c = new Controls(f, stage), barn = f.buildings.find((b) => b.kind === "barn")!;
    f.tractors[0]!.takeWheel();
    c.nextDay();
    expect(c.rushing || f.passing !== null).toBe(false);
    f.money = 200000;
    const big = f.buy("harvester")!;
    expect(f.freeBay(barn, big as typeof f.tractors[0])).toBe(null);
  });
});
