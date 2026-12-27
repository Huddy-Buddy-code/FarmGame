/**
 * The things that pile up around a working farm: scrap, pallets, tires, an old
 * rake in the weeds, the truck by the house. They keep to the walls and fences,
 * and are gone from any spot you build on or give to a machine.
 */
import * as THREE from "three";
import { KINDS, overlap } from "../game/buildings";
import { footprint } from "../game/farm";
import type { Farm } from "../game/farm";
import { Kit, propMaterial, seeded } from "./kit";
import type { Finish } from "./kit";
import { weedLine, weedMesh, weedRing } from "./yard";
import type { Weed } from "./yard";

const WOOD: Finish = { rough: 0.9 }, RUST: Finish = { rough: 0.85, metal: 0.25 }, IRON: Finish = { rough: 0.5, metal: 0.6 }, RUBBER: Finish = { rough: 0.94 };
const RUSTY = ["#6f4330", "#7d4d34", "#5c3a2c", "#865a3e"], PALE = "#9a8a70";
type Rnd = () => number;

/** Everything here is built around its own middle, then set down at (x, z), turned by `h`. */
interface Pile { x: number; z: number; h: number; box: [number, number, number, number]; build: (k: Kit, r: Rnd, weeds: Weed[]) => void }

function pallet(k: Kit, x: number, y: number, z: number, a: number, r: Rnd): void {
  const c = Math.cos(a), s = Math.sin(a), put = (w: number, h: number, d: number, dx: number, dy: number, dz: number): void => { k.box(w, h, d, PALE, { at: [x + c * dx + s * dz, y + dy, z - s * dx + c * dz], rot: [0, a, (r() - 0.5) * 0.02] }, WOOD, 0.2); };
  for (const dz of [-0.5, 0, 0.5]) put(1.2, 0.09, 0.09, 0, 0.045, dz);
  for (let i = 0; i < 6; i++) put(0.13, 0.025, 1.05, -0.53 + i * 0.212, 0.105, 0);
}
function drum(k: Kit, x: number, z: number, hex: string, lying = false, y = 0): void {
  const rot: [number, number, number] = lying ? [Math.PI / 2, 0, 0.3] : [0, 0, 0], mid = lying ? 0.29 : 0.44;
  k.tube(0.29, 0.29, 0.88, hex, { at: [x, y + mid, z], rot }, { rough: 0.55, metal: 0.3 }, 18);
  if (!lying) { for (const h of [0.02, 0.3, 0.58, 0.87]) k.tube(0.302, 0.302, 0.025, hex, { at: [x, y + h, z] }, { rough: 0.6, metal: 0.3 }, 18); k.tube(0.25, 0.25, 0.01, "#4d4741", { at: [x, y + 0.876, z] }, RUST, 18); }
}
const tire = (k: Kit, x: number, y: number, z: number, rad: number, rot: [number, number, number]): void => { k.add(new THREE.TorusGeometry(rad * 0.7, rad * 0.3, 10, 26).rotateX(Math.PI / 2).scale(1, 1.15, 1), "#262627", { at: [x, y, z], rot }, RUBBER); };

/** An old farm pickup, faded and a little rusty at the edges. Nose along +x. */
function pickup(k: Kit): void {
  const body: Finish = { rough: 0.45, metal: 0.2 }, main = "#5f7f86", band = "#d6cfba", dark = "#23262a", glass: Finish = { rough: 0.08, metal: 0.4 };
  k.round(5, 0.42, 1.8, 0.1, main, { at: [0, 0.62, 0] }, body); k.box(4.96, 0.16, 1.83, band, { at: [0, 0.76, 0] }, body);
  k.round(1.5, 0.5, 1.72, 0.12, main, { at: [1.72, 0.98, 0] }, body); // hood
  k.box(1.2, 0.03, 0.9, main, { at: [1.72, 1.245, 0] }, body);
  k.round(1.55, 0.44, 1.76, 0.08, main, { at: [0.25, 1.0, 0] }, body); // doors
  // Cab: glass set into a frame, under a flat roof.
  k.round(1.4, 0.56, 1.54, 0.12, "#2a3338", { at: [0.18, 1.45, 0] }, glass); k.round(1.2, 0.1, 1.5, 0.05, main, { at: [0.12, 1.75, 0] }, body);
  for (const s of [1, -1]) {
    k.bar([0.94, 1.2, s * 0.77], [0.66, 1.74, s * 0.7], 0.035, main, body, 6).bar([-0.55, 1.2, s * 0.77], [-0.45, 1.74, s * 0.7], 0.04, main, body, 6).bar([0.22, 1.2, s * 0.785], [0.2, 1.74, s * 0.71], 0.03, main, body, 6);
    k.box(0.14, 0.03, 0.03, "#b9bcbb", { at: [0.0, 1.06, s * 0.89] }, IRON); k.round(0.1, 0.16, 0.2, 0.03, dark, { at: [0.86, 1.32, s * 1.0] });
    // Bed walls, with rust where the paint has let go.
    k.box(2, 0.5, 0.08, main, { at: [-1.5, 1.02, s * 0.86] }, body); k.box(2.02, 0.05, 0.14, main, { at: [-1.5, 1.28, s * 0.84] }, body); k.box(0.7, 0.13, 0.02, "#7a4a33", { at: [-2.1, 0.5, s * 0.905] }, RUST);
    for (const x of [1.55, -1.5]) { k.tube(0.47, 0.47, 0.04, "#1d1f21", { at: [x, 0.46, s * 0.895], rot: [Math.PI / 2, 0, 0] }, RUBBER, 24); k.add(new THREE.TorusGeometry(0.27, 0.115, 10, 24), "#242425", { at: [x, 0.38, s * 0.84] }, RUBBER); k.tube(0.2, 0.2, 0.12, "#cfc9b8", { at: [x, 0.38, s * 0.86], rot: [Math.PI / 2, 0, 0] }, IRON, 16); k.tube(0.07, 0.07, 0.15, "#8c8f8e", { at: [x, 0.38, s * 0.87], rot: [Math.PI / 2, 0, 0] }, IRON, 10); }
    k.tube(0.12, 0.12, 0.05, "#e9e4d0", { at: [2.49, 0.98, s * 0.66], rot: [0, 0, Math.PI / 2] }, { rough: 0.12 }, 16); k.box(0.03, 0.22, 0.1, "#8e2a20", { at: [-2.51, 0.95, s * 0.83] }, { rough: 0.25 });
  }
  k.box(1.96, 0.05, 1.66, "#4e4a43", { at: [-1.5, 0.84, 0] }, RUST); k.box(0.08, 0.5, 1.74, main, { at: [-2.47, 1.02, 0] }, body); k.box(0.06, 0.5, 1.7, main, { at: [-0.52, 1.04, 0] }, body);
  k.box(0.04, 0.26, 1.05, dark, { at: [2.485, 0.96, 0] }, IRON); for (let i = 0; i < 4; i++) k.box(0.05, 0.022, 1.05, "#a9adab", { at: [2.49, 0.87 + i * 0.06, 0] }, IRON);
  for (const x of [2.58, -2.6]) k.round(0.1, 0.17, 1.84, 0.04, "#9ea2a0", { at: [x, 0.56, 0] }, IRON);
  // In the bed: a spare, a toolbox, a few posts.
  tire(k, -2, 0.98, 0.42, 0.38, [0, 0, 0]); k.box(0.42, 0.34, 1.6, "#8d9190", { at: [-0.78, 1.06, 0] }, IRON); for (let i = 0; i < 4; i++) k.bar([-0.95, 0.92, -0.65 + i * 0.13], [-2.7, 1.34, -0.6 + i * 0.12], 0.045, "#7d6a51", WOOD, 7);
}

/** A dump rake nobody has used in fifty years. */
function rake(k: Kit, r: Rnd): void {
  for (const s of [1, -1]) {
    k.add(new THREE.TorusGeometry(0.68, 0.03, 6, 34), RUSTY[0]!, { at: [0, 0.62, s * 1.5], rot: [0, 0, 0] }, RUST);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; k.bar([0, 0.62, s * 1.5], [Math.cos(a) * 0.67, 0.62 + Math.sin(a) * 0.67, s * 1.5], 0.011, RUSTY[i % 4]!, RUST, 4); }
    k.tube(0.09, 0.09, 0.2, RUSTY[2]!, { at: [0, 0.62, s * 1.5], rot: [Math.PI / 2, 0, 0] }, RUST, 10); k.bar([0.1, 0.66, s * 0.5], [2.5, 0.12, s * 0.1], 0.045, "#6f6250", WOOD, 6);
  }
  k.bar([0, 0.62, -1.5], [0, 0.62, 1.5], 0.04, RUSTY[1]!, RUST).bar([-0.2, 0.82, -1.35], [-0.2, 0.82, 1.35], 0.035, RUSTY[0]!, RUST);
  for (let i = 0; i < 22; i++) { const z = -1.3 + i * 0.124, drop = r() * 0.05; for (let j = 0; j < 5; j++) { const a = 0.35 + j * 0.5, b = a + 0.5; k.bar([-0.2 - Math.sin(a) * 0.52, 0.3 + Math.cos(a) * 0.52 - drop, z], [-0.2 - Math.sin(b) * 0.52, 0.3 + Math.cos(b) * 0.52 - drop, z], 0.011, RUSTY[i % 4]!, RUST, 3); } }
  k.bar([0, 0.62, 0], [-0.3, 1.25, 0], 0.03, RUSTY[1]!, RUST).add(new THREE.SphereGeometry(0.24, 12, 6, 0, 6.3, 0, 1.4), RUSTY[3]!, { at: [-0.3, 1.24, 0], rot: [Math.PI, 0, 0] }, RUST);
}

const PILES: Pile[] = [
  // Beside the workshop: pallets, tires, and drums waiting to go back.
  { x: -28.6, z: -44, h: 0, box: [-1.5, -3.6, 1.5, 3.6], build: (k, r, w) => {
    for (let i = 0; i < 5; i++) pallet(k, (r() - 0.5) * 0.1 - 0.4, i * 0.12, 2.5 + (r() - 0.5) * 0.1, (r() - 0.5) * 0.12, r);
    k.box(1.2, 0.03, 1.02, PALE, { at: [-1.22, 0.56, 0.95], rot: [0, 0, 1.25] }, WOOD, 0.1); for (let i = 0; i < 5; i++) k.box(1.16, 0.03, 0.13, "#8a7a61", { at: [-1.17, 0.58, 0.55 + i * 0.2], rot: [0, 0, 1.25] }, WOOD, 0.2);
    for (let i = 0; i < 4; i++) tire(k, -0.5 + (r() - 0.5) * 0.12, 0.16 + i * 0.3, -2.7 + (r() - 0.5) * 0.12, 0.48, [0, 0, 0]);
    tire(k, -0.35, 0.72, -1.45, 0.78, [0, 0.2, 1.24]); tire(k, 0.5, 0.17, -2.1, 0.5, [0, 0, 0]);
    drum(k, -0.95, 0.15, "#2f5f73"); drum(k, -0.3, 0.02, "#6f4330"); drum(k, -0.6, -0.55, "#a5722c");
    weedLine(w, 0.3, 1.8, 0.3, 3.2, 1, 0, r); weedRing(w, -0.5, -2.7, 0.5, r); weedRing(w, 0.5, -2.1, 0.45, r);
  } },
  // Along the barn's end wall: posts, wire, a ladder and a wheelbarrow.
  { x: -52.7, z: -42.6, h: 0, box: [-0.8, -5, 1.1, 5], build: (k, r, w) => {
    for (const s of [0, 0.42]) k.bar([0.55, 0, -3.9 + s], [-0.62, 4.6, -3.9 + s], 0.035, "#a3957c", WOOD, 6);
    for (let i = 0; i < 12; i++) { const t = 0.06 + i * 0.08; k.bar([0.55 - 1.17 * t, 4.6 * t, -3.9], [0.55 - 1.17 * t, 4.6 * t, -3.48], 0.022, "#a3957c", WOOD, 5); }
    for (let i = 0; i < 15; i++) { const row = i < 6 ? 0 : i < 11 ? 1 : 2, n = i - [0, 6, 11][row]!; k.bar([-0.55 + n * 0.17 + row * 0.085, 0.09 + row * 0.15, -2.6 + r() * 0.15], [-0.55 + n * 0.17 + row * 0.085, 0.09 + row * 0.15, -0.4 + r() * 0.2], 0.078, "#83725a", WOOD, 8); }
    for (let i = 0; i < 2; i++) k.add(new THREE.TorusGeometry(0.27, 0.085, 7, 22).rotateX(Math.PI / 2), "#7c7a74", { at: [-0.1, 0.1 + i * 0.17, 0.5] }, IRON);
    drum(k, -0.4, 4.2, "#4f6a4c"); drum(k, 0.25, 4.45, "#8b8d88");
    // Wheelbarrow, tipped up against the wall.
    k.round(0.5, 0.86, 0.66, 0.08, "#5d6f52", { at: [-0.42, 0.72, 2.4], rot: [0, 0, 0.32] }, { rough: 0.6, metal: 0.3 }); for (const s of [1, -1]) k.bar([-0.2, 0.1, 2.4 + s * 0.24], [-0.5, 1.55, 2.4 + s * 0.3], 0.025, "#8a7658", WOOD, 6); tire(k, -0.12, 0.2, 2.4, 0.2, [Math.PI / 2, 0, 0]);
    weedLine(w, 0.35, -2.8, 0.35, 1, 1, 0, r, 0.8);
  } },
  // The scrap pile, past the end of the barn.
  { x: -76, z: -36.5, h: 0.35, box: [-2.4, -1.9, 2.4, 1.9], build: (k, r, w) => {
    for (let i = 0; i < 9; i++) k.box(1.9 + r() * 0.9, 0.025, 0.75, r() < 0.55 ? RUSTY[i % 4]! : "#8d9391", { at: [(r() - 0.5) * 1.6, 0.1 + i * 0.075, (r() - 0.5) * 1.1], rot: [(r() - 0.5) * 0.3, r() * 3.1, (r() - 0.5) * 0.26] }, RUST, 0.12);
    for (let i = 0; i < 11; i++) { const a = r() * 6.28, l = 0.8 + r() * 1.1; k.bar([Math.cos(a) * l, 0.08 + r() * 0.2, Math.sin(a) * l], [-Math.cos(a) * l * 0.7, 0.55 + r() * 0.5, -Math.sin(a) * l * 0.7], 0.025 + r() * 0.03, RUSTY[i % 4]!, RUST, 6); }
    k.add(new THREE.TorusGeometry(0.52, 0.045, 6, 26), RUSTY[1]!, { at: [1.5, 0.45, 0.9], rot: [-0.5, 0.4, 0] }, RUST); for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.28; k.box(0.5, 0.05, 0.05, RUSTY[1]!, { at: [1.5 + Math.cos(a) * 0.23, 0.45 + Math.sin(a) * 0.21, 0.9 - Math.sin(a) * 0.1], rot: [0, 0.4, a] }, RUST); }
    for (let i = 0; i < 4; i++) k.add(new THREE.SphereGeometry(0.34, 18, 5, 0, 6.3, 0, 0.7).scale(1, 0.6, 1), RUSTY[(i + 2) % 4]!, { at: [-1.75, 0.05 + i * 0.05, 0.95 + i * 0.04], rot: [(r() - 0.5) * 0.3, 0, 0.1] }, RUST);
    drum(k, -1.5, -0.9, "#6f4330", true); k.round(0.9, 0.62, 0.55, 0.06, "#55606a", { at: [1.1, 0.32, -1], rot: [0.1, 0.5, 0.12] }, RUST); tire(k, 2, 0.14, -0.2, 0.42, [0.1, 0, 0]);
    for (const [x, z, q] of [[0, 0, 1.5], [1.5, 0.9, 0.4], [-1.6, 0.5, 0.6]] as const) weedRing(w, x, z, q, r, 0.9);
  } },
  { x: -36.5, z: 45.2, h: 0.5, box: [-1.2, -1.7, 2.7, 1.7], build: (k, r, w) => { rake(k, r); weedLine(w, -0.4, -1.5, -0.4, 1.5, 1, 0, r, 1.8); weedRing(w, 0, 1.5, 0.35, r, 2); weedRing(w, 0, -1.5, 0.35, r, 2); weedLine(w, 0.4, 0, 2.4, 0, 0, 1, r, 1.4); } },
  { x: -62.6, z: 8.2, h: 0.12, box: [-2.7, -1.1, 2.7, 1.1], build: (k) => pickup(k) },
  // The house's gas tank, by the garden fence.
  { x: -57.4, z: 31.4, h: 0, box: [-1.5, -0.7, 1.5, 0.7], build: (k, r, w) => {
    k.tube(0.5, 0.5, 2.1, "#dcdcd4", { at: [0, 0.82, 0], rot: [0, 0, Math.PI / 2] }, { rough: 0.45 }, 26); for (const s of [1, -1]) { k.add(new THREE.SphereGeometry(0.5, 22, 10), "#dcdcd4", { at: [s * 1.05, 0.82, 0], scale: [0.55, 1, 1] }, { rough: 0.45 }); k.box(0.22, 0.36, 0.7, "#9b968b", { at: [s * 0.7, 0.16, 0] }, WOOD); }
    k.tube(0.16, 0.18, 0.22, "#8b9191", { at: [0, 1.38, 0] }, IRON); weedLine(w, -1, 0, 1, 0, 0, 1, r, 0.8);
  } },
  // A gate swung back on each side of the way in from the road.
  { x: -44, z: -50.4, h: 0, box: [-0.3, -1.7, 0.3, 1.7], build: (k, r, w) => { gate(k); weedLine(w, 0, -1.4, 0, 1.6, 1, 0, r, 1.3); } },
  { x: -54, z: -50.4, h: 0, box: [-0.3, -1.7, 0.3, 1.7], build: (k, r, w) => { gate(k); weedLine(w, 0, -1.4, 0, 1.6, -1, 0, r, 1.3); } },
  // The pole the yard light hangs from.
  { x: -51.9, z: -35.9, h: 0, box: [-0.4, -0.4, 0.4, 0.4], build: (k, r, w) => {
    k.tube(0.1, 0.14, 8.6, "#5b4a39", { at: [0, 4.3, 0] }, WOOD, 9); k.bar([0, 8.1, 0], [1.3, 8.45, 0.6], 0.035, "#8b9191", IRON, 6); k.add(new THREE.SphereGeometry(0.26, 16, 8, 0, 6.3, 0, 1.6), "#7f8683", { at: [1.35, 8.36, 0.62] }, IRON); k.add(new THREE.SphereGeometry(0.15, 12, 8), "#f0e6c8", { at: [1.35, 8.3, 0.62] }, { rough: 0.2 });
    k.box(0.2, 0.34, 0.16, "#8b9191", { at: [0, 1.6, 0.14] }, IRON); weedRing(w, 0, 0, 0.14, r, 4);
  } },
];
/** A tube gate, open. */
function gate(k: Kit): void {
  k.box(0.18, 1.6, 0.18, "#7d6a51", { at: [0, 0.8, -1.62] }, WOOD);
  for (let i = 0; i < 5; i++) k.bar([0, 0.3 + i * 0.22, -1.5], [0, 0.3 + i * 0.22, 1.6], 0.022, "#8e9390", IRON, 6);
  for (const z of [-1.5, 0.05, 1.6]) k.bar([0, 0.28, z], [0, 1.2, z], 0.026, "#8e9390", IRON, 6);
  k.bar([0, 0.3, -1.5], [0, 1.18, 1.6], 0.018, "#8e9390", IRON, 5);
}

export class Clutter {
  readonly group = new THREE.Group();
  private readonly piles: { pile: Pile; root: THREE.Group }[];
  private seen = "";

  constructor() {
    const mat = propMaterial(1);
    this.piles = PILES.map((pile, i) => {
      const k = new Kit(70 + i), r = seeded(170 + i), w: Weed[] = [], root = new THREE.Group();
      pile.build(k, r, w);
      root.add(k.build(mat)); if (w.length) root.add(weedMesh(w, r));
      root.position.set(pile.x, 0, pile.z); root.rotation.y = -pile.h;
      this.group.add(root);
      return { pile, root };
    });
  }

  /** Clear away whatever is in the way of a building or a machine's home. */
  update(farm: Farm): void {
    const key = farm.built + farm.units.map((m) => `${m.home.x.toFixed(1)},${m.home.z.toFixed(1)}`).join(";");
    if (key === this.seen) return;
    this.seen = key;
    for (const { pile, root } of this.piles)
      root.visible = !farm.buildings.some((b) => !b.fixed && overlap(pile, pile.box, b, KINDS[b.kind].area)) && !farm.units.some((m) => !farm.shedAt(m.home) && overlap(pile, pile.box, m.home, footprint(m)));
  }
}
