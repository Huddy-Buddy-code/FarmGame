import { describe, expect, it } from "vitest";
import { CROPS, WHEAT, bushels, dayOf, dryDay, fitDay, price, ripeDay, stand } from "../src/game/crops/crop";
import { Farm } from "../src/game/farm";
import { forecast } from "../src/game/machines/forecast";
import { NARROW, SOWN, STRIDE } from "../src/game/land/marks";
import type { Tractor } from "../src/game/machines/tractor";
import { farm, idle, plantNow, run, runUntil } from "./help/help";

const combine = (f: Farm): Tractor => f.tractors.find((t) => t.combine)!;
const wheatNow = (f: Farm, id: string, day: number): void => { plantNow(f, id, day); f.soil(id).crop = "wheat"; };
/** Every bushel of a crop, wherever it's got to, but for what's sold. */
const held = (f: Farm, crop: "corn" | "wheat"): number => f.storedOf(crop) + [...f.tools, ...f.tractors.flatMap((t) => (t.combine ? [t.tool!] : []))].reduce((n, p) => n + (p.crop === crop ? p.grain : 0), 0);

describe("wheat", () => {
  it("goes in before corn, stands waist high, and is gold and ripe around the start of August", () => {
    const planted = dayOf(4, 10), ripe = ripeDay(planted, "wheat")!;
    expect(ripe).toBeGreaterThan(dayOf(7, 20));
    expect(ripe).toBeLessThan(dayOf(8, 10));
    expect(stand(planted, ripe, "wheat").height).toBeCloseTo(WHEAT.tall, 1);
    expect(stand(planted, ripe, "wheat").tan).toBeGreaterThan(0.9);
    expect(stand(planted, dayOf(6, 1), "wheat").tan).toBeLessThan(0.05);
    expect(bushels(planted, dryDay(planted, "wheat")!, 1, "wheat")).toBeCloseTo(80, 0);
    expect(bushels(planted, dayOf(10, 1), 1, "wheat")).toBeLessThan(60);
    // Whatever's planted in season has time to ripen.
    expect(ripeDay(WHEAT.plantTo, "wheat")).not.toBeNull();
  });

  it("is planted, cut and hauled with the grain header on, and never touches corn", () => {
    const { f, a, b } = farm(), g = combine(f), s = f.soil("corner"), bins = f.buildings.find((q) => q.kind === "bins")!;
    f.jump(dayOf(4, 1), 480);
    s.begin("plow"); s.finish("plow");
    const money = f.money;
    a.give({ kind: "plant", field: "corner", crop: "wheat" });
    runUntil(f, idle(a), 12000);
    expect(s.share(2)).toBe(1);
    expect(s.crop).toBe("wheat");
    expect(money - f.money).toBeLessThan(s.field.acres * WHEAT.seedPerAcre * 1.05 + 200);
    const kinds = new Set(Array.from({ length: f.marks.count }, (_, i) => f.marks.data[i * STRIDE + 12]!).filter((k) => k >= SOWN));
    expect([...kinds]).toEqual([SOWN + NARROW]);

    f.jump(Math.ceil(dryDay(s.planted, "wheat")!), 480);
    bins.grain = 500; bins.crop = "corn"; g.tool!.grain = 60; // some of last year's corn still about
    const due = f.yield(s) * s.field.acres;
    g.give({ kind: "harvest", field: "corner" });
    b.give({ kind: "haul", field: "corner", to: bins.id });
    const guess = forecast(g).seconds;
    let mixed = false, swap = 0;
    const took = runUntil(f, () => { if (g.work?.label.includes("grain header")) swap += 0.05; if (s.progress("harvest") > 0.02 && g.tool!.cuts !== "wheat") mixed = true; return !g.busy && !b.busy; }, 16000);
    console.log(`WHEAT harvest: guessed ${((guess / took) * 100).toFixed(0)}% of ${(took / 60).toFixed(0)} min, ${Math.round(s.picked / s.field.acres)} bu/ac, swap ${swap.toFixed(0)}s`);
    expect(mixed).toBe(false);
    expect(swap).toBeGreaterThan(100);
    expect(s.share(2)).toBe(0);
    expect(s.picked / due).toBeGreaterThan(0.97);
    // The old corn went in with the rest of it, and the wheat went to the elevator.
    expect(bins.grain).toBeCloseTo(560, 0);
    expect(held(f, "wheat")).toBeLessThan(1);
    expect(f.sold).toBeCloseTo(s.picked, -1);
  });

  it("fills an empty bin, which then takes no corn until it's sold", () => {
    const { f, a } = farm(), bins = f.buildings.find((q) => q.kind === "bins")!, wagon = f.tools.find((p) => p.kind === "wagon")!;
    a.give({ kind: "hitch", tool: wagon.id }); runUntil(f, idle(a), 900);
    wagon.crop = "wheat"; wagon.grain = 300;
    expect(f.store(a)).toBe(bins);
    a.give({ kind: "use", building: bins.id }); runUntil(f, idle(a), 900);
    expect(bins.crop).toBe("wheat");
    expect(bins.grain).toBeCloseTo(300, 0);
    expect(f.roomIn(bins, "corn")).toBe(0);
    expect(f.store(a, "corn").kind).toBe("elevator");
    const cash = f.money;
    a.give({ kind: "sell", from: bins.id }); runUntil(f, idle(a), 3000);
    expect(f.money - cash).toBeGreaterThan(295 * price(f.day, "wheat") - 80);
    expect(f.roomIn(bins, "corn")).toBeGreaterThan(4000);
  });

  it("can't be cut by hand with the corn header, and the shop swaps it on request", () => {
    const { f } = farm(), g = combine(f), s = f.soil("corner"), at = s.field.center, said: string[] = [];
    wheatNow(f, "corner", dayOf(4, 1)); f.jump(Math.ceil(fitDay(s.ripe!, "wheat")) + 3, 600);
    f.on((e) => { if (e.type === "notice") said.push(e.text); });
    g.pose = { x: at.x, z: at.z, h: 0 }; f.driver = g; g.tool!.wantDown = true; g.input.throttle = 1;
    run(f, 6);
    expect(s.picked).toBe(0);
    expect(said.filter((t) => t.includes("grain header")).length).toBe(1);
    g.letGo();
    g.give({ kind: "swap", head: "wheat" });
    const guess = forecast(g).seconds, took = runUntil(f, idle(g), 1500);
    expect(guess / took).toBeGreaterThan(0.75); expect(guess / took).toBeLessThan(1.35);
    expect(g.tool!.cuts).toBe("wheat");
    expect(g.log.at(-1)!.text).toContain("grain header");
  });

  it("saves and loads half cut, and farms from before wheat are all corn", () => {
    const { f } = farm(), g = combine(f), s = f.soil("corner");
    wheatNow(f, "corner", dayOf(4, 1)); f.jump(Math.ceil(fitDay(s.ripe!, "wheat")) + 3, 600);
    g.give({ kind: "harvest", field: "corner" });
    runUntil(f, () => s.progress("harvest") > 0.05, 4000);
    const again = new Farm(); again.unpack(structuredClone(f.pack()));
    expect(again.soil("corner").crop).toBe("wheat");
    expect(combine(again).tool!.cuts).toBe("wheat");
    expect(combine(again).tool!.crop).toBe("wheat");
    const before = again.soil("corner").picked; run(again, 60);
    expect(again.soil("corner").picked).toBeGreaterThan(before);

    // As it was saved before there was any wheat.
    const old = new Farm(); plantNow(old, "front", 120); old.buildings[3]!.grain = 900;
    const saved = JSON.parse(JSON.stringify(old.pack(), (k, v) => k === "crop" || k === "cuts" ? undefined : v instanceof Float32Array || v instanceof Uint8Array ? { t: v.constructor.name, v: [...v] } : v), (_, v) => v?.t === "Float32Array" ? new Float32Array(v.v) : v?.t === "Uint8Array" ? new Uint8Array(v.v) : v);
    const now = new Farm(); now.unpack(saved);
    expect(now.soil("front").crop).toBe("corn");
    expect(now.storedOf("corn")).toBe(900);
    expect(combine(now).tool!.cuts).toBe("corn");
  });

  it("a field that's half in corn gets corn on the rest", () => {
    const { f, a } = farm(), s = f.soil("corner");
    f.jump(dayOf(4, 22), 480); s.begin("plow"); s.finish("plow");
    a.give({ kind: "plant", field: "corner", crop: "corn" });
    runUntil(f, () => s.share(2) > 0.03, 4000);
    a.give({ kind: "plant", field: "corner", crop: "wheat" }); run(f, 60);
    expect(s.crop).toBe("corn");
    expect(a.tool!.crop).toBe("corn");
    expect(CROPS[f.cropFor(s)].name).toBe("corn");
  });
});
