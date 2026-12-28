/** The combine emptying its tank into a wagon that drives alongside. */
import { expect, it } from "vitest";
import { overlap } from "../src/game/buildings";
import type { Box } from "../src/game/buildings";
import { AUGER, ROLLING } from "../src/game/config";
import { dayOf } from "../src/game/crops/crop";
import { farm, gap, plantNow, runUntil } from "./help/help";

it("unloads on the go, and the wagon keeps well clear of the row ends and the turns", () => {
  const { f, a } = farm(), g = f.tractors[2]!, s = f.soil("front");
  plantNow(f, "front", dayOf(5, 1)); f.day = dayOf(10, 20);
  g.give({ kind: "harvest", field: "front" }); a.give({ kind: "haul", field: "front", to: 4 });
  let moving = 0, stopped = 0, rides = 0, was = false, touching = 0, full = 0, waited = 0, signals = 0;
  runUntil(f, () => {
    if (g.pouring && g.server) { if (g.speed > 0.3) moving++; else stopped++; }
    const riding = a.ready && g.pouring, m = g.meet;
    if (riding && !was) { rides++; expect(g.tool!.grain / g.tool!.room).toBeGreaterThan(0.55); }
    was = riding;
    if (g.signaling) { signals++; expect(g.tool!.grain).toBeGreaterThan(0); }
    if (riding) {
      expect(g.signaling).toBe(true);
      expect(gap(a.tool!.pose, { x: g.pose.x + Math.cos(g.pose.h) * AUGER.ahead + Math.sin(g.pose.h) * AUGER.side, z: g.pose.z + Math.sin(g.pose.h) * AUGER.ahead - Math.cos(g.pose.h) * AUGER.side })).toBeLessThan(1.7);
      // The nose never gets near the end of the corn.
      const end = m!.stop + ROLLING.end + 3.8, at = (a.pose.x - m!.start.x) * Math.cos(m!.start.h) + (a.pose.z - m!.start.z) * Math.sin(m!.start.h);
      expect(end - at - 3.8).toBeGreaterThan(ROLLING.end - 1);
    }
    // While the combine turns between rows, the wagon is standing off, not following.
    if (a.waiting?.startsWith("Giving")) { expect(a.speed).toBe(0); if (!g.cutting && g.pass) expect(gap(a.pose, g.pose)).toBeGreaterThan(15); }
    if (g.waiting) waited += 0.05;
    if (g.waiting?.startsWith("Full")) full++;
    const boxes: [typeof a.pose, Box][] = [[a.pose, [-1.3, -1.3, 3.8, 1.3]], ...(a.tool?.kind === "wagon" ? [[a.tool.pose, [-2.3, -1.25, 4.6, 1.25]] as [typeof a.pose, Box]] : [])];
    if (boxes.some(([p, box]) => overlap(g.pose, [3.2, -1.7, 4.9, 1.7], p, box) || overlap(g.pose, [-5.6, -1.5, 3.2, 1.5], p, box))) touching++;
    return !a.busy && !g.busy;
  }, 30000);
  console.log(`front: ${rides} rides, ${Math.round((moving / (moving + stopped)) * 100)}% on the go, waited ${(waited / 60).toFixed(1)} min`);
  expect(s.share(2)).toBe(0);
  expect(signals).toBeGreaterThan(0); expect(g.signaling).toBe(false); // the beacons stop with the job
  expect(rides).toBeGreaterThan(8);
  expect(moving / (moving + stopped)).toBeGreaterThan(0.75);
  expect(touching).toBe(0);
  expect(full).toBe(0);
  expect(f.stored + a.tool!.grain).toBeGreaterThan(3000);
}, 60_000);
