import { expect, it } from "vitest";
import { HEADLAND_STRIPS, PLOW_WIDTH } from "../src/game/config";
import { depthIn } from "../src/game/land/land";
import type { Track } from "../src/game/land/marks";
import { farm, idle, runUntil } from "./help/help";

it("plows each lap round a rounded field in one trip, without lifting at the corners", () => {
  const { f, a } = farm(), soil = f.soil("corner"), s = soil.pack();
  // Little but the laps left to do.
  const { poly } = soil.field, x0 = Math.min(...poly.map((p) => p.x)), z0 = Math.min(...poly.map((p) => p.z)), cols = Math.ceil((Math.max(...poly.map((p) => p.x)) - x0) / 0.4);
  s.state.forEach((_, n) => { if (depthIn(soil.field, { x: x0 + ((n % cols) + 0.5) * 0.4, z: z0 + (Math.floor(n / cols) + 0.5) * 0.4 }) > HEADLAND_STRIPS * PLOW_WIDTH) s.state[n] = 1; });
  soil.unpack({ ...s, op: "plow" });
  expect(soil.share(1)).toBeCloseTo(1 - soil.edge, 1);
  const laps = soil.strips.filter((q) => q.lap);
  expect(laps.map((q) => q.lap!.closed)).toEqual([true, true, true, true]);
  let down = 0, was = false, skips = 0, cut: boolean[] = [];
  const blades = (a as unknown as { bottoms: Track[] }).bottoms;
  a.give({ kind: "plow", field: "corner" });
  runUntil(f, () => { const on = a.cutting === "plow"; if (on && !was && a.pass?.lap) down++; was = on;
    // No blade may let go while the plow stays down, or the furrow has gaps in it.
    const now = blades.map((b) => b.last !== null), steady = a.pass?.lap && a.tool!.lift < 0.3 && a.speed > 0.5;
    if (steady) skips += now.filter((v, i) => cut[i] && !v).length;
    cut = steady ? now : [];
    return idle(a)();
  }, 9000);
  expect(soil.share(1)).toBe(1);
  expect(down).toBe(4);
  expect(skips).toBe(0);
});
