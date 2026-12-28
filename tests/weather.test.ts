import { describe, expect, it } from "vitest";
import { dayOf } from "../src/game/crops/crop";
import { Farm } from "../src/game/farm";
import type { SavedFarm } from "../src/game/farm";
import { Weather } from "../src/game/crops/weather";
import { run, runReal } from "./help/help";

describe("the weather itself", () => {
  it("is the same however you get there, and the forecast is what comes", () => {
    const a = new Farm(), b = new Farm();
    a.skip(3); runReal(a, 4); a.jump(a.day, 600);
    for (let i = 0; i < 74.5 * 60; i++) b.update(60);
    expect(b.day).toBe(a.day);
    expect(b.minutes).toBeCloseTo(600, 0);
    expect(b.sky.wet).toBeCloseTo(a.sky.wet, 3);
    const w = new Weather(), told = w.daily(1, 130);
    let rain = 0;
    for (let h = 129 * 24; h < 130 * 24; h++) rain += w.at(1, h).rain;
    expect(told.rain).toBeCloseTo(rain, 5);
    // The forecast runs on over New Year.
    expect(w.daily(1, 367).low).toBeCloseTo(w.daily(2, 2).low, 5);
  });

  it("leaves most of the season fit to work, starts dry, and brings snow only when it's cold", () => {
    const w = new Weather();
    for (let d = dayOf(4, 18); d < dayOf(4, 22); d++) expect(w.tooWet("plant", 1, d * 24)).toBeNull();
    let wet = 0, all = 0;
    for (let y = 1; y <= 8; y++) {
      for (let h = dayOf(4, 20) * 24; h < dayOf(11, 1) * 24; h += 3) { all++; if (w.tooWet("plant", y, h)) wet++; }
      for (let h = dayOf(5, 20) * 24; h < dayOf(9, 15) * 24; h += 12) expect(w.at(y, h).snow).toBe(0);
      expect(Math.max(...Array.from({ length: 60 }, (_, d) => w.at(y, d * 24).snow))).toBeGreaterThan(1);
      const luck = w.luck(y, 300);
      expect(luck).toBeGreaterThan(0.83); expect(luck).toBeLessThanOrEqual(1.1);
      expect(w.flattened(y, dayOf(9, 1), 365)).toBeLessThanOrEqual(0.15);
    }
    expect(wet / all).toBeGreaterThan(0.06);
    expect(wet / all).toBeLessThan(0.25);
  });

  it("is kept with the farm, and farms from before there was any still open", () => {
    const f = new Farm();
    f.callUp("storm"); run(f, 3600);
    expect(f.sky.rain).toBeGreaterThan(0.1);
    const g = new Farm(); g.unpack(f.pack());
    expect(g.sky.rain).toBeCloseTo(f.sky.rain, 2); expect(g.sky.wet).toBeCloseTo(f.sky.wet, 2);
    const { weather: _, ...old } = f.pack(), h = new Farm(); h.unpack(old as SavedFarm);
    expect(h.sky.rain).toBeLessThan(0.01);
    f.setWeather(false);
    expect(f.sky.rain).toBe(0);
    expect(f.tooWet("plow")).toBeNull();
  });
});
