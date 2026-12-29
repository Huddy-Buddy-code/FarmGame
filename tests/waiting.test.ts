import { describe, expect, it } from "vitest";
import { dayOf } from "../src/game/crops/crop";
import type { Farm } from "../src/game/farm";
import type { Tractor } from "../src/game/machines/tractor";
import { waitingOn } from "../src/ui/waiting";
import { farm, plantNow, run, runUntil } from "./help/help";

const why = (f: Farm, t: Tractor): string => { const w = waitingOn(f, t); return w ? [w.text, w.why].filter(Boolean).join(" | ") : ""; };

describe("what a machine is waiting on", () => {
  it("nothing to say about one that's working or parked", () => {
    const { f, a, b } = farm();
    a.give({ kind: "move", x: a.pose.x + 60, z: a.pose.z });
    run(f, 2);
    expect(waitingOn(f, a)).toBeNull();
    expect(waitingOn(f, b)).toBeNull();
  });

  it("no driver: says who's in which seat", () => {
    const { f, a, b } = farm(), g = f.tractors[2]!;
    f.crew.free = false;
    a.give({ kind: "plow", field: "corner" }); b.give({ kind: "plow", field: "middle" });
    g.give({ kind: "use", building: f.buildings.find((q) => q.kind === "shop")!.id });
    expect(why(f, g)).toMatch(/^Waiting for a driver \| .*Dale is on /);
    expect(why(f, g)).toContain("You're on ");
    expect(why(f, g)).toContain("hire more people");
  });

  it("a job for one person says so", () => {
    const { f, a, b } = farm();
    f.crew.free = false;
    a.give({ kind: "plow", field: "corner", by: 2 });
    b.give({ kind: "plow", field: "middle", by: 2 });
    expect(why(f, b)).toBe(`Waiting for a driver | This job is for Dale. Dale is on ${a.name}.`);
  });

  it("a tool someone else has: says who, and what they're doing with it", () => {
    const { f, a, b } = farm();
    for (const id of ["corner", "middle"]) { f.soil(id).begin("plow"); f.soil(id).finish("plow"); }
    f.day = dayOf(4, 25);
    a.give({ kind: "plant", field: "corner", crop: "corn" }); b.give({ kind: "plant", field: "middle", crop: "corn" });
    runUntil(f, () => a.field !== null && b.waiting !== null, 900);
    expect(waitingOn(f, b)!.on).toBe(a);
    expect(why(f, b)).toMatch(new RegExp(`^Waiting for a planter \\| ${a.name}: Planting the .* done\\.$`));
  });

  it("a wagon waiting on a combine that's stopped for the night says that, too", () => {
    const { f, a } = farm(), g = f.tractors[2]!;
    plantNow(f, "corner", dayOf(5, 1)); f.day = dayOf(10, 20);
    g.give({ kind: "harvest", field: "corner" }); a.give({ kind: "haul", field: "corner", to: 4 });
    runUntil(f, () => a.waiting === `Waiting for ${g.name} to fill up`, 900);
    expect(waitingOn(f, a)!.on).toBe(g);
    expect(why(f, a)).toContain(`${g.name}: Harvesting the corner`);
    f.crew.free = false; g.hand = f.crew.hands[0]!; a.hand = f.crew.hands[1]!; f.minutes = 19 * 60 + 5;
    runUntil(f, () => g.resting && a.waiting !== null, 900);
    expect(why(f, a)).toContain(`${g.name}: Stopped for the night. Back around 6:30 AM`);
  });

  it("face to face in rows side by side: each names the other, and they're past before long", () => {
    const { f, a, b } = farm();
    a.give({ kind: "plow", field: "corner" }); b.give({ kind: "plow", field: "corner" });
    const said = new Set<string>();
    let worst = 0, still = 0;
    for (let t = 0; t < 6000 && (a.busy || b.busy); t += 0.1) {
      f.update(0.1);
      still = a.stoppedFor === b && b.stoppedFor === a ? still + 0.1 : 0;
      worst = Math.max(worst, still);
      if (still > 1) said.add(why(f, a));
    }
    expect(a.busy || b.busy).toBe(false);
    expect([...said]).toEqual([`Waiting for ${b.name} to move | ${b.name}: Waiting for ${a.name} to move. They're in each other's way. One will squeeze past in a minute or so.`]);
    expect(worst).toBeLessThan(30);
  });
});
