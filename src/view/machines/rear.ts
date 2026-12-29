/** The back end the tractors share: axle, lift, drawbar, power shaft and hose couplers. Tail lights too. */
import type { Kit } from "../kit";
import { BLACK, CAST, IRON, STEEL } from "./machines";
import { DARK, PLASTIC, SILVER } from "./shapes";
import { slowSign } from "./sign";

/**
 * `axle`: how high the back axle is. `room`: from the middle out to the tires. `top`: how high the lift's cross shaft is,
 * just under whatever sits above it. `sign`: where the slow-vehicle sign goes. Everything stays ahead of where implements hitch.
 */
export function backEnd(k: Kit, axle: number, room: number, top: number, sign: [x: number, y: number, z: number]): void {
  // Gearbox casting with ribs and bolts, and the axle housings flaring out of it.
  k.round(0.3, top - 0.6, 0.42, 0.04, CAST, { at: [-0.36, (top + 0.6) / 2, 0] }, IRON).round(0.08, 0.34, 0.34, 0.03, "#2b2e30", { at: [-0.53, 0.78, 0] }, IRON);
  for (const s of [1, -1]) {
    k.tube(0.13, 0.21, room - 0.2, CAST, { at: [0, axle, s * (room + 0.2) / 2], rot: [s * Math.PI / 2, 0, 0] }, IRON).tube(0.24, 0.24, 0.05, "#2b2e30", { at: [0, axle, s * 0.24], rot: [Math.PI / 2, 0, 0] }, IRON, 20);
    for (let i = 0; i < 3; i++) k.box(0.05, top - 0.68, 0.018, CAST, { at: [-0.52, (top + 0.62) / 2, s * (0.09 + i * 0.05)] }, IRON);
    for (const y of [0.66, 0.78, 0.9]) k.tube(0.013, 0.013, 0.03, "#8b8b86", { at: [-0.575, y, s * 0.145], rot: [0, 0, Math.PI / 2] }, STEEL, 6);
    // Lift: a cross shaft with an arm each side, and a ram pushing it up.
    k.bar([-0.42, top, s * 0.28], [-0.68, top - 0.02, s * 0.29], 0.04, "#2b2e30", IRON).bar([-0.67, top - 0.02, s * 0.29], [-0.6, 0.58, s * 0.33], 0.018, "#9a9c9c", STEEL);
    k.bar([-0.36, 0.62, s * 0.33], [-0.5, top - 0.26, s * 0.33], 0.045, "#2b2e30", IRON, 12).bar([-0.5, top - 0.26, s * 0.33], [-0.56, top - 0.04, s * 0.33], 0.024, SILVER, STEEL, 10);
  }
  k.tube(0.05, 0.05, 0.72, "#55585a", { at: [-0.42, top, 0], rot: [Math.PI / 2, 0, 0] }, STEEL);
  // Bracket for the top link.
  for (const s of [1, -1]) k.box(0.12, 0.16, 0.02, "#2b2e30", { at: [-0.54, top - 0.06, s * 0.045] }, IRON);
  k.tube(0.016, 0.016, 0.14, SILVER, { at: [-0.56, top - 0.07, 0], rot: [Math.PI / 2, 0, 0] }, STEEL, 8);
  // Power shaft, splined, under its guard.
  k.tube(0.034, 0.034, 0.17, SILVER, { at: [-0.63, 0.72, 0], rot: [0, 0, Math.PI / 2] }, STEEL, 8).tube(0.055, 0.055, 0.04, "#2b2e30", { at: [-0.57, 0.72, 0], rot: [0, 0, Math.PI / 2] }, IRON);
  k.box(0.17, 0.015, 0.22, BLACK, { at: [-0.65, 0.83, 0] }, PLASTIC); for (const s of [1, -1]) k.box(0.17, 0.1, 0.015, BLACK, { at: [-0.65, 0.785, s * 0.11] }, PLASTIC);
  // Drawbar with its hanger, and a pin through the fork at the end.
  k.box(0.8, 0.06, 0.12, CAST, { at: [-0.52, 0.42, 0] }, IRON).box(0.16, 0.03, 0.1, CAST, { at: [-0.84, 0.51, 0] }, IRON).box(0.04, 0.09, 0.1, CAST, { at: [-0.77, 0.47, 0] }, IRON).tube(0.018, 0.018, 0.2, SILVER, { at: [-0.87, 0.48, 0] }, STEEL, 8).tube(0.032, 0.032, 0.02, SILVER, { at: [-0.87, 0.585, 0] }, STEEL, 10);
  k.box(0.1, 0.05, 0.44, "#2b2e30", { at: [-0.44, 0.365, 0] }, IRON); for (const s of [1, -1]) k.box(0.1, 0.3, 0.04, "#2b2e30", { at: [-0.44, 0.5, s * 0.2] }, IRON);
  // Hose couplers: two rows in a block, each pair with its own color.
  const CAPS = ["#b3261a", "#2f6f9f", "#3e7a45", "#d9a032"], cy = top - 0.2;
  k.round(0.11, 0.21, 0.32, 0.02, "#2b2e30", { at: [-0.6, cy, 0] }, IRON);
  CAPS.forEach((hex, i) => { for (const [row, y] of [[0, cy + 0.05], [1, cy - 0.05]] as const) { const z = -0.114 + i * 0.076; k.tube(0.027, 0.027, 0.05, SILVER, { at: [-0.67, y, z], rot: [0, 0, Math.PI / 2] }, STEEL, 10).tube(0.03, 0.03, 0.022, hex, { at: [-0.7 - row * 0.004, y, z], rot: [0, 0, Math.PI / 2] }, { rough: 0.4 }, 12); } });
  // Socket for trailer lights, and a bundle of hoses down into the casting.
  k.tube(0.04, 0.04, 0.05, BLACK, { at: [-0.58, 0.98, 0.215], rot: [0, 0, Math.PI / 2] }, PLASTIC, 12).box(0.012, 0.075, 0.075, "#55585a", { at: [-0.61, 0.98, 0.215] }, STEEL);
  for (const z of [-0.2, -0.235]) k.bar([-0.56, cy, z + 0.05], [-0.6, cy - 0.1, z], 0.013, BLACK, PLASTIC, 6).bar([-0.6, cy - 0.1, z], [-0.5, 0.66, z], 0.013, BLACK, PLASTIC, 6);
  // The sign, on a post up from the casting.
  const [x, y, z] = sign;
  k.bar([-0.44, top - 0.02, z], [x + 0.03, y - 0.12, z], 0.014, DARK, IRON).box(0.02, 0.3, 0.05, DARK, { at: [x + 0.012, y, z] }, IRON); slowSign(k, x, y, z, 0.18);
}

/** Tail lights set in a housing on each fender: red, with an amber turn signal outside it and a reflector below. `x`, `y`, `z`: the red one's middle. */
export function tailLights(k: Kit, x: number, y: number, z: number): void {
  for (const s of [1, -1]) {
    k.round(0.06, 0.14, 0.44, 0.02, "#0d0e0f", { at: [x + 0.03, y, s * (z + 0.05)] }, PLASTIC);
    k.box(0.04, 0.09, 0.2, "#a11d16", { at: [x + 0.002, y, s * z] }, { rough: 0.15 }).box(0.04, 0.09, 0.1, "#e58a1c", { at: [x + 0.002, y, s * (z + 0.17)] }, { rough: 0.15 }).box(0.036, 0.02, 0.36, "#d8d5cb", { at: [x + 0.004, y - 0.058, s * (z + 0.05)] }, { rough: 0.15 });
  }
}
