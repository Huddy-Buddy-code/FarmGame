import { expect, it } from "vitest";
import { depthIn } from "../src/game/land/land";
import { ahead } from "../src/game/machines/tractor";
import { farm, idle, runUntil } from "./help/help";

it("turns round between rows in one go, without backing up or driving on the grass", () => {
  const { f, a } = farm(), soil = f.soil("corner");
  a.give({ kind: "plow", field: "corner" });
  let out = 0, rows = 0, was = a.pass, back = 0;
  runUntil(f, () => {
    if (a.pass !== was) { was = a.pass; if (a.pass && !a.pass.lap) rows++; }
    // Past the first row, so driving there doesn't count.
    if (rows > 1 && a.speed < -0.1) back++;
    if (rows > 1 && a.pass && !a.pass.lap) out = Math.max(out, -depthIn(soil.field, a.pose), -depthIn(soil.field, ahead(a.pose, a.spec.wheelbase)));
    return rows > 12 || idle(a)();
  }, 9000);
  expect(rows).toBeGreaterThan(12);
  expect(back).toBe(0);
  expect(out).toBeLessThan(1); // meters, at most a front wheel on the ragged edge
});
