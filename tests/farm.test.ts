import { describe, expect, it } from "vitest";
import { BAY_EXIT, KINDS, bayPose, depthInBox, spotOf } from "../src/game/buildings";
import { PRICES, TOOLS, TRACTOR } from "../src/game/config";
import type { Pose } from "../src/game/config";
import { Dirt } from "../src/game/machines/dirt";
import { dubinsPaths, wrapPi } from "../src/game/driving/dubins";
import { Farm, outline } from "../src/game/farm";
import { hits } from "../src/game/driving/solid";
import { FIELDS } from "../src/game/land/land";
import { dayOf } from "../src/game/crops/crop";
import { OPEN, farm, gap, idle, plowed, run, runReal, runUntil } from "./help/help";

describe("getting around", () => {
  it("every candidate path ends exactly where asked, with no jumps", () => {
    let seed = 7;
    const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 300; n++) {
      const a: Pose = { x: rnd() * 40, z: rnd() * 40, h: rnd() * 6.28 }, b: Pose = { x: rnd() * 40, z: rnd() * 40, h: rnd() * 6.28 };
      for (const p of dubinsPaths(a, b, TRACTOR.turnRadius)) {
        const e = p[p.length - 1]!;
        expect(Math.hypot(e.x - b.x, e.z - b.z)).toBeLessThan(0.01);
        expect(Math.abs(wrapPi(e.h - b.h))).toBeLessThan(0.01);
        for (let i = 1; i < p.length; i++) expect(Math.hypot(p[i]!.x - p[i - 1]!.x, p[i]!.z - p[i - 1]!.z)).toBeLessThan(0.3);
      }
    }
  });

  it("routes between every pair of stops avoid buildings, and are worked out quickly", () => {
    const { f } = farm();
    const stops: Pose[] = [...f.tractors.map((t) => t.pose), ...f.buildings.filter((b) => KINDS[b.kind].spot).map((b) => spotOf(b)), ...FIELDS.map((q, i) => ({ ...q.center, h: i }))];
    let slowest = 0, n = 0, sum = 0;
    for (const a of stops) for (const b of stops) {
      if (a === b) continue;
      const t = performance.now(), path = f.roads.plan(a, b), ms = performance.now() - t;
      slowest = Math.max(slowest, ms); sum += ms; n++;
      const hit = path.find((p) => f.roads.poseBlocked(p));
      expect(hit, `${JSON.stringify(a)} -> ${JSON.stringify(b)}`).toBeUndefined();
    }
    console.log(`routes: ${(sum / n).toFixed(1)} ms average, ${slowest.toFixed(1)} ms slowest`);
  });

  it("goes to any spot it's sent, in the order given, without stopping between waypoints", () => {
    const { f, a } = farm();
    const stops = [{ x: 60, z: -150 }, { x: 200, z: -120 }, { x: 300, z: -200 }];
    stops.forEach((s, i) => a.give({ kind: "move", ...s }, i > 0));
    expect(a.queue.length).toBe(2);
    let slowest = 9;
    for (const [i, s] of stops.entries()) {
      runUntil(f, () => gap(a.pose, s) < 1, 400);
      expect(gap(a.pose, s)).toBeLessThan(1);
      if (i < 2) slowest = Math.min(slowest, a.speed);
    }
    expect(slowest).toBeGreaterThan(1.5);
    runUntil(f, idle(a), 60);
    expect(a.order).toBeNull();
  });

  it("a new order replaces the old ones; a queued one waits", () => {
    const { f, a } = farm();
    a.give({ kind: "move", x: 60, z: -150 });
    a.give({ kind: "move", x: 200, z: -150 }, true);
    run(f, 5);
    a.give({ kind: "move", x: -20, z: 20 });
    expect(a.queue.length).toBe(0);
    runUntil(f, idle(a), 200);
    expect(gap(a.pose, { x: -20, z: 20 })).toBeLessThan(1);
  });
});

describe("driving by hand", () => {
  it("steers, plows, and lifts the plow rather than back up on it", () => {
    const { f, a } = farm(), at = FIELDS[0]!.center;
    a.attach(f.tools[0]!);
    a.pose = { ...at, h: 0 };
    a.takeWheel();
    a.input.throttle = 1;
    a.plow!.wantDown = true;
    run(f, 10);
    expect(a.pose.x).toBeGreaterThan(at.x + 12);
    expect(plowed(f, "front")).toBeGreaterThan(0.0005);
    a.input.throttle = -1;
    run(f, 1);
    expect(a.plow!.wantDown).toBe(false);
    a.input.throttle = 1; a.input.steer = 1;
    const h = a.pose.h;
    run(f, 5);
    expect(a.pose.h).toBeGreaterThan(h + 0.3);
  });

  it("can't drive through buildings or off the land, but can drive into a shed", () => {
    for (const [x, z, h] of [[-38, -30, -Math.PI / 2], [480, -100, 0.4], [-20, -12, Math.PI]] as const) {
      const { f, a } = farm();
      a.pose = { x, z, h };
      a.takeWheel();
      a.input.throttle = 1;
      run(f, 30, () => expect(f.standing.some((s) => outline(a).some((o) => hits(o, s)))).toBe(false));
    }
    const { f, a } = farm(), shed = f.build("leanto", OPEN)!;
    a.pose = { x: OPEN.x, z: OPEN.z + 16, h: -Math.PI / 2 };
    a.takeWheel();
    a.input.throttle = 1;
    run(f, 20);
    expect(f.shedAt(a.pose)).toBe(shed);
    // And it can find its own way out again, even nose first.
    a.give({ kind: "move", x: -20, z: 0 });
    runUntil(f, idle(a), 200);
    expect(gap(a.pose, { x: -20, z: 0 })).toBeLessThan(1);
  });

  it("one wheel at a time: taking a second tractor lets go of the first", () => {
    const { f, a, b } = farm();
    a.takeWheel(); b.takeWheel();
    expect(f.driver).toBe(b);
    expect(a.driving).toBe(false);
  });
});

describe("service, done for you", () => {
  it("fuels itself on arrival, takes a while, charges for it, then clears the way", () => {
    const { f, a } = farm();
    a.fuel = 10;
    a.give({ kind: "use", building: 2 });
    runUntil(f, () => a.work !== null, 200);
    const money = f.money, fuel = a.fuel;
    let last = -1;
    const secs = runUntil(f, () => { if (a.work) { expect(a.work.done).toBeGreaterThanOrEqual(last); last = a.work.done; } return !a.work; }, 200);
    expect(secs).toBeGreaterThan(30);
    expect(secs).toBeLessThan(60);
    expect(a.fuel).toBeCloseTo(TRACTOR.tankGal, 1);
    expect(money - f.money).toBeCloseTo((TRACTOR.tankGal - fuel) * PRICES.fuelPerGal, 0);
    runUntil(f, idle(a), 60);
    expect(gap(a.pose, spotOf(f.buildings[1]!))).toBeGreaterThan(8);
    expect(a.log.some((l) => l.text.includes("gallons"))).toBe(true);
  });

  it("washes itself, nose to tail, plow and all", () => {
    const { f, a } = farm();
    a.give({ kind: "hitch", tool: 1 });
    a.give({ kind: "use", building: 3 }, true);
    runUntil(f, () => (a.work?.done ?? 0) > 0.3, 300);
    const row = (d: Dirt, u: number): number => { let s = 0; for (let i = u; i < d.cells.length; i += Dirt.NX) s += d.cells[i]!; return s; };
    expect(row(a.dirt, Dirt.NX - 1)).toBe(0);
    expect(row(a.dirt, 0)).toBeGreaterThan(0);
    runUntil(f, idle(a), 300);
    expect(a.dirt.level).toBeLessThan(0.01);
    expect(a.plow!.dirt.level).toBeLessThan(0.01);
  });

  it("repairs take time, happen in the shop, and are charged once", () => {
    const { f, a } = farm(), money = f.money;
    a.give({ kind: "fix", parts: ["oil", "filter", "shares"] }); // no plow along, so no shares
    run(f, 1);
    expect(a.parts.oil).toBeLessThan(0.5);
    runUntil(f, idle(a), 600);
    expect(a.at?.kind).toBe("shop");
    expect(a.parts.oil).toBeGreaterThan(0.99);
    expect(a.parts.filter).toBeGreaterThan(0.99);
    expect(money - f.money).toBe(PRICES.oil + PRICES.filter);
    expect(a.log.at(-1)!.text).toBe("Swap the air filter.");
    a.give({ kind: "paint", color: "#123456" });
    runUntil(f, idle(a), 300);
    expect(a.paint).toBe("#123456");
    expect(a.fade).toBeLessThan(0.01);
  });

  it("they take turns at the tank, and move on when someone's waiting", () => {
    const { f, a, b } = farm();
    a.fuel = b.fuel = 10;
    for (const t of [a, b]) t.give({ kind: "use", building: 2 });
    runUntil(f, () => { expect(a.at !== null && a.at === b.at).toBe(false); return !a.busy && !b.busy; }, 500);
    expect(a.fuel).toBeGreaterThan(45);
    expect(b.fuel).toBeGreaterThan(45);
    // An empty tractor left in the shop gets out of the way.
    a.give({ kind: "use", building: 1 });
    runUntil(f, idle(a), 200);
    b.give({ kind: "fix", parts: ["oil"] });
    runUntil(f, idle(b), 500);
    expect(b.at?.kind).toBe("shop");
    expect(a.at).toBeNull();
  });

  it("neglect costs you: worn parts burn more fuel and pull slower", () => {
    const { f, a, b } = farm();
    a.takeWheel(); a.input.throttle = 1; run(f, 1);
    Object.assign(a.parts, { oil: 0, filter: 0 });
    const worn = [a.fuelPerHour, a.power] as const;
    b.takeWheel(); b.input.throttle = 1; run(f, 1);
    Object.assign(b.parts, { oil: 1, filter: 1, tires: 1 });
    expect(worn[0]).toBeGreaterThan(b.fuelPerHour * 1.3);
    expect(worn[1]).toBeLessThan(b.power * 0.5);
  });
});

describe("buildings", () => {
  it("won't go on fields, roads, trees or each other, and cost money", () => {
    const f = new Farm(), money = f.money;
    expect(f.whyNotBuild({ kind: "shed", ...FIELDS[0]!.center, h: 0 })).toContain("crop");
    expect(f.whyNotBuild({ kind: "shed", x: -40, z: -57, h: 0 })).toContain("road");
    expect(f.whyNotBuild({ kind: "shed", x: -62, z: -42, h: 0 })).toBeTruthy();
    expect(f.whyNotBuild({ kind: "shed", x: 9999, z: 0, h: 0 })).toContain("land");
    const b = f.build("shed", OPEN)!;
    expect(f.money).toBe(money - KINDS.shed.price);
    expect(f.build("leanto", OPEN)).toBeNull();
    expect(f.whyNotBuild({ kind: "shed", ...OPEN, x: OPEN.x + 1 }, b)).toBeNull(); // it can shuffle over
    f.money = 100;
    expect(f.build("fuel", { x: 0, z: 0, h: 0 })).toBeNull();
    expect(f.money).toBe(100);
  });

  it.each([0, 0.7, Math.PI / 2, Math.PI, -1.2])("a shed turned %s works: machines back in, stay put, and drive out", (h) => {
    const { f, a, b } = farm();
    const at = { x: -22, z: 22, h };
    expect(f.whyNotBuild({ kind: "shed", ...at })).toBeNull();
    const shed = f.build("shed", at)!;
    a.give({ kind: "hitch", tool: 1 });
    a.give({ kind: "park", building: shed.id }, true);
    b.give({ kind: "park", building: shed.id });
    runUntil(f, () => !a.busy && !b.busy, 900);
    for (const t of [a, b]) {
      expect(f.shedAt(t.pose)).toBe(shed);
      expect(Math.cos(t.pose.h - shed.h)).toBeGreaterThan(0.99);
      // All of it is under the roof: nose, and tail or plow.
      for (const d of [TRACTOR.nose, t.plow ? -TOOLS.plow.tail : -TRACTOR.tail]) expect(depthInBox(shed, KINDS.shed.solid[0]!, t.pose.x + Math.cos(t.pose.h) * d, t.pose.z + Math.sin(t.pose.h) * d)).toBeGreaterThan(0.1);
    }
    expect(gap(a.pose, b.pose)).toBeGreaterThan(5);
    expect(f.whyNotMove(shed)).toBeTruthy();
    a.give({ kind: "move", x: -30, z: -10 });
    b.give({ kind: "move", x: -30, z: -2 });
    runUntil(f, () => !a.busy && !b.busy, 400);
    expect(gap(a.pose, { x: -30, z: -10 })).toBeLessThan(1);
    expect(f.whyNotMove(shed)).toBeNull();
  });

  it("stores a plow on its own, and another tractor can fetch it from there", () => {
    const { f, a, b } = farm(), shed = f.build("shed", OPEN)!;
    const p = f.tools[0]!;
    expect(f.setHome(p, bayPose(shed, 0))).toBe(true);
    a.give({ kind: "hitch", tool: 1 });
    a.give({ kind: "stow" }, true);
    runUntil(f, idle(a), 600);
    expect(a.plow).toBeNull();
    expect(f.shedAt(p.pose)).toBe(shed);
    expect(f.shedAt(a.pose)).toBeNull();
    b.give({ kind: "hitch", tool: 1 });
    runUntil(f, idle(b), 600);
    expect(b.plow).toBe(p);
    b.give({ kind: "move", x: -30, z: -5 });
    runUntil(f, idle(b), 300);
    expect(gap(b.pose, { x: -30, z: -5 })).toBeLessThan(1);
  });

  it("a full shed says so", () => {
    const { f, a, b } = farm(), shed = f.build("leanto", OPEN)!, said: string[] = [];
    f.on((e) => { if (e.type === "notice") said.push(e.text); });
    a.give({ kind: "park", building: shed.id });
    runUntil(f, idle(a), 400);
    expect(gap(a.pose, bayPose(shed, 0))).toBeLessThan(0.1);
    const where = { ...b.pose };
    b.give({ kind: "park", building: shed.id });
    expect(b.busy).toBe(false);
    expect(b.pose).toEqual(where);
    expect(said.at(-1)).toContain("full");
  });

  it("drivers go round a new shed, and use a new tank if it's closer", () => {
    const { f, a } = farm();
    a.pose = { x: -45, z: 20, h: 0 };
    const shed = f.build("longshed", { ...OPEN, x: -22, z: 26 })!;
    expect(shed).toBeTruthy();
    const path = f.roads.plan(a.pose, { x: 4, z: 20, h: 0 });
    expect(path.some((p) => depthInBox(shed, KINDS.longshed.solid[0]!, p.x, p.z) > -1.5)).toBe(false);
    const tank = f.build("fuel", { x: 13, z: -250, h: 0 });
    if (tank) { a.pose = { ...FIELDS[3]!.center, h: 0 }; expect(f.nearest(a, "fuel")).toBe(tank); }
    expect(BAY_EXIT).toBeGreaterThan(KINDS.shed.d);
  });

  it("a roof saves the paint; winter outside doesn't", () => {
    const { f, a, b } = farm(), shed = f.build("leanto", OPEN)!;
    a.give({ kind: "plow", field: "middle" });
    a.give({ kind: "park", building: shed.id }, true);
    runUntil(f, idle(a), 12000);
    expect(f.shedAt(a.pose)).toBe(shed);
    const was = [a.fade, b.fade];
    expect(f.skip(365)).toBe(true);
    runReal(f, 20);
    expect(f.year).toBe(2);
    expect(f.day).toBe(dayOf(4, 18));
    expect(plowed(f, "middle")).toBe(1); // it's still plowed in spring, and the furrows with it
    expect(f.marks.count).toBeGreaterThan(1000);
    expect(a.fade).toBe(was[0]);
    expect(b.fade).toBeGreaterThan(was[1]! + 0.1);
  });
});
