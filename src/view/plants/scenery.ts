/** Everything on the land that isn't a machine: buildings, trees, fences, grass. */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { YARD, YARD_TREES } from "../../game/config";
import { FIELDS } from "../../game/land/land";
import { HEDGE, POLES, POLE_Z, STRAW } from "../../game/driving/solid";
import { Kit, propMaterial, seeded } from "../kit";
import type { Finish } from "../kit";
import { GRASS } from "../land/grass";
import type { Ground } from "../land/ground";
import { CORN_GL, cornIs } from "./corn";
import { IN_ROW } from "../land/trace";
import { shade, SNOW } from "../sky/looks";
import { Grove } from "./trees";
import { scatter, scatterAt, thin, wind } from "./scatter";
import type { Bit } from "./scatter";
import { looseClods } from "../land/soilart";
import { bank, bankMesh, banks } from "../land/banks";
import { YARD_GL, hideWeeds, roughGrass, weedLine, weedMesh, weedRing, yarded } from "../land/yard";
import type { Weed } from "../land/yard";
import { parts } from "../seen";

export const TIN: Finish = { metal: 0.6, rough: 0.42 };
/** Painted sheet metal. The 0.42 is what marks a surface as corrugated (kit.ts). */
export const SHEET: Finish = { metal: 0.2, rough: 0.42 };
export const STEEL: Finish = { metal: 0.75, rough: 0.35 };
export const WOOD: Finish = { rough: 0.9 };
/** Just under wood's roughness, so it isn't taken for painted boards and doesn't flake. */
// The exact roughness is what tells the surface code in kit.ts which photo to use.
export const HAY: Finish = { rough: 0.84 };
/** Galvanized sheet, ribbed where it stands upright. */
export const GALV: Finish = { metal: 0.6, rough: 0.36 };
/** Poured concrete, and a concrete floor with joints sawn in it. */
export const CONCRETE: Finish = { rough: 0.82 };
export const FLOOR: Finish = { rough: 0.83 };

/** A wall of upright boards between two points, with a peak if `gable` is set. */
export function boards(k: Kit, x0: number, z0: number, x1: number, z1: number, h: number, hex: string, opts: { y?: number; gable?: (t: number) => number; skip?: (t: number, y: number) => boolean; /** How many boards have been replaced over the years. */ patched?: number; /** Sheet metal instead of wood. */ tin?: boolean } = {}): void {
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 0.42), ang = -Math.atan2(z1 - z0, x1 - x0), y0 = opts.y ?? 0;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, top = h + (opts.gable?.(t) ?? 0);
    const from = opts.skip?.(t, y0) ? opts.skip(t, 99) ? top : 4.2 : y0;
    if (top - from < 0.05) continue;
    const luck = Math.abs(Math.sin(i * 91.7 + x0 * 7.3 + z0 * 3.1)), board = opts.patched && luck < opts.patched ? (luck < opts.patched / 2 ? "#75695b" : "#7c4a3a") : hex;
    k.box(len / n - 0.025, top - from, 0.1, board, { at: [x0 + (x1 - x0) * t, from + (top - from) / 2, z0 + (z1 - z0) * t], rot: [0, ang, 0] }, opts.tin ? SHEET : WOOD, opts.tin ? 0.04 : 0.13);
  }
}

/** Tin sheets laid along a sloping roof, some of them rusty. */
export function roofPlane(k: Kit, cx: number, cz: number, alongX: number, a: [number, number], b: [number, number], hex: string, rust: number, rnd: () => number): void {
  const n = Math.round(alongX / 0.9), dz = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dz, dy), tilt = -Math.atan2(dy, dz);
  for (let i = 0; i < n; i++) {
    const x = cx - alongX / 2 + ((i + 0.5) * alongX) / n, col = rnd() < rust ? (rnd() < 0.5 ? "#6e4a3a" : "#7b5744") : hex;
    k.box(alongX / n - 0.015, 0.06, len, col, { at: [x, (a[1] + b[1]) / 2, cz + (a[0] + b[0]) / 2], rot: [tilt, 0, 0] }, TIN, 0.07);
    k.box(0.05, 0.05, len, col, { at: [x - alongX / n / 2, (a[1] + b[1]) / 2 + 0.05, cz + (a[0] + b[0]) / 2], rot: [tilt, 0, 0] }, TIN);
  }
}

function workshop(k: Kit, rnd: () => number): void {
  const cx = -38, z1 = -39.6, z0 = -48.4, x0 = -45.4, x1 = -30.6, h = 4.6, tin = "#dcdeda", post = "#4a5054", cz = (z0 + z1) / 2;
  k.box(15.6, 0.14, 13.4, "#a5a096", { at: [cx, 0.03, cz + 1.8] }, FLOOR);
  k.box(9, 0.02, 4.4, "#77726a", { at: [cx, 0.11, z1 + 1] }, CONCRETE);
  boards(k, x0, z0, x1, z0, h + 1, tin, { tin: true }); boards(k, x0, z0, x0, z1, h, tin, { tin: true, gable: (t) => 1 - t }); boards(k, x1, z0, x1, z1, h, tin, { tin: true, gable: (t) => 1 - t });
  roofPlane(k, cx, 0, 15.8, [z0 - 0.4, h + 1.15], [z1 + 0.9, h - 0.05], "#4b565d", 0, rnd);
  k.box(x1 - x0 + 0.06, 1, 0.16, "#3d454a", { at: [cx, 0.5, z0] }, { rough: 0.6 }); for (const x of [x0, x1]) k.box(0.16, 1, z1 - z0, "#3d454a", { at: [x, 0.5, cz] }, { rough: 0.6 });
  for (const x of [x0, -40.4, -35.6, x1]) k.box(0.24, h, 0.24, post, { at: [x, h / 2, z1] }, WOOD);
  k.box(15, 0.4, 0.2, post, { at: [cx, h - 0.25, z1] }, WOOD);
  // Sign.
  k.box(5.2, 0.95, 0.1, "#e4ddca", { at: [cx, h + 0.35, z1 + 1] }, WOOD); k.box(5.4, 0.1, 0.14, "#8e3527", { at: [cx, h + 0.86, z1 + 1] }); k.box(5.4, 0.1, 0.14, "#8e3527", { at: [cx, h - 0.16, z1 + 1] });
  // Bench, vise, pegboard, tools, tires, drums, chain hoist.
  k.box(9, 0.12, 0.9, "#7a5d3f", { at: [cx, 1, z0 + 0.7] }, WOOD); for (const x of [-42, -38, -34]) k.box(0.14, 1, 0.8, "#5f472f", { at: [x, 0.5, z0 + 0.7] }, WOOD);
  k.box(9, 1.7, 0.08, "#c9b182", { at: [cx, 2.3, z0 + 0.2] });
  for (let i = 0; i < 15; i++) k.box(0.09, 0.4 + rnd() * 0.6, 0.06, ["#9a9c9b", "#a33a24", "#3a3d3f"][i % 3]!, { at: [-42 + i * 0.57, 2.35 + rnd() * 0.2, z0 + 0.28] }, STEEL);
  k.box(0.4, 0.3, 0.3, "#2f5f73", { at: [-35, 1.2, z0 + 0.9] }, STEEL);
  for (let i = 0; i < 4; i++) k.add(new THREE.TorusGeometry(0.55, 0.2, 10, 22).rotateX(Math.PI / 2), "#232324", { at: [-44, 0.3 + i * 0.4, -46.6] });
  k.round(1.5, 1.2, 0.7, 0.05, "#a33a24", { at: [-32.2, 0.75, -46.8] }, { rough: 0.35, metal: 0.3 });
  for (let i = 0; i < 4; i++) k.box(1.35, 0.02, 0.03, "#ddd", { at: [-32.2, 0.4 + i * 0.27, -46.43] }, STEEL);
  for (const [x, z, c] of [[-31.4, -41, "#2f5f73"], [-31.5, -42, "#a5722c"], [-44.6, -41, "#5a5c5b"]] as const) { k.tube(0.32, 0.32, 0.95, c, { at: [x, 0.5, z] }, { rough: 0.45, metal: 0.3 }, 18); k.tube(0.34, 0.34, 0.04, c, { at: [x, 0.62, z] }, STEEL, 18); }
  k.box(15, 0.25, 0.18, "#c9a02c", { at: [cx, 4.1, -44] }, STEEL); k.box(0.4, 0.45, 0.35, "#c9a02c", { at: [-36.5, 3.8, -44] }, STEEL); k.tube(0.025, 0.025, 1.6, "#3a3d3f", { at: [-36.5, 2.9, -44] }, STEEL);
}

/** A small square bale: soft corners, and two strings round it the long way. */
export function squareBale(k: Kit, x: number, y: number, z: number, turn = 0): void {
  k.add(new RoundedBoxGeometry(1.1, 0.5, 0.55, 3, 0.06), "#c2a25e", { at: [x, y, z], rot: [0, turn, 0] }, HAY, 0.12);
  for (const s of [0.13, -0.13]) k.box(1.112, 0.512, 0.016, "#7d5a2c", { at: [x + Math.sin(turn) * s, y, z + Math.cos(turn) * s], rot: [0, turn, 0] }, { rough: 0.7 });
}
/** A round bale on its side, wound from the middle out, with net wrap round it. */
export function roundBale(k: Kit, x: number, z: number, turn: number, y = 0.9): void {
  const R = 0.95;
  k.add(new THREE.LatheGeometry([[0, -0.72], [0.5, -0.75], [0.86, -0.74], [0.93, -0.69], [R, -0.6], [R + 0.012, 0], [R, 0.6], [0.93, 0.69], [0.86, 0.74], [0.5, 0.75], [0, 0.72]].map(([a, b]) => new THREE.Vector2(a, b)), 28), "#b0925a", { at: [x, y, z], rot: [Math.PI / 2, 0, turn] }, HAY, 0.08);
  for (const e of [1, -1]) for (let r = 0.16; r < 0.86; r += 0.115) k.add(new THREE.TorusGeometry(r, 0.02, 4, 26), "#8a7044", { at: [x - Math.sin(turn) * e * 0.735, y, z + Math.cos(turn) * e * 0.735], rot: [0, -turn, 0] }, HAY, 0.2);
}

export function grainBin(k: Kit, x: number, z: number, r: number, h: number): void {
  k.tube(r + 0.3, r + 0.3, 0.3, "#9b968b", { at: [x, 0.1, z] }, CONCRETE, 40);
  for (let i = 0; i < Math.round(h / 0.45); i++) {
    const y = 0.25 + i * 0.45;
    k.tube(r, r, 0.46, "#b9bfbf", { at: [x, y + 0.2, z] }, GALV, 48);
    if (i % 2) continue;
    // Each ring is made of sheets, lapped and bolted, the joints staggered from ring to ring.
    k.tube(r + 0.018, r + 0.018, 0.05, "#a2a8a8", { at: [x, y, z] }, STEEL, 48);
    const sheets = Math.round(r * 2.2);
    for (let j = 0; j < sheets; j++) { const a = ((j + (i % 4 ? 0.5 : 0)) / sheets) * Math.PI * 2; k.box(0.02, 0.86, 0.07, "#a4aaaa", { at: [x + Math.cos(a) * r, Math.min(y + 0.45, h - 0.2), z + Math.sin(a) * r], rot: [0, -a, 0] }, STEEL); }
  }
  k.add(new THREE.ConeGeometry(r + 0.25, r * 0.55, 28), "#aab0b0", { at: [x, 0.25 + h + r * 0.27, z] }, GALV);
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; k.bar([x + Math.cos(a) * (r + 0.25), 0.27 + h, z + Math.sin(a) * (r + 0.25)], [x + Math.cos(a) * 0.4, 0.2 + h + r * 0.53, z + Math.sin(a) * 0.4], 0.04, "#9aa0a0", STEEL, 5); }
  k.tube(0.45, 0.45, 0.35, "#8b9191", { at: [x, 0.4 + h + r * 0.55, z] }, STEEL);
  const a = 0.95, lx = x + Math.cos(a) * (r + 0.12), lz = z + Math.sin(a) * (r + 0.12);
  for (const s of [1, -1]) k.bar([lx - Math.sin(a) * 0.22 * s, 0.3, lz + Math.cos(a) * 0.22 * s], [lx - Math.sin(a) * 0.22 * s, h + 0.3, lz + Math.cos(a) * 0.22 * s], 0.03, "#8a8f8f", STEEL, 5);
  for (let i = 0; i < h / 0.4; i++) k.bar([lx - Math.sin(a) * 0.22, 0.5 + i * 0.4, lz + Math.cos(a) * 0.22], [lx + Math.sin(a) * 0.22, 0.5 + i * 0.4, lz - Math.cos(a) * 0.22], 0.02, "#8a8f8f", STEEL, 5);
}

function farmhouse(k: Kit, panes: Kit): void {
  const cx = -66.5, cz = 21.5, w = 10, d = 7, h = 5.4, white = "#ddd8c8", trim = "#f0ece0";
  k.box(w + 0.3, 0.7, d + 0.3, "#8d877a", { at: [cx, 0.3, cz] }, CONCRETE);
  for (let i = 0; i < 17; i++) { // clapboards
    const y = 0.8 + i * 0.29;
    k.box(w + 0.02, 0.27, d + 0.02, white, { at: [cx, y, cz], rot: [0, 0, 0] }, WOOD, 0.025); k.box(w + 0.1, 0.05, d + 0.1, "#cbc5b3", { at: [cx, y - 0.13, cz] }, WOOD);
  }
  for (let i = 0; i < 9; i++) k.box(0.1, 0.32, d * (1 - (i + 0.5) / 9.5), white, { at: [cx + w / 2 - 0.05, h + 0.25 + i * 0.3, cz] }, WOOD, 0.025);
  for (let i = 0; i < 9; i++) k.box(0.1, 0.32, d * (1 - (i + 0.5) / 9.5), white, { at: [cx - w / 2 + 0.05, h + 0.25 + i * 0.3, cz] }, WOOD, 0.025);
  for (const s of [1, -1]) for (let r = 0; r < 9; r++) {
    const t = (r + 0.5) / 9, z = s * (d / 2 + 0.5) * (1 - t), y = h - 0.2 + t * 3.15;
    for (let i = 0; i < 12; i++) k.box(0.93, 0.07, 0.56, "#55606a", { at: [cx - 5.1 + i * 0.93, y + 0.1, cz + z], rot: [s * 0.665, 0, 0] }, WOOD, 0.16);
  }
  const window = (x: number, y: number, z: number, side: boolean): void => {
    const sz = (a: number, b: number, c: number): [number, number, number] => (side ? [c, b, a] : [a, b, c]);
    k.box(...sz(1.1, 1.5, 0.12), trim, { at: [x, y, z] }); panes.box(...sz(0.86, 1.24, 0.16), "#ffffff", { at: [x, y, z] }); k.box(...sz(0.86, 0.06, 0.2), trim, { at: [x, y, z] }); k.box(...sz(0.05, 1.24, 0.19), trim, { at: [x, y, z] }); k.box(...sz(1.24, 0.09, 0.26), trim, { at: [x, y - 0.78, z] });
    for (const s of [1, -1]) k.box(...sz(0.34, 1.5, 0.1), "#3d5a4c", { at: side ? [x, y, z + s * 0.74] : [x + s * 0.74, y, z] });
  };
  for (const x of [-3, 0, 3]) window(cx + x, 4.1, cz + d / 2 + 0.03, false);
  for (const x of [-3, 3]) window(cx + x, 1.95, cz + d / 2 + 0.03, false);
  for (const z of [-1.8, 1.8]) { window(cx + w / 2 + 0.03, 4.1, cz + z, true); window(cx + w / 2 + 0.03, 1.95, cz + z, true); }
  k.box(1.1, 2.2, 0.14, "#8e3527", { at: [cx, 1.8, cz + d / 2 + 0.05] }, { rough: 0.5 });
  // Porch.
  k.box(w, 0.2, 2.2, "#8a7658", { at: [cx, 0.65, cz + d / 2 + 1.1] }, WOOD); k.box(w + 0.4, 0.12, 2.6, "#55606a", { at: [cx, 3.1, cz + d / 2 + 1.1], rot: [0.12, 0, 0] });
  for (let i = 0; i < 5; i++) k.box(0.14, 2.4, 0.14, trim, { at: [cx - w / 2 + 0.1 + (i * (w - 0.2)) / 4, 1.9, cz + d / 2 + 2.05] });
  for (let i = 0; i < 2; i++) k.box(1.8, 0.2, 0.4, "#8a7658", { at: [cx, 0.42 - i * 0.2, cz + d / 2 + 2.4 + i * 0.35] }, WOOD);
  // Corner boards, gutters and downspouts, a porch rail, a screen door, and a vent up in the gable.
  for (const x of [1, -1]) for (const z of [1, -1]) k.box(0.2, h - 0.6, 0.2, trim, { at: [cx + (x * w) / 2, h / 2 + 0.35, cz + (z * d) / 2] }, WOOD);
  for (const s of [1, -1]) { k.box(w + 1.1, 0.13, 0.15, "#cfcabc", { at: [cx, h - 0.2, cz + s * (d / 2 + 0.52)] }, { rough: 0.5 }); k.bar([cx + w / 2 + 0.12, h - 0.2, cz + s * (d / 2 + 0.4)], [cx + w / 2 + 0.12, 0.3, cz + s * (d / 2 + 0.16)], 0.045, "#cfcabc", { rough: 0.5 }, 6); }
  for (const s of [1, -1]) {
    k.box(w / 2 - 1.1, 0.07, 0.07, trim, { at: [cx + s * (w / 4 + 0.5), 1.55, cz + d / 2 + 2.05] }, WOOD); k.box(w / 2 - 1.1, 0.06, 0.06, trim, { at: [cx + s * (w / 4 + 0.5), 0.92, cz + d / 2 + 2.05] }, WOOD);
    for (let i = 0; i < 13; i++) k.box(0.045, 0.62, 0.045, trim, { at: [cx + s * (1.15 + i * 0.31), 1.24, cz + d / 2 + 2.05] }, WOOD, 0.05);
    k.box(0.07, 0.7, 0.62, "#5b5a52", { at: [cx + s * (w / 2 + 0.03), h + 1.35, cz] }, WOOD); for (let i = 0; i < 5; i++) k.box(0.1, 0.05, 0.62, trim, { at: [cx + s * (w / 2 + 0.05), h + 1.08 + i * 0.135, cz] }, WOOD);
  }
  k.box(0.82, 1.7, 0.18, "#4a4f4c", { at: [cx, 1.9, cz + d / 2 + 0.06] }, { rough: 0.5 }); k.box(1.02, 0.08, 0.2, trim, { at: [cx, 1.55, cz + d / 2 + 0.07] }, WOOD);
  for (const x of [-3.4, 2.6]) { k.box(0.6, 0.06, 0.55, "#6f7f6d", { at: [cx + x, 1.15, cz + d / 2 + 1] }, WOOD); k.box(0.6, 0.62, 0.06, "#6f7f6d", { at: [cx + x, 1.45, cz + d / 2 + 0.72], rot: [-0.2, 0, 0] }, WOOD); for (const a of [1, -1]) for (const b of [1, -1]) k.box(0.05, 0.4, 0.05, "#6f7f6d", { at: [cx + x + a * 0.26, 0.95, cz + d / 2 + 1 + b * 0.22] }, WOOD); }
  k.box(0.8, 2.2, 0.8, "#8f5443", { at: [cx - 2.6, h + 3.1, cz - 0.6] }); for (let i = 0; i < 8; i++) k.box(0.82, 0.02, 0.82, "#6f4436", { at: [cx - 2.6, h + 2.4 + i * 0.23, cz - 0.6] }); k.box(0.95, 0.18, 0.95, "#7a4537", { at: [cx - 2.6, h + 4.2, cz - 0.6] });
}

function fence(k: Kit, pts: [number, number][], rnd: () => number): void {
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!, len = Math.hypot(bx - ax, bz - az), n = Math.round(len / 3);
    for (let j = 0; j <= n; j++) k.box(0.17, 1.35, 0.17, "#85745c", { at: [ax + ((bx - ax) * j) / n, 0.62, az + ((bz - az) * j) / n], rot: [(rnd() - 0.5) * 0.1, rnd(), (rnd() - 0.5) * 0.1] }, WOOD, 0.15);
    for (let j = 0; j < n; j++) for (const y of [0.45, 0.8, 1.12]) {
      const t = (j + 0.5) / n;
      k.box(len / n + 0.1, 0.12, 0.05, "#948269", { at: [ax + (bx - ax) * t, y + (rnd() - 0.5) * 0.05, az + (bz - az) * t], rot: [0, -Math.atan2(bz - az, bx - ax), (rnd() - 0.5) * 0.03] }, WOOD, 0.14);
    }
  }
}

const vec = (x: number, z: number): string => `vec2(${x.toFixed(1)}, ${z.toFixed(1)})`;

export class Scenery {
  readonly group = new THREE.Group();
  private readonly rotor: THREE.Object3D;
  /** Everything that casts soft shade. */
  readonly trees: THREE.Mesh[];
  readonly shopLight: THREE.PointLight;
  readonly yardLight: THREE.PointLight;
  /** Dark glass by day, lamplight after dusk. */
  private readonly panes = new THREE.MeshStandardMaterial({ color: "#2c363b", roughness: 0.12, metalness: 0.2, emissive: "#ffb75e", emissiveIntensity: 0 });

  constructor(ground: Ground) {
    const rnd = seeded(20), mat = propMaterial(0.9);
    const y = new Kit(11), house = new Kit(16), glass = new Kit(15), r0 = seeded(20);
    workshop(y, r0); grainBin(y, -21.8, -44, 3.3, 6.4); grainBin(y, -15, -44.6, 2.4, 4.6); farmhouse(house, glass);
    this.group.add(y.build(mat), house.build(propMaterial(0.35)), glass.build(this.panes));

    const p = new Kit(12);
    fence(p, [[-82, -52], [-54, -52]], rnd); fence(p, [[-44, -52], [-6, -52]], rnd);
    fence(p, [[-79, 34], [-54, 34], [-54, 30]], rnd);
    // Round bales lined up across the lane from the bins.
    for (const [x, z, a] of [[10.6, -49.5, 0.1], [13, -49.7, 0.05], [15.4, -49.5, 0.12], [17.8, -49.8, 0.02], [14.2, -46.7, 1.4]] as const) roundBale(p, x, z, a);
    for (let i = 0; i < 9; i++) squareBale(p, STRAW.x - 1.1 + (i % 3) * 1.15 - (i > 5 ? 0.5 : 0), 0.25 + Math.floor(i / 3) * 0.5, STRAW.z + (i % 2) * 0.1, (rnd() - 0.5) * 0.15);
    // Mailbox, poles and wire along the road.
    p.box(0.12, 1.1, 0.12, "#6d5a43", { at: [-45.6, 0.55, -53] }); p.round(0.3, 0.3, 0.6, 0.12, "#8b9191", { at: [-45.6, 1.2, -53] }, STEEL); p.box(0.03, 0.2, 0.12, "#b5412c", { at: [-45.42, 1.38, -52.9] });
    POLES.forEach((x, i) => {
      p.tube(0.11, 0.15, 8.5, "#5b4a39", { at: [x, 4.2, POLE_Z] }, WOOD, 8); p.box(0.12, 0.14, 1.9, "#5b4a39", { at: [x, 7.9, POLE_Z] }, WOOD);
      const nx = POLES[i + 1];
      if (nx !== undefined) for (const dz of [-0.8, 0.8]) for (let j = 0; j < 8; j++) {
        const y = (t: number): number => 8.05 - 4 * t * (1 - t) * 1.1, a = j / 8, b = (j + 1) / 8;
        p.bar([x + (nx - x) * a, y(a), POLE_Z + dz], [x + (nx - x) * b, y(b), POLE_Z + dz], 0.02, "#2b2b2b", {}, 3);
      }
    });
    // Windmill tower and stock tank.
    for (const sx of [1, -1]) for (const sz of [1, -1]) p.bar([-75 + sx * 1.3, 0, -13 + sz * 1.3], [-75 + sx * 0.2, 11, -13 + sz * 0.2], 0.06, "#8a8f8d", STEEL, 5);
    for (let i = 1; i < 6; i++) { const w = 1.3 - i * 0.2, y = i * 2; for (const s of [1, -1]) { p.bar([-75 - w, y, -13 + s * w], [-75 + w, y, -13 + s * w], 0.03, "#8a8f8d", STEEL, 4); p.bar([-75 + s * w, y, -13 - w], [-75 + s * w, y, -13 + w], 0.03, "#8a8f8d", STEEL, 4); } }
    p.box(1.9, 0.75, 0.04, "#b5412c", { at: [-76.6, 11.2, -13] }, TIN); p.bar([-75.6, 11.2, -13], [-74.2, 11.2, -13], 0.07, "#6d7270", STEEL);
    p.tube(1.4, 1.4, 0.8, "#8b9191", { at: [-76, 0.4, -8.4] }, STEEL, 26); p.tube(1.32, 1.32, 0.02, "#3a5157", { at: [-76, 0.72, -8.4] }, { rough: 0.05 }, 26);
    // Woodpile and split-rail bits by the house.
    for (let i = 0; i < 26; i++) p.tube(0.17, 0.17, 1.1, "#8a6a48", { at: [-60.2 + (i % 8) * 0.35 + (Math.floor(i / 8) % 2) * 0.17, 0.17 + Math.floor(i / 8) * 0.3, 16.6], rot: [Math.PI / 2, 0, 0] }, WOOD, 8);

    const trunks = new Kit(14), grove = new Grove(trunks, rnd);
    const leaves = { maple: ["#c4622b", "#d58a34", "#b5482a", "#cf7a2e"], gold: ["#d3a63f", "#c08c34", "#dcb95a"], oak: ["#8d7a35", "#a5803a", "#7a7236", "#b08a3e"], fir: ["#3d5438", "#4a6140", "#344a34"] };
    for (const [x, z, size, kind] of YARD_TREES) grove.tree(x, z, size, leaves[kind], kind);
    for (const [x, z, h, maple] of HEDGE) grove.shrub(x, z, h, maple ? leaves.maple : leaves.oak);
    for (let i = 0; i < 12; i++) grove.shrub(-66.5 + (i < 6 ? -4.6 + i * 0.62 : 1.5 + (i - 6) * 0.62), 27.75, 0.7 + rnd() * 0.25, i % 3 === 2 ? leaves.maple : leaves.oak); // along the porch
    const crowns = grove.build(), wood = trunks.build(mat);
    wood.castShadow = false;
    parts(crowns, 24); parts(wood, 24);
    this.trees = [crowns, wood];
    this.group.add(parts(p.build(mat), 14), crowns, wood);

    const r = new Kit(13);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; r.add(new THREE.BoxGeometry(0.03, 1.15, 0.4).rotateY(0.5).translate(0, 1.15, 0).rotateX(a), "#c4c8c4", {}, TIN, 0.08); }
    r.add(new THREE.TorusGeometry(1.1, 0.03, 5, 30).rotateY(Math.PI / 2), "#8a8f8d", {}, STEEL).tube(0.14, 0.14, 0.3, "#6d7270", { rot: [0, 0, Math.PI / 2] }, STEEL);
    this.rotor = r.build(mat);
    this.rotor.position.set(-74, 11.2, -13);
    this.group.add(this.rotor);

    this.shopLight = new THREE.PointLight("#ffcf87", 0, 24, 1.6); this.shopLight.position.set(-38, 3.9, -43);
    this.yardLight = new THREE.PointLight("#ffd9a0", 0, 48, 1.5); this.yardLight.position.set(-50.5, 8, -35.2);
    this.group.add(this.shopLight, this.yardLight);

    this.group.add(this.weeds(), this.banks());
    this.plants(ground, rnd);
  }

  /** Weeds round everything that came with the farm. The buildings you put up bring their own. */
  private weeds(): THREE.Mesh {
    const w: Weed[] = [], r = seeded(88);
    weedLine(w, -45.4, -48.4, -30.6, -48.4, 0, -1, r); weedLine(w, -45.4, -48.4, -45.4, -40.6, -1, 0, r); weedLine(w, -30.6, -48.4, -30.6, -40.6, 1, 0, r); // workshop
    weedRing(w, -21.8, -44, 3.65, r, 1, true); weedRing(w, -15, -44.6, 2.75, r, 1, true);
    weedLine(w, -71.7, 17.9, -61.3, 17.9, 0, -1, r, 0.6); weedLine(w, -61.3, 18, -61.3, 25, 1, 0, r, 0.5); weedLine(w, -71.7, 18, -71.7, 25, -1, 0, r, 0.8); // house
    for (const [x0, z0, x1, z1] of [[-82, -52, -54, -52], [-44, -52, -6, -52], [-79, 34, -54, 34]] as const) { weedLine(w, x0, z0, x1, z1, 0, 1, r, 1.1); weedLine(w, x0, z0, x1, z1, 0, -1, r, 1.1); }
    weedLine(w, -54, 34, -54, 30, 1, 0, r);
    for (const x of POLES) weedRing(w, x, POLE_Z, 0.16, r, 3);
    for (const sx of [1, -1]) for (const sz of [1, -1]) weedRing(w, -75 + sx * 1.3, -13 + sz * 1.3, 0.12, r, 4);
    weedRing(w, -76, -8.4, 1.42, r, 0.9); weedRing(w, -45.6, -53, 0.1, r, 4);
    weedLine(w, -60.4, 17.2, -57.4, 17.2, 0, 1, r, 0.6); weedLine(w, -60.4, 16, -57.4, 16, 0, -1, r);
    weedLine(w, 9.6, -48.6, 18.8, -48.6, 0, 1, r, 0.7); weedLine(w, 9.6, -50.6, 18.8, -50.6, 0, -1, r);
    for (const [x, z, h] of YARD_TREES) weedRing(w, x, z, h * 0.045, r, 1.4);
    return weedMesh(w, r, true);
  }

  /** Snowdrifts round the same walls and fences. */
  private banks(): THREE.Mesh {
    const b = banks(), r = seeded(89);
    bank(b, -45.4, -48.4, -30.6, -48.4, 0, -1, r); bank(b, -45.4, -48.4, -45.4, -40.6, -1, 0, r); bank(b, -30.6, -48.4, -30.6, -40.6, 1, 0, r); // workshop
    bank(b, -71.7, 17.9, -61.3, 17.9, 0, -1, r); bank(b, -61.3, 18, -61.3, 25, 1, 0, r); bank(b, -71.7, 18, -71.7, 25, -1, 0, r); // house
    for (const [x0, z0, x1, z1] of [[-82, -52, -54, -52], [-44, -52, -6, -52], [-79, 34, -54, 34]] as const) { bank(b, x0, z0, x1, z1, 0, 1, r, 0.7); bank(b, x0, z0, x1, z1, 0, -1, r, 0.7); }
    bank(b, 9.6, -48.6, 18.8, -48.6, 0, 1, r, 0.8);
    return bankMesh(b);
  }

  private readonly tufts: { mesh: THREE.Mesh; many: number; wide: number; uBlades: { value: THREE.Vector2 } }[] = [];
  /** How many blades to draw in a tuft, by how much ground is under each pixel. */
  private thinGrass(meters: number): void {
    for (const { mesh, many, wide, uBlades } of this.tufts) {
      const kept = many * THREE.MathUtils.clamp((wide * 2) / (meters * 0.8), 0.35, 1);
      uBlades.value.set(kept, many / kept); mesh.geometry.setDrawRange(0, Math.ceil(kept) * 9);
    }
  }

  /** Loose clods on turned ground. Hidden when there's none in sight. */
  clods!: THREE.Group;
  /** Which fields have turned ground, and which have stubble. */
  readonly turned = FIELDS.map(() => false); readonly stubbly = FIELDS.map(() => false);
  private plants(ground: Ground, rnd: () => number): void {
    const bit = (across: number, size: number, tall: number, lean: number): Bit => ({ x: rnd() * across, z: rnd() * across, turn: rnd() * 6.28, size, tall, leanX: (rnd() - 0.5) * lean, leanZ: (rnd() - 0.5) * lean, tone: rnd() });
    // Cut corn stalks, in rows. They go under as the plow passes.
    const ACROSS = 96, STEP = 0.24, perRow = ACROSS / STEP, rows = ACROSS / 0.8;
    const stalk = new THREE.CylinderGeometry(0.026, 0.046, 0.34, 4, 1, true).translate(0, 0.17, 0);
    this.clods = looseClods(ground.soilMaps, rnd, this.turned);
    this.group.add(this.clods, scatter({
      across: ACROSS, count: perRow * rows, where: this.stubbly, shape: stalk, upright: true,
      place: (i) => (rnd() < 0.18 ? null : { ...bit(1, 1, 0.6 + rnd() * 0.8, 0.7), x: ((i % perRow) + 0.3 + rnd() * 0.4) * STEP, z: (Math.floor(i / perRow) + 0.5) * 0.8 + (rnd() - 0.5) * 0.12 }),
      head: `${IN_ROW} ${CORN_GL}`, uniforms: cornIs,
      vertex: /* glsl */ `root = inRow(root); vec4 soil = trace(root, 0.0), was = cornAt(root);
        keep *= (1.0 - wheaty) * step(0.55, landAt(root).r) * (1.0 - step(0.4, soil.g));
        p.y *= 1.0 - 0.85 * smoothstep(0.2, 0.5, soil.b);
        tint = mix(vec3(0.584, 0.423, 0.181), vec3(0.266, 0.165, 0.061), tone);
        float odd = fract(root.x * 7.31 + root.y * 3.7); p.xz *= 0.6; p.y *= 0.3 + 0.7 * odd; tint *= (0.5 + 0.35 * odd) * (0.35 + 2.6 * p.y); lift -= uDeep;`,
    }));

    /** Where grass grows, and how it moves. */
    const grass = /* glsl */ `vec4 land = landAt(root); vec2 inYard = min(root - ${vec(YARD.x0, YARD.z0)}, ${vec(YARD.x1, YARD.z1)} - root);
      vec4 plan = texture2D(tPlan, (root - ${vec(YARD.x0, YARD.z0)}) / ${vec(YARD.x1 - YARD.x0, YARD.z1 - YARD.z0)}) * step(0.0, min(inYard.x, inYard.y));
      keep *= step(land.r, -0.2) * step(land.g, -0.25) * step(land.a, 0.1) * step(max(plan.r, plan.b), 0.3) * step(plan.g, 0.5);
      vec3 wear = wearAt(root), grown = growthAt(root); keep *= step(wear.r, 0.4 + 0.3 * tone) * step(max(grown.r, grown.g * 0.75), 0.35 + 0.6 * tone); p.y *= 1.0 - 0.5 * grown.r;
      p *= 1.0 - growthAt(root).b * 0.45;
      float trod = min(1.0, trace(root, 0.0).b), gust = sin(uWind * 1.6 + root.x * 0.16 + root.y * 0.11) * 0.6 + sin(uWind * 3.7 + root.x * 0.7) * 0.25;
      p.x += gust * 0.16 * p.y * (1.0 - trod);
      p.y *= 1.0 - 0.8 * smoothstep(0.2, 0.6, trod);`;
    const uniforms = { tPlan: { value: ground.plan }, uGreen: shade.uGreen, ...yarded }, head = `uniform sampler2D tPlan; uniform float uGreen; ${GRASS} ${YARD_GL}`;
    // Tufts of bent blades. Colored just like the ground they stand on, so they melt into it.
    const tuft = (blades: number, spread: number, wide: number): THREE.BufferGeometry => {
      const thin: number[] = [], idx: number[] = [], part: number[] = [];
      for (let i = 0; i < blades; i++) {
        const a = rnd() * 6.283, ox = (rnd() - 0.5) * spread, oz = (rnd() - 0.5) * spread, h = 0.1 + rnd() * 0.2, out = h * (0.25 + 1.1 * rnd() ** 2), c = Math.cos(a), s = Math.sin(a), base = thin.length / 3;
        for (const [t, side] of [[0, -1], [0, 1], [0.55, -1], [0.55, 1], [1, 0]] as const) thin.push(ox + c * out * t * t - s * wide * side * (1 - t * t), h * (1.6 * t - 0.6 * t * t), oz + s * out * t * t + c * wide * side * (1 - t * t));
        for (const [t, side] of [[0, -1], [0, 1], [0.55, -1], [0.55, 1], [1, 0]] as const) part.push(-s * wide * side * (1 - t * t), c * wide * side * (1 - t * t), i);
        idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3, base + 2, base + 3, base + 4);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(thin, 3)); g.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 3)); g.setIndex(idx); g.computeVertexNormals();
      return g;
    };
    // From higher up a blade is finer than a pixel: draw fewer in each tuft, wider to match. The last one narrows to nothing before it's left out.
    const vertex = `vec2 lea = meadow(root); float high = p.y, share = clamp(uBlades.x - aPart.z, 0.0, 1.0) * uBlades.y;
      vec2 wider = aPart.xy * aSpot.w * (share - 1.0); p.xz += vec2(cos(aSpot.z) * wider.x + sin(aSpot.z) * wider.y, cos(aSpot.z) * wider.y - sin(aSpot.z) * wider.x);
      ${grass}
      p.y *= 0.75 + 0.5 * lea.y;
      tint = grassColor(high / 0.34, fract(tone + position.x * 3.0), lea);
      // Snow comes up round the blades, and bends most of them under.
      p.y *= 1.0 - 0.45 * uSnow; lift -= uDeep; tint = mix(tint, ${SNOW}, uSnow * 0.45 * tone); if (p.y < uDeep && uDeep > 0.12) keep = 0.0;`;
    // A thin scattering out to where blades get too small to see, and a thick one close in.
    const home = `(texture2D(tPlan, (root - ${vec(YARD.x0, YARD.z0)}) / ${vec(YARD.x1 - YARD.x0, YARD.z1 - YARD.z0)}) * step(0.0, min(min(root.x - ${YARD.x0.toFixed(1)}, ${YARD.x1.toFixed(1)} - root.x), min(root.y - ${YARD.z0.toFixed(1)}, ${YARD.z1.toFixed(1)} - root.y))))`;
    const blades = (many: number, wide: number, o: Omit<Parameters<typeof scatter>[0], "shape" | "vertex" | "where">, spread: number): THREE.Mesh => {
      const uBlades = { value: new THREE.Vector2(many, 1) }, mesh = scatter({ ...o, where: "off", shape: tuft(many, spread, wide), upright: true, fine: true, uniforms: { ...uniforms, uBlades }, head: `attribute vec3 aPart; uniform vec2 uBlades; ${head}`, vertex });
      this.tufts.push({ mesh, many, wide, uBlades }); return mesh;
    };
    this.group.add(
      roughGrass({ value: ground.plan }, home),
      blades(8, 0.008, { across: 96, count: 62000, place: () => bit(96, 0.85 + rnd() * 0.45, 1, 0.1) }, 0.34),
      blades(9, 0.0055, { across: 40, count: 46000, place: () => bit(40, 0.75 + rnd() * 0.4, 1, 0.1) }, 0.22),
    );
  }

  /** (x, z) is where the camera is looking. */
  update(dt: number, time: number, night: number, x: number, z: number, zoom: number, windy: number): void {
    wind.value += dt * (0.7 + 0.9 * windy);
    scatterAt.value.set(x, z, zoom); thin(zoom); hideWeeds(zoom); this.thinGrass(zoom / (window.innerHeight * Math.min(window.devicePixelRatio, 2)));
    this.rotor.rotation.x += dt * (0.7 + 2.6 * windy) * (1.2 + Math.sin(time * 0.3) * 0.8);
    this.shopLight.intensity = 14 + night * 90;
    this.yardLight.intensity = night * 420;
    this.panes.emissiveIntensity = night * 0.9;
  }
}
