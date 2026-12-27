/** Everything on the land that isn't a machine: buildings, trees, fences, grass. */
import * as THREE from "three";
import { YARD, YARD_TREES } from "../game/config";
import { Kit, propMaterial, seeded } from "./kit";
import type { Finish } from "./kit";
import { GRASS } from "./grass";
import type { Ground } from "./ground";
import { shade } from "./looks";
import { scatter, scatterAt, wind } from "./scatter";
import type { Bit } from "./scatter";
import { looseClods } from "./soilart";

export const TIN: Finish = { metal: 0.6, rough: 0.42 };
export const STEEL: Finish = { metal: 0.75, rough: 0.35 };
export const WOOD: Finish = { rough: 0.9 };

/** A wall of upright boards between two points, with a peak if `gable` is set. */
export function boards(k: Kit, x0: number, z0: number, x1: number, z1: number, h: number, hex: string, opts: { y?: number; gable?: (t: number) => number; skip?: (t: number, y: number) => boolean } = {}): void {
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 0.42), ang = -Math.atan2(z1 - z0, x1 - x0), y0 = opts.y ?? 0;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, top = h + (opts.gable?.(t) ?? 0);
    const from = opts.skip?.(t, y0) ? opts.skip(t, 99) ? top : 4.2 : y0;
    if (top - from < 0.05) continue;
    k.box(len / n - 0.025, top - from, 0.1, hex, { at: [x0 + (x1 - x0) * t, from + (top - from) / 2, z0 + (z1 - z0) * t], rot: [0, ang, 0] }, WOOD, 0.13);
  }
}

/** Tin sheets laid along a sloping roof, some of them rusty. */
export function roofPlane(k: Kit, cx: number, cz: number, alongX: number, a: [number, number], b: [number, number], hex: string, rust: number, rnd: () => number): void {
  const n = Math.round(alongX / 0.9), dz = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dz, dy), tilt = -Math.atan2(dy, dz);
  for (let i = 0; i < n; i++) {
    const x = cx - alongX / 2 + ((i + 0.5) * alongX) / n, col = rnd() < rust ? (rnd() < 0.5 ? "#8a5236" : "#9c6a48") : hex;
    k.box(alongX / n - 0.015, 0.06, len, col, { at: [x, (a[1] + b[1]) / 2, cz + (a[0] + b[0]) / 2], rot: [tilt, 0, 0] }, TIN, 0.07);
    k.box(0.05, 0.05, len, col, { at: [x - alongX / n / 2, (a[1] + b[1]) / 2 + 0.05, cz + (a[0] + b[0]) / 2], rot: [tilt, 0, 0] }, TIN);
  }
}

function barn(k: Kit, rnd: () => number): void {
  const cx = -62.5, cz = -42.5, w = 18, d = 12, h = 5.2, red = "#9a3022", white = "#f1eee4";
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  // Gambrel profile, from the eave at t = 0 to the ridge at t = 0.5.
  const profile = (t: number): number => { const u = 1 - Math.abs(t - 0.5) * 2; return u < 0.38 ? u * 6.6 : 2.5 + (u - 0.38) * 2.9; };
  k.box(w + 0.5, 0.5, d + 0.5, "#8d877a", { at: [cx, 0.2, cz] });
  boards(k, x0, z1, x1, z1, h, red, { y: 0.4 }); boards(k, x0, z0, x1, z0, h, red, { y: 0.4 });
  boards(k, x1, z0, x1, z1, h, red, { y: 0.4, gable: profile }); boards(k, x0, z0, x0, z1, h, red, { y: 0.4, gable: profile });
  const e = 0.55, ridge = h + profile(0.5) + 0.1, knee = h + 2.55, kz = d / 2 * 0.62;
  for (const s of [1, -1]) {
    roofPlane(k, cx, cz, w + 1.2, [s * (d / 2 + e), h - 0.45], [s * kz, knee], "#56616a", 0, rnd);
    roofPlane(k, cx, cz, w + 1.2, [s * kz, knee], [0, ridge], "#5c6770", 0, rnd);
  }
  k.box(w + 1.3, 0.12, 0.5, "#7d8281", { at: [cx, ridge + 0.05, cz] }, TIN);
  // Doors on the long side, with crossed bracing.
  const door = (x: number, dw: number, dh: number): void => {
    k.box(dw, dh, 0.12, "#7c2c20", { at: [x, 0.4 + dh / 2, z1 + 0.1] }, WOOD);
    for (const s of [1, -1]) {
      k.box(0.16, dh, 0.1, white, { at: [x + (s * (dw - 0.16)) / 2, 0.4 + dh / 2, z1 + 0.2] }, WOOD);
      k.box(dw, 0.16, 0.1, white, { at: [x, 0.4 + dh / 2 + (s * (dh - 0.16)) / 2, z1 + 0.2] }, WOOD);
      k.box(Math.hypot(dw, dh) - 0.3, 0.14, 0.08, white, { at: [x, 0.4 + dh / 2, z1 + 0.19], rot: [0, 0, s * Math.atan2(dh, dw)] }, WOOD);
    }
  };
  door(cx - 1.35, 2.6, 3.6); door(cx + 1.35, 2.6, 3.6);
  k.box(6.2, 0.14, 0.24, "#4a4a48", { at: [cx, 4.12, z1 + 0.22] }, STEEL);
  for (const x of [cx - 6.4, cx + 6.4]) { k.box(1.2, 1.2, 0.1, white, { at: [x, 2.7, z1 + 0.1] }); k.box(0.95, 0.95, 0.1, "#26302f", { at: [x, 2.7, z1 + 0.13] }, { rough: 0.15 }); k.box(0.07, 1, 0.1, white, { at: [x, 2.7, z1 + 0.16] }); k.box(1, 0.07, 0.1, white, { at: [x, 2.7, z1 + 0.16] }); }
  // Loft door and hay hood on the end facing the yard.
  k.box(0.12, 2, 1.9, "#2b211b", { at: [x1 + 0.08, 7.4, cz] });
  for (const s of [1, -1]) k.box(0.1, 2.2, 0.14, white, { at: [x1 + 0.14, 7.4, cz + s * 1] });
  k.box(0.1, 0.14, 2.14, white, { at: [x1 + 0.14, 8.45, cz] });
  for (let i = 0; i < 3; i++) k.box(0.5, 0.42, 0.8, "#c6a660", { at: [x1 - 0.1, 6.65 + (i > 1 ? 0.42 : 0), cz + (i === 2 ? 0 : i - 0.5) * 0.85] }, WOOD, 0.1);
  for (const z of [z0, z1]) for (const x of [x0, x1]) k.box(0.2, h, 0.2, white, { at: [x, h / 2 + 0.4, z] }, WOOD);
  // Cupola.
  k.box(1.5, 1.3, 1.5, white, { at: [cx, ridge + 0.6, cz] }, WOOD);
  for (let i = 0; i < 5; i++) k.box(1.1, 0.08, 1.54, "#b9b29f", { at: [cx, ridge + 0.25 + i * 0.17, cz] });
  k.add(new THREE.ConeGeometry(1.35, 1, 4).rotateY(Math.PI / 4), "#7d8281", { at: [cx, ridge + 1.75, cz] }, TIN);
  k.tube(0.03, 0.03, 1, "#33322f", { at: [cx, ridge + 2.6, cz] }); k.box(0.9, 0.05, 0.05, "#33322f", { at: [cx, ridge + 2.75, cz] });
}

function workshop(k: Kit, rnd: () => number): void {
  const cx = -38, z1 = -39.6, z0 = -48.4, x0 = -45.4, x1 = -30.6, h = 4.6, tin = "#dcdeda", post = "#4a5054", cz = (z0 + z1) / 2;
  k.box(15.6, 0.14, 13.4, "#a5a096", { at: [cx, 0.03, cz + 1.8] });
  k.box(9, 0.02, 4.4, "#77726a", { at: [cx, 0.11, z1 + 1] });
  boards(k, x0, z0, x1, z0, h + 1, tin); boards(k, x0, z0, x0, z1, h, tin, { gable: (t) => 1 - t }); boards(k, x1, z0, x1, z1, h, tin, { gable: (t) => 1 - t });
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

export function grainBin(k: Kit, x: number, z: number, r: number, h: number): void {
  k.tube(r + 0.3, r + 0.3, 0.3, "#9b968b", { at: [x, 0.1, z] }, {}, 32);
  for (let i = 0; i < Math.round(h / 0.45); i++) {
    const y = 0.25 + i * 0.45;
    k.tube(r, r, 0.4, "#b9bfbf", { at: [x, y + 0.2, z] }, STEEL, 40); k.tube(r + 0.035, r + 0.035, 0.1, "#a9afaf", { at: [x, y, z] }, STEEL, 40);
  }
  k.add(new THREE.ConeGeometry(r + 0.25, r * 0.55, 28), "#aab0b0", { at: [x, 0.25 + h + r * 0.27, z] }, { ...STEEL, rough: 0.45 });
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; k.bar([x + Math.cos(a) * (r + 0.25), 0.27 + h, z + Math.sin(a) * (r + 0.25)], [x + Math.cos(a) * 0.4, 0.2 + h + r * 0.53, z + Math.sin(a) * 0.4], 0.04, "#9aa0a0", STEEL, 5); }
  k.tube(0.45, 0.45, 0.35, "#8b9191", { at: [x, 0.4 + h + r * 0.55, z] }, STEEL);
  const a = 0.95, lx = x + Math.cos(a) * (r + 0.12), lz = z + Math.sin(a) * (r + 0.12);
  for (const s of [1, -1]) k.bar([lx - Math.sin(a) * 0.22 * s, 0.3, lz + Math.cos(a) * 0.22 * s], [lx - Math.sin(a) * 0.22 * s, h + 0.3, lz + Math.cos(a) * 0.22 * s], 0.03, "#8a8f8f", STEEL, 5);
  for (let i = 0; i < h / 0.4; i++) k.bar([lx - Math.sin(a) * 0.22, 0.5 + i * 0.4, lz + Math.cos(a) * 0.22], [lx + Math.sin(a) * 0.22, 0.5 + i * 0.4, lz - Math.cos(a) * 0.22], 0.02, "#8a8f8f", STEEL, 5);
}

function farmhouse(k: Kit): void {
  const cx = -66.5, cz = 21.5, w = 10, d = 7, h = 5.4, white = "#ddd8c8", trim = "#f0ece0";
  k.box(w + 0.3, 0.7, d + 0.3, "#8d877a", { at: [cx, 0.3, cz] });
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
    k.box(...sz(1.1, 1.5, 0.12), trim, { at: [x, y, z] }); k.box(...sz(0.86, 1.24, 0.16), "#f2c777", { at: [x, y, z] }, { rough: 0.12 }); k.box(...sz(0.86, 0.06, 0.2), trim, { at: [x, y, z] });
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
  k.box(0.8, 2.2, 0.8, "#8f5443", { at: [cx - 2.6, h + 3.1, cz - 0.6] }); k.box(0.95, 0.18, 0.95, "#7a4537", { at: [cx - 2.6, h + 4.2, cz - 0.6] });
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

/** A bare tree's limbs, forking `levels` times. */
export function branches(k: Kit, x: number, z: number, h: number, rnd: () => number, levels: number, sides = 5, girth = 1): void {
  const grow = (a: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, left: number): void => {
    const b = a.clone().addScaledVector(dir, len);
    k.bar([a.x, a.y, a.z], [b.x, b.y, b.z], rad, left > 1 ? "#5a4c3e" : "#6b5c4b", WOOD, left > 1 ? sides : 3);
    if (!left) return;
    const n = left === levels ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * 6.28 + rnd() * 1.4, out = 0.55 + rnd() * 0.4;
      const d = dir.clone().multiplyScalar(1 - out * 0.55).add(new THREE.Vector3(Math.cos(t) * out, 0.18, Math.sin(t) * out)).normalize();
      grow(a.clone().lerp(b, 0.62 + 0.38 * rnd()), d, len * (0.6 + rnd() * 0.18), rad * 0.52, left - 1);
    }
  };
  grow(new THREE.Vector3(x, 0, z), new THREE.Vector3((rnd() - 0.5) * 0.1, 1, (rnd() - 0.5) * 0.1).normalize(), h * 0.38, h * 0.024 * girth, levels);
}

let sprigArt: THREE.Texture | null = null;
/** Sprigs drawn inside a diamond, for the cards that make up a tree. Small leaves: r = shade, g = is anything there. Needles: b and a, likewise. */
function sprig(): THREE.Texture {
  if (sprigArt) return sprigArt;
  const N = 128, r = seeded(77), out = new Uint8Array(N * N * 4);
  const draw = (at: number, count: number, reach: number, shape: (g: CanvasRenderingContext2D) => void): void => {
    const c = document.createElement("canvas"), g = c.getContext("2d")!;
    c.width = c.height = N;
    for (let i = 0; i < count; i++) {
      let x = 0, y = 0;
      do { x = r() * 2 - 1; y = r() * 2 - 1; } while (Math.abs(x) + Math.abs(y) > reach);
      const v = Math.round(178 + r() * 77);
      g.save(); g.translate(((x + 1) * N) / 2, ((y + 1) * N) / 2); g.rotate(Math.atan2(y, x) + (r() - 0.5) * 1.6);
      g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); shape(g); g.fill(); g.restore();
    }
    // Clear spots keep a leafy brightness, so edges don't pick up a black rim.
    const d = g.getImageData(0, 0, N, N).data;
    for (let i = 0; i < d.length; i += 4) { out[i + at] = d[i + 3]! < 200 ? 215 : d[i]!; out[i + at + 1] = d[i + 3]!; }
  };
  draw(0, 26, 0.78, (g) => g.ellipse(0, 0, 13, 5.6, 0, 0, 6.3));
  draw(2, 120, 0.8, (g) => g.rect(-12, -1.3, 24, 2.6));
  sprigArt = new THREE.DataTexture(out, N, N);
  Object.assign(sprigArt, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4, needsUpdate: true });
  return sprigArt;
}

/** Trees are a trunk plus hundreds of leafy sprigs wrapped round soft blobs. */
export class Grove {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  /** Each leaf's center, and how early it falls. Sides of the card carry +2. */
  private card: number[] = [];
  private at: number[] = [];
  private evergreen = false;
  /** `bare` trees keep no leaves in either realistic look. */
  constructor(private readonly trunks: Kit, private readonly rnd: () => number, private readonly bare = false) {}

  tree(x: number, z: number, size: number, colors: string[], conifer = false): void {
    const r = this.rnd, h = size;
    this.trunks.tube(0.03 * h, 0.055 * h, h * 0.62, conifer ? "#4d3b2c" : "#5e4d3c", { at: [x, h * 0.3, z], rot: [(r() - 0.5) * 0.08, 0, (r() - 0.5) * 0.08] }, WOOD, 9);
    if (conifer) {
      this.evergreen = true;
      for (let i = 0; i < 7; i++) { const t = i / 7; this.blob(x, h * (0.22 + t * 0.78), z, h * 0.25 * (1 - t * 0.88), 0.55, colors, Math.round(380 * (1 - t * 0.7)), 0.2); }
      this.evergreen = false;
      return;
    }
    branches(this.trunks, x, z, h * 1.15, r, 3);
    this.blob(x, h * 0.72, z, h * 0.27, 0.85, colors, 620, 0.23);
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + r(), d = h * (0.17 + r() * 0.1), y = h * (0.52 + r() * 0.25);
      this.trunks.bar([x, h * 0.36, z], [x + Math.cos(a) * d, y, z + Math.sin(a) * d], 0.016 * h, "#5e4d3c", WOOD, 6);
      this.blob(x + Math.cos(a) * d, y, z + Math.sin(a) * d, h * (0.15 + r() * 0.05), 0.8, colors, 340, 0.22);
    }
  }

  blob(x: number, y: number, z: number, rad: number, squash: number, colors: string[], n: number, leaf: number): void {
    const r = this.rnd, c = new THREE.Color(), nrm = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const cosT = r() * 1.75 - 0.75, ph = r() * 6.283, sinT = Math.sqrt(1 - Math.min(1, cosT * cosT));
      nrm.set(Math.cos(ph) * sinT, cosT, Math.sin(ph) * sinT);
      const depth = 0.72 + r() * 0.36;
      p.set(x + nrm.x * rad * depth, y + nrm.y * rad * squash * depth, z + nrm.z * rad * depth);
      u.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(nrm).normalize(); v.crossVectors(nrm, u).addScaledVector(nrm, (r() - 0.5) * 1.1).normalize();
      const falls = this.evergreen ? 0 : this.bare ? 0.99 : 0.001 + r() * 0.98;
      const s = leaf * (1.45 + r() * 1.1), base = this.pos.length / 3;
      // Shade the undersides and the inner leaves.
      c.set(colors[Math.floor(r() * colors.length)]!).multiplyScalar((0.66 + 0.34 * ((depth - 0.72) / 0.36)) * (0.8 + 0.2 * cosT) * (0.92 + r() * 0.16));
      for (const [a, b] of [[-1, 0], [0, -0.7], [1, 0], [0, 0.7]] as const) {
        this.pos.push(p.x + (u.x * a + v.x * b) * s, p.y + (u.y * a + v.y * b) * s, p.z + (u.z * a + v.z * b) * s);
        this.nor.push(nrm.x, nrm.y + 0.6, nrm.z); this.at.push(a, b / 0.7); this.col.push(c.r, c.g, c.b); this.card.push(p.x, p.y, p.z, falls + (b ? 2 : 0));
      }
      this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  build(): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute("aCard", new THREE.Float32BufferAttribute(this.card, 4)); g.setAttribute("aAt", new THREE.Float32BufferAttribute(this.at, 2)); g.setIndex(this.idx);
    g.normalizeNormals();
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uWind: wind, uLeaves: shade.uLeaves, uLeafSize: shade.uLeafSize, uTurn: shade.uTurn, tSprig: { value: sprig() } });
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uWind, uLeaves, uLeafSize, uTurn; attribute vec4 aCard; attribute vec2 aAt; varying vec3 vSprig;").replace("#include <begin_vertex>", `#include <begin_vertex>
        // A leaf that has fallen leaves its twig behind.
        float across = step(1.5, aCard.w), gone = step(uLeaves, aCard.w - across * 2.0);
        transformed = aCard.xyz + (transformed - aCard.xyz) * uLeafSize * mix(1.0, mix(1.7, 0.07, across), gone);
        vSprig = vec3(aAt * 0.5 + 0.5, aCard.w - across * 2.0 < 0.0005 ? -1.0 : gone);
        // Green until they turn. Evergreens never do.
        vColor.rgb = mix(vColor.rgb, vec3(0.40, 0.56, 0.17) * (0.07 + 0.72 * dot(vColor.rgb, vec3(0.4))), (1.0 - uTurn) * step(0.0005, aCard.w - across * 2.0));
        vColor.rgb = mix(vColor.rgb * vec3(0.84, 0.82, 0.78), vec3(0.15, 0.125, 0.1), gone);
        float sway = sin(uWind * 1.1 + position.x * 0.25 + position.z * 0.2) + 0.5 * sin(uWind * 2.7 + position.x);
        transformed.x += sway * 0.012 * position.y; transformed.y += sin(uWind * 5.0 + position.x * 7.0 + position.z * 5.0) * 0.025;`);
      // Leaves are cards: light both faces the same.
      s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;")
        .replace("#include <common>", "#include <common>\nuniform sampler2D tSprig; varying vec3 vSprig;")
        .replace("#include <color_fragment>", `#include <color_fragment>
          if (vSprig.z < 0.5) { vec4 art = texture2D(tSprig, vSprig.xy); vec2 leafy = vSprig.z < -0.5 ? art.ba : art.rg; if (leafy.y < mix(0.45, 0.2, smoothstep(0.05, 0.3, fwidth(vSprig.x)))) discard; diffuseColor.rgb *= leafy.x; }`);
    };
    const mesh = new THREE.Mesh(g, m);
    return mesh; // shade comes from TreeShade: a crisp shadow map speckles leaves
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

  constructor(ground: Ground) {
    const rnd = seeded(20), mat = propMaterial();
    const y = new Kit(11), r0 = seeded(20);
    barn(y, r0); workshop(y, r0); grainBin(y, -21.8, -44, 3.3, 6.4); grainBin(y, -15, -44.6, 2.4, 4.6); farmhouse(y);
    this.group.add(y.build(mat));

    const p = new Kit(12);
    fence(p, [[-82, -52], [-54, -52]], rnd); fence(p, [[-44, -52], [-6, -52]], rnd);
    fence(p, [[-79, 34], [-54, 34], [-54, 30]], rnd);
    // Round bales lined up across the lane from the bins.
    for (const [x, z, a] of [[10.6, -49.5, 0.1], [13, -49.7, 0.05], [15.4, -49.5, 0.12], [17.8, -49.8, 0.02], [14.2, -46.7, 1.4]] as const) {
      p.tube(0.95, 0.95, 1.5, "#b99a57", { at: [x, 0.92, z], rot: [Math.PI / 2, 0, a] }, WOOD, 24);
      for (const s of [0.35, 0.6, 0.82]) for (const e of [1, -1]) p.add(new THREE.TorusGeometry(s, 0.03, 5, 22), "#8f7440", { at: [x - Math.sin(a) * 0, 0.92, z + e * 0.755] });
    }
    for (let i = 0; i < 9; i++) p.box(1.1, 0.5, 0.55, "#c6a660", { at: [-50.5 + (i % 3) * 1.15 - (i > 5 ? 0.5 : 0), 0.25 + Math.floor(i / 3) * 0.5, -40.5 + (i % 2) * 0.1], rot: [0, (rnd() - 0.5) * 0.15, 0] }, WOOD, 0.12);
    // Mailbox, poles and wire along the road.
    p.box(0.12, 1.1, 0.12, "#6d5a43", { at: [-45.6, 0.55, -53] }); p.round(0.3, 0.3, 0.6, 0.12, "#8b9191", { at: [-45.6, 1.2, -53] }, STEEL); p.box(0.03, 0.2, 0.12, "#b5412c", { at: [-45.42, 1.38, -52.9] });
    const poles = [-190, -152, -114, -76, -38, 0, 38, 76, 114, 152, 190];
    poles.forEach((x, i) => {
      p.tube(0.11, 0.15, 8.5, "#5b4a39", { at: [x, 4.2, -52.8] }, WOOD, 8); p.box(0.12, 0.14, 1.9, "#5b4a39", { at: [x, 7.9, -52.8] }, WOOD);
      const nx = poles[i + 1];
      if (nx !== undefined) for (const dz of [-0.8, 0.8]) for (let j = 0; j < 8; j++) {
        const y = (t: number): number => 8.05 - 4 * t * (1 - t) * 1.1, a = j / 8, b = (j + 1) / 8;
        p.bar([x + (nx - x) * a, y(a), -52.8 + dz], [x + (nx - x) * b, y(b), -52.8 + dz], 0.02, "#2b2b2b", {}, 3);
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
    for (const [x, z, size, kind] of YARD_TREES) grove.tree(x, z, size, leaves[kind], kind === "fir");
    for (let i = 0; i < 40; i++) { // hedgerow brush on the outer edges
      const t = rnd(), [x, z] = i % 2 ? [-80 + t * 84, 48.5] : [-82, -50 + t * 96];
      grove.blob(x, 0.6, z, 0.9 + rnd() * 0.6, 0.8, i % 4 ? leaves.oak : leaves.maple, 120, 0.18);
    }
    for (let i = 0; i < 12; i++) grove.blob(-66.5 + (i < 6 ? -4.6 + i * 0.62 : 1.5 + (i - 6) * 0.62), 0.4, 27.75, 0.42 + rnd() * 0.16, 0.85, i % 3 === 2 ? leaves.maple : leaves.oak, 110, 0.13); // shrubs along the porch
    const crowns = grove.build(), wood = trunks.build(mat);
    wood.castShadow = false;
    this.trees = [crowns, wood];
    this.group.add(p.build(mat), crowns, wood);

    const r = new Kit(13);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; r.add(new THREE.BoxGeometry(0.03, 1.15, 0.4).rotateY(0.5).translate(0, 1.15, 0).rotateX(a), "#c4c8c4", {}, TIN, 0.08); }
    r.add(new THREE.TorusGeometry(1.1, 0.03, 5, 30).rotateY(Math.PI / 2), "#8a8f8d", {}, STEEL).tube(0.14, 0.14, 0.3, "#6d7270", { rot: [0, 0, Math.PI / 2] }, STEEL);
    this.rotor = r.build(mat);
    this.rotor.position.set(-74, 11.2, -13);
    this.group.add(this.rotor);

    this.shopLight = new THREE.PointLight("#ffcf87", 0, 24, 1.6); this.shopLight.position.set(-38, 3.9, -43);
    this.yardLight = new THREE.PointLight("#ffd9a0", 0, 48, 1.5); this.yardLight.position.set(-50, 9, -34);
    this.group.add(this.shopLight, this.yardLight);

    this.plants(ground, rnd);
  }

  /** Loose clods on turned ground. Hidden when there's none in sight. */
  clods!: THREE.Group;
  private plants(ground: Ground, rnd: () => number): void {
    const bit = (across: number, size: number, tall: number, lean: number): Bit => ({ x: rnd() * across, z: rnd() * across, turn: rnd() * 6.28, size, tall, leanX: (rnd() - 0.5) * lean, leanZ: (rnd() - 0.5) * lean, tone: rnd() });
    // Cut corn stalks, in rows. They go under as the plow passes.
    const ACROSS = 96, STEP = 0.24, perRow = ACROSS / STEP, rows = ACROSS / 0.8;
    const stalk = new THREE.CylinderGeometry(0.026, 0.046, 0.34, 4, 1, true).translate(0, 0.17, 0);
    this.clods = looseClods(ground.soilMaps, rnd);
    this.group.add(this.clods, scatter({
      across: ACROSS, count: perRow * rows, shape: stalk, upright: true,
      place: (i) => (rnd() < 0.18 ? null : { ...bit(1, 1, 0.6 + rnd() * 0.8, 0.7), x: ((i % perRow) + 0.3 + rnd() * 0.4) * STEP, z: (Math.floor(i / perRow) + 0.5) * 0.8 + (rnd() - 0.5) * 0.12 }),
      vertex: /* glsl */ `vec4 soil = trace(root, 0.0);
        keep *= step(0.55, landAt(root).r) * (1.0 - step(0.4, soil.g));
        p.y *= 1.0 - 0.85 * smoothstep(0.2, 0.5, soil.b);
        tint = mix(vec3(0.584, 0.423, 0.181), vec3(0.266, 0.165, 0.061), tone);
        float odd = fract(root.x * 7.31 + root.y * 3.7); p.xz *= 0.6; p.y *= 0.3 + 0.7 * odd; tint *= (0.5 + 0.35 * odd) * (0.35 + 2.6 * p.y);`,
    }));

    /** Where grass grows, and how it moves. */
    const grass = /* glsl */ `vec4 land = landAt(root); vec2 inYard = min(root - ${vec(YARD.x0, YARD.z0)}, ${vec(YARD.x1, YARD.z1)} - root);
      vec4 plan = texture2D(tPlan, (root - ${vec(YARD.x0, YARD.z0)}) / ${vec(YARD.x1 - YARD.x0, YARD.z1 - YARD.z0)}) * step(0.0, min(inYard.x, inYard.y));
      keep *= step(land.r, -0.2) * step(land.g, -0.25) * step(land.a, 0.1) * step(plan.r, 0.27) * step(plan.g, 0.5);
      p *= 1.0 - plan.a * 0.42;
      float trod = min(1.0, trace(root, 0.0).b), gust = sin(uWind * 1.6 + root.x * 0.16 + root.y * 0.11) * 0.6 + sin(uWind * 3.7 + root.x * 0.7) * 0.25;
      p.x += gust * 0.16 * p.y * (1.0 - trod);
      p.y *= 1.0 - 0.8 * smoothstep(0.2, 0.6, trod);`;
    const uniforms = { tPlan: { value: ground.plan }, uGreen: shade.uGreen }, head = `uniform sampler2D tPlan; uniform float uGreen; ${GRASS}`;
    // Tufts of bent blades. Colored just like the ground they stand on, so they melt into it.
    const tuft = (blades: number, spread: number, wide: number): THREE.BufferGeometry => {
      const thin: number[] = [], idx: number[] = [];
      for (let i = 0; i < blades; i++) {
        const a = rnd() * 6.283, ox = (rnd() - 0.5) * spread, oz = (rnd() - 0.5) * spread, h = 0.1 + rnd() * 0.2, out = h * (0.25 + 1.1 * rnd() ** 2), c = Math.cos(a), s = Math.sin(a), base = thin.length / 3;
        for (const [t, side] of [[0, -1], [0, 1], [0.55, -1], [0.55, 1], [1, 0]] as const) thin.push(ox + c * out * t * t - s * wide * side * (1 - t * t), h * (1.6 * t - 0.6 * t * t), oz + s * out * t * t + c * wide * side * (1 - t * t));
        idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3, base + 2, base + 3, base + 4);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(thin, 3)); g.setIndex(idx); g.computeVertexNormals();
      return g;
    };
    const vertex = `vec2 lea = meadow(root); float high = p.y;
      ${grass}
      p.y *= 0.75 + 0.5 * lea.y;
      tint = grassColor(high / 0.34, fract(tone + position.x * 3.0), lea);`;
    // A thin scattering out to where blades get too small to see, and a thick one close in.
    this.group.add(
      scatter({ across: 96, count: 62000, shape: tuft(8, 0.34, 0.008), upright: true, fine: true, uniforms, head, place: () => bit(96, 0.85 + rnd() * 0.45, 1, 0.1), vertex }),
      scatter({ across: 40, count: 46000, shape: tuft(9, 0.22, 0.0055), upright: true, fine: true, uniforms, head, place: () => bit(40, 0.75 + rnd() * 0.4, 1, 0.1), vertex }),
    );
  }

  /** (x, z) is where the camera is looking. */
  update(dt: number, time: number, night: number, x: number, z: number, zoom: number): void {
    wind.value = time;
    scatterAt.value.set(x, z, zoom);
    this.rotor.rotation.x += dt * (1.6 + Math.sin(time * 0.3) * 0.8);
    this.shopLight.intensity = 14 + night * 90;
    this.yardLight.intensity = night * 420;
  }
}
