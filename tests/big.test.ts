import { describe, expect, it } from "vitest";
import { WARES } from "../src/game/config";
import type { Ware } from "../src/game/config";
import { Farm } from "../src/game/farm";
import { forecast } from "../src/game/machines/forecast";
import type { Tool, Tractor } from "../src/game/machines/tractor";
import { farm, gap, idle, run, runUntil } from "./help/help";

const rig = (w: Ware = "duals"): { f: Farm; a: Tractor; big: Tractor; plow: Tool } => { const { f, a } = farm(); f.money = 1e6; const plow = f.buy("bigplow") as Tool, big = f.buy(w) as Tractor; return { f, a, big, plow }; };

describe("the big tractors and plow", () => {
  it("buys them for the price, puts them on clear ground, and stops at two", () => {
    const { f, big, plow } = rig();
    expect(f.money).toBe(1e6 - WARES.bigplow.price - WARES.duals.price);
    expect(gap(big.pose, plow.pose)).toBeGreaterThan(5);
    for (const m of [big, plow]) expect(f.whyNotHome(m, m.home)).toBeNull();
    expect(f.buy("duals")).not.toBeNull();
    expect(f.buy("duals")).toBeNull();
    f.money = 10;
    expect(f.buy("quad")).toBeNull();
    expect(f.money).toBe(10);
  });

  it.each(["duals", "quad"] as const)("%s: turns a whole field, leaving nothing bare, in under half the time", (w) => {
    const { f, big, plow } = rig(w), s = f.soil("corner"), finish = s.finish.bind(s);
    let bare = 1;
    s.finish = (op) => { bare = s.share(0); finish(op); };
    big.give({ kind: "plow", field: "corner" });
    const guess = forecast(big).seconds, secs = runUntil(f, idle(big), 12000);
    expect(big.tool).toBe(plow);
    expect(bare).toBeLessThan(0.001);
    expect(s.share(1)).toBe(1);
    expect(guess / secs).toBeGreaterThan(0.9); expect(guess / secs).toBeLessThan(1.1);
    // The little one takes about an hour and three quarters.
    const { f: g, a } = farm();
    a.give({ kind: "plow", field: "corner" });
    expect(secs).toBeLessThan(forecast(a).seconds / 2);
    expect(g.soil("corner").share(1)).toBe(0);
  });

  it("won't go behind a little tractor, or under a roof", () => {
    const { f, a, plow } = rig(), barn = f.buildings.find((b) => b.kind === "barn")!;
    expect(a.can({ kind: "hitch", tool: plow.id })).toBe(false);
    a.give({ kind: "plow", field: "corner" });
    runUntil(f, () => a.tool !== null, 600);
    expect(a.tool!.big).toBe(false);
    expect(f.whyNotHome(plow, barn)).toContain("roof");
  });

  it("shares a field with a little tractor, and between them they finish it", () => {
    const { f, a, big } = rig(), s = f.soil("corner");
    big.give({ kind: "plow", field: "corner" }); a.give({ kind: "plow", field: "corner" });
    runUntil(f, () => !a.busy && !big.busy, 12000);
    expect(s.share(1)).toBe(1);
    expect(big.acres).toBeGreaterThan(a.acres);
  });

  it("goes home again, leaving the plow where it lives", () => {
    const { f, big, plow } = rig("quad");
    big.give({ kind: "hitch", tool: plow.id });
    big.give({ kind: "move", x: -20, z: 80 }, true);
    big.give({ kind: "home" }, true);
    runUntil(f, idle(big), 3000);
    expect(plow.by).toBeNull();
    expect(gap(plow.pose, plow.home)).toBeLessThan(1);
    expect(gap(big.pose, big.home)).toBeLessThan(1.5);
  });

  it("is still there after a reload, and carries on mid-row", () => {
    const { f, big } = rig();
    big.give({ kind: "plow", field: "corner" });
    runUntil(f, () => big.cutting !== null && f.soil("corner").share(1) > 0.1, 4000);
    const g = new Farm(); g.unpack(structuredClone(f.pack()));
    const t = g.tractors.find((q) => q.make === "duals")!;
    expect(t.name).toBe(big.name);
    expect(t.tool?.big).toBe(true);
    expect(g.tools.length).toBe(f.tools.length);
    runUntil(g, idle(t), 12000);
    expect(g.soil("corner").share(1)).toBe(1);
  });

  it("opens a farm saved before there were any", () => {
    const { f } = farm(), old = structuredClone(f.pack());
    const drop = (o: object, ...keys: string[]): void => { for (const k of keys) delete (o as Record<string, unknown>)[k]; };
    for (const t of old.tractors) drop(t, "make");
    for (const p of old.tools) drop(p, "bottoms", "name");
    const g = new Farm(); g.unpack(old); run(g, 5);
    expect(g.tractors.length).toBe(3); expect(g.tools.length).toBe(8);
    expect(g.tools.map((p) => p.name)).toEqual(f.tools.map((p) => p.name));
  });

  it.each(["duals", "quad"] as const)("%s: fuels, washes and gets fixed with the plow on", (w) => {
    const { f, big, plow } = rig(w), at = (k: string): number => f.buildings.find((b) => b.kind === k)!.id;
    big.give({ kind: "hitch", tool: plow.id });
    runUntil(f, idle(big), 1500);
    big.fuel = 20; big.parts.oil = 0.2; big.dirt.add(0.5);
    big.give({ kind: "use", building: at("fuel") });
    big.give({ kind: "use", building: at("wash") }, true);
    big.give({ kind: "fix", parts: ["oil"] }, true);
    runUntil(f, idle(big), 4000);
    expect(big.fuel).toBeGreaterThan(big.spec.tankGal * 0.97);
    expect(big.parts.oil).toBeGreaterThan(0.95);
    expect(big.dirt.level).toBeLessThan(0.1);
    expect(big.tool).toBe(plow);
  });

  it("can pull the planter too", () => {
    const { f, big } = rig("quad"), s = f.soil("corner");
    s.begin("plow"); s.finish("plow"); f.jump(118, 420);
    big.give({ kind: "plant", field: "corner" });
    runUntil(f, idle(big), 15000);
    expect(s.planted).not.toBeNull();
  });
});
