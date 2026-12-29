/** Headers for wheat: a knife along the front, a reel that lays the stems over it, and a screw that feeds them in. Built like the corn headers, in the same place on the combine. */
import * as THREE from "three";
import type { Head } from "./combine";
import { Kit } from "../kit";
import { feeder, pointed, screwAcross } from "./cornhead";
import { CAST, IRON, PAINT, STEEL } from "./machines";
import { DARK, PLASTIC, SILVER, slab } from "./shapes";

const REEL = { x: 2.62, y: -0.3, r: 0.5 }, KNIFE = -1.2, LYING: [number, number, number] = [Math.PI / 2, 0, 0];

/** A stretch from `z0` to `z1`. `ends` says which sides are the header's own. */
function part(mat: THREE.Material, z0: number, z1: number, ends: number[], trim: string): { group: THREE.Group; screw: THREE.Mesh; reel: THREE.Mesh } {
  const k = new Kit(31), long = z1 - z0, mid = (z0 + z1) / 2, half = long / 2;
  // The back sheet, with a tube along the top and another along the bottom, and ribs between.
  k.box(0.06, 0.88, long, "#ffffff", { at: [1.62, -0.7, mid] }, PAINT).tube(0.09, 0.09, long, "#ffffff", { at: [1.6, -0.24, mid], rot: LYING }, PAINT, 14).tube(0.06, 0.06, long, CAST, { at: [1.57, -1.1, mid], rot: LYING }, IRON, 10);
  for (let z = z0 + 0.4; z < z1; z += 0.8) k.box(0.07, 0.74, 0.07, "#ffffff", { at: [1.57, -0.68, z] }, PAINT);
  // The pan, curving up behind the screw, and the knife with its pointed guards.
  k.add(new THREE.CylinderGeometry(0.29, 0.29, long, 8, 1, true, -Math.PI / 2, Math.PI / 2).rotateX(Math.PI / 2), "#9fa3a4", { at: [1.98, -0.86, mid] }, STEEL)
    .box(0.82, 0.04, long, "#aeb2b3", { at: [2.38, -1.155, mid], rot: [0, 0, -0.03] }, STEEL).box(0.08, 0.035, long, "#8b8f91", { at: [2.78, KNIFE, mid] }, STEEL);
  const guard = new THREE.ConeGeometry(0.026, 0.16, 4).rotateZ(-Math.PI / 2);
  for (let z = z0 + 0.04; z < z1; z += 0.08) k.add(guard, CAST, { at: [2.89, KNIFE, z], scale: [1, 0.7, 1] }, IRON);

  for (const s of ends) {
    const z = s > 0 ? z1 : z0, inner = z - s * 0.06;
    // The end panel, with a shield over the drive and a reflector behind.
    k.add(slab((q) => { q.moveTo(1.55, -1.18); q.lineTo(2.92, -1.18); q.quadraticCurveTo(2.9, -0.86, 2.45, -0.64); q.quadraticCurveTo(2.0, -0.2, 1.55, -0.19); }, 0.07, 0.018), "#ffffff", { at: [0, 0, z + s * 0.04] }, PAINT)
      .add(slab((q) => { q.moveTo(1.68, -0.94); q.lineTo(2.36, -0.97); q.quadraticCurveTo(2.45, -0.74, 2.1, -0.57); q.quadraticCurveTo(1.86, -0.38, 1.68, -0.4); }, 0.05, 0.015), DARK, { at: [0, 0, z + s * 0.085] }, PLASTIC)
      .box(0.02, 0.1, 0.07, "#b3261a", { at: [1.545, -0.4, z + s * 0.04] }, { rough: 0.2 });
    // The divider: a long point that parts the crop, and a rod that carries it up over the end.
    k.add(pointed([[2.8, -1.2, -0.86, 0.1], [3.25, -1.19, -0.93, 0.085], [3.7, -1.17, -1.05, 0.045], [4.05, -1.15, -1.12, 0.01]]), trim, { at: [0, 0, z + s * 0.05] }, trim === DARK ? PLASTIC : PAINT)
      .bar([3.9, -1.1, z + s * 0.06], [2.8, -0.62, z + s * 0.09], 0.018, CAST, IRON, 6).bar([2.8, -0.62, z + s * 0.09], [2.2, -0.46, z + s * 0.05], 0.018, CAST, IRON, 6);
    // The reel's arm off the back frame, the ram that holds it up, and the drive at the hub.
    k.bar([1.62, -0.2, inner], [REEL.x, REEL.y, inner], 0.05, "#ffffff", PAINT).bar([1.68, -0.66, inner], [2.0, -0.46, inner], 0.042, CAST, IRON).bar([2.0, -0.46, inner], [2.25, -0.29, inner], 0.024, SILVER, STEEL)
      .tube(0.11, 0.11, 0.04, CAST, { at: [REEL.x, REEL.y, inner], rot: LYING }, IRON, 16);
  }

  const screw = screwAcross(new Kit(32), 0.13, 0.27, z0, z1);
  const reel = new Kit(33).tube(0.06, 0.06, long - 0.1, CAST, { at: [0, 0, mid], rot: LYING }, IRON), bat = trim === DARK ? "#d9540f" : "#d8d3c4";
  const out = (a: number, r: number, z: number): [number, number, number] => [Math.cos(a) * r, Math.sin(a) * r, z];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, next = a + Math.PI / 3, [x, y] = out(a, REEL.r, 0);
    reel.tube(0.028, 0.028, long - 0.12, bat, { at: [x, y, mid], rot: LYING }, PAINT, 8);
    for (const z of [mid - half + 0.08, mid, mid + half - 0.08]) reel.bar([0, 0, z], [x, y, z], 0.018, CAST, IRON, 6).bar(out(a, REEL.r * 0.6, z), out(next, REEL.r * 0.6, z), 0.012, CAST, IRON, 5);
    // Spring tines, bent so they trail as the reel comes round.
    for (let z = z0 + 0.12; z < z1 - 0.06; z += 0.15) {
      const knee: [number, number, number] = [x + Math.cos(a + 0.7) * 0.09, y + Math.sin(a + 0.7) * 0.09, z], tip: [number, number, number] = [knee[0] + Math.cos(a + 1.35) * 0.085, knee[1] + Math.sin(a + 1.35) * 0.085, z];
      reel.bar([x, y, z], knee, 0.008, "#2a2d2f", PLASTIC, 4).bar(knee, tip, 0.007, "#2a2d2f", PLASTIC, 4);
    }
  }
  for (const z of [mid - half + 0.06, mid + half - 0.06]) reel.tube(0.15, 0.15, 0.022, bat, { at: [0, 0, z], rot: LYING }, PAINT, 6);
  const group = new THREE.Group(), a = screw.build(mat), b = reel.build(mat);
  a.position.set(1.98, -0.86, 0); b.position.set(REEL.x, REEL.y, 0);
  group.add(k.build(mat), a, b);
  return { group, screw: a, reel: b };
}

export const smallGrain = (mat: THREE.Material): Head => {
  const { group, screw, reel } = part(mat, -1.7, 1.7, [-1, 1], "#ffffff"), k = new Kit(34);
  feeder(k, 1.75, 0.62, 1.05, 0.8, -0.38, -0.42);
  group.add(k.build(mat));
  return { group, spin: [screw], reel: [reel] };
};

/** The big one's ends stand up for the road. */
export const bigGrain = (mat: THREE.Material): Head => {
  const HALF = 1.6, group = new THREE.Group(), mid = part(mat, -HALF, HALF, [], DARK), spin = [mid.screw], reel = [mid.reel], wings: { g: THREE.Group; s: number }[] = [], k = new Kit(35);
  feeder(k, 2.3, 0.72, 1.3, 0.5, -0.34, -0.36);
  group.add(mid.group, k.build(mat));
  for (const s of [1, -1]) {
    const g = new THREE.Group(), p = part(mat, s > 0 ? HALF : -2 * HALF, s > 0 ? 2 * HALF : -HALF, [s], DARK);
    p.group.position.set(0, 1.1, -s * HALF); g.position.set(0, -1.1, s * HALF);
    p.group.add(new Kit(36).tube(0.09, 0.09, 1.0, CAST, { at: [1.95, KNIFE + 0.02, s * HALF], rot: [0, 0, Math.PI / 2] }, IRON).box(0.75, 0.13, 0.02, "#d9540f", { at: [2.05, -1.07, s * 3.285] }, { rough: 0.25 }).build(mat));
    g.add(p.group); group.add(g); spin.push(p.screw); reel.push(p.reel); wings.push({ g, s });
  }
  return { group, spin, reel, fold: (open) => { const e = THREE.MathUtils.smoothstep(open, 0, 1); for (const { g, s } of wings) g.rotation.x = -s * (Math.PI / 2) * (1 - e); } };
};
