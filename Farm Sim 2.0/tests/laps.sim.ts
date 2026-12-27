import { expect, it } from "vitest";
import { HEADLAND_STRIPS, PLOW_WIDTH } from "../src/game/config";
import { depthIn } from "../src/game/land";
import { farm, idle, runUntil } from "./help";

it("plows each lap round a rounded field in one trip, without lifting at the corners", () => {
  const { f, a } = farm(), soil = f.soil("corner"), s = soil.pack();
  // Little but the laps left to do.
  const { corners } = soil.field, x0 = Math.min(...corners.map((p) => p.x)), z0 = Math.min(...corners.map((p) => p.z)), cols = Math.ceil((Math.max(...corners.map((p) => p.x)) - x0) / 0.4);
  s.state.forEach((_, n) => { if (depthIn(soil.field, { x: x0 + ((n % cols) + 0.5) * 0.4, z: z0 + (Math.floor(n / cols) + 0.5) * 0.4 }) > HEADLAND_STRIPS * PLOW_WIDTH) s.state[n] = 1; });
  soil.unpack({ ...s, op: "plow" });
  const laps = soil.strips.filter((q) => q.lap);
  expect(laps.map((q) => q.lap!.closed)).toEqual([true, true, true]);
  let down = 0, was = false;
  a.give({ kind: "plow", field: "corner" });
  runUntil(f, () => { const on = a.cutting === "plow"; if (on && !was && a.pass?.lap) down++; was = on; return idle(a)(); }, 9000);
  expect(soil.share(1)).toBe(1);
  expect(down).toBe(3);
});
