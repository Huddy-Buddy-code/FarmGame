/** Tractors keep off ground that's been planted, on the job and passing by. */
import { expect, it } from "vitest";
import { dayOf } from "../src/game/crops/crop";
import { LANDINGS } from "../src/game/land/land";
import { farm, idle, plantNow, runUntil } from "./help/help";

it.each(["corner", "front", "middle", "back"])("plants the %s field without driving back over the seed", (id) => {
  const { f, a } = farm(), s = f.soil(id);
  s.begin("plow"); s.finish("plow"); f.day = dayOf(5, 1);
  // Low enough to go for fuel partway.
  a.fuel = a.spec.tankGal * 0.35;
  a.give({ kind: "plant", field: id });
  let on = 0, run = 0, longest = 0;
  runUntil(f, () => {
    if (!a.cutting && s.at(a.pose.x, a.pose.z) === 2) { const d = Math.abs(a.speed) * 0.05; on += d; longest = Math.max(longest, run += d); } else run = 0;
    return idle(a)();
  }, 20000);
  expect(s.share(2)).toBeCloseTo(1, 2);
  // Only short hops, from the end of one lap to the start of the next.
  expect(longest).toBeLessThan(20);
  expect(on).toBeLessThan(60);
}, 60_000);

it("goes round planted fields on the way somewhere else", () => {
  const { f, a } = farm(), spots = [{ x: 6, z: 0 }, ...Object.values(LANDINGS).map((v) => v[0]!), { x: 200, z: 130 }, { x: 200, z: -245 }];
  for (const s of f.soils) plantNow(f, s.field.id, dayOf(5, 1));
  f.day = dayOf(5, 2);
  for (const from of spots) for (const to of spots) if (from !== to) {
    a.pose = { x: from.x, z: from.z, h: 0 };
    expect(f.route(a, { x: to.x, z: to.z }).filter((p) => f.soils.some((s) => s.at(p.x, p.z) === 2)).length).toBe(0);
  }
});
