/** Headers for wheat: a knife along the front, a reel that lays the stems over it, and a screw that feeds them in. Built like the corn headers, in the same place on the combine. */
import * as THREE from "three";
import type { Head } from "./harvest";
import { Kit } from "../kit";
import { CAST, IRON, PAINT, STEEL } from "./machines";
import { DARK, PLASTIC } from "./shapes";

const REEL = { x: 2.62, y: -0.3, r: 0.5 }, KNIFE = -1.2;

/** A stretch from `z0` to `z1`. `ends` says which sides are the header's own. */
function part(mat: THREE.Material, z0: number, z1: number, ends: number[], trim: string): { group: THREE.Group; screw: THREE.Mesh; reel: THREE.Mesh } {
  const k = new Kit(31), long = z1 - z0, mid = (z0 + z1) / 2, half = long / 2;
  // Back wall, the pan, and the knife with its guards.
  k.box(0.1, 0.86, long, "#ffffff", { at: [1.62, -0.72, mid] }, PAINT).box(0.16, 0.14, long, "#ffffff", { at: [1.62, -0.24, mid] }, PAINT).box(1.15, 0.05, long, "#aeb2b3", { at: [2.18, KNIFE + 0.06, mid], rot: [0, 0, -0.03] }, STEEL).box(0.07, 0.03, long, "#8b8f91", { at: [2.79, KNIFE, mid] }, STEEL);
  for (let z = z0 + 0.04; z < z1; z += 0.08) k.box(0.15, 0.022, 0.022, CAST, { at: [2.86, KNIFE, z] }, IRON);
  for (const s of ends) {
    const z = s > 0 ? z1 : z0;
    // The side, running out to a long point that parts the crop.
    k.box(1.35, 0.72, 0.06, "#ffffff", { at: [2.2, -0.82, z + s * 0.04] }, PAINT).add(new THREE.CylinderGeometry(0.02, 0.24, 1.25, 12).rotateZ(-Math.PI / 2), trim, { at: [3.35, -1.02, z + s * 0.05], rot: [0, 0, -0.12], scale: [1, 1, 0.4] }, trim === DARK ? PLASTIC : PAINT);
    k.bar([1.62, -0.2, z - s * 0.06], [REEL.x, REEL.y, z - s * 0.06], 0.045, "#ffffff", PAINT).bar([1.75, -0.6, z - s * 0.06], [2.25, -0.3, z - s * 0.06], 0.028, "#c5c8c9", STEEL);
  }
  const screw = new Kit(32).tube(0.14, 0.14, long, "#9da1a2", { at: [0, 0, mid], rot: [Math.PI / 2, 0, 0] }, STEEL);
  for (let z = z0 + 0.03; z < z1; z += 0.097) { const a = Math.abs(z) * 7; screw.box(0.36, 0.02, 0.09, "#b4b7b8", { at: [Math.cos(a) * 0.16, Math.sin(a) * 0.16, z], rot: [z > 0 ? 0.5 : -0.5, 0, a] }, STEEL); }
  const reel = new Kit(33).tube(0.055, 0.055, long - 0.1, CAST, { at: [0, 0, mid], rot: [Math.PI / 2, 0, 0] }, IRON);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    reel.tube(0.026, 0.026, long - 0.12, trim === DARK ? "#d9540f" : "#d8d3c4", { at: [c * REEL.r, s * REEL.r, mid], rot: [Math.PI / 2, 0, 0] }, PAINT, 8);
    for (const z of [-half + 0.08, 0, half - 0.08]) reel.bar([0, 0, mid + z], [c * REEL.r, s * REEL.r, mid + z], 0.018, CAST, IRON);
    // Fingers hang straight down whichever way it's turned, near enough.
    for (let z = z0 + 0.12; z < z1 - 0.06; z += 0.16) reel.box(0.014, 0.2, 0.014, "#2a2d2f", { at: [c * (REEL.r + 0.05) + s * 0.05, s * (REEL.r + 0.05) - c * 0.05, z], rot: [0, 0, a + 0.7] }, PLASTIC);
  }
  const group = new THREE.Group(), a = screw.build(mat), b = reel.build(mat);
  a.position.set(1.98, -0.86, 0); b.position.set(REEL.x, REEL.y, 0);
  group.add(k.build(mat), a, b);
  return { group, screw: a, reel: b };
}

export const smallGrain = (mat: THREE.Material): Head => {
  const { group, screw, reel } = part(mat, -1.7, 1.7, [-1, 1], "#ffffff");
  group.add(new Kit(34).box(1.75, 0.62, 1.05, "#ffffff", { at: [0.8, -0.38, 0], rot: [0, 0, -0.42] }, PAINT).build(mat));
  return { group, spin: [screw], reel: [reel] };
};

/** The big one's ends stand up for the road. */
export const bigGrain = (mat: THREE.Material): Head => {
  const HALF = 1.6, group = new THREE.Group(), mid = part(mat, -HALF, HALF, [], DARK), spin = [mid.screw], reel = [mid.reel], wings: { g: THREE.Group; s: number }[] = [];
  group.add(mid.group, new Kit(35).box(2.3, 0.72, 1.3, "#ffffff", { at: [0.5, -0.34, 0], rot: [0, 0, -0.36] }, PAINT).box(1.3, 0.1, 1.34, DARK, { at: [0.55, -0.04, 0], rot: [0, 0, -0.36] }, PLASTIC).build(mat));
  for (const s of [1, -1]) {
    const g = new THREE.Group(), p = part(mat, s > 0 ? HALF : -2 * HALF, s > 0 ? 2 * HALF : -HALF, [s], DARK);
    p.group.position.set(0, 1.1, -s * HALF); g.position.set(0, -1.1, s * HALF);
    p.group.add(new Kit(36).tube(0.09, 0.09, 1.0, CAST, { at: [1.95, KNIFE + 0.02, s * HALF], rot: [0, 0, Math.PI / 2] }, IRON).box(0.6, 0.3, 0.03, "#d9540f", { at: [2.1, -0.72, s * 3.29] }, { rough: 0.25 }).build(mat));
    g.add(p.group); group.add(g); spin.push(p.screw); reel.push(p.reel); wings.push({ g, s });
  }
  return { group, spin, reel, fold: (open) => { const e = THREE.MathUtils.smoothstep(open, 0, 1); for (const { g, s } of wings) g.rotation.x = -s * (Math.PI / 2) * (1 - e); } };
};
