import { describe, expect, it } from "vitest";
import { PRICES, TRACTOR } from "../src/game/config";
import { FIELDS, wooded } from "../src/game/land/land";
import { farm, furrows, gap, idle, plowed, rolled, run, runUntil } from "./help/help";

describe("plowing", () => {
  it("the fields are real sizes, and clear of woods", () => {
    for (const q of FIELDS) {
      const xs = q.poly.map((p) => p.x), zs = q.poly.map((p) => p.z), box = ((Math.max(...xs) - Math.min(...xs)) * (Math.max(...zs) - Math.min(...zs))) / 4046.86;
      expect(q.acres).toBeGreaterThan(8);
      expect(q.acres).toBeLessThanOrEqual(box + 0.01); // acres and meters agree: nothing is shrunk
      expect(q.acres).toBeGreaterThan(box * 0.7);
      for (const p of q.poly) expect(wooded(p.x, p.z)).toBe(false);
    }
  });

  it("two tractors share a field, never on the same row, and finish it faster", () => {
    const { f, a, b } = farm();
    for (const t of [a, b]) t.give({ kind: "plow", field: "middle" });
    let close = Infinity;
    const secs = runUntil(f, () => {
      const mine = f.soils.flatMap((s) => s.strips).filter((s) => s.by === a.id).length;
      expect(mine).toBeLessThanOrEqual(1);
      if (a.cutting && b.cutting) close = Math.min(close, gap(a.pose, b.pose));
      return !a.busy && !b.busy;
    }, 20000);
    console.log(`shared: ${(secs / 60).toFixed(0)} min, closest ${close.toFixed(1)} m, ${a.acres.toFixed(1)} + ${b.acres.toFixed(1)} acres`);
    expect(plowed(f, "middle")).toBeGreaterThan(0.985);
    expect(a.acres).toBeGreaterThan(3);
    expect(b.acres).toBeGreaterThan(3);
    expect(close).toBeGreaterThan(2.5);
  });

  it("a raised plow leaves the ground alone, going forward or back; tires still mark it", () => {
    const { f, a } = farm(), at = FIELDS[0]!.center;
    a.attach(f.tools[0]!); a.plow!.lift = 1;
    a.pose = { ...at, h: 0 };
    a.takeWheel();
    a.toggleTool(); a.input.throttle = 1;
    run(f, 6);
    a.toggleTool();
    runUntil(f, () => a.plow!.lift >= 0.35, 2);
    const before = furrows(f.marks), turned = plowed(f, "front");
    expect(turned).toBeGreaterThan(0.0004);
    let marks = rolled(f.marks);
    for (const [throttle, steer] of [[1, 0], [-1, 0], [-1, 0.4], [1, -0.6], [-1, 0]] as const) {
      a.input.throttle = throttle; a.input.steer = steer;
      run(f, 4, () => expect(a.cutting).toBeNull());
      expect(rolled(f.marks)).toBeGreaterThan(marks + 5);
      marks = rolled(f.marks);
    }
    expect(furrows(f.marks)).toBe(before);
    expect(plowed(f, "front")).toBe(turned);
  });

  it("stopping and re-ordering picks up where it left off", () => {
    const { f, a } = farm();
    a.give({ kind: "plow", field: "corner" });
    run(f, 1500);
    const half = plowed(f, "corner");
    expect(half).toBeGreaterThan(0.1);
    a.give({ kind: "use", building: 2 });
    runUntil(f, idle(a), 400);
    expect(a.fuel).toBeCloseTo(TRACTOR.tankGal, 0);
    expect(plowed(f, "corner")).toBeCloseTo(half, 2);
    a.give({ kind: "plow", field: "corner" });
    runUntil(f, idle(a), 9000);
    expect(plowed(f, "corner")).toBeGreaterThan(0.985);
  });

  it("a shared field isn't finished until the last tractor is, so its strip can't be left behind", () => {
    const { f, a, b } = farm(), s = f.soil("corner");
    for (const t of [a, b]) t.give({ kind: "plow", field: "corner" });
    runUntil(f, () => s.share(1) > 0.9 && (a.field !== s || b.field !== s), 30000);
    const last = a.field === s ? a : b;
    expect(last.field).toBe(s);
    last.stop();
    expect(s.share(0)).toBeGreaterThan(0.005);
    expect(f.whyNot("plow", s)).toBeNull();
    last.give({ kind: "plow", field: "corner" });
    runUntil(f, idle(last), 9000);
    expect(s.share(0)).toBe(0);
  });

  it("with no money for fuel it runs dry, and a can gets it moving", () => {
    const { f, a } = farm();
    f.money = 0; a.fuel = 3;
    a.give({ kind: "plow", field: "corner" });
    runUntil(f, () => a.stalled, 4000);
    expect(a.stalled).toBe(true);
    run(f, 10);
    const at = { ...a.pose };
    run(f, 5);
    expect(gap(a.pose, at)).toBeLessThan(0.1);
    a.rescue();
    expect(a.fuel).toBe(PRICES.fuelCanGal);
    expect(f.money).toBe(0);
    run(f, 60);
    expect(gap(a.pose, at)).toBeGreaterThan(5);
  });
});
