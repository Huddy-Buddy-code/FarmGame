/** The 16-row planter, and the 8-row harvester with its folding head. */
import { describe, expect, it } from "vitest";
import { overlap } from "../src/game/buildings";
import type { Box } from "../src/game/buildings";
import { FOLD_SECONDS } from "../src/game/config";
import { dayOf } from "../src/game/crops/crop";
import { Farm } from "../src/game/farm";
import { fieldAt } from "../src/game/land/land";
import { forecast } from "../src/game/machines/forecast";
import type { Tractor } from "../src/game/machines/tractor";
import { farm, plantNow, run, runUntil } from "./help/help";

const corn = (f: Farm): number => f.stored + f.sold + f.tractors.reduce((n, t) => n + (t.combine ? t.tool!.grain : 0), 0) + f.tools.reduce((n, p) => n + p.grain, 0);
/** A farm with corn ready to cut on one field, and the harvester. */
const ripe = (id: string): { f: Farm; a: Tractor; b: Tractor; g: Tractor } => {
  const { f, a, b } = farm(); f.money = 1e6; const g = f.buy("harvester") as Tractor; g.fuel = g.spec.tankGal;
  plantNow(f, id, dayOf(5, 1)); f.day = dayOf(10, 20); return { f, a, b, g };
};

describe("the 16-row planter", () => {
  it("sows a whole field four times as fast, in about the time it says", () => {
    const { f, a } = farm(); f.money = 1e6;
    f.buy("bigplanter"); const t = f.buy("quad") as Tractor, s = f.soil("corner");
    expect(a.pulls(f.tools.find((p) => p.big)!)).toBe(false);
    s.begin("plow"); s.finish("plow"); f.day = dayOf(5, 1);
    let bare = 1; const finish = s.finish.bind(s); s.finish = (op) => { bare = s.share(1); finish(op); };
    t.give({ kind: "plant", field: "corner" });
    const guess = forecast(t).seconds, took = runUntil(f, () => !t.busy, 9000);
    expect(s.share(2)).toBe(1);
    expect(bare).toBeLessThan(0.002);
    expect(took).toBeLessThan(40 * 60);
    expect(Math.abs(guess / took - 1)).toBeLessThan(0.12);
  }, 60_000);

  it("a small tractor asked to plant takes the small one", () => {
    const { f, a } = farm(); f.money = 1e6; f.buy("bigplanter");
    const s = f.soil("corner"); s.begin("plow"); s.finish("plow"); f.day = dayOf(5, 1);
    a.give({ kind: "plant", field: "corner" });
    runUntil(f, () => a.tool !== null, 900);
    expect(a.tool!.kind).toBe("planter"); expect(a.tool!.big).toBe(false);
  });

  it("stands still to fold, and stays folded on the road", () => {
    const { f } = farm(); f.money = 1e6; f.buy("bigplanter"); const t = f.buy("duals") as Tractor, s = f.soil("front");
    s.begin("plow"); s.finish("plow"); f.day = dayOf(5, 1);
    t.give({ kind: "plant", field: "front" });
    let folding = 0;
    const watch = (): void => {
      const p = t.tool; if (!p?.big) return;
      if (p.open > 0 && p.open < 1) { folding += 0.05; expect(Math.abs(t.speed)).toBeLessThan(0.5); }
      if (t.cutting) expect(p.open).toBe(1);
      if (!t.field) expect(p.open).toBe(0);
    };
    runUntil(f, () => { watch(); return t.cutting === "plant"; }, 2000);
    expect(t.tool!.open).toBe(1);
    expect(folding).toBeGreaterThan(FOLD_SECONDS - 1);
    run(f, 60, watch);
    t.give({ kind: "home" });
    runUntil(f, () => { if (!fieldAt(t.pose.x, t.pose.z) && t.tool?.big && Math.abs(t.speed) > 4) expect(t.tool.open).toBe(0); return !t.busy; }, 3000);
    expect(f.atHome(t)).toBe(true);
  }, 60_000);
});

describe("the harvester", () => {
  it("brings in a field with one wagon, losing nothing and never touching it", () => {
    const { f, a, g } = ripe("front"), s = f.soil("front"); let left = 1, moving = 0, stopped = 0, touching = 0, cut = 0;
    const finish = s.finish.bind(s); s.finish = (op) => { left = s.share(2); finish(op); };
    g.give({ kind: "harvest", field: "front" }); a.give({ kind: "haul", field: "front", to: 4 });
    const took = runUntil(f, () => {
      if (g.pouring && g.server) { if (g.speed > 0.3) moving++; else stopped++; }
      if (g.cutting) { cut++; expect(g.tool!.open).toBe(1); }
      const w = 1.7 + 1.5 * g.tool!.open, boxes: [typeof a.pose, Box][] = [[a.pose, [-1.3, -1.3, 3.8, 1.3]], ...(a.tool?.kind === "wagon" ? [[a.tool.pose, [-2.3, -1.25, 4.6, 1.25]] as [typeof a.pose, Box]] : [])];
      if (boxes.some(([p, box]) => overlap(g.pose, [3.7, -w, 5.7, w], p, box) || overlap(g.pose, [-6.4, -2.2, 3.7, 2.2], p, box))) touching++;
      return !g.busy && !a.busy;
    }, 9000);
    expect(took).toBeLessThan(110 * 60);
    expect(cut).toBeGreaterThan(0);
    expect(s.share(2)).toBe(0); expect(left).toBeLessThan(0.002);
    expect(corn(f)).toBeGreaterThan(s.field.acres * 190);
    expect(moving / (moving + stopped)).toBeGreaterThan(0.45);
    expect(touching).toBe(0);
    expect(g.tool!.open).toBe(0);
  }, 60_000);

  it("shares a field with the small combine", () => {
    const { f, a, b, g } = ripe("corner"), small = f.tractors[2]!; small.fuel = small.spec.tankGal;
    for (const c of [g, small]) c.give({ kind: "harvest", field: "corner" });
    for (const t of [a, b]) t.give({ kind: "haul", field: "corner", to: 4 });
    runUntil(f, () => ![g, small, a, b].some((t) => t.busy), 7000);
    expect(f.soil("corner").share(2)).toBe(0);
    expect(g.acres).toBeGreaterThan(small.acres);
    expect(small.acres).toBeGreaterThan(1);
    expect(corn(f)).toBeGreaterThan(f.soil("corner").field.acres * 190);
  }, 60_000);

  it("empties its own tank at a bin, spout over the hopper, when there's no wagon", () => {
    const { f, g } = ripe("corner");
    g.give({ kind: "harvest", field: "corner" });
    runUntil(f, () => g.pouring && g.at !== null, 4000);
    expect(g.at!.kind).toBe("bins"); expect(g.tool!.open).toBe(0);
    runUntil(f, () => g.cutting === "harvest", 2000);
    expect(f.stored).toBeGreaterThan(300); expect(g.tool!.open).toBe(1);
  }, 60_000);

  it("saves in the middle of a row, and won't go in a shed", () => {
    const { f, g } = ripe("corner"); f.buy("bigplanter");
    g.give({ kind: "harvest", field: "corner" });
    runUntil(f, () => g.cutting === "harvest" && g.tool!.grain > 100, 2000);
    const h = new Farm(); h.unpack(structuredClone(f.pack()));
    const t = h.tractors.find((q) => q.make === "harvester")!;
    expect(t.combine).toBe(true); expect(t.tool!.open).toBe(1); expect(t.tool!.grain).toBeCloseTo(g.tool!.grain);
    expect(h.tools.find((p) => p.kind === "planter" && p.big)!.bottoms).toBe(16);
    const had = t.acres; run(h, 400);
    expect(t.acres).toBeGreaterThan(had + 0.3);
    const barn = f.buildings.find((q) => q.kind === "barn")!;
    expect(f.whyNotHome(g, barn)).toMatch(/won't fit/);
    expect(f.whyNotBuy("harvester")).toMatch(/one already/);
  }, 60_000);
});
