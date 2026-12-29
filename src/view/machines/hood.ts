/** The front end of the Marlow 130: hood, grille, headlights and weights. */
import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Kit } from "../kit";
import { CAST, IRON, PAINT, STEEL } from "./machines";
import { DARK, LED, PLASTIC, SILVER } from "./shapes";

/** One slice across a shell, looking along the tractor: how far forward, its top, half its width, and its lower edge. */
type Slice = [x: number, top: number, half: number, low: number];

/** Sheet metal stretched over a row of slices. `across` lists points from the middle out: [share of half the width, how far below the top, or up from the lower edge when negative]. */
function shell(slices: Slice[], across: [number, number][], capped: boolean): THREE.BufferGeometry {
  const row = ([x, top, half, low]: Slice): THREE.Vector3[] => {
    const side = across.map(([f, d]) => new THREE.Vector3(x, d < 0 ? low - d - 0.001 : Math.max(low, top - d), f * half));
    return [...side.slice().reverse().map((p) => p.clone().setZ(-p.z)), ...side];
  };
  const rows = slices.map(row), v: number[] = [], tri = (...p: THREE.Vector3[]): void => { for (const q of p) v.push(q.x, q.y, q.z); };
  for (let i = 1; i < rows.length; i++) for (let j = 1; j < rows[0]!.length; j++) {
    const a = rows[i - 1]![j - 1]!, b = rows[i]![j - 1]!, c = rows[i]![j]!, d = rows[i - 1]![j]!;
    tri(a, d, c); tri(a, c, b);
  }
  if (capped) { const e = rows[rows.length - 1]!, m = e.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(e.length); for (let j = 0; j < e.length; j++) tri(m, e[j]!, e[(j + 1) % e.length]!); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  return toCreasedNormals(g, 0.5);
}

/** Half its width where the side stands straight, at `x`. */
const HALF: [number, number][] = [[1, 0.335], [1.7, 0.332], [2.2, 0.318], [2.6, 0.298], [2.76, 0.272], [2.84, 0.225]];
const half = (x: number): number => { const i = Math.max(1, HALF.findIndex(([q]) => q >= x)), [a, p] = HALF[i - 1]!, [b, q] = HALF[i]!; return p + ((q - p) * (x - a)) / (b - a); };

/** Adds it all to `k`, and returns the headlight lenses. */
export function rowHood(k: Kit): THREE.BufferGeometry[] {
  // Painted hood: a low crown, a crisp shoulder down each side, and a brow over the lights.
  const ACROSS: [number, number][] = [[0, 0], [0.3, 0.003], [0.52, 0.012], [0.74, 0.03], [0.87, 0.052], [0.96, 0.085], [1, 0.13], [1, -0.012], [0.985, -0.001]];
  const paint: Slice[] = [[1.03, 1.64, half(1.03), 1.29], [1.5, 1.638, half(1.5), 1.262], [2, 1.608, half(2), 1.24], [2.35, 1.562, half(2.35), 1.246], [2.58, 1.514, half(2.58), 1.272], [2.72, 1.472, 0.283, 1.297], [2.81, 1.43, 0.255, 1.312], [2.865, 1.384, 0.215, 1.318], [2.88, 1.345, 0.2, 1.32]];
  k.add(shell(paint, ACROSS, true), "#ffffff", {}, PAINT);
  // A raised panel down the middle, tapering to the nose.
  k.add(shell([[1.12, 1.65, 0.17, 1.6], [1.14, 1.664, 0.165, 1.6], [2, 1.632, 0.145, 1.57], [2.5, 1.552, 0.12, 1.49], [2.7, 1.493, 0.1, 1.44], [2.76, 1.45, 0.09, 1.42]], [[0, 0], [0.8, 0.002], [0.93, 0.008], [1, 0.03], [1.06, 0.06]], true), "#ffffff", {}, PAINT);
  // Black cowl between the hood and the windshield.
  k.add(shell([[0.98, 1.648, 0.342, 0.9], [1.036, 1.648, 0.342, 0.9]], ACROSS, true), DARK, {}, PLASTIC);

  // The black lower half, wrapping round into the grille.
  const under: Slice[] = [[1, 1.32, half(1) - 0.02, 0.8], [2, 1.27, half(2) - 0.02, 0.8], [2.58, 1.3, half(2.58) - 0.014, 0.78], [2.72, 1.32, 0.272, 0.78], [2.81, 1.33, 0.248, 0.79], [2.85, 1.33, 0.214, 0.8]];
  k.add(shell(under, [[0, 0], [1, 0.001], [1, -0.05], [0.9, -0.001], [0, -0.001]], true), DARK, {}, PLASTIC);
  // Grille: a frame, slats across it, and a plain bright bar down the middle.
  k.box(0.02, 0.36, 0.4, "#0c0d0e", { at: [2.848, 0.99, 0] }, PLASTIC);
  for (let i = 0; i < 8; i++) k.box(0.03, 0.014, 0.38, "#5b6165", { at: [2.858, 0.85 + i * 0.04, 0], rot: [0, 0, -0.35] }, { metal: 0.4, rough: 0.45 });
  k.round(0.03, 0.35, 0.034, 0.008, SILVER, { at: [2.868, 0.99, 0] }, STEEL).round(0.034, 0.03, 0.44, 0.01, DARK, { at: [2.862, 0.805, 0] }, PLASTIC);
  for (const s of [1, -1]) k.round(0.034, 0.37, 0.028, 0.01, DARK, { at: [2.862, 0.99, s * 0.205] }, PLASTIC);

  const lenses: THREE.BufferGeometry[] = [];
  for (const s of [1, -1]) {
    // Headlights under the brow: a square one ahead, and a long one bent back round the corner.
    const ahead = (g: THREE.BufferGeometry, out = 0): THREE.BufferGeometry => g.rotateY(s * 0.16).translate(2.856 + out, 1.248, s * 0.125), round = (g: THREE.BufferGeometry, out = 0): THREE.BufferGeometry => g.translate(0, 0, s * out).rotateY(s * -0.3).translate(2.712, 1.24, s * 0.277);
    k.add(ahead(new THREE.BoxGeometry(0.03, 0.105, 0.19)), "#0c0d0e", {}, { rough: 0.2 }).add(round(new THREE.BoxGeometry(0.23, 0.09, 0.024)), "#0c0d0e", {}, { rough: 0.2 });
    k.add(ahead(new THREE.BoxGeometry(0.03, 0.012, 0.165).translate(0, -0.042, 0), 0.006), LED, {}, { rough: 0.1 });
    lenses.push(ahead(new THREE.BoxGeometry(0.02, 0.058, 0.07).translate(0, 0.006, 0.043), 0.012), ahead(new THREE.BoxGeometry(0.02, 0.058, 0.07).translate(0, 0.006, -0.043), 0.012), round(new THREE.BoxGeometry(0.17, 0.045, 0.012), 0.012));
    // Air intake in the side: a dark opening with louvers leaning back.
    k.box(0.74, 0.25, 0.02, "#0c0d0e", { at: [1.5, 1.06, s * 0.311] }, PLASTIC);
    for (let i = 0; i < 9; i++) k.box(0.022, 0.25, 0.026, "#4b5154", { at: [1.19 + i * 0.078, 1.06, s * 0.316], rot: [0, 0, -0.35] }, { metal: 0.35, rough: 0.5 });
    // Three short slots behind the lights, and a pale line along the paint's lower edge.
    for (let i = 0; i < 3; i++) { const x = 2.36 + i * 0.075; k.box(0.034, 0.1, 0.012, "#0c0d0e", { at: [x, 1.375, s * half(x)], rot: [0, s * 0.055, -0.45] }, PLASTIC); }
    for (const [a, b] of [[[1.05, 1.305], [1.5, 1.283]], [[1.5, 1.283], [2, 1.262]], [[2, 1.262], [2.35, 1.268]], [[2.35, 1.268], [2.56, 1.29]]] as const) k.bar([a[0], a[1], s * (half(a[0]) + 0.001)], [b[0], b[1], s * (half(b[0]) + 0.001)], 0.009, "#e9e7df", { rough: 0.3 });
  }
  // Weights hung on a bracket, each with a hand slot along the top.
  k.box(0.5, 0.14, 0.34, CAST, { at: [2.66, 0.68, 0] }, IRON).box(0.1, 0.1, 0.62, CAST, { at: [2.88, 0.74, 0] }, IRON);
  for (let i = 0; i < 8; i++) { const z = -0.27 + i * 0.077; k.round(0.17, 0.24, 0.068, 0.02, "#33373a", { at: [2.985, 0.6, z] }, IRON).box(0.05, 0.1, 0.064, "#33373a", { at: [3.045, 0.74, z] }, IRON).box(0.17, 0.04, 0.064, "#33373a", { at: [2.985, 0.785, z] }, IRON); }
  return lenses;
}
