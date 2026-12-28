/** The buildings you put up. Modeled facing +z, then turned to face wherever you point them. */
import * as THREE from "three";
import { lie } from "./land/relief";
import { BAY, KINDS, corners } from "../game/buildings";
import type { Box, Building, BuildKind, Placed } from "../game/buildings";
import type { Pose } from "../game/config";
import type { Farm } from "../game/farm";
import type { Tractor } from "../game/machines/tractor";
import { Kit, propMaterial, seeded } from "./kit";
import { CONCRETE, FLOOR, GALV, SHEET, STEEL, TIN, WOOD, boards, grainBin, roofPlane, squareBale } from "./plants/scenery";
import { bank, bankMesh, banks } from "./land/banks";
import { weedMesh, weedsAround } from "./land/yard";

/** An open-front pole shed. The roof is separate so it can be lifted off to look inside. */
function shed(k: Kit, roof: Kit, kind: BuildKind): void {
  const { w, d, bays } = KINDS[kind], x0 = -w / 2 + 0.1, x1 = w / 2 - 0.1, z0 = -d / 2 + 0.1, z1 = d / 2 - 0.1, back = 3.6, front = 4.7, rnd = seeded(40 + bays);
  const tin = "#dcdeda", post = "#4a5054", up = (t: number): number => (front - back) * t;
  boards(k, x0, z0, x1, z0, back, tin, { tin: true });
  for (const x of [x0, x1]) boards(k, x, z0, x, z1, back, tin, { tin: true, gable: up });
  for (let i = 0; i <= bays; i++) {
    const x = Math.max(x0, Math.min(x1, (i - bays / 2) * BAY.w));
    k.box(0.24, front, 0.24, post, { at: [x, front / 2, z1] }, WOOD, 0.1); k.box(0.2, back, 0.2, post, { at: [x, back / 2, z0 + 0.2] }, WOOD, 0.1);
    k.box(0.12, 0.24, Math.hypot(d, front - back) - 0.4, post, { at: [x, (front + back) / 2 - 0.2, 0], rot: [-Math.atan2(front - back, d), 0, 0] }, WOOD, 0.1);
    for (const s of [1, -1]) if ((s > 0 && i < bays) || (s < 0 && i > 0)) k.bar([x, front - 1.1, z1], [x + s * 0.9, front - 0.25, z1], 0.06, post, WOOD, 5);
  }
  k.box(w, 0.34, 0.16, post, { at: [0, front - 0.18, z1] }, WOOD); k.box(w, 0.2, 0.12, post, { at: [0, 1.5, z0 + 0.14] }, WOOD);
  // Things that end up along the back wall of any shed.
  for (let i = 0; i < bays; i++) {
    const x = (i - (bays - 1) / 2) * BAY.w;
    if (i % 2) k.tube(0.29, 0.29, 0.88, ["#2f5f73", "#a5722c"][i >> 1]!, { at: [x + 2.1, 0.45, z0 + 0.5] }, { rough: 0.45, metal: 0.3 }, 16);
    else for (let j = 0; j < 2; j++) k.add(new THREE.TorusGeometry(0.42, 0.15, 8, 18).rotateX(Math.PI / 2), "#232324", { at: [x - 2.15, 0.16 + j * 0.3, z0 + 0.65] });
  }
  // A dark skirt round the bottom, a poured floor, and lights under the eave.
  k.box(w + 0.06, 1, 0.14, "#3d454a", { at: [0, 0.5, z0] }, { rough: 0.6 }).box(w - 0.3, 0.1, d - 0.2, "#aeaca5", { at: [0, 0.02, 0] }, FLOOR);
  for (const x of [x0, x1]) k.box(0.14, 1, d - 0.1, "#3d454a", { at: [x, 0.5, 0] }, { rough: 0.6 });
  for (let i = 0; i < bays; i++) k.box(0.7, 0.08, 0.16, "#f4f8ff", { at: [(i - (bays - 1) / 2) * BAY.w, front - 0.42, z1 + 0.1] }, { rough: 0.2 });
  roofPlane(roof, 0, 0, w + 0.7, [z0 - 0.5, back - 0.02], [z1 + 0.9, front + 0.16], "#4b565d", 0, rnd);
}

/** The old barn: red boards and a gambrel roof, with three ways in. Its roof lifts off, too. */
function barn(k: Kit, roof: Kit): void {
  const { w, d, bays } = KINDS.barn, h = 5.2, red = "#9a3022", white = "#f1eee4", x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2, rnd = seeded(20), open = 2.25;
  const doors = Array.from({ length: bays }, (_, i) => (i - (bays - 1) / 2) * BAY.w);
  // Gambrel profile, from the eave at t = 0 to the ridge at t = 0.5.
  const profile = (t: number): number => { const u = 1 - Math.abs(t - 0.5) * 2; return u < 0.38 ? u * 6.6 : 2.5 + (u - 0.38) * 2.9; };
  k.box(w + 0.3, 0.1, d + 0.3, "#8d877a", { at: [0, 0.02, 0] }, CONCRETE).box(w - 0.5, 0.02, d - 0.5, "#7f7462", { at: [0, 0.085, 0] }, CONCRETE);
  boards(k, x0, z0, x1, z0, h, red, { patched: 0.05 });
  // A fieldstone footing, and a big door on its track on the end wall.
  for (let i = 0; i < 90; i++) { const t = rnd(), side = i % 3, x = side ? (side === 1 ? x0 - 0.06 : x1 + 0.06) : x0 + t * w, z = side ? z0 + t * d : z0 - 0.06; k.add(new THREE.DodecahedronGeometry(0.22 + rnd() * 0.12), ["#8b867a", "#77736a", "#9a9384"][i % 3]!, { at: [x, 0.16 + rnd() * 0.14, z], rot: [rnd() * 3, rnd() * 3, 0], scale: side ? [0.55, 0.8, 1.15] : [1.15, 0.8, 0.55] }, { rough: 0.95 }, 0.12); }
  k.box(0.14, 0.14, 6.4, "#4f5355", { at: [x1 + 0.14, 4.05, -0.9] }, TIN); k.box(0.1, 3.6, 2.9, red, { at: [x1 + 0.13, 2.15, -2.4] }, WOOD);
  for (const z of [-3.8, -1]) k.box(0.13, 3.6, 0.16, white, { at: [x1 + 0.16, 2.15, z] }, WOOD); for (const y of [0.42, 2.15, 3.88]) k.box(0.13, 0.16, 2.9, white, { at: [x1 + 0.16, y, -2.4] }, WOOD);
  for (const s of [1, -1]) for (const y of [1.28, 3.02]) k.box(0.12, 0.12, 3.15, white, { at: [x1 + 0.15, y, -2.4], rot: [s * 0.52, 0, 0] }, WOOD);
  boards(k, x0, z1, x1, z1, h, red, { skip: (t) => doors.some((x) => Math.abs(x0 + t * w - x) < open) });
  // The tops of the gables come away with the roof, so you can see in.
  for (const x of [x0, x1]) { boards(k, x, z0, x, z1, h, red, { patched: 0.06 }); boards(roof, x, z0, x, z1, h, red, { y: h - 0.02, gable: profile, patched: 0.06 }); }
  for (const x of doors) {
    for (const s of [1, -1]) k.box(0.2, 4.3, 0.2, white, { at: [x + s * open, 2.15, z1 + 0.06] }, WOOD);
    k.box(open * 2 + 0.2, 0.22, 0.2, white, { at: [x, 4.25, z1 + 0.06] }, WOOD);
    k.box(0.6, 0.08, 0.16, "#f4e6c0", { at: [x, 4.6, z1 + 0.2] }, { rough: 0.2 });
  }
  // Posts between the bays, and hay along the back.
  for (let i = 1; i < bays; i++) for (const z of [z0 + 0.4, -1, 3.4]) k.box(0.22, h, 0.22, "#6b5138", { at: [(i - bays / 2) * BAY.w, h / 2, z] }, WOOD, 0.1);
  for (const [i, x] of doors.entries()) for (let j = 0; j < 2 + (i % 2); j++) squareBale(k, x - 1.5 + j * 1.12, 0.34, z0 + 0.45);
  for (const z of [z0, z1]) for (const x of [x0, x1]) k.box(0.2, h, 0.2, white, { at: [x, h / 2, z] }, WOOD);
  const e = 0.55, ridge = h + profile(0.5) + 0.1, knee = h + 2.55, kz = (d / 2) * 0.62;
  for (const s of [1, -1]) {
    roofPlane(roof, 0, 0, w + 1.2, [s * (d / 2 + e), h - 0.45], [s * kz, knee], "#56616a", 0.05, rnd);
    roofPlane(roof, 0, 0, w + 1.2, [s * kz, knee], [0, ridge], "#5c6770", 0.05, rnd);
  }
  roof.box(w + 1.3, 0.12, 0.5, "#7d8281", { at: [0, ridge + 0.05, 0] }, TIN);
  // Loft door on the end facing the yard, and a cupola.
  roof.box(0.12, 2, 1.9, "#2b211b", { at: [x1 + 0.08, 7.2, 0] }).box(0.1, 0.14, 2.14, white, { at: [x1 + 0.14, 8.25, 0] });
  for (const s of [1, -1]) roof.box(0.1, 2.2, 0.14, white, { at: [x1 + 0.14, 7.2, s] });
  roof.box(1.5, 1.3, 1.5, white, { at: [0, ridge + 0.6, 0] }, WOOD);
  for (let i = 0; i < 5; i++) roof.box(1.1, 0.08, 1.54, "#b9b29f", { at: [0, ridge + 0.25 + i * 0.17, 0] });
  roof.add(new THREE.ConeGeometry(1.35, 1, 4).rotateY(Math.PI / 4), "#7d8281", { at: [0, ridge + 1.75, 0] }, TIN);
  roof.tube(0.03, 0.03, 1, "#33322f", { at: [0, ridge + 2.6, 0] }); roof.box(0.9, 0.05, 0.05, "#33322f", { at: [0, ridge + 2.75, 0] });
}

function fuelTank(k: Kit): void {
  const z = -0.1;
  for (const s of [1, -1]) for (const t of [1, -1]) k.bar([s * 1.5, 0, z + t * 0.85], [s * 1.3, 2.1, z + t * 0.5], 0.07, "#4a4d4e", STEEL);
  k.tube(0.85, 0.85, 3.9, "#e4e6e3", { at: [0, 2.75, z], rot: [0, 0, Math.PI / 2] }, { rough: 0.4, metal: 0.25 }, 28);
  for (const s of [1, -1]) { k.add(new THREE.SphereGeometry(0.85, 24, 12), "#d6d9d6", { at: [s * 1.95, 2.75, z], scale: [0.3, 1, 1] }, { rough: 0.4, metal: 0.25 }); k.tube(0.87, 0.87, 0.1, "#2f6f9f", { at: [s * 1.1, 2.75, z], rot: [0, 0, Math.PI / 2] }, {}, 28); }
  k.tube(0.14, 0.14, 0.2, "#4a4d4e", { at: [0, 3.65, z] }, STEEL);
  k.round(0.7, 1.35, 0.5, 0.06, "#e4ddca", { at: [1.2, 0.7, z + 1.35] }, { rough: 0.35 }); k.round(0.5, 0.36, 0.06, 0.02, "#26302f", { at: [1.2, 1.1, z + 1.6] }, { rough: 0.15 }); k.box(0.72, 0.12, 0.52, "#b5412c", { at: [1.2, 1.38, z + 1.35] });
  k.bar([0.9, 1.9, z + 0.3], [1.1, 1.3, z + 1.2], 0.05, "#4a4d4e", STEEL);
}

function washPad(k: Kit): void {
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) k.box(2.96, 0.06, 3.16, j === i % 2 ? "#8f8b80" : "#87837a", { at: [-4.5 + i * 3, 0, 4 + j * 3.2] }, CONCRETE, 0.04);
  k.box(3.6, 2.1, 1.4, "#7d8f8a", { at: [-0.5, 1.05, 0] }, TIN); k.box(4, 0.1, 1.9, "#8f9490", { at: [-0.5, 2.2, 0.05], rot: [0.1, 0, 0] }, TIN);
  k.box(1, 1.8, 0.08, "#4d5a56", { at: [-1.5, 0.95, 0.74] }); k.round(0.8, 0.7, 0.5, 0.06, "#e0a92c", { at: [0.5, 0.45, 1] }, { rough: 0.35 });
  k.add(new THREE.TorusGeometry(0.36, 0.07, 8, 24), "#26302f", { at: [0.3, 1.45, 0.78] });
  // The boom the water comes from, high enough to spray over the top.
  k.bar([-0.5, 2.1, 0.3], [-0.5, 3.5, 0.5], 0.05, "#4a4d4e", STEEL); k.bar([-0.5, 3.5, 0.5], [-0.5, 3.4, 1.7], 0.05, "#4a4d4e", STEEL);
  k.tube(0.7, 0.7, 1.5, "#6d7f86", { at: [2.4, 0.75, 0] }, TIN, 22);
}

/** A pit to pour grain into, an auger lifting it to `top`, and a pipe that loads wagons from above. */
function handling(k: Kit, kind: "bin" | "bins", x: number, top: [number, number, number], eave: [number, number, number]): void {
  const f = KINDS[kind].spot!.f;
  for (const s of [1, -1]) k.box(1.5, 0.5, 0.06, "#8b9191", { at: [x, 0.3, f + s * 0.55], rot: [s * 0.25, 0, 0] }, STEEL).box(0.06, 0.5, 1.1, "#8b9191", { at: [x + s * 0.75, 0.3, f] }, STEEL);
  k.box(1.4, 0.05, 1.05, "#3a3d3f", { at: [x, 0.16, f] }, STEEL);
  k.bar([x, 0.3, f - 0.3], top, 0.13, "#a33a24", { rough: 0.45, metal: 0.3 }, 14);
  k.round(0.5, 0.4, 0.4, 0.05, "#33506a", { at: [x + 0.05, 0.85, f - 0.7] }, { rough: 0.4 });
  const mid: [number, number, number] = [x, 4.3, f + 1.2];
  k.bar(eave, mid, 0.12, "#9aa0a0", STEEL, 12).bar(mid, [x, 3.7, f + 1.75], 0.13, "#9aa0a0", STEEL, 12);
  k.bar([x - 0.9, 0, f - 0.4], [x, 4.2, f + 0.9], 0.045, "#6d7270", STEEL, 6).bar([x + 0.9, 0, f - 0.4], [x, 4.2, f + 0.9], 0.045, "#6d7270", STEEL, 6);
}

/** The co-op by the road: concrete silos, a headhouse up top, and a roofed drive to dump under. */
function elevator(k: Kit): void {
  const grey = "#b9b3a5", { f, s } = KINDS.elevator.spot!, rnd = seeded(77);
  k.box(33, 0.24, 13, "#a19b8e", { at: [0, 0.02, 0] }, FLOOR);
  for (const x of [-12.4, -5.2, 2]) {
    k.tube(3.6, 3.6, 23, grey, { at: [x, 11.5, -1] }, CONCRETE, 40);
    for (let i = 1; i < 8; i++) k.tube(3.63, 3.63, 0.07, "#a49e90", { at: [x, i * 2.9, -1] }, { rough: 0.8 }, 40);
  }
  for (const x of [-8.8, -1.6]) k.box(1.2, 23, 3.4, "#aea899", { at: [x, 11.5, -1] }, CONCRETE);
  k.box(22.4, 0.4, 8, "#a8a294", { at: [-5.2, 23.1, -1] }, CONCRETE).box(18, 2.6, 3.4, grey, { at: [-5.2, 24.5, -1] }, CONCRETE).box(5, 7, 5, grey, { at: [2, 26.4, -1] }, CONCRETE).box(5.4, 0.3, 5.4, "#8f9490", { at: [2, 30, -1] }, TIN);
  for (let i = 0; i < 6; i++) k.box(1.1, 0.9, 0.08, "#26302f", { at: [-12.5 + i * 2.6, 24.7, 0.72] }, { rough: 0.15 });
  for (const y of [24.6, 27.4]) k.box(0.9, 1.1, 0.08, "#26302f", { at: [2, y, 1.52] }, { rough: 0.15 });
  k.box(12, 2.2, 0.06, "#7c2f22", { at: [-5.2, 18.6, 2.66] }, { rough: 0.7 }).box(11.6, 0.16, 0.05, "#e4ddca", { at: [-5.2, 19.4, 2.72] }).box(11.6, 0.16, 0.05, "#e4ddca", { at: [-5.2, 17.8, 2.72] });
  // A steel bin beside, and pipes running down to it.
  grainBin(k, 10.9, -0.6, 4.6, 10); k.bar([4, 27.5, -1], [10.9, 13.4, -0.6], 0.22, "#9aa0a0", STEEL, 12); k.bar([0.6, 23, 1.4], [-s, 5.4, f], 0.2, "#9aa0a0", STEEL, 12);
  // The dump shed: posts on one side only, so there's room to swing in.
  const x = -s, z0 = 5.4;
  for (let i = 0; i < 4; i++) { const px = x - 6 + i * 4; k.box(0.3, 5.4, 0.3, "#5f6664", { at: [px, 2.7, z0] }, STEEL).bar([px, 3.4, z0], [px, 5.2, z0 + 3.4], 0.1, "#5f6664", STEEL, 6); }
  roofPlane(k, x, 0, 14.5, [z0 - 0.6, 5.3], [12, 6.1], "#8f9490", 0.18, rnd); boards(k, x - 6.6, z0 - 0.3, x + 6.6, z0 - 0.3, 5.2, "#8c9a94", { tin: true });
  for (let i = 0; i < 9; i++) k.box(0.07, 0.06, 1.8, "#4a4d4e", { at: [x - 1.2 + i * 0.3, 0.17, f] }, STEEL);
  k.box(3.2, 0.03, 2, "#26241f", { at: [x, 0.145, f] }).box(17, 0.06, 5.4, "#999386", { at: [x, 0.09, f + 1.7] }, CONCRETE, 0.02);
  // Scale house.
  k.box(4.6, 2.9, 3.4, "#d3cbb6", { at: [12, 1.5, 9.6] }, WOOD).box(1.5, 1, 0.08, "#26302f", { at: [11.2, 1.8, 11.33] }, { rough: 0.12 }).box(0.9, 2, 0.08, "#7c2f22", { at: [13.4, 1.2, 11.33] }); roofPlane(k, 12, 0, 5.2, [7.6, 3.0], [11.8, 3.4], "#8a5236", 0.2, rnd);
}

/** The sale barn: an auction ring under a long metal roof, and pens down its side. x is to its left. */
function saleBarn(k: Kit): void {
  const rnd = seeded(91), wall = "#d8d3c4", red = "#7c2f22", H = 4.4, X0 = -5, X1 = 15, Z0 = -7, Z1 = 6.2, rise = (t: number): number => 2.3 * (1 - Math.abs(t * 2 - 1));
  k.box(X1 - X0 + 0.6, 0.24, Z1 - Z0 + 0.6, "#a19b8e", { at: [(X0 + X1) / 2, 0.02, (Z0 + Z1) / 2] }, FLOOR);
  const door = (t: number, y: number): boolean => { const x = X0 + (X1 - X0) * t; return x > 3 && x < 7 && y < 3.4; };
  boards(k, X0, Z1, X1, Z1, H, wall, { tin: true, skip: door }); boards(k, X0, Z0, X1, Z0, H, wall, { tin: true });
  for (const x of [X0, X1]) boards(k, x, Z0, x, Z1, H, wall, { tin: true, gable: rise });
  const mid = (Z0 + Z1) / 2; roofPlane(k, (X0 + X1) / 2, 0, X1 - X0 + 1, [Z0 - 0.5, H - 0.05], [mid, H + 2.4], "#8a3a2a", 0.1, rnd); roofPlane(k, (X0 + X1) / 2, 0, X1 - X0 + 1, [Z1 + 0.5, H - 0.05], [mid, H + 2.4], "#8a3a2a", 0.1, rnd);
  k.box(X1 - X0 + 1, 0.12, 0.4, "#6f2c20", { at: [(X0 + X1) / 2, H + 2.44, mid] }, TIN).box(X1 - X0, 0.9, 0.05, red, { at: [(X0 + X1) / 2, 0.5, Z1 + 0.07] }, SHEET);
  // Office door and windows, a porch roof, and a big slatted door to the ring.
  k.box(4, 3.4, 0.06, "#2a2622", { at: [5, 1.7, Z1 - 0.25] }); for (let i = 0; i < 7; i++) k.box(4, 0.1, 0.05, "#6d5a43", { at: [5, 0.35 + i * 0.34, Z1 - 0.1] }, WOOD);
  k.box(1, 2.1, 0.08, red, { at: [11, 1.18, Z1 + 0.08] }, WOOD); for (const x of [9.3, 12.8]) k.box(1.3, 1, 0.08, "#26302f", { at: [x, 1.8, Z1 + 0.08] }, { rough: 0.12 }).box(1.46, 0.08, 0.12, "#efe9da", { at: [x, 2.34, Z1 + 0.09] }).box(1.46, 0.08, 0.12, "#efe9da", { at: [x, 1.27, Z1 + 0.09] });
  k.box(6, 0.08, 1.7, "#8a3a2a", { at: [11, 2.95, Z1 + 0.85], rot: [0.16, 0, 0] }, TIN); for (const x of [8.2, 13.8]) k.box(0.12, 2.8, 0.12, "#6d5a43", { at: [x, 1.4, Z1 + 1.55] }, WOOD);
  // A sign on the front: a steer in white on a dark board.
  const steer = new THREE.Shape(([[-1, 0.12], [-0.98, 0.62], [-0.86, 0.72], [0.55, 0.74], [0.8, 0.92], [0.78, 1.06], [0.9, 1.0], [1.05, 0.95], [1.3, 0.72], [1.22, 0.62], [0.98, 0.66], [0.8, 0.4], [0.74, 0.3], [0.72, -0.2], [0.6, -0.2], [0.58, 0.24], [-0.6, 0.2], [-0.72, 0.1], [-0.7, -0.2], [-0.84, -0.2]] as [number, number][]).map(([x, y]) => new THREE.Vector2(x, y)));
  const sign = (x: number, y: number, z: number, out: 1 | -1): void => {
    const board = "#efe9da", rot: [number, number, number] = [0, out > 0 ? 0 : Math.PI, 0];
    k.box(5.6, 1.6, 0.08, "#2f3b33", { at: [x, y, z] }, { rough: 0.7 }); for (const d of [0.82, -0.82]) k.box(5.8, 0.1, 0.12, board, { at: [x, y + d, z] });
    k.add(new THREE.ExtrudeGeometry(steer, { depth: 0.03, bevelEnabled: false }), board, { at: [x - 0.1 * out, y - 0.38, z + 0.04 * out], rot, scale: [1.05, 1.05, 1] });
  };
  // One on the road side, up above the roof's edge, and one on the back wall.
  sign(-1.4, 5.1, Z1 + 0.2, 1); for (const x of [-3.9, 1.1]) k.box(0.12, 1.8, 0.1, "#5f6664", { at: [x, 4.9, Z1 + 0.1] }, STEEL);
  sign(5, 2.6, Z0 - 0.09, -1);
  // Pipe pens, with the loading gate standing open.
  const rail = (ax: number, az: number, bx: number, bz: number): void => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 2.5));
    for (let i = 0; i <= n; i++) { const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n; k.tube(0.055, 0.055, 1.75, "#7a4a38", { at: [x, 0.87, z] }, { rough: 0.7, metal: 0.4 }, 8); }
    for (const y of [0.35, 0.68, 1.0, 1.32, 1.66]) k.bar([ax, y, az], [bx, y, bz], 0.034, "#7a4a38", { rough: 0.7, metal: 0.4 }, 6);
  };
  const L = -15, G0 = -12.45, G1 = -7.55;
  rail(L, Z0, X0, Z0); rail(L, Z0, L, 7); rail(L, 7, G0, 7); rail(G1, 7, X0, 7); rail(L, 0.6, G0, 0.6); rail(G1, 0.6, X0, 0.6); rail(-10, Z0, -10, -1.4);
  const g = "#a9b0ae"; for (const y of [0.3, 0.55, 0.8, 1.05, 1.3]) k.bar([G0, y, 6.9], [G0 - 0.5, y, 2.4], 0.024, g, GALV, 7); for (const t of [0.02, 0.5, 1]) k.bar([G0 - 0.5 * t, 0.3, 6.9 - 4.5 * t], [G0 - 0.5 * t, 1.3, 6.9 - 4.5 * t], 0.024, g, GALV, 7);
  k.box(2, 0.45, 0.6, "#8d9594", { at: [-14.4, 0.3, -3], rot: [0, Math.PI / 2, 0] }, GALV).box(1.8, 0.02, 0.45, "#1b2622", { at: [-14.4, 0.5, -3], rot: [0, Math.PI / 2, 0] }, { rough: 0.06 });
}

/** What came with the farm shows its years. What you buy is new. */
const fresh = propMaterial(0.15), old = propMaterial(1);
const kits = new Map<BuildKind, { body: THREE.Mesh; roof: THREE.Mesh | null }>();
/** Each kind is modeled once and copied from there. */
function model(kind: BuildKind): { body: THREE.Mesh; roof: THREE.Mesh | null } {
  let m = kits.get(kind);
  if (!m) {
    const k = new Kit(50), roof = new Kit(51), bays = KINDS[kind].bays;
    if (kind === "barn") barn(k, roof); else if (bays) shed(k, roof, kind);
    if (kind === "fuel") fuelTank(k);
    if (kind === "wash") washPad(k);
    if (kind === "bin") { grainBin(k, 0, 0, 3.2, 5.8); handling(k, "bin", 0, [0, 8, 0], [0, 5.9, 3]); }
    if (kind === "bins") handling(k, "bins", -KINDS.bins.spot!.s, [-3.4, 8.7, 0], [-3.2, 6.4, 3.1]);
    if (kind === "elevator") elevator(k);
    if (kind === "salebarn") saleBarn(k);
    const mat = kind === "barn" || kind === "bins" || kind === "elevator" || kind === "salebarn" ? old : fresh;
    kits.set(kind, m = { body: k.build(mat), roof: bays ? roof.build(mat) : null });
  }
  return { body: m.body.clone(), roof: m.roof?.clone() ?? null };
}

class Structure {
  readonly root = new THREE.Group();
  readonly roof: THREE.Mesh | null;
  readonly hose: THREE.Mesh | null = null;
  /** Clickable box. Never drawn. */
  readonly picker: THREE.Mesh;
  age = 9;
  private drifts: THREE.Mesh | null = null;
  private drifted: number | null = null;

  constructor(readonly b: Building) {
    const k = KINDS[b.kind], turned = new THREE.Group();
    this.picker = new THREE.Mesh(new THREE.BoxGeometry(k.bays || b.fixed || k.room ? k.d : 3, k.height, b.kind === "wash" ? 6 : k.w).translate(0, k.height / 2, 0));
    this.roof = null;
    if (b.kind !== "shop") { // the shop came with the yard
      const { body, roof } = model(b.kind);
      this.roof = roof;
      turned.add(body); if (roof) turned.add(roof);
    }
    if (b.kind === "fuel") {
      const curve = new THREE.CatmullRomCurve3([[1.2, 1, 1.5], [1.3, 0.25, 2.2], [0.9, 0.12, 3.1], [0.4, 0.5, 3.9], [0.7, 1.4, 4.5], [1, 1.75, 4.9]].map((v) => new THREE.Vector3(...(v as [number, number, number]))));
      this.hose = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.06, 8), new THREE.MeshStandardMaterial({ color: "#202224", roughness: 0.6 }));
      this.hose.castShadow = true; this.hose.visible = false;
      turned.add(this.hose);
    }
    turned.rotation.y = Math.PI / 2;
    this.root.add(turned);
    const weeds = weedsAround(b);
    if (weeds.length) this.root.add(weedMesh(weeds, seeded(b.id)));
    this.place();
  }

  /** Snow blows up against the sides nobody goes in by, and which of them get the most depends on how the shed is turned. */
  private drift(): void {
    const b = this.b, k = KINDS[b.kind];
    if (!k.bays || this.drifted === b.h) return;
    this.drifted = b.h;
    const out = banks(), r = seeded(500 + b.id);
    for (const [f0, s0, f1, s1] of k.solid) { bank(out, f0, s0, f0, s1, -1, 0, r, 1, b.h); bank(out, f0, s0, f1, s0, 0, -1, r, 1, b.h); bank(out, f0, s1, f1, s1, 0, 1, r, 1, b.h); }
    if (this.drifts) { this.root.remove(this.drifts); this.drifts.geometry.dispose(); }
    this.root.add(this.drifts = bankMesh(out));
  }

  place(): void {
    this.drift();
    for (const o of [this.root, this.picker]) { o.position.set(this.b.x, o === this.picker ? lie(this.b.x, this.b.z) : 0, this.b.z); o.rotation.y = -this.b.h; o.updateMatrixWorld(true); }
  }
}

export class Structures {
  readonly group = new THREE.Group();
  private readonly all = new Map<number, Structure>();
  private built = -1;
  /** A shed to lift the roof off, to see inside. */
  peek: Building | null = null;
  /** Lift them all. */
  peekAll = false;

  get pickers(): THREE.Mesh[] { return [...this.all.values()].map((s) => { s.picker.userData.building = s.b; return s.picker; }); }

  /** Play the raising of a building. */
  raise(b: Building): void { this.sync([b]); this.all.get(b.id)!.age = 0; }

  private sync(all: Building[]): void { for (const b of all) { const s = this.all.get(b.id); if (s) s.place(); else { const n = new Structure(b); this.all.set(b.id, n); this.group.add(n.root); } } }

  update(farm: Farm, selected: Tractor[], real: number): void {
    if (farm.built !== this.built) {
      this.built = farm.built;
      this.sync(farm.buildings);
      for (const [id, s] of this.all) if (!farm.buildings.includes(s.b)) { this.group.remove(s.root); this.all.delete(id); }
    }
    const open = new Set(selected.map((t) => farm.shedAt(t.pose)));
    for (const s of this.all.values()) {
      s.age += real;
      const t = Math.min(1, s.age / 0.7), up = 1 - (1 - t) ** 3 * Math.cos(t * 5);
      s.root.scale.y = Math.max(0.01, up);
      if (s.roof) s.roof.visible = !this.peekAll && s.b !== this.peek && !open.has(s.b);
      if (s.hose) s.hose.visible = farm.tractors.some((q) => q.at === s.b && q.work?.kind === "fuel");
    }
  }
}

/** A see-through building at the pointer, green where it fits and red where it doesn't. */
export class Ghost {
  readonly group = new THREE.Group();
  private readonly glass = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false });
  private readonly pad = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }));
  private readonly inner = new THREE.Group();
  private kind: BuildKind | null = null;

  private readonly body = new THREE.Group();
  private unit: THREE.Object3D | null = null;

  constructor() { this.group.add(this.inner, this.body, this.pad); this.pad.renderOrder = 3; this.group.visible = false; }

  show(p: Placed | null, ok: boolean): void {
    this.group.visible = this.inner.visible = p !== null;
    this.body.visible = false;
    if (!p) return;
    if (this.kind !== p.kind) {
      this.kind = p.kind;
      this.inner.clear();
      const { body, roof } = model(p.kind), turned = new THREE.Group();
      for (const m of [body, roof]) if (m) { m.material = this.glass; m.castShadow = m.receiveShadow = false; turned.add(m); }
      turned.rotation.y = Math.PI / 2;
      this.inner.add(turned);
    }
    this.inner.position.set(p.x, 0.05, p.z);
    this.inner.rotation.y = -p.h;
    this.lay(p, KINDS[p.kind].area, ok);
  }

  /** The same for a machine: a glass copy of `model`, which it's drawn with now. */
  showUnit(model: THREE.Object3D, at: Pose, box: Box, ok: boolean): void {
    this.group.visible = this.body.visible = true;
    this.inner.visible = false;
    if (this.unit !== model) {
      this.unit = model;
      this.body.clear();
      model.updateMatrixWorld(true);
      const back = new THREE.Matrix4().makeRotationFromEuler(model.rotation).setPosition(model.position).invert();
      model.traverseVisible((o) => { if (!(o instanceof THREE.Mesh)) return; const m = new THREE.Mesh(o.geometry as THREE.BufferGeometry, this.glass); m.matrixAutoUpdate = false; m.matrix.multiplyMatrices(back, o.matrixWorld); this.body.add(m); });
    }
    this.body.position.set(at.x, 0.05, at.z);
    this.body.rotation.y = -at.h;
    this.lay(at, box, ok);
  }

  /** The ground it needs, with an arrow out of the front, and the color that says whether it fits. */
  private lay(p: Pose, box: Box, ok: boolean): void {
    const color = ok ? "#7fd06a" : "#ff5a3c", c = corners(p, box), front = [corners(p, [box[2], -1.6, box[2] + 3, 1.6])].map((q) => [q[0]!, { x: (q[1]!.x + q[2]!.x) / 2, z: (q[1]!.z + q[2]!.z) / 2 }, q[3]!])[0]!;
    this.glass.color.set(color); this.pad.material.color.set(color);
    this.pad.geometry.setAttribute("position", new THREE.Float32BufferAttribute([c[0], c[1], c[2], c[0], c[2], c[3], front[0], front[1], front[2]].flatMap((q) => [q!.x, 0.3, q!.z]), 3));
    this.pad.geometry.computeBoundingSphere();
  }
}
