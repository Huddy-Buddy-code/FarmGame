/** The tractors' own wheels: the same tires as everything else, on rims with a deep dish, a bolted center and a hub. */
import * as THREE from "three";
import { Kit } from "../kit";
import type { Finish } from "../kit";
import { CAST, IRON, STEEL } from "./machines";
import { tire } from "./shapes";

/** Painted steel, not chrome. */
const RIM: Finish = { metal: 0.2, rough: 0.45 }, HOLE = "#121314", BOLT = "#77797a";

/**
 * What's in the middle: a back wheel on the end of a long axle, a front wheel with its reduction gear bulging out, or,
 * on the big ones, a heavy hub. `inside` is for the inner tire of a pair, which hardly shows.
 */
export type Hub = "axle" | "gear" | "heavy" | "inside";

export function wheel(mat: THREE.Material, side: 1 | -1, r: number, w: number, rim: string, lugs: number, bite: number, hub: Hub): THREE.Mesh {
  const k = new Kit(31), inner = r * 0.6;
  tire(k, r, w, inner, lugs, bite);
  const lathe = (pts: [number, number][], hex: string, way: 1 | -1, finish: Finish): void => { k.add(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 40).rotateX(Math.PI / 2), hex, { rot: [way > 0 ? 0 : Math.PI, 0, 0] }, finish); };
  // The rim: a lip at the tire's bead, then a well that drops inward.
  for (const s of [1, -1] as const) lathe([[inner * 1.045, w * 0.3], [inner * 1.05, w * 0.37], [inner * 1.0, w * 0.385], [inner * 0.955, w * 0.35], [inner * 0.93, w * 0.12], [inner * 0.88, w * 0.04]], rim, s, RIM);
  // The center disc, dished: in at its edge and out toward the hub. The back of it is flat.
  const face: [number, number][] = [[inner * 0.88, w * 0.04], [inner * 0.8, w * 0.02], [inner * 0.72, w * 0.035], [inner * 0.5, w * 0.17], [inner * 0.42, w * 0.19], [0.001, w * 0.19]];
  lathe(face, rim, side, RIM);
  lathe([[inner * 0.88, w * 0.04], [0.001, w * 0.04]], CAST, -side as 1 | -1, IRON);
  const turned = (a: number, rad: number, out: number): [number, number, number] => [Math.cos(a) * rad, Math.sin(a) * rad, side * out];
  if (hub !== "inside") {
    // Oval holes round the disc, lying along its slope, and the clamps that hold it to the rim.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, g = new THREE.CylinderGeometry(1, 1, 0.008, 18).rotateX(Math.PI / 2).scale(inner * 0.075, inner * 0.14, 1);
      // Tip it to the disc's slope, then carry it round.
      const tip = Math.atan2(w * 0.135, inner * 0.22);
      g.rotateY(side * tip).translate(inner * 0.61, 0, side * (w * 0.103 + 0.006)).rotateZ(a);
      k.add(g, HOLE, {}, { rough: 0.8 });
      const b = a + Math.PI / 6;
      k.box(inner * 0.13, inner * 0.085, 0.035, rim, { at: turned(b, inner * 0.84, w * 0.05), rot: [0, 0, b] }, RIM).tube(inner * 0.024, inner * 0.024, 0.04, BOLT, { at: turned(b, inner * 0.84, w * 0.08), rot: [Math.PI / 2, 0, 0] }, STEEL, 6);
    }
  }
  const boss = w * 0.19, along = (r0: number, r1: number, len: number, from: number, hex: string, finish: Finish, sides = 24): void => { k.tube(side > 0 ? r1 : r0, side > 0 ? r0 : r1, len, hex, { at: [0, 0, side * (from + len / 2)], rot: [Math.PI / 2, 0, 0] }, finish, sides); };
  const studs = (n: number, rad: number, out: number): void => { for (let i = 0; i < n; i++) k.tube(inner * 0.028, inner * 0.028, 0.045, BOLT, { at: turned(((i + 0.5) / n) * Math.PI * 2, rad, out), rot: [Math.PI / 2, 0, 0] }, STEEL, 6); };
  if (hub === "gear") {
    along(inner * 0.4, inner * 0.36, 0.07, boss, CAST, IRON); along(inner * 0.33, inner * 0.27, 0.06, boss + 0.07, CAST, IRON); along(inner * 0.2, inner * 0.12, 0.035, boss + 0.13, CAST, IRON);
    studs(10, inner * 0.36, boss + 0.08); studs(8, inner * 0.23, boss + 0.14);
  } else if (hub === "axle") {
    along(inner * 0.36, inner * 0.34, 0.035, boss, CAST, IRON); studs(10, inner * 0.28, boss + 0.05);
    along(inner * 0.2, inner * 0.18, 0.1, boss + 0.035, CAST, IRON); along(inner * 0.125, inner * 0.125, 0.2, boss + 0.13, "#9a9c9c", STEEL, 20); along(inner * 0.07, inner * 0.05, 0.025, boss + 0.33, CAST, IRON);
  } else if (hub === "heavy") {
    along(inner * 0.34, inner * 0.3, 0.09, boss, CAST, IRON); studs(12, inner * 0.38, boss + 0.02); along(inner * 0.2, inner * 0.16, 0.13, boss + 0.09, CAST, IRON); along(inner * 0.09, inner * 0.08, 0.03, boss + 0.22, "#9a9c9c", STEEL);
  }
  return k.build(mat);
}
