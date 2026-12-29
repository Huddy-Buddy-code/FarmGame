/** Hoofprints are single marks, and only so many are kept. */
import { expect, it } from "vitest";
import { Marks, STRIDE } from "../src/game/land/marks";

it("stamps a print where it's asked, the right way round, and lets the oldest go", () => {
  const m = new Marks(100);
  m.stamp(10, 20, Math.PI / 2, 0.12, 0.08, -3);
  const [ax, az, , , bx, bz] = m.data;
  expect((ax! + m.data[2]! + bx! + m.data[6]!) / 4).toBeCloseTo(10); expect(bz! - az!).toBeCloseTo(0.24);
  expect(m.near(9, 19, 11, 21)).toEqual([0]); expect(m.near(40, 40, 50, 50)).toEqual([]);
  expect(m.fresh.length).toBe(STRIDE);
  for (let i = 0; i < 250; i++) m.stamp(i, 0, 0, 0.12, 0.08, -3);
  expect(m.count).toBeLessThanOrEqual(100);
  expect(m.near(248, -1, 250, 1).length).toBeGreaterThan(0); expect(m.near(9, 19, 11, 21)).toEqual([]);
});
