import { describe, expect, it } from "vitest";
import { dayOf } from "../src/game/crop";
import { Farm } from "../src/game/farm";
import { flatten, unflatten } from "../src/ui/flat";
import { farm, idle, plantNow, run, runUntil } from "./help";

/** Close the game and open it again. */
const reopen = (f: Farm): Farm => { const g = new Farm(); g.unpack(f.pack()); return g; };
const corn = (f: Farm): number => f.stored + f.sold + f.tractors.reduce((n, t) => n + (t.combine ? t.tool!.grain : 0), 0) + f.tools.reduce((n, p) => n + p.grain, 0);
const allIdle = (f: Farm) => (): boolean => f.tractors.every((t) => !t.busy);

describe("saving", () => {
  it("brings back a farm exactly", () => {
    const { f, a } = farm();
    a.name = "Old Blue";
    f.build("shed", { x: -25, z: 24, h: Math.PI / 2 });
    a.give({ kind: "plow", field: "middle" });
    run(f, 900);
    a.stop();
    const g = reopen(f);
    expect(g.pack()).toEqual(f.pack());
    expect(g.tractors[0]!.name).toBe("Old Blue");
    expect(g.tractors[0]!.tool).toBe(g.tools.find((p) => p.id === a.tool!.id));
    expect(g.tractors[0]!.log.at(-1)!.text).toContain("Plowed");
    expect(g.marks.near(-1e4, -1e4, 1e4, 1e4).length).toBe(f.marks.count);
    // Building numbers carry on, so two never share one.
    const shed = g.buildings.at(-1)!;
    g.remove(shed);
    expect(g.build("fuel", { x: -25, z: 24, h: Math.PI / 2 })!.id).toBeGreaterThan(shed.id);
  });

  it("brings the fields back from the tracks on them, if a save lost what state they were in", () => {
    const { f, a, b } = farm();
    f.day = dayOf(5, 2);
    a.give({ kind: "plow", field: "corner" }); a.give({ kind: "plant", field: "corner" }, true);
    b.give({ kind: "plow", field: "middle" });
    runUntil(f, () => f.soil("corner").share(2) > 0.3, 20000);
    const s = f.pack();
    for (const q of s.soils) { q.state.fill(0); q.planted = 0; }
    const g = new Farm(); g.unpack(s);
    for (const q of f.soils) for (const k of [0, 1, 2]) expect(g.soil(q.field.id).share(k)).toBeCloseTo(q.share(k), 1);
    expect(g.soil("back").share(0)).toBe(1);
    expect(Math.abs(g.soil("corner").planted - dayOf(5, 2))).toBeLessThan(2); // no logbook entry until the field is done, so it has to guess
  });

  it("carries over fields saved when they had square corners", () => {
    const { f } = farm(), s = f.pack(), { corners } = f.soil("front").field, xs = corners.map((p) => p.x), zs = corners.map((p) => p.z), over = (v: number[]): number => Math.ceil((Math.max(...v) - Math.min(...v)) / 0.4);
    const q = s.soils.find((x) => x.id === "front")!;
    q.state = new Uint8Array(over(xs) * over(zs)).fill(1);
    delete (q as { shape?: number }).shape;
    const g = new Farm(); g.unpack(s);
    expect(g.soil("front").share(1)).toBe(1);
  });

  it("survives being squeezed into text when the page closes", () => {
    const { f, a, b } = farm();
    a.give({ kind: "plow", field: "middle" });
    b.give({ kind: "plow", field: "corner" });
    run(f, 1200);
    const s = f.pack();
    expect(s.marks.length).toBeGreaterThan(100);
    expect(unflatten(flatten(s))).toEqual(s);
  });

  it("machines carry on with their lists after being saved mid-job, again and again", () => {
    let { f, a, b } = farm();
    a.give({ kind: "plow", field: "corner" });
    a.give({ kind: "plant", field: "corner" }, true);
    b.give({ kind: "plow", field: "corner" });
    b.give({ kind: "use", building: 3 }, true);
    let opened = 0, before = 0;
    for (; !allIdle(f)() && opened < 40; opened++) {
      runUntil(f, allIdle(f), 700);
      const at = f.tractors.map((t) => t.pose);
      f = reopen(f);
      expect(f.tractors.map((t) => t.pose)).toEqual(at);
      const now = f.soil("corner").share(1) + 2 * f.soil("corner").share(2);
      expect(now).toBeGreaterThanOrEqual(before - 1e-9);
      before = now;
    }
    console.log(`reopened ${opened} times`);
    expect(opened).toBeLessThan(40);
    expect(f.soil("corner").share(2)).toBe(1);
    const text = f.tractors.flatMap((t) => t.log.map((l) => l.text)).join("\n");
    // The logbook counts whole jobs, not just what was done since it was last opened.
    const planted = Number(/Planted ([\d.]+) acres/.exec(text)![1]);
    expect(planted).toBeGreaterThan(f.soil("corner").field.acres * 0.93);
    expect(text).toContain("Washed down");
  });

  it("no corn is lost or stuck when saved anywhere in a harvest", () => {
    let { f } = farm();
    plantNow(f, "corner", dayOf(5, 1));
    f.day = dayOf(10, 20);
    const due = f.soil("corner").yield(f.day, f.year) * f.soil("corner").field.acres;
    const [a, b, g] = f.tractors;
    g!.give({ kind: "harvest", field: "corner" });
    for (const t of [a!, b!]) t.give({ kind: "haul", field: "corner", to: 4 });
    let opened = 0;
    for (; !allIdle(f)() && opened < 120; opened++) {
      runUntil(f, allIdle(f), 170);
      const had = corn(f);
      f = reopen(f);
      expect(corn(f)).toBeCloseTo(had, 6);
    }
    console.log(`reopened ${opened} times; ${corn(f).toFixed(0)} of ${due.toFixed(0)} bushels`);
    expect(opened).toBeLessThan(120);
    expect(f.soil("corner").share(2)).toBe(0);
    expect(f.stored).toBeCloseTo(corn(f), 0);
    expect(corn(f) / due).toBeGreaterThan(0.96);
  }, 60_000);

  it("a repair cut short is charged once", () => {
    const { f, a } = farm(), before = f.money;
    a.give({ kind: "fix", parts: ["oil"] });
    runUntil(f, () => (a.work?.done ?? 0) > 0.5, 300);
    expect(f.money).toBe(before - 85);
    const g = reopen(f);
    runUntil(g, idle(g.tractors[0]!), 300);
    expect(g.tractors[0]!.parts.oil).toBeGreaterThan(0.99);
    expect(g.money).toBe(before - 85);
    a.stop();
    expect(f.money).toBe(before);
  });

  it("turns away a farm it can't read", () => {
    const s = new Farm().pack();
    expect(() => new Farm().unpack({ ...s, version: 0 })).toThrow("another version");
  });
});
