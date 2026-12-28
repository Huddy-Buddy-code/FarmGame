/** Machines working together, and what happens when you click things while they're busy. */
import { describe, expect, it } from "vitest";
import { dayOf } from "../src/game/crops/crop";
import { forecast } from "../src/game/machines/forecast";
import type { Farm } from "../src/game/farm";
import { depthIn } from "../src/game/land/land";
import type { Order, Tractor } from "../src/game/machines/tractor";
import { Controls } from "../src/ui/controls";
import type { Stage } from "../src/view/stage";
import { farm, gap, idle, plantNow, run, runReal, runUntil } from "./help/help";

const combine = (f: Farm): Tractor => f.tractors.find((t) => t.combine)!;
const corn = (f: Farm): number => f.stored + f.sold + f.tractors.reduce((n, t) => n + (t.combine ? t.tool!.grain : 0), 0) + f.tools.reduce((n, p) => n + p.grain, 0);
const skipTo = (f: Farm, day: number): void => { expect(f.skip((day - f.day + 365) % 365)).toBe(true); runReal(f, 20); expect(f.day).toBe(day); };
/** Controls with nothing to look at. */
const controls = (f: Farm): Controls => new Controls(f, { structures: {}, overlay: { ping() {} }, ghost: { show() {} }, watch() {}, goTo() {} } as unknown as Stage);
const list = (t: Tractor): string[] => [t.order, ...t.queue].filter((o): o is Order => o !== null).map((o) => "field" in o ? `${o.kind} ${o.field}` : o.kind);

describe("the to-do list", () => {
  it("adds to the lists of busy machines and never drops what they're on", () => {
    const { f, a, b } = farm(), c = controls(f);
    for (const id of ["front", "corner", "middle", "back"]) c.start(f.soil(id));
    expect([...list(a), ...list(b)].sort()).toEqual(["plow back", "plow corner", "plow front", "plow middle"]);
    expect(list(a).length * list(b).length).toBeGreaterThan(0);
    // Both on it already: say so rather than break.
    c.pick([a, b]); c.workField(f.soil("front"));
    let said = "";
    c.say = (t) => { said = t; };
    c.pick([]); c.start(f.soil("front"));
    expect(said).toContain("already on");
  });

  it("gives all the planting to one tractor, and queues fields for the combine", () => {
    const { f, a, b } = farm(), c = controls(f), g = combine(f);
    for (const id of ["front", "corner"]) { f.soil(id).begin("plow"); f.soil(id).finish("plow"); c.start(f.soil(id)); }
    expect([list(a), list(b)].filter((l) => l.length)).toEqual([["plant front", "plant corner"]]);
    for (const t of f.tractors) t.stop();
    for (const id of ["front", "corner"]) plantNow(f, id, dayOf(4, 28));
    f.day = dayOf(10, 20);
    for (const id of ["front", "corner"]) c.start(f.soil(id));
    expect(list(g)).toEqual(["harvest front", "harvest corner"]);
    for (const t of [a, b]) expect(list(t)).toEqual(["haul front", "haul corner"]);
  });

  it("passes over a worn-out tractor when a better one is free", () => {
    const { f, a, b } = farm(), c = controls(f);
    a.parts.oil = a.parts.filter = 0;
    c.pick([a]); c.start(f.soil("middle"));
    expect(list(a)).toEqual([]);
    expect(list(b)).toEqual(["plow middle"]);
  });

  it("sends a busy tractor for fuel or repairs, then back to its field", () => {
    const { f, a } = farm(), c = controls(f);
    a.fuel = 20; a.parts.oil = 0.3;
    a.give({ kind: "plow", field: "middle" }); a.give({ kind: "plow", field: "corner" }, true);
    runUntil(f, () => a.acres > 0.2, 1500);
    c.pick([a]); c.run("fuel");
    expect(list(a)).toEqual(["use", "plow middle", "plow corner"]);
    c.run("repair");
    expect(list(a)).toEqual(["fix", "use", "plow middle", "plow corner"]);
    runUntil(f, () => a.field !== null, 1500);
    expect(a.parts.oil).toBeGreaterThan(0.9);
    expect(a.fuel).toBeGreaterThan(40);
    expect(list(a)[0]).toBe("plow middle");
  });
});

describe("working together", () => {
  it("haulers low on fuel fill up between loads, so the combine is never left waiting", () => {
    const { f, a, b } = farm(), c = controls(f), g = combine(f), s = f.soil("middle");
    plantNow(f, "middle", dayOf(4, 28)); skipTo(f, dayOf(10, 20));
    a.fuel = 5.5; b.fuel = 6;
    c.start(s);
    let waited = 0;
    runUntil(f, () => { waited = g.waiting ? waited + 0.05 : 0; expect(waited).toBeLessThan(900); return f.tractors.every((t) => !t.busy); }, 20000);
    expect(s.share(2)).toBe(0);
    expect([a, b].every((t) => t.fuel > 0)).toBe(true);
    expect(a.log.concat(b.log).some((l) => l.text.startsWith("Took on"))).toBe(true);
    // Nobody is left standing on the field.
    for (const t of f.tractors) expect(depthIn(s.field, t.pose)).toBeLessThan(0);
  });

  it("passes on the right when meeting head-on", () => {
    const { f, a, b } = farm();
    a.give({ kind: "move", x: 330, z: -54 }); b.give({ kind: "move", x: 330, z: -54 });
    runUntil(f, () => !a.busy, 300); b.stop();
    a.pose = { x: 120, z: -54, h: 0 }; b.pose = { x: 320, z: -54, h: Math.PI };
    a.give({ kind: "move", x: 330, z: -54 }); b.give({ kind: "move", x: 110, z: -54 });
    let closest = 99;
    runUntil(f, () => { closest = Math.min(closest, gap(a.pose, b.pose)); return !a.busy && !b.busy; }, 200);
    expect(closest).toBeGreaterThan(2.8);
    expect(gap(a.pose, { x: 330, z: -54 })).toBeLessThan(1);
  });

  it("two tractors reaching for wagons side by side take turns", () => {
    const { f, a, b } = farm();
    a.give({ kind: "hitch", tool: 4 }); b.give({ kind: "hitch", tool: 5 });
    let closest = 99;
    runUntil(f, () => { closest = Math.min(closest, gap(a.pose, b.pose)); return !a.busy && !b.busy; }, 400);
    expect(a.tool?.id).toBe(4); expect(b.tool?.id).toBe(5);
    expect(closest).toBeGreaterThan(2.5);
  });

  it("with nobody hauling, the combine runs to the bins itself, and to the elevator once they're full", () => {
    const { f } = farm(), g = combine(f), s = f.soil("front");
    plantNow(f, "front", dayOf(5, 1));
    skipTo(f, dayOf(10, 20));
    f.buildings.find((b) => b.kind === "bins")!.grain = 4300;
    g.give({ kind: "harvest", field: "front" });
    const guess = forecast(g), secs = runUntil(f, idle(g), 40000);
    console.log(`alone: guessed ${(guess.seconds / secs * 100).toFixed(0)}% of ${(secs / 60).toFixed(0)} min, sold ${f.sold.toFixed(0)}, stored ${f.stored.toFixed(0)}`);
    expect(s.share(2)).toBe(0);
    expect(f.roomIn(f.buildings.find((b) => b.kind === "bins")!)).toBeLessThan(1);
    expect(f.sold).toBeGreaterThan(500);
    expect(g.tool!.grain).toBeLessThan(1);
  });

  it("losing the wagon mid-harvest doesn't stop the job", () => {
    const { f, a } = farm(), g = combine(f), s = f.soil("corner");
    plantNow(f, "corner", dayOf(5, 1));
    skipTo(f, dayOf(10, 20));
    g.give({ kind: "harvest", field: "corner" });
    a.give({ kind: "haul", field: "corner", to: 4 });
    runUntil(f, () => a.work?.label === "Loading" && a.tool!.grain > 40, 6000);
    expect(a.work?.label).toBe("Loading");
    a.give({ kind: "move", x: -20, z: 20 });
    const had = corn(f);
    run(f, 30);
    expect(corn(f)).toBeCloseTo(had, 0);
    runUntil(f, idle(g), 30000);
    expect(s.share(2)).toBe(0);
    expect(a.tool!.grain).toBeGreaterThan(40);
  });
});

describe("sharing one planter", () => {
  it("waits its turn, then takes it from whoever's done with it", () => {
    const { f, a, b } = farm();
    a.give({ kind: "plow", field: "corner" }); a.give({ kind: "plant", field: "corner" }, true);
    b.give({ kind: "plow", field: "middle" }); b.give({ kind: "plant", field: "middle" }, true);
    let waited = false;
    for (let i = 0; i < 200_000 && (a.busy || b.busy); i++) { f.update(0.25); waited ||= b.waiting === "Waiting for a planter" || a.waiting === "Waiting for a planter"; }
    expect(waited).toBe(true);
    expect(f.soil("corner").done("plant")).toBe(true);
    expect(f.soil("middle").done("plant")).toBe(true);
  }, 60_000);
});
