import { describe, expect, it } from "vitest";
import { CORN, FEED, WHEAT, dayAt, dayOf, dryDay, fedYield, leftOver } from "../src/game/crops/crop";
import type { Crop } from "../src/game/crops/crop";
import { Farm } from "../src/game/farm";
import { forecast } from "../src/game/machines/forecast";
import type { Tool, Tractor } from "../src/game/machines/tractor";
import { Controls } from "../src/ui/controls";
import type { Stage } from "../src/view/stage";
import { farm, idle, run, runReal, runUntil } from "./help/help";

const controls = (f: Farm): Controls => new Controls(f, { structures: {}, overlay: { ping() {} }, ghost: { show() {} }, watch() {}, goTo() {} } as unknown as Stage);
const tool = (f: Farm, name: string): Tool => f.tools.find((p) => p.name === name)!;
/** A field straight to a crop, with no fertilizer. */
const hungry = (f: Farm, id: string, crop: Crop, day: number): void => { const s = f.soil(id); s.begin("plow"); s.finish("plow"); s.crop = crop; s.begin("plant"); s.finish("plant"); s.finish("spray"); s.planted = day; };

describe("nitrogen", () => {
  it("pays for itself on both crops, and a hungry crop still makes something", () => {
    for (const c of [CORN, WHEAT]) {
      const without = fedYield(FEED.start / c.feed), cost = (c.feed - FEED.start) * FEED.perLb;
      expect((1 - without) * c.bushelsPerAcre * c.price).toBeGreaterThan(cost * 1.3);
      expect(without).toBeGreaterThan(0.7);
      // Fed what it wants, it leaves the ground as it found it. Starved, it leaves less.
      expect(leftOver(c.feed, c.feed)).toBeCloseTo(FEED.start, 5);
      expect(leftOver(FEED.start, c.feed)).toBeLessThan(FEED.start);
    }
    expect(fedYield(2)).toBe(1);
  });

  it.each(["spreader", "bigspreader"] as const)("a %s covers a field, for what it said it would take", (rig) => {
    const { f, a } = farm(), s = f.soil("corner");
    if (rig === "bigspreader") { f.money += 1e6; f.buy("bigspreader"); }
    s.begin("plow"); s.finish("plow");
    const money = f.money;
    a.give({ kind: "feed", field: "corner", crop: "corn" });
    const guess = forecast(a), took = runUntil(f, idle(a), 12000);
    console.log(`FEED ${rig}: guessed ${((guess.seconds / took) * 100).toFixed(0)}% of ${(took / 60).toFixed(0)} min, $${(money - f.money).toFixed(0)}`);
    expect(guess.seconds / took).toBeGreaterThan(0.85); expect(guess.seconds / took).toBeLessThan(1.15);
    expect(s.nitrogen).toBeCloseTo(CORN.feed, 1); expect(s.feeds("corn")).toBeCloseTo(1, 5);
    expect(money - f.money).toBeGreaterThan(s.field.acres * 90 * 0.97); expect(money - f.money).toBeLessThan(s.field.acres * 90 * 1.03 + 100);
    expect(f.whyNot("feed", s, "corn")).toBe("It has all it needs");
  });

  it("goes on a crop that's up without knocking it down, but not once it's tall", () => {
    const { f, a } = farm(), s = f.soil("corner"), day = dayOf(5, 1);
    hungry(f, "corner", "corn", day);
    f.jump(Math.round(dayAt(day, "corn", 0.2)!), 600);
    const before = f.yield(s), standing = s.share(2);
    a.give({ kind: "feed", field: "corner" });
    runUntil(f, idle(a), 12000);
    expect(s.share(2)).toBe(standing); expect(f.yield(s) / before).toBeCloseTo(1 / fedYield(FEED.start / CORN.feed), 1);
    hungry(f, "front", "corn", day); f.jump(dayOf(7, 10));
    expect(f.whyNot("feed", f.soil("front"))).toContain("too tall");
  });

  it("tops a field up when a hungrier crop is going in after all", () => {
    const { f } = farm(), s = f.soil("corner");
    s.begin("plow"); s.finish("plow"); s.begin("feed"); s.feedFor("wheat"); s.finish("feed");
    expect(s.nitrogen).toBeCloseTo(WHEAT.feed, 5); expect(f.whyNot("feed", s, "wheat")).toBe("It has all it needs");
    expect(s.unfed("corn")).toBe(1); expect(s.costOf("feed", "corn")).toBeCloseTo((CORN.feed - WHEAT.feed) * FEED.perLb, 5);
    s.feedFor("corn"); s.finish("feed");
    expect(s.nitrogen).toBeCloseTo(CORN.feed, 5);
  });

  it("half washes out over winter if nothing uses it", () => {
    const { f } = farm(), s = f.soil("corner");
    s.begin("plow"); s.finish("plow"); s.feedFor("corn"); s.finish("feed");
    f.day = 364; f.skip(3); runReal(f, 20);
    expect(s.nitrogen).toBeLessThan(CORN.feed * 0.7); expect(s.nitrogen).toBeGreaterThan(FEED.start);
  });
});

describe("a field's record", () => {
  it("writes down each harvest, and starts the next season clean", () => {
    const { f, a, b } = farm(), g = f.tractors.find((t) => t.combine)!, s = f.soil("corner"), planted = dayOf(5, 1);
    hungry(f, "corner", "corn", planted);
    f.jump(Math.ceil(dryDay(planted)!), 480);
    const due = f.yield(s);
    g.give({ kind: "harvest", field: "corner" }); for (const t of [a, b]) t.give({ kind: "haul", field: "corner", to: 4 });
    runUntil(f, () => !a.busy && !b.busy && !g.busy, 20000);
    const [y] = s.past;
    expect(s.past.length).toBe(1);
    expect(y!.each / due).toBeGreaterThan(0.96); expect(y!.each / due).toBeLessThan(1.001);
    expect(y).toMatchObject({ year: f.year, crop: "corn", planted, cut: f.day, rotated: false, lost: false });
    expect(y!.fed).toBeCloseTo(FEED.start / CORN.feed, 5);
    expect(s.nitrogen).toBeCloseTo(leftOver(FEED.start, CORN.feed), 5);
    expect(s.when).toEqual({}); expect(s.spent).toBe(0);
    // And it's all there after a reload.
    const n = new Farm(); n.unpack(structuredClone(f.pack()));
    expect(n.soil("corner").past).toEqual(s.past); expect(n.soil("corner").nitrogen).toBeCloseTo(s.nitrogen, 5);
  });

  it("notes a crop winter took", () => {
    const { f } = farm(), s = f.soil("corner");
    hungry(f, "corner", "corn", dayOf(5, 1)); f.day = 364; f.skip(3); runReal(f, 20);
    expect(s.past.at(-1)).toMatchObject({ year: 1, lost: true, each: 0 });
  });

  it("a farm saved before there was fertilizer opens with its crop fed, and gets a spreader in a clear spot", () => {
    const { f } = farm();
    hungry(f, "corner", "corn", f.day);
    const old = structuredClone(f.pack()) as unknown as { soils: Record<string, unknown>[]; tools: { id: number }[] };
    for (const s of old.soils) for (const k of ["dosed", "lb", "fedTo", "when", "spent", "past", "reaped", "wasClean"]) delete s[k];
    old.tools = old.tools.filter((p) => p.id !== 93);
    const n = new Farm(); n.unpack(old as unknown as ReturnType<Farm["pack"]>);
    expect(n.soil("corner").feeds()).toBe(1); expect(n.soil("front").nitrogen).toBe(FEED.start);
    const p = n.tools.find((q) => q.id === 93)!;
    expect(p.kind).toBe("spreader"); expect(n.whyNotHome(p, p.home)).toBeNull();
  });
});

describe("setting up a job", () => {
  it("has the best machines picked out, and sends just the ones you choose", () => {
    const { f, a, b } = farm(), c = controls(f), s = f.soil("corner");
    c.open(s, "plow");
    expect(c.plan!.who!.works).toBe(true); expect(c.plan!.tool!.kind).toBe("plow");
    c.assign(b); c.plan!.tool = tool(f, "Spare plow");
    c.go();
    expect(c.plan).toBeNull(); expect(c.field).toBe(s); expect(a.busy).toBe(false);
    expect(b.order).toMatchObject({ kind: "plow", field: "corner", tool: 2 });
    runUntil(f, () => b.field === s, 3000);
    expect(b.tool!.name).toBe("Spare plow");
  });

  it("swaps to the tool that was asked for, even with another of its kind on", () => {
    const { f, a } = farm();
    a.give({ kind: "hitch", tool: 1 }); runUntil(f, idle(a), 2000); expect(a.tool!.id).toBe(1);
    a.give({ kind: "plow", field: "corner", tool: 2 }); const guess = forecast(a).seconds;
    a.stop(); a.give({ kind: "plow", field: "corner", tool: 1 }); expect(forecast(a).seconds).toBeLessThan(guess);
    a.stop(); a.give({ kind: "plow", field: "corner", tool: 2 });
    runUntil(f, () => a.field !== null, 3000);
    expect(a.tool!.id).toBe(2);
  });

  it("waits for a tool somebody else is using, and takes it off anyone idle", () => {
    const { f, a, b } = farm();
    a.give({ kind: "plow", field: "corner", tool: 1 }); runUntil(f, () => a.field !== null, 3000);
    b.give({ kind: "plow", field: "front", tool: 1 }); run(f, 60);
    expect(b.waiting).toBe("Waiting for the old plow"); expect(b.tool).toBeNull();
    a.stop(); runUntil(f, () => b.field !== null, 4000);
    expect(b.tool!.id).toBe(1); expect(a.tool).toBeNull();
  });

  it("keeps big tools for big tractors", () => {
    const { f, a } = farm(), c = controls(f); f.money += 1e6;
    const big = f.buy("bigplow") as Tool, duals = f.buy("duals") as Tractor;
    c.open(f.soil("corner"), "plow"); c.assign(duals); expect(c.plan!.tool).toBe(big);
    c.assign(a); expect(c.plan!.tool!.big).toBe(false);
  });

  it("a harvest has a tractor to each wagon, and none pulling two", () => {
    const { f, a, b } = farm(), c = controls(f), s = f.soil("corner"), planted = dayOf(5, 1);
    hungry(f, "corner", "corn", planted); f.jump(Math.ceil(dryDay(planted)!), 480);
    c.open(s, "harvest");
    expect(c.plan!.who!.combine).toBe(true); expect(new Set(c.plan!.carts.values()).size).toBe(2);
    c.cart(4, b.id); expect([...c.plan!.carts]).toEqual([[4, b.id]]);
    c.go(); expect(b.order).toMatchObject({ kind: "haul", tool: 4 }); expect(a.busy).toBe(false);
    runUntil(f, () => b.tool !== null, 3000); expect(b.tool!.id).toBe(4);
  });
});
