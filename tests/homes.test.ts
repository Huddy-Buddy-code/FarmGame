/** Everything has a place to live, and goes back to it when asked. */
import { describe, expect, it } from "vitest";
import { KINDS, bayPose, depthInBox } from "../src/game/buildings";
import { Farm, footprint } from "../src/game/farm";
import { outOf } from "../src/game/buildings";
import { forecast } from "../src/game/machines/forecast";
import type { Tool, Unit } from "../src/game/machines/tractor";
import { OPEN, farm, gap, idle, plantNow, run, runUntil } from "./help/help";

const barn = (f: Farm) => f.buildings.find((b) => b.kind === "barn")!;
/** Meters it sticks out from under the roof, or less than nothing. */
const out = (f: Farm, m: Unit): number => { const b = f.shedAt(m.pose)!, [f0, s0, f1, s1] = footprint(m); return Math.max(...[[f0, s0], [f0, s1], [f1, s0], [f1, s1]].map(([x, y]) => { const p = outOf(m.pose, x!, y!); return -depthInBox(b, KINDS[b.kind].solid[0]!, p.x, p.z); })); };
const square = (m: Unit): number => Math.abs(Math.sin((m.pose.h - m.home.h) / 2));

describe("homes", () => {
  it("every tool goes to a home you pick, out in the open, and stays there", () => {
    for (const id of [1, 3, 4]) {
      const { f, a } = farm(), p = f.tools.find((q) => q.id === id)!, at = { x: -30, z: 14, h: 0.6 };
      expect(f.whyNotHome(p, at)).toBeNull();
      expect(f.setHome(p, at)).toBe(true);
      a.give({ kind: "hitch", tool: id }); a.give({ kind: "stow" }, true);
      runUntil(f, idle(a), 900);
      expect(a.tool).toBeNull();
      expect(f.atHome(p)).toBe(true);
      expect(gap(p.pose, at)).toBeLessThan(0.6);
      expect(square(p)).toBeLessThan(0.05);
      // Left somewhere else, it still remembers.
      a.give({ kind: "hitch", tool: id }); a.give({ kind: "move", x: 60, z: -150 }, true); a.give({ kind: "drop" }, true);
      runUntil(f, idle(a), 900);
      expect(f.atHome(p)).toBe(false);
      expect(p.home).toEqual(at);
    }
  });

  it.each([1, 3, 4, 5])("tool %s lives in the barn: backed in, all of it under the roof, and out again", (id) => {
    const { f, a } = farm(), b = barn(f), p = f.tools.find((q) => q.id === id)!, wagon = p.kind === "wagon";
    expect(f.setHome(p, bayPose(b, 1, wagon))).toBe(true);
    a.give({ kind: "hitch", tool: id }); a.give({ kind: "stow" }, true);
    const guess = forecast(a).seconds, took = runUntil(f, idle(a), 900);
    expect(f.shedAt(p.pose)).toBe(b);
    expect(gap(p.pose, p.home)).toBeLessThan(0.3);
    expect(square(p)).toBeLessThan(0.03);
    expect(out(f, p)).toBeLessThan(0);
    expect(f.shedAt(a.pose)).toBeNull();
    expect(guess / took).toBeGreaterThan(0.6);
    expect(guess / took).toBeLessThan(1.5);
    a.give({ kind: "hitch", tool: id }); a.give({ kind: "move", x: -30, z: 0 }, true);
    runUntil(f, idle(a), 900);
    expect(gap(a.pose, { x: -30, z: 0 })).toBeLessThan(1);
    expect(p.by).toBe(a);
    expect(f.shedAt(wagon ? p.pose : a.pose)).toBeNull();
  });

  it("told to go home, a tractor empties the wagon, puts it away, then parks itself; so does the combine", () => {
    const { f, a, b } = farm(), g = f.tractors[2]!, roof = barn(f), w = f.tools.find((q) => q.id === 4)! as Tool;
    f.setHome(a, bayPose(roof, 0)); f.setHome(g, bayPose(roof, 2));
    a.give({ kind: "hitch", tool: 4 }); runUntil(f, idle(a), 300);
    w.grain = 200; g.tool!.grain = 100;
    for (const t of [a, b, g]) t.give({ kind: "home" });
    runUntil(f, () => f.tractors.every((t) => !t.busy), 1500);
    expect(f.stored).toBeCloseTo(300, 1);
    expect(f.atHome(w)).toBe(true);
    for (const t of [a, b, g]) { expect(gap(t.pose, t.home)).toBeLessThan(1); expect(square(t)).toBeLessThan(0.05); }
    for (const t of [a, g]) { expect(f.shedAt(t.pose)).toBe(roof); expect(out(f, t)).toBeLessThan(0.01); }
  });

  it("a bay has one owner, and others park elsewhere", () => {
    const { f, a, b } = farm(), shed = f.build("shed", OPEN)!;
    expect(f.setHome(a, bayPose(shed, 0))).toBe(true);
    expect(f.whyNotHome(b, bayPose(shed, 0))).toBe("That's Bluebell's bay");
    b.give({ kind: "park", building: shed.id });
    runUntil(f, idle(b), 400);
    expect(gap(b.pose, bayPose(shed, 1))).toBeLessThan(0.2);
    // Someone's in the way when it comes back, so it parks close by.
    b.pose = bayPose(shed, 0);
    a.give({ kind: "home" });
    runUntil(f, idle(a), 400);
    expect(f.shedAt(a.pose)).toBeNull();
    expect(gap(a.pose, a.home)).toBeLessThan(50);
    expect(a.home).toEqual(bayPose(shed, 0));
  });

  it("homes can't go in silly places, and buildings can't go on homes", () => {
    const { f, a } = farm(), at = (x: number, z: number, h = 0) => f.whyNotHome(a, { x, z, h });
    expect(at(200, -120)).toContain("crop");
    expect(at(-40, -57)).toContain("road");
    expect(at(-27, -14.4)).toContain("fuel tank");
    expect(at(-57, -12)).toContain("Old plow");
    expect(at(-66, 22)).toBeTruthy();
    f.setHome(a, { x: -25, z: 24, h: 0 });
    a.pose = { x: 60, z: -150, h: 0 };
    expect(f.whyNotBuild({ kind: "shed", ...OPEN })).toBe("That's Bluebell's spot");
  });

  it("homes move with their shed, and survive a save, even one from before there were any", () => {
    const { f, a } = farm(), shed = f.build("shed", OPEN)!;
    f.setHome(a, bayPose(shed, 1)); f.setHome(f.tools[4]!, bayPose(shed, 0, true));
    expect(f.move(shed, { ...OPEN, x: OPEN.x + 1, h: OPEN.h + 0.2 })).toBe(true);
    expect(gap(a.home, bayPose(shed, 1))).toBeLessThan(0.01);
    expect(gap(f.tools[4]!.home, bayPose(shed, 0, true))).toBeLessThan(0.01);
    const g = new Farm(); g.unpack(f.pack());
    expect(g.tractors[0]!.home).toEqual(a.home);
    expect(g.pack()).toEqual(f.pack());
    // An old save has no homes for tractors, and no barn on its list.
    const old = f.pack();
    for (const t of old.tractors) delete (t as { home?: unknown }).home;
    old.buildings = old.buildings.filter((b) => b.kind !== "barn");
    const h = new Farm(); h.unpack(old);
    expect(barn(h)).toBeTruthy();
    expect(h.tractors[0]!.home).toEqual(new Farm().tractors[0]!.home);
  });

  it("swapping tools for a job takes the old one home first", () => {
    const { f, a } = farm(), p = f.tools[0]!;
    f.setHome(p, bayPose(barn(f), 1));
    plantNow(f, "corner", 120);
    a.give({ kind: "hitch", tool: 1 }); a.give({ kind: "hitch", tool: 3 }, true);
    runUntil(f, idle(a), 900);
    expect(a.tool!.kind).toBe("planter");
    expect(f.atHome(p)).toBe(true);
    run(f, 1);
  });
});
