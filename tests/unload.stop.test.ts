/** What happens when an unload on the go is interrupted. */
import { expect, it } from "vitest";
import { dayOf } from "../src/game/crops/crop";
import { Farm } from "../src/game/farm";
import { farm, plantNow, runUntil } from "./help/help";

it("if the wagon leaves halfway, the combine finishes the job without losing any", () => {
  const { f, a } = farm(), g = f.tractors[2]!, s = f.soil("front"), all = (): number => f.stored + f.sold + g.tool!.grain + f.tools.reduce((n, p) => n + p.grain, 0);
  plantNow(f, "front", dayOf(5, 1)); f.day = dayOf(10, 20);
  g.give({ kind: "harvest", field: "front" }); a.give({ kind: "haul", field: "front", to: 4 });
  runUntil(f, () => a.ready && g.pouring && a.tool!.grain > 60, 8000);
  expect(g.speed).toBeGreaterThan(1);
  // Saved right now and opened again, both carry on.
  const h = new Farm(); h.unpack(f.pack());
  runUntil(h, () => h.tractors[0]!.ready && h.tractors[2]!.pouring, 4000);
  expect(h.tractors[2]!.pouring).toBe(true);
  const had = all();
  a.give({ kind: "home" });
  expect(g.pouring).toBe(false);
  expect(all()).toBe(had);
  runUntil(f, () => !g.busy && !a.busy, 40000);
  expect(s.share(2)).toBe(0);
  expect(f.atHome(a)).toBe(true);
  expect(all()).toBeGreaterThan(3000);
}, 60_000);
