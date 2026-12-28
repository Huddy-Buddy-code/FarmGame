import { describe, expect, it } from "vitest";
import { BED_TANK, RIGS, WARES } from "../src/game/config";
import type { Ware } from "../src/game/config";
import { CROPS, WHEAT, dayAt, dayOf, dryDay, price } from "../src/game/crops/crop";
import { Farm, footprint } from "../src/game/farm";
import { overlap } from "../src/game/buildings";
import { forecast } from "../src/game/machines/forecast";
import { DISCED, FLATTENS, STRIDE } from "../src/game/land/marks";
import type { Tool, Tractor } from "../src/game/machines/tractor";
import { farm, gap, idle, plantNow, run, runUntil } from "./help/help";

const buy = (f: Farm, ...all: Ware[]): (Tractor | Tool)[] => { f.money += 1e6; return all.map((w) => f.buy(w)!); };
const kinds = (f: Farm): number[] => Array.from({ length: f.marks.count }, (_, i) => f.marks.data[i * STRIDE + 12]!);
/** A field in full weeds, on the day they should be sprayed. */
const weeds = (f: Farm, id: string, crop: "corn" | "wheat" = "corn"): void => {
  const s = f.soil(id), day = dayOf(5, 1);
  s.begin("plow"); s.finish("plow"); s.crop = crop; s.begin("plant"); s.finish("plant"); s.planted = day;
  f.jump(Math.round(dayAt(day, crop, 0.2)!), 600);
};

describe("the line of implements", () => {
  it("every new farm has a drill and a sprayer, in clear spots, that any tractor pulls", () => {
    const { f, a } = farm(), all = f.units;
    for (const m of all) expect(`${m.name}: ${f.whyNotHome(m, m.home)}`).toBe(`${m.name}: null`);
    for (const m of all) for (const o of all) if (m !== o) expect(overlap(m.home, footprint(m), o.home, footprint(o))).toBe(false);
    for (const kind of ["drill", "sprayer"] as const) expect(a.pulls(f.tools.find((p) => p.kind === kind)!)).toBe(true);
  });

  it("everything on the list can be bought, stands clear, and is pulled by the right machine", () => {
    const { f, a } = farm(), wares = Object.keys(WARES) as Ware[], got = buy(f, ...wares);
    const [truck, duals] = [got[wares.indexOf("pickup")] as Tractor, got[wares.indexOf("duals")] as Tractor];
    for (const [i, m] of got.entries()) { expect(m, wares[i]).toBeTruthy(); expect(f.owned(wares[i]!)).toBe(1); }
    for (const p of f.tools) {
      expect(truck.pulls(p), p.name).toBe(p.rig === RIGS.trailer || p.kind === "stock");
      expect(duals.pulls(p), p.name).toBe(p.rig !== RIGS.trailer);
      expect(a.pulls(p), p.name).toBe(p.rig !== RIGS.trailer && !p.rig.heavy);
    }
    expect(truck.can({ kind: "plow", field: "corner" })).toBe(false); expect(truck.can({ kind: "haul", field: "corner", to: 4 })).toBe(false); expect(a.can({ kind: "refill", who: 2 })).toBe(false);
  });

  it.each([["disc", "duals", "corner"], ["disc", "quad", "middle"]] as const)("a %s behind the %s works stubble up in one pass", (disc, w, id) => {
    const { f } = farm(), [p, t] = buy(f, disc, w) as [Tool, Tractor], s = f.soil(id);
    t.give({ kind: "disc", field: id });
    const guess = forecast(t).seconds;
    let bare = 1;
    const took = runUntil(f, () => { if (t.field) bare = s.share(0); return !t.busy; }, 14000);
    console.log(`DISC ${w} ${id}: guessed ${((guess / took) * 100).toFixed(0)}% of ${(took / 60).toFixed(0)} min, ${(bare * 100).toFixed(2)}% left before the last pass was signed off`);
    expect(s.next).toBe("plant"); expect(s.rough).toBeCloseTo(1, 5); expect(bare).toBeLessThan(0.015);
    expect(t.tool).toBe(p); expect(guess / took).toBeGreaterThan(0.85); expect(guess / took).toBeLessThan(1.15);
    expect(kinds(f)).toContain(DISCED);
  });

  it.each(["drill", "airdrill"] as const)("wheat goes in with a %s, corn with a planter", (rig) => {
    const { f, a } = farm(), t = rig === "airdrill" ? (buy(f, "airdrill", "quad")[1] as Tractor) : a, s = f.soil("corner");
    f.jump(dayOf(4, 21), 480); s.begin("plow"); s.finish("plow");
    t.give({ kind: "plant", field: "corner", crop: "wheat" });
    const guess = forecast(t).seconds, took = runUntil(f, () => { if (t.field) expect(t.tool!.rig).toBe(RIGS[rig]); return !t.busy; }, 14000);
    console.log(`DRILL ${rig}: guessed ${((guess / took) * 100).toFixed(0)}% of ${(took / 60).toFixed(0)} min`);
    expect(s.crop).toBe("wheat"); expect(s.share(2)).toBe(1); expect(guess / took).toBeGreaterThan(0.85); expect(guess / took).toBeLessThan(1.15);
    const q = f.soil("front"); q.begin("plow"); q.finish("plow");
    t.give({ kind: "plant", field: "front", crop: "corn" });
    runUntil(f, () => t.field === q, 2000);
    expect(t.tool!.kind).toBe("planter");
  });
});

describe("weeds", () => {
  it("cost a crop nobody sprays, more so where it was disced, and nothing if it's sprayed in time", () => {
    for (const crop of ["corn", "wheat"] as const) {
      const { f } = farm(), s = f.soil("corner"), end = (): number => Math.ceil(dryDay(s.planted, crop)!);
      weeds(f, "corner", crop); expect(s.weeds(f.day)).toBeLessThan(0.05);
      const lost = s.weeds(end()); expect(lost).toBeCloseTo(CROPS[crop].spray.worst, 3);
      s.rough = 1; expect(s.weeds(end())).toBeGreaterThan(lost * 1.4); s.rough = 0;
      // It pays its way several times over.
      expect(lost * s.yield(end(), 1) * price(end(), crop)).toBeGreaterThan(CROPS[crop].spray.cost * 3);
      s.finish("spray"); s.spray(s.field.acres, f.day); expect(s.weeds(end())).toBeLessThan(0.05);
    }
  });

  it.each([["sprayer", "corner"], ["bigsprayer", "back"]] as const)("a %s covers the whole of the %s field, driving between the rows", (rig, id) => {
    const { f, a } = farm(), s = f.soil(id);
    if (rig === "bigsprayer") buy(f, rig);
    weeds(f, id);
    expect(f.jobFor(s)).toBe("spray");
    const money = f.money, seen: number[] = [];
    f.marks.clear(); a.give({ kind: "spray", field: id });
    const guess = forecast(a).seconds, took = runUntil(f, () => { if (a.field && a.op === "spray") seen.push(s.progress("spray")); return !a.busy; }, 14000);
    console.log(`SPRAY ${rig}: guessed ${((guess / took) * 100).toFixed(0)}% of ${(took / 60).toFixed(0)} min, ${(seen.at(-1)! * 100).toFixed(1)}% covered`);
    expect(a.tool!.rig).toBe(RIGS[rig]); expect(seen.at(-1)).toBeGreaterThan(0.985); expect(s.done("spray")).toBe(true); expect(s.share(2)).toBe(1);
    expect(money - f.money).toBeGreaterThan(s.field.acres * CROPS.corn.spray.cost * 0.97); expect(money - f.money).toBeLessThan(s.field.acres * CROPS.corn.spray.cost * 1.05 + 160);
    expect(guess / took).toBeGreaterThan(0.85); expect(guess / took).toBeLessThan(1.15);
    // Nothing knocked down while at work. Coming and going is round the edge.
    expect(kinds(f).filter((k) => k % 1 === FLATTENS && k < 2).length).toBeLessThan(4);
    expect(f.jobFor(s)).toBe("harvest"); expect(f.whyNot("spray", s)).toBe("Already sprayed");
  });

  it("are drawn the same a slice at a time as all at once", () => {
    const { f, a } = farm(); weeds(f, "corner"); a.give({ kind: "spray", field: "corner" });
    runUntil(f, () => f.soil("corner").treated > 0, 20000); run(f, 300);
    const s = f.soil("corner"), n = 64, whole = new Uint8Array(n * n), bits = new Uint8Array(n * n), { center } = s.field, at = [center.x - 160, center.z - 160, 5, 5] as const;
    s.picture(whole, n, ...at); for (let j = 0; j < n; j += 4) s.picture(bits, n, ...at, j, j + 4);
    expect(bits).toEqual(whole); expect(new Set(whole).size).toBeGreaterThan(1);
  });

  it("can't be sprayed too early, too late or in the wind, and the season is remembered", () => {
    const { f } = farm(), s = f.soil("corner");
    weeds(f, "corner"); const { from, to } = f.sprayDays(s);
    f.jump(from - 1); expect(f.whyNot("spray", s)).toMatch(/No weeds up until/); f.jump(to + 1); expect(f.whyNot("spray", s)).toMatch(/too tall/); f.jump(from + 1); expect(f.whyNot("spray", s)).toBeNull();
    f.setWeather(true);
    let windy = 0, hours = 0;
    for (let d = dayOf(5, 10); d < dayOf(6, 20); d++) for (let h = 6; h < 20; h++) { f.jump(d, h * 60); hours++; if (f.tooWet("spray") === "Too windy to spray") windy++; }
    console.log(`SPRAY windy ${((windy / hours) * 100).toFixed(0)}% of daylight`);
    expect(windy / hours).toBeLessThan(0.25);
    f.setWeather(false); f.jump(from + 2, 600); f.tractors[0]!.give({ kind: "spray", field: "corner" });
    runUntil(f, () => s.progress("spray") > 0.3, 6000);
    const again = new Farm(); again.unpack(f.pack()); const q = again.soil("corner");
    expect(q.progress("spray")).toBeCloseTo(s.progress("spray"), 6); expect(q.weeds(200)).toBeCloseTo(s.weeds(200), 6);
    runUntil(again, () => !again.tractors[0]!.busy, 12000); expect(q.done("spray")).toBe(true);
    // A crop that was up before there were weeds is clean.
    const old = f.pack(); for (const x of old.soils) { delete (x as Record<string, unknown>).sprayed; delete (x as Record<string, unknown>).sprayedAt; delete (x as Record<string, unknown>).rough; }
    const was = new Farm(); was.unpack(old); expect(was.soil("corner").weeds(250)).toBe(0);
  });
});

describe("hauling and fuel", () => {
  it.each(["corner", "middle"] as const)("a grain cart keeps up with a combine on the %s field, and nothing's spilled", (id) => {
    const { f } = farm(), g = f.tractors.find((t) => t.combine)!, [cart, t] = buy(f, "cart", "duals") as [Tool, Tractor], s = f.soil(id);
    plantNow(f, id, dayOf(5, 1)); f.jump(dayOf(10, 18), 480); g.fuel = g.spec.tankGal;
    g.give({ kind: "harvest", field: id }); t.give({ kind: "haul", field: id, to: 4 });
    let near = 99, rode = 0;
    const took = runUntil(f, () => { if (t.tool === cart && !g.pouring) near = Math.min(near, gap(cart.pose, g.pose)); if (g.pouring && g.speed > 0.5) rode += 0.05; return !g.busy && !t.busy; }, 26000);
    const held = f.stored + cart.grain + g.tool!.grain;
    console.log(`CART ${id}: ${(took / 60).toFixed(0)} min, poured ${rode.toFixed(0)}s on the go, nearest ${near.toFixed(1)} m`);
    expect(t.tool).toBe(cart); expect(s.share(2)).toBe(0); expect(held).toBeCloseTo(s.picked, 0); expect(rode).toBeGreaterThan(60);
  });

  it("the pickup hauls a bin to the elevator with its trailer", () => {
    const { f } = farm(), [, truck] = buy(f, "trailer", "pickup") as [Tool, Tractor], bins = f.buildings.find((b) => b.kind === "bins")!;
    bins.grain = 1000; const money = f.money;
    truck.give({ kind: "sell", from: bins.id });
    const guess = forecast(truck).seconds; let hits = 0, top = 0;
    const took = runUntil(f, () => { if (f.roads.poseBlocked(truck.pose, 1)) hits++; top = Math.max(top, truck.speed); return !truck.busy; }, 9000);
    console.log(`TRUCK sold 1000 bu in ${(took / 60).toFixed(1)} min, guessed ${((guess / took) * 100).toFixed(0)}%, top ${(top * 2.237).toFixed(0)} mph`);
    expect(bins.grain).toBeLessThan(0.1); expect(f.sold).toBeCloseTo(1000, 0); expect(f.money - money).toBeGreaterThan(1000 * price(f.day) * 0.97 - 100); expect(hits).toBe(0); expect(top).toBeGreaterThan(11);
  });

  it.each(["plow", "harvest"] as const)("the pickup brings fuel by itself when a machine runs low at %s", (kind) => {
    const { f, a } = farm(), t = kind === "plow" ? a : f.tractors.find((q) => q.combine)!, [truck] = buy(f, "pickup") as [Tractor];
    if (kind === "harvest") { plantNow(f, "back", dayOf(5, 1)); f.jump(dayOf(10, 18), 480); }
    t.fuel = t.spec.tankGal * 0.2; t.give({ kind, field: "back" });
    let far = 0, near = 99;
    runUntil(f, () => { if (truck.work?.label.startsWith("Filling up")) { near = Math.min(near, gap(truck.pose, t.pose)); far = Math.max(far, gap(t.pose, f.buildings[1]!)); return t.fuel > t.spec.tankGal * 0.95; } return false; }, 14000);
    expect(t.fuel).toBeGreaterThan(t.spec.tankGal * 0.9); expect(near).toBeLessThan(9); expect(far).toBeGreaterThan(60); expect(truck.bed).toBeLessThan(BED_TANK);
    expect(runUntil(f, () => t.field !== null && t.speed > 1, 600)).toBeLessThan(600);
    runUntil(f, idle(truck), 2500); expect(f.atHome(truck)).toBe(true);
  });

  it("goes to one that's run dry, or any you point it at, and picks the job up again after loading", () => {
    const { f, a, b } = farm(), [truck] = buy(f, "pickup") as [Tractor];
    a.give({ kind: "move", x: 90, z: -120 }); runUntil(f, idle(a), 900); a.fuel = 0.001; a.give({ kind: "move", x: 100, z: -140 });
    run(f, 20); expect(truck.order?.kind).toBe("refill");
    const again = new Farm(); again.unpack(f.pack()); const [a2, t2] = [again.tractors[0]!, again.tractors.find((t) => t.truck)!];
    runUntil(again, () => a2.fuel > 40, 2500); expect(a2.fuel).toBeGreaterThan(40); expect(t2.bed).toBeGreaterThan(10);
    b.fuel = 10; truck.stop(); truck.give({ kind: "refill", who: b.id }); runUntil(f, idle(truck), 2500); expect(b.fuel).toBeGreaterThan(b.spec.tankGal * 0.95);
  });

  it("farms from before any of this open, with the new tools somewhere clear", () => {
    const { f, a } = farm(); a.give({ kind: "plant", field: "corner", crop: "wheat" });
    const old = f.pack(); old.tools = old.tools.filter((p) => p.id < 90); a.home = { x: -55.5, z: 0, h: 0 };
    old.tools[0]!.pose = { ...old.tools[0]!.pose, z: 0 }; old.tools[0]!.home = { x: -55.5, z: 0, h: 0 };
    const g = new Farm(); g.unpack(old);
    expect(g.tools.length).toBe(9);
    const drill = g.tools.find((p) => p.kind === "drill")!; expect(gap(drill.pose, g.tools[0]!.pose)).toBeGreaterThan(3); expect(g.whyNotHome(drill, drill.home)).toBeNull();
    expect(WHEAT.spray.cost).toBeGreaterThan(0);
  });
});
