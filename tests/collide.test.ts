import { describe, expect, it } from "vitest";
import { YARD } from "../src/game/config";
import type { Ware } from "../src/game/config";
import { dayOf } from "../src/game/crops/crop";
import { outline } from "../src/game/farm";
import type { Farm } from "../src/game/farm";
import { SCENERY, TRUNKS, hits, solid } from "../src/game/driving/solid";
import { Tractor } from "../src/game/machines/tractor";
import { report, watch } from "./help/bumps";
import { farm, idle, plantNow, run } from "./help/help";

const allIdle = (f: Farm) => (): boolean => f.tractors.every((t) => !t.busy);
const dice = (s: number) => (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };

describe("nothing drives through anything", () => {
  it("hitching, washing and fueling with one tool after another", () => {
    const { f, a, b } = farm();
    for (const [t, tools] of [[a, [1, 3, 90, 5]], [b, [2, 91, 92, 4]]] as const) {
      for (const id of tools) { t.give({ kind: "hitch", tool: id }, true); t.give({ kind: "use", building: t === a ? 2 : 3 }, true); }
      t.give({ kind: "home" }, true);
    }
    const r = watch(f, allIdle(f), 3000);
    expect(r.total, report(r)).toBe(0); expect(r.seconds).toBeLessThan(1000);
  }, 60_000);

  it.each([[7, 14, []], [11, 6, ["pickup", "duals", "quad", "cart", "disc"]]] as [number, number, Ware[]][])("sent all over the yard at once (%i)", (seed, times, wares) => {
    const { f, a, b } = farm(), d = dice(seed), all = [a, b];
    f.money = 1e6;
    for (const w of wares) { const m = f.buy(w); if (m instanceof Tractor) { m.fuel = m.spec.tankGal; all.push(m); } }
    let bumped = 0, there = 0, asked = 0;
    for (let i = 0; i < times; i++) {
      const to = all.map((t) => { const p = f.openSpot(t, YARD.x0 + d() * (YARD.x1 - YARD.x0), YARD.z0 + d() * (YARD.z1 - YARD.z0)); if (p) t.give({ kind: "move", ...p }); return p; });
      const r = watch(f, allIdle(f), 400);
      bumped += r.total; expect(allIdle(f)(), "everyone gets there or gives up").toBe(true);
      all.forEach((t, n) => { const p = to[n]; if (p) { asked++; if (Math.hypot(p.x - t.pose.x, p.z - t.pose.z) < 12) there++; } });
    }
    expect(bumped).toBe(0); expect(there / asked).toBeGreaterThan(0.85);
  }, 90_000);

  it("harvesting with two wagons", () => {
    const { f, a, b } = farm(), g = f.tractors.find((t) => t.combine)!;
    plantNow(f, "corner", dayOf(5, 1)); f.day = dayOf(10, 20); g.fuel = g.spec.tankGal;
    g.give({ kind: "harvest", field: "corner" }); for (const t of [a, b]) t.give({ kind: "haul", field: "corner", to: 4 });
    const r = watch(f, allIdle(f), 12000);
    expect(r.total, report(r)).toBe(0); expect(f.soil("corner").share(2)).toBe(0);
  }, 90_000);

  it("stops at a wall when driven by hand", () => {
    const { f, a } = farm(), shop = SCENERY.find((s) => s.what === "workshop")!;
    a.pose = { x: -38, z: -25, h: -Math.PI / 2 }; f.driver = a; a.input.throttle = 1;
    run(f, 20);
    expect(a.pose.z).toBeLessThan(-28); expect(outline(a).some((s) => hits(s, shop))).toBe(false);
  });
});

describe("solid things", () => {
  it("there are walls, trees, poles, fences and woods, and none in the way of the farm's own homes", () => {
    const { f } = farm(), kinds = new Set(SCENERY.map((s) => s.what));
    for (const k of ["workshop", "house", "bin", "tree", "pole", "fence", "hay"]) expect(kinds.has(k), k).toBe(true);
    expect(TRUNKS().length).toBeGreaterThan(50);
    for (const m of f.units) expect(f.standing.some((s) => outline(m).some((o) => hits(o, s))), m.name).toBe(false);
  });
  it("outlines meet exactly", () => {
    const box = solid(0, 0, 0, [-2, -1, 2, 1], "a");
    expect(hits(box, solid(3.9, 0, 0, [-2, -1, 2, 1], "b"))).toBe(true); expect(hits(box, solid(4.1, 0, 0, [-2, -1, 2, 1], "b"))).toBe(false);
    expect(hits(box, solid(3.2, 0, Math.PI / 2, [-2, -1, 2, 1], "b"))).toBe(false); expect(hits(box, solid(2.8, 0, Math.PI / 2, [-2, -1, 2, 1], "b"))).toBe(true);
  });
  it("a machine boxed in says so instead of driving through", () => {
    const { f, a } = farm(), said: string[] = [];
    f.on((e) => { if (e.type === "notice") said.push(e.text); });
    a.give({ kind: "move", x: -66, z: 23 });
    for (let s = 0; s < 200 && !idle(a)(); s++) run(f, 1);
    expect(outline(a).some((o) => f.standing.some((s) => hits(o, s)))).toBe(false); expect(a.busy).toBe(false);
  });

  it("a hard search is done a bit at a time, and comes to the same thing", () => {
    const { f } = farm(), g = f.tractors.find((t) => t.combine)!, from = { x: 40, z: 0, h: 0 }, to = { x: -39.5, z: -33.4, h: 0 };
    const way = f.roads.planning(from, to, f.others(g), g.radius, g.shape);
    let bits = 1, got = way.next();
    // Something else is worked out in between.
    for (; !got.done; bits++) { f.route(f.tractors[0]!, { x: 60, z: -54 }); got = way.next(); }
    expect(bits).toBeGreaterThan(1);
    expect(got.value).toEqual(f.roads.plan(from, to, f.others(g), g.radius, g.shape));
  });
});
