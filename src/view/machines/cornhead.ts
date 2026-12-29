/** Headers for corn, and what both kinds of header share: the cross screw, the pointed dividers and the feeder they hang on. */
import * as THREE from "three";
import { Kit } from "../kit";
import { CAST, IRON, PAINT, STEEL } from "./machines";
import { DARK, PLASTIC, SILVER, slab } from "./shapes";

const ROW = 0.8, LYING: [number, number, number] = [Math.PI / 2, 0, 0];
type V3 = [number, number, number];

/** A screw's blade, wound round the z axis from `z0` to `z1`. `hand` is which way it winds. */
function flight(inner: number, outer: number, z0: number, z1: number, pitch: number, hand: 1 | -1): THREE.BufferGeometry {
  const steps = Math.max(2, Math.ceil(((z1 - z0) / pitch) * 16)), v: number[] = [], index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const z = z0 + ((z1 - z0) * i) / steps, a = (hand * z * Math.PI * 2) / pitch, c = Math.cos(a), s = Math.sin(a), j = (i - 1) * 2;
    v.push(c * inner, s * inner, z, c * outer, s * outer, z);
    if (i) index.push(j, j + 1, j + 3, j, j + 3, j + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.setIndex(index); g.computeVertexNormals();
  return g;
}

/** The cross screw: each half winds the crop in to the middle of the header, where fingers rake it back. */
export function screwAcross(k: Kit, core: number, reach: number, z0: number, z1: number): Kit {
  k.tube(core, core, z1 - z0, "#9da1a2", { at: [0, 0, (z0 + z1) / 2], rot: LYING }, STEEL);
  const halves: [number, number, 1 | -1][] = [[z0, Math.min(z1, -0.14), 1], [Math.max(z0, 0.14), z1, -1]];
  for (const [a, b, hand] of halves) if (b > a) k.add(flight(core * 0.95, reach, a, b, 0.42, hand), "#b4b7b8", {}, STEEL);
  if (z0 < 0 && z1 > 0) for (let i = 0; i < 12; i++) { const a = i * 2.4, z = -0.13 + i * 0.0236; k.bar([0, 0, z], [Math.cos(a) * (reach + 0.02), Math.sin(a) * (reach + 0.02), z], 0.012, "#2a2d2f", IRON, 5); }
  return k;
}

/** A pointed divider, rounded on top and flat underneath, stretched over cross-sections along x: [x, bottom, top, half width]. */
export function pointed(sections: [number, number, number, number][]): THREE.BufferGeometry {
  const SIDES = 10, v: number[] = [], index: number[] = [];
  // A strip from section to section. Each panel has points of its own, so the edges between panels stay sharp.
  const strip = (across: number, at: (s: [number, number, number, number], i: number) => V3): void => {
    const first = v.length / 3, n = across + 1;
    for (const s of sections) for (let i = 0; i <= across; i++) v.push(...at(s, i));
    for (let j = 1; j < sections.length; j++) for (let i = 0; i < across; i++) { const a = first + (j - 1) * n + i, b = a + n; index.push(a, b, b + 1, a, b + 1, a + 1); }
  };
  const crease = (lo: number, hi: number): number => lo + (hi - lo) * 0.3;
  const over = ([x, lo, hi, w]: [number, number, number, number], i: number): V3 => { const a = (i / SIDES) * Math.PI, mid = crease(lo, hi); return [x, mid + (hi - mid) * Math.sin(a), w * Math.cos(a)]; };
  strip(SIDES, over);
  for (const s of [1, -1]) strip(1, ([x, lo, hi, w], i) => (i ? [x, lo, s * w * 0.75] : [x, crease(lo, hi), s * w]));
  strip(1, ([x, lo, , w], i) => [x, lo, (i ? -1 : 1) * w * 0.75]);
  // Close the back end.
  const back = sections[0]!, [x, lo, hi, w] = back, ring = [...Array.from({ length: SIDES + 1 }, (_, i) => over(back, i)), [x, lo, -w * 0.75] as V3, [x, lo, w * 0.75] as V3], first = v.length / 3;
  v.push(x, crease(lo, hi), 0); for (const p of ring) v.push(...p);
  for (let i = 0; i < ring.length; i++) index.push(first, first + 1 + i, first + 1 + ((i + 1) % ring.length));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.setIndex(index); g.computeVertexNormals();
  return g;
}

/** The feeder house a header hangs on: a chute with a hatch on top, ribbed dark sides and two lift rams under it. */
export function feeder(k: Kit, long: number, high: number, wide: number, x: number, y: number, tilt: number): void {
  const c = Math.cos(tilt), s = Math.sin(tilt), at = (dx: number, dy: number, z: number): V3 => [x + dx * c - dy * s, y + dx * s + dy * c, z], rot: V3 = [0, 0, tilt];
  k.round(long, high, wide, 0.05, "#ffffff", { at: at(0, 0, 0), rot }, PAINT)
    .box(long * 0.45, 0.03, wide * 0.7, DARK, { at: at(-long * 0.05, high / 2 + 0.012, 0), rot }, PLASTIC);
  for (const side of [1, -1]) {
    k.box(long * 0.8, high * 0.5, 0.025, DARK, { at: at(0, 0, side * (wide / 2 + 0.006)), rot }, PLASTIC);
    for (const i of [-1, 0, 1]) k.box(0.045, high * 0.9, 0.03, "#ffffff", { at: at(i * long * 0.27, 0, side * (wide / 2 + 0.02)), rot }, PAINT);
    const z = side * wide * 0.36, foot = at(-long * 0.42, -high * 0.8, z), seal = at(0, -high * 0.68, z), end = at(long * 0.34, -high * 0.55, z);
    k.bar(foot, seal, 0.055, CAST, IRON, 10).bar(seal, end, 0.03, SILVER, STEEL).bar(end, at(long * 0.34, -high * 0.45, z), 0.045, CAST, IRON);
  }
}

/** A stretch of corn head from `z0` to `z1`: trough, screw, and row units between long snouts. `ends` says which sides are the head's own. */
export function headPart(mat: THREE.Material, z0: number, z1: number, rows: number, ends: number[], snout = "#ffffff"): { group: THREE.Group; screw: THREE.Mesh } {
  const h = new Kit(27), long = z1 - z0, mid = (z0 + z1) / 2, own = ends.length === 2, wide = own ? long + 0.3 : long;
  // The back sheet, stiffened by a tube along the top and another along the bottom, with ribs between.
  h.box(0.06, 0.8, wide, "#ffffff", { at: [1.62, -0.68, mid] }, PAINT).tube(0.075, 0.075, wide, "#ffffff", { at: [1.6, -0.25, mid], rot: LYING }, PAINT, 14).tube(0.06, 0.06, wide, CAST, { at: [1.57, -1.04, mid], rot: LYING }, IRON, 10);
  for (let z = z0 + ROW / 2; z < z1; z += ROW) h.box(0.07, 0.66, 0.07, "#ffffff", { at: [1.57, -0.66, z] }, PAINT);
  // A curved trough under the screw, and a lip out to the row units.
  h.add(new THREE.CylinderGeometry(0.3, 0.3, wide, 10, 1, true, -Math.PI / 2, Math.PI / 2 + 0.35).rotateX(Math.PI / 2), "#9fa3a4", { at: [1.98, -0.78, mid] }, STEEL).box(0.26, 0.04, wide, "#aeb2b3", { at: [2.15, -1.075, mid] }, STEEL);

  for (const s of ends) {
    const z = (s > 0 ? z1 : z0) + (own ? s * 0.15 : 0);
    h.add(slab((q) => { q.moveTo(1.55, -1.12); q.lineTo(2.5, -1.12); q.lineTo(2.6, -0.98); q.lineTo(2.18, -0.52); q.quadraticCurveTo(1.95, -0.22, 1.55, -0.2); }, 0.06, 0.015), "#ffffff", { at: [0, 0, z] }, PAINT)
      .box(0.02, 0.1, 0.07, "#b3261a", { at: [1.545, -0.4, z] }, { rough: 0.2 });
    // The drive outboard of the end. A wing has none, so its two ends can meet when folded.
    if (own) h.tube(0.12, 0.12, 0.08, CAST, { at: [1.98, -0.78, z + s * 0.05], rot: LYING }, IRON, 18).tube(0.06, 0.06, 0.12, SILVER, { at: [1.98, -0.78, z + s * 0.06], rot: LYING }, STEEL, 10).round(0.55, 0.24, 0.06, 0.028, DARK, { at: [1.82, -0.5, z + s * 0.05], rot: [0, 0, 0.18] }, PLASTIC);
  }

  for (let i = 0; i <= rows; i++) {
    const z = z0 + i * ROW, out = i === 0 ? -1 : i === rows ? 1 : 0, end = ends.includes(out);
    // A wing brings no snout of its own to the seam.
    if (out && !end && ends.length === 1) continue;
    const w = end ? 0.17 : 0.23, tip = end || snout !== "#ffffff" ? snout : "#f2f2f2";
    // A painted hood over the back, and the long point hinged ahead of it.
    h.add(pointed([[1.72, -1, -0.67, w * 0.85], [2.05, -1.06, -0.58, w], [2.5, -1.1, -0.64, w], [2.84, -1.12, -0.73, w * 0.88]]), "#ffffff", { at: [0, 0, z] }, PAINT)
      .add(pointed([[2.84, -1.12, -0.755, w * 0.83], [3.25, -1.14, -0.87, w * 0.6], [3.7, -1.17, -1.03, w * 0.32], [4.12, -1.2, -1.17, 0.012]]), tip, { at: [0, 0, z] }, snout === "#ffffff" ? PAINT : PLASTIC)
      .tube(0.025, 0.03, 0.03, DARK, { at: [2.3, -0.6, z], rot: [0, 0, -0.14] }, PLASTIC, 10);
  }

  const lug = (s: number): THREE.BufferGeometry => new THREE.ConeGeometry(0.045, 0.09, 3).rotateX((-s * Math.PI) / 2);
  for (let i = 0; i < rows; i++) {
    const z = z0 + (i + 0.5) * ROW;
    h.box(1.3, 0.04, 0.3, DARK, { at: [2.66, -1.17, z], rot: [0, 0, -0.13] }, PLASTIC); // the row unit's frame, under it all
    for (const s of [1, -1]) {
      // A stripper plate, the gathering chain with its lugs, the chain's sprocket, and a snapping roll underneath.
      h.box(1.25, 0.028, 0.1, "#8e9294", { at: [2.72, -0.985, z + s * 0.085], rot: [0, 0, -0.16] }, STEEL).box(1.22, 0.035, 0.035, "#2a2c2d", { at: [2.73, -0.955, z + s * 0.11], rot: [0, 0, -0.16] }, IRON)
        .tube(0.055, 0.055, 0.03, CAST, { at: [3.34, -1.055, z + s * 0.095] }, IRON, 10).add(new THREE.CylinderGeometry(0.022, 0.055, 1.2, 8).rotateZ(-Math.PI / 2), "#55585a", { at: [2.75, -1.09, z + s * 0.055], rot: [0, 0, -0.16] }, IRON);
      for (let j = 0; j < 7; j++) h.add(lug(s), "#a9adaf", { at: [2.22 + j * 0.17, -0.944 - j * 0.0275, z + s * 0.06], scale: [1, 0.4, 1] }, STEEL);
    }
  }

  const screw = screwAcross(new Kit(28), 0.12, 0.26, z0 - (own ? 0.05 : 0), z1 + (own ? 0.05 : 0));
  const group = new THREE.Group(), turning = screw.build(mat);
  turning.position.set(1.98, -0.78, 0);
  group.add(h.build(mat), turning);
  return { group, screw: turning };
}
