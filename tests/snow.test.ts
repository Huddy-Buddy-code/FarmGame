import { describe, expect, it } from "vitest";
import { Farm } from "../src/game/farm";
import { STRIDE } from "../src/game/land/marks";
import { WINTER } from "../src/game/crops/weather";

/** Seeds of every tire track after driving about on a winter's day with `inches` lying. */
function tracks(inches: number): { seeds: number[]; fell: number } {
  const f = new Farm();
  f.jump(20, 600);
  Object.assign(f.sky, { snow: inches });
  const at = f.weather.at.bind(f.weather);
  f.weather.at = (y, h) => ({ ...at(y, h), snow: inches });
  f.jump(20, 600);
  f.tractors[0]!.give({ kind: "move", x: -20, z: 0 });
  for (let i = 0; i < 400 && f.tractors[0]!.busy; i++) f.update(0.25);
  return { seeds: Array.from({ length: f.marks.count }, (_, i) => f.marks.data[i * STRIDE + 13]!), fell: f.sky.fell };
}

describe("tracks in snow", () => {
  it("remember how much had fallen, so later snow can cover them", () => {
    const { seeds, fell } = tracks(3);
    expect(seeds.length).toBeGreaterThan(10);
    for (const s of seeds) expect(Math.abs(-1 - s - fell)).toBeLessThan(0.3);
  });
  it("are only made when there's snow to press", () => {
    for (const s of tracks(0).seeds) expect(s).toBeGreaterThanOrEqual(0);
  });
  it("counts what falls through the winter, and never backward", () => {
    const w = new Farm().weather;
    let was = 0;
    for (let y = 1; y <= 3; y++) for (let h = 0; h < 24 * 365; h += 5.5) { const now = w.at(y, h).fell; expect(now).toBeGreaterThanOrEqual(was - 0.001); was = now; }
    // A new winter starts a new count, and New Year in the middle of one doesn't.
    expect(Math.floor(w.at(1, 24 * 333).fell / WINTER)).toBe(0);
    for (const [y, d] of [[1, 336], [1, 364], [2, 1], [2, 60]] as const) expect(Math.floor(w.at(y, d * 24).fell / WINTER)).toBe(1);
    expect(w.at(2, 0).fell - w.at(1, 24 * 365 - 1).fell).toBeLessThan(1);
  });
});
