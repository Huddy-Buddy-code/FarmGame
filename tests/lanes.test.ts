/** Wagons use the lanes and entrances instead of cutting across the grass and ditches. */
import { expect, it } from "vitest";
import { overlap } from "../src/game/buildings";
import type { Box } from "../src/game/buildings";
import { YARD } from "../src/game/config";
import { dayOf } from "../src/game/crops/crop";
import { LANDINGS, depthInRoad, fieldAt, inDitch } from "../src/game/land/land";
import { farm, gap, plantNow, runUntil } from "./help/help";

it.each(["corner", "middle"])("hauls from the %s field by its entrance, and waits on the gravel", (id) => {
  const { f, a } = farm(), g = f.tractors[2]!;
  plantNow(f, id, dayOf(5, 1)); f.day = dayOf(10, 20);
  g.give({ kind: "harvest", field: id }); a.give({ kind: "haul", field: id, to: 4 });
  let grass = 0, ditch = 0, waits = 0, onGravel = 0, touching = 0;
  runUntil(f, () => {
    const p = a.pose, go = Math.abs(a.speed) * 0.05, yard = p.x > YARD.x0 - 5 && p.x < YARD.x1 + 5 && p.z > YARD.z0 && p.z < YARD.z1;
    if (!fieldAt(p.x, p.z) && depthInRoad(p) < -1 && !yard) { grass += go; if (inDitch(p)) ditch += go; }
    if (a.waiting?.endsWith("to fill up") && !a.speed) { waits++; if (LANDINGS[id]!.some((q) => gap(q, p) < 8)) onGravel++; }
    const boxes: [typeof p, Box][] = [[p, [-1.3, -1.3, 3.8, 1.3]], ...(a.tool?.kind === "wagon" ? [[a.tool.pose, [-2.3, -1.25, 4.6, 1.25]] as [typeof p, Box]] : [])];
    if (boxes.some(([q, box]) => overlap(g.pose, [3.2, -1.7, 4.9, 1.7], q, box) || overlap(g.pose, [-5.6, -1.5, 3.2, 1.5], q, box))) touching++;
    return !a.busy && !g.busy;
  }, 30000);
  console.log(`${id}: ${grass.toFixed(0)} m on grass, ${ditch.toFixed(0)} in ditches, ${Math.round((onGravel / waits) * 100)}% of waiting on gravel`);
  expect(f.soil(id).share(0)).toBeCloseTo(1, 2);
  expect(grass).toBeLessThan(900);
  expect(ditch).toBeLessThan(40);
  expect(onGravel / waits).toBeGreaterThan(0.9);
  expect(touching).toBe(0);
}, 60_000);
