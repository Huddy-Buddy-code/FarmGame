import { expect, it } from "vitest";
import { depthIn } from "../src/game/land";
import { ahead } from "../src/game/tractor";
import { farm, idle, runUntil } from "./help";

it("turns round between rows without driving on the grass", () => {
  const { f, a } = farm(), soil = f.soil("corner");
  a.give({ kind: "plow", field: "corner" });
  let out = 0, rows = 0, was = a.pass;
  runUntil(f, () => {
    if (a.pass !== was) { was = a.pass; if (a.pass && !a.pass.lap) rows++; }
    // Past the first row, so driving there doesn't count.
    if (rows > 1 && a.pass && !a.pass.lap) out = Math.max(out, -depthIn(soil.field, a.pose), -depthIn(soil.field, ahead(a.pose, a.spec.wheelbase)));
    return rows > 12 || idle(a)();
  }, 9000);
  expect(rows).toBeGreaterThan(12);
  expect(out).toBeLessThan(1); // meters, at most a front wheel on the ragged edge
});
