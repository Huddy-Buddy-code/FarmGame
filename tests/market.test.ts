/** The working side of the herd: hay, calves, growing, buying and selling. */
import { expect, it } from "vitest";
import { Farm } from "../src/game/farm";
import { inRect } from "../src/game/cattle/herd";
import { forecast } from "../src/game/machines/forecast";
import { CATTLE } from "../src/game/cattle/stock";
import type { Order } from "../src/game/machines/tractor";
import { farm, runUntil } from "./help/help";

const trade = (sell: boolean, cow: number, yearling: number, calf: number): Order => ({ kind: "cattle", sell, want: { cow, yearling, calf } });
const days = (f: Farm, n: number): void => { f.skip(n); while (f.passing) f.pass(0.05); };

it("buys cattle, brings them home, and lets them out in the pasture", () => {
  const { f, a } = farm(); f.money = 50_000;
  const said: string[] = []; f.on((e) => { if (e.type === "notice") said.push(e.text); });
  const plan = forecast(a, [trade(false, 2, 0, 1)]), t0 = f.minutes;
  a.give(trade(false, 2, 0, 1));
  runUntil(f, () => !a.order, 9000);
  const h = f.herd!;
  expect(said.join("|")).toContain("2 cows and 1 calf are out in the pasture");
  expect(h.count()).toEqual({ cow: 10, yearling: 0, calf: 4 });
  for (const c of h.cows) expect(inRect(h.land, c.pose.x, c.pose.z)).toBe(true);
  expect(h.visitors.length).toBe(0); expect(a.tool!.stock.length).toBe(0); expect(h.gate.open).toBe(false);
  expect(50_000 - f.money).toBeGreaterThan(plan.cost * 0.98);
  const took = (f.minutes - t0) * 60; expect(Math.abs(plan.seconds / took - 1)).toBeLessThan(0.2);
}, 60_000);

it("sells by the trailer load, with a pickup too", () => {
  const { f } = farm(); f.money = 60_000; f.buy("pickup"); const p = f.tractors.find((t) => t.truck)!, was = f.money, h = f.herd!;
  p.give(trade(true, 5, 0, 3));
  runUntil(f, () => !p.order, 9000);
  expect(h.count()).toEqual({ cow: 3, yearling: 0, calf: 0 });
  expect(f.money - was).toBeGreaterThan(8000);
}, 60_000);

it("keeps cattle that were stopped on the way, through a save", () => {
  const { f, a } = farm();
  a.give(trade(true, 3, 0, 0));
  runUntil(f, () => (a.tool?.stock.length ?? 0) === 2, 9000);
  a.stop();
  expect(f.herd!.cows.length + a.tool!.stock.length).toBe(11);
  const g = new Farm(); g.unpack(structuredClone(f.pack()));
  const b = g.tractors[0]!;
  expect(g.herd!.cows.length).toBe(f.herd!.cows.length); expect(b.tool!.stock.length).toBe(2);
  expect(g.herd!.cows.filter((c) => c.mother).length).toBe(f.herd!.cows.filter((c) => c.mother).length);
  // Told to go home, it lets them out in the pasture first.
  b.give({ kind: "home" }); runUntil(g, () => !b.order, 9000);
  expect(g.herd!.cows.length).toBe(11); expect(b.tool).toBeNull();
}, 60_000);

it("carries on with a half-done trade after a save", () => {
  const { f, a } = farm();
  a.give(trade(true, 2, 0, 0)); runUntil(f, () => a.tool?.stock.length === 1, 9000);
  const g = new Farm(); g.unpack(structuredClone(f.pack()));
  const b = g.tractors[0]!; runUntil(g, () => !b.order, 9000);
  expect(g.herd!.count().cow).toBe(6);
}, 60_000);

it("calves every spring, grows them up, and eats hay through the winter", () => {
  const f = new Farm(), h = f.herd!; f.money = 50_000;
  days(f, 260);
  expect(f.money).toBeLessThan(50_000);
  expect(h.count().yearling).toBeGreaterThan(1);
  days(f, 150); // to late May
  expect(h.cows.filter((c) => c.mother).length).toBeGreaterThan(5);
  expect(h.cows.length).toBeLessThanOrEqual(CATTLE.most);
  for (const c of h.cows) expect(c.weight).toBeLessThanOrEqual(1360);
});

it("goes hungry without hay, but nobody dies", () => {
  const f = new Farm(), h = f.herd!; h.auto = false; h.hay = 0; f.jump(330);
  const was = h.cows[1]!.weight; days(f, 100);
  expect(h.cows[1]!.weight).toBeLessThan(was - 100);
  expect(h.cows[1]!.weight).toBeGreaterThan(h.cows[1]!.full * 0.77);
  expect(h.cows.length).toBeGreaterThanOrEqual(11);
});
