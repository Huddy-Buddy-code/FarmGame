/**
 * A cow's body. It's described as a few dozen soft lumps (ribs, rump, forearm,
 * cheek) that melt into each other, and one smooth skin is wrapped round the
 * lot. Each lump belongs to a bone, so the skin knows what to follow.
 *
 * Meters. x runs toward the nose, y up, z to the cow's right. She's modeled
 * with her head half down, which is halfway between grazing and looking about.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { seeded } from "../kit";

export type P3 = [number, number, number];
/** Everything is laid out along a back that came out too long, so the part behind the ribs is drawn in by this much. */
export const DRAWN_IN = 0.1;
const fit = (x: number): number => x + DRAWN_IN * Math.min(1, Math.max(0, (0.2 - x) / 0.7));
/** Which way the neck and the head point at rest, up from level. */
export const NECK_REST = -0.21, HEAD_REST = -0.96;
const NECK: P3 = [0.62, 1.07, 0], NECK_LONG = 0.6;
const along = (from: P3, ang: number, u: number, v = 0, w = 0): P3 => [from[0] + Math.cos(ang) * u - Math.sin(ang) * v, from[1] + Math.sin(ang) * u + Math.cos(ang) * v, from[2] + w];
export const POLL = along(NECK, NECK_REST, NECK_LONG, 0.03);
/** A spot on the head: how far from the poll toward the muzzle, how far up out of the face, and to the side. */
const face = (u: number, v: number, w = 0): P3 => along(POLL, HEAD_REST, u, v, w);

/** Joints, each hung on the one named. Legs are listed right side; `z` is flipped for the left. */
const HALF = {
  shoulder: ["chest", [0.64, 0.98, 0.2]], elbow: ["shoulder", [0.47, 0.73, 0.19]], knee: ["elbow", [0.5, 0.43, 0.165]], fetlock: ["knee", [0.5, 0.15, 0.16]],
  hip: ["pelvis", [-0.66, 0.98, 0.18]], stifle: ["hip", [-0.42, 0.74, 0.215]], hock: ["stifle", [-0.76, 0.52, 0.185]], hind: ["hock", [-0.7, 0.15, 0.175]],
  ear: ["head", face(0.02, 0.0, 0.1)],
} as const;
const MIDDLE = {
  body: ["", [0, 1.05, 0]], pelvis: ["body", [-0.45, 1.08, 0]], chest: ["body", [0.25, 1.05, 0]],
  neck: ["chest", NECK], nape: ["neck", along(NECK, NECK_REST, NECK_LONG * 0.5)], head: ["nape", POLL], jaw: ["head", face(0.08, -0.1)],
  tail0: ["pelvis", [-0.93, 1.2, 0]], tail1: ["tail0", [-1.02, 1.02, 0]], tail2: ["tail1", [-1.035, 0.8, 0]], tail3: ["tail2", [-1.035, 0.58, 0]],
} as const;
export type BoneName = keyof typeof MIDDLE | `${keyof typeof HALF}${"L" | "R"}`;
export const BONES: { name: BoneName; parent: BoneName | ""; at: P3 }[] = [
  ...Object.entries(MIDDLE).map(([name, [parent, at]]) => ({ name: name as BoneName, parent: parent as BoneName | "", at: [fit(at[0]), at[1], at[2]] as P3 })),
  ...(["R", "L"] as const).flatMap((side) => Object.entries(HALF).map(([name, [parent, at]]) => ({ name: (name + side) as BoneName, parent: (parent in HALF ? parent + side : parent) as BoneName, at: [fit(at[0]), at[1], side === "R" ? at[2] : -at[2]] as P3 }))),
];
const boneIndex = new Map(BONES.map((b, i) => [b.name, i]));
export const boneAt = (name: BoneName): P3 => BONES[boneIndex.get(name)!]!.at;

/** What a part is made of, for coloring it. */
export const HIDE = 0, EYE = 1, EAR = 2, SWITCH = 3, TAG = 4, HORN = 5;
/** Where the middle of an eye is, along the face, out of it and to the side. */
export const EYE_AT: P3 = [0.158, -0.006, 0.104];

/** A lump: a fat line from `a` to `b`, or an egg if `r` is given. `melt` is how far it blends into what's before it. */
interface Lump { bone: number; melt: number; a: P3; b?: P3; ra: number; rb: number; flat: number; r?: P3; tilt: number }

function lumps(calf: boolean): Lump[] {
  const all: Lump[] = [], deep = calf ? 0.8 : 1, wide = calf ? 0.8 : 1;
  const push = (bone: string, l: Omit<Lump, "bone">): void => { 
    const at = (p: P3): P3 => [fit(p[0]), p[1], p[2]];
    all.push({ ...l, a: at(l.a), ...(l.b && { b: at(l.b) }), bone: boneIndex.get(bone as BoneName)! });
  };
  const egg = (bone: string, at: P3, r: P3, melt = 0.1, tilt = 0): void => push(bone, { melt, a: at, ra: 0, rb: 0, flat: 1, r, tilt });
  const rod = (bone: string, a: P3, b: P3, ra: number, rb: number, melt = 0.05, flat = 1): void => push(bone, { melt, a, b, ra, rb, flat, tilt: 0 });
  const both = (f: (side: "L" | "R", s: number) => void): void => { f("R", 1); f("L", -1); };

  // Barrel, deep through the ribs, with a level back.
  const y = (v: number): number => 1.3 - (1.3 - v) * deep;
  egg("body", [0.02, y(0.915), 0], [0.52, 0.385 * deep, 0.39 * wide], 0);
  egg("body", [-0.16, y(0.85), 0], [0.4, 0.3 * deep, 0.355 * wide], 0.1); // the paunch
  egg("chest", [0.42, y(0.94), 0], [0.36, 0.365 * deep, 0.275 * wide], 0.12);
  egg("body", [-0.4, y(1.0), 0], [0.36, 0.29 * deep, 0.27 * wide], 0.1);
  egg("pelvis", [-0.68, y(1.03), 0], [0.27, 0.25 * deep, 0.27 * wide], 0.1);
  rod("chest", [0.46, 1.225, 0], [0.05, 1.205, 0], 0.085, 0.1, 0.1); rod("body", [0.05, 1.205, 0], [-0.45, 1.215, 0], 0.1, 0.1, 0.09); rod("pelvis", [-0.45, 1.215, 0], [-0.86, 1.18, 0], 0.1, 0.08, 0.09);
  egg("chest", [0.47, 1.25, 0], [0.22, 0.09, 0.08], 0.1); // withers
  egg("chest", [0.72, y(0.76), 0], [0.18, 0.2 * deep, 0.125 * wide], 0.12, 0.5); // brisket
  both((q, s) => {
    egg("pelvis", [-0.5, 1.175, 0.235 * wide * s], [0.08, 0.055, 0.058], 0.09); // hooks and pins
    egg("pelvis", [-0.6, 1.1, 0.19 * wide * s], [0.17, 0.12, 0.085], 0.09);
    egg("pelvis", [-0.9, 1.1, 0.115 * s], [0.055, 0.06, 0.05], 0.07);
    egg(`shoulder${q}`, [0.55, 1.02, 0.2 * wide * s], [0.125, 0.25, 0.095], 0.07, 0.3); // shoulder blade
    egg(`shoulder${q}`, [0.67, 0.89, 0.19 * wide * s], [0.12, 0.13, 0.1], 0.08); // point of the shoulder
    rod(`shoulder${q}`, [0.63, 0.95, 0.2 * wide * s], [0.48, 0.75, 0.19 * s], 0.12, 0.1, 0.07);
    rod(`elbow${q}`, [0.465, 0.75, 0.188 * s], [0.497, 0.5, 0.168 * s], 0.092, 0.056, 0.05); egg(`elbow${q}`, [0.425, 0.75, 0.185 * s], [0.045, 0.06, 0.035], 0.05);
    egg(`knee${q}`, [0.506, 0.43, 0.165 * s], [0.056, 0.066, 0.053], 0.035);
    rod(`knee${q}`, [0.502, 0.42, 0.164 * s], [0.498, 0.19, 0.16 * s], 0.042, 0.038, 0.03);
    rod(`hip${q}`, [-0.68, 0.97, 0.16 * wide * s], [-0.5, 0.76, 0.205 * wide * s], 0.19 * wide, 0.115, 0.1);
    egg(`hip${q}`, [-0.78, 0.94, 0.155 * wide * s], [0.15, 0.27, 0.13 * wide], 0.1, -0.12);
    rod(`stifle${q}`, [-0.47, 0.745, 0.212 * s], [-0.72, 0.56, 0.19 * s], 0.098, 0.052, 0.07); rod(`stifle${q}`, [-0.77, 0.78, 0.17 * s], [-0.805, 0.585, 0.185 * s], 0.06, 0.024, 0.06); // hamstring down to the point of the hock
    egg(`hip${q}`, [-0.66, 0.7, 0.185 * wide * s], [0.13, 0.13, 0.04], 0.07, -0.5); rod(`hip${q}`, [-0.3, 0.72, 0.2 * wide * s], [-0.5, 0.86, 0.2 * wide * s], 0.05, 0.12, 0.12); // the web of the flank
    egg(`hock${q}`, [-0.765, 0.525, 0.185 * s], [0.052, 0.07, 0.044], 0.04, -0.3);
    rod(`hock${q}`, [-0.762, 0.5, 0.184 * s], [-0.71, 0.19, 0.176 * s], 0.048, 0.041, 0.035);
    for (const [bone, x, z] of [["fetlock", 0.5, 0.16], ["hind", -0.7, 0.175]] as const) {
      egg(`${bone}${q}`, [x, 0.155, z * s], [0.046, 0.046, 0.045], 0.03);
      rod(`${bone}${q}`, [x + 0.006, 0.145, z * s], [x + 0.038, 0.085, z * s], 0.037, 0.043, 0.02);
      for (const c of [1, -1]) { egg(`${bone}${q}`, [x + 0.058, 0.03, (z + 0.026 * c) * s], [0.068, 0.056, 0.029], 0.008, -0.3); egg(`${bone}${q}`, [x - 0.042, 0.112, (z + 0.02 * c) * s], [0.014, 0.016, 0.011], 0.012); }
    }
    egg("head", face(0.1, -0.112, 0.062 * s), [0.12, 0.1, 0.052], 0.05); // cheek
    egg("head", face(0.142, 0.022, 0.092 * s), [0.05, 0.034, 0.032], 0.035); // brow
    rod("jaw", face(0.12, -0.175, 0.052 * s), face(0.36, -0.115, 0.03 * s), 0.038, 0.036, 0.045);
    egg("head", face(0.458, -0.01, 0.058 * s), [0.036, 0.034, 0.032], 0.03, HEAD_REST);
  });
  // Neck, with a heavy underline.
  const n = (u: number, v = 0): P3 => along(NECK, NECK_REST, u, v), slim = calf ? 0.8 : 1;
  rod("neck", n(-0.1, 0), n(0.3, -0.01), 0.25 * slim, 0.19 * slim, 0.13, 0.72); rod("nape", n(0.3, -0.01), n(0.6, -0.025), 0.19 * slim, 0.138, 0.06, 0.76);
  rod("neck", n(-0.12, 0.17), n(0.3, 0.115), 0.08, 0.07, 0.1); rod("nape", n(0.3, 0.115), n(0.62, 0.04), 0.07, 0.055, 0.08);
  if (!calf) { rod("neck", n(0.06, -0.27), n(0.32, -0.21), 0.07, 0.045, 0.12, 0.45); rod("nape", n(0.32, -0.21), n(0.54, -0.15), 0.045, 0.035, 0.08, 0.5); }
  // Head: broad between the eyes, long in the face, square at the muzzle.
  egg("head", face(0.075, -0.03), [0.125, 0.092, 0.118], 0.07, HEAD_REST); egg("head", face(0, 0.036), [0.06, 0.05, 0.072], 0.05, HEAD_REST);
  const long = calf ? 0.94 : 1; // a calf's face is short
  rod("head", face(0.12, -0.05), face(0.39 * long, -0.046), 0.104, 0.084, 0.05); rod("head", face(0.1, 0.024), face(0.41 * long, 0.002), 0.056, 0.044, 0.045);
  egg("head", face(0.442, -0.04), [0.064, 0.07, 0.102], 0.045, HEAD_REST); egg("jaw", face(0.418, -0.106), [0.055, 0.036, 0.058], 0.024, HEAD_REST);
  if (!calf) {
    egg("pelvis", [-0.5, 0.615, 0], [0.16, 0.105, 0.125], 0.07, 0.15);
    for (const [x, z] of [[-0.44, 0.055], [-0.44, -0.055], [-0.55, 0.06], [-0.55, -0.06]] as const) rod("pelvis", [x, 0.545, z], [x + 0.005, 0.485, z], 0.017, 0.012, 0.02);
  }
  return all;
}

/** How far a spot is outside a lump, near enough. Asked millions of times, so no slow math in here. */
function off(l: Lump, x: number, y: number, z: number): number {
  let dx = x - l.a[0], dy = y - l.a[1], dz = (z - l.a[2]) / l.flat;
  if (l.r) {
    if (l.tilt) { const c = Math.cos(l.tilt), s = Math.sin(l.tilt), q = dx * c + dy * s; dy = dy * c - dx * s; dx = q; }
    const [a, b, c] = l.r, u = dx / a, v = dy / b, w = dz / c, k0 = Math.sqrt(u * u + v * v + w * w), p = u / a, q = v / b, r = w / c, k1 = Math.sqrt(p * p + q * q + r * r);
    return k1 < 1e-6 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1;
  }
  const bx = l.b![0] - l.a[0], by = l.b![1] - l.a[1], bz = (l.b![2] - l.a[2]) / l.flat, t = Math.max(0, Math.min(1, (dx * bx + dy * by + dz * bz) / (bx * bx + by * by + bz * bz)));
  dx -= bx * t; dy -= by * t; dz -= bz * t;
  return (Math.sqrt(dx * dx + dy * dy + dz * dz) - l.ra - (l.rb - l.ra) * t) * Math.min(1, l.flat * 1.15);
}
function melted(all: Lump[], x: number, y: number, z: number): number {
  let d = 9;
  for (const l of all) { const e = off(l, x, y, z), k = l.melt; if (e > d + k) continue; if (!k || d > e + k) { d = Math.min(d, e); continue; } const h = 0.5 + (0.5 * (d - e)) / k; d = d + (e - d) * h - k * h * (1 - h); }
  return Math.max(d, -y); // hooves are flat underneath
}

const smooth = THREE.MathUtils.smoothstep;
/** Which bones pull on a spot of skin, and how hard. The four strongest. */
function pull(all: Lump[], x: number, y: number, z: number, idx: number[], wgt: number[]): void {
  const w = new Float32Array(BONES.length), d = all.map((l) => off(l, x, y, z)), least = Math.min(...d);
  all.forEach((l, i) => { const e = d[i]! - least; w[l.bone]! += Math.exp(-e / (l.ra > 0.09 || (l.r && l.r[1] > 0.1) ? 0.05 : 0.018)); });
  // The neck bends along its whole length, not at a joint.
  const chain = (["chest", "neck", "nape", "head"] as const).map((n) => boneIndex.get(n)!), a = (x - NECK[0]) * Math.cos(NECK_REST) + (y - NECK[1]) * Math.sin(NECK_REST), sum = chain.reduce((n, c) => n + w[c]!, 0);
  const s1 = smooth(a, -0.46, 0.26), s2 = smooth(a, 0.16, 0.44), s3 = Math.max(smooth(a, 0.5, 0.62), Math.min(1, w[chain[3]!]! / (sum + 1e-9)) * smooth(a, 0.42, 0.56));
  [1 - s1, s1 * (1 - s2), s2 * (1 - s3), s3].forEach((v, i) => { w[chain[i]!] = v * sum; });
  const top = [...w.keys()].sort((p, q) => w[q]! - w[p]!).slice(0, 4), all4 = top.reduce((n, i) => n + w[i]!, 0);
  for (const i of top) { idx.push(i); wgt.push(w[i]! / all4); }
}

/** Wrap a skin round the lumps, with corners about `step` apart. */
function skin(calf: boolean, step: number): THREE.BufferGeometry {
  const all = lumps(calf), x0 = -1.1, y0 = -step * 1.5, z0 = -0.5, X = Math.ceil(2.9 / step), Y = Math.ceil(1.6 / step), Z = Math.ceil(1 / step), B = 6;
  const at = (i: number, j: number, k: number): number => (k * Y + j) * X + i, v = new Float32Array(X * Y * Z).fill(1), close = new Map<number, Lump[]>(), block = (i: number, j: number, k: number): number => (Math.floor(k / B) * 64 + Math.floor(j / B)) * 64 + Math.floor(i / B);
  // A block at a time, since most of them are nowhere near the skin.
  for (let k = 0; k < Z; k += B) for (let j = 0; j < Y; j += B) for (let i = 0; i < X; i += B) {
    const m = B / 2, cx = x0 + (i + m) * step, cy = y0 + (j + m) * step, cz = z0 + (k + m) * step, reach = m * step * 1.75, here = all.map((l) => off(l, cx, cy, cz)), d = Math.min(...here);
    if (d > reach + 0.12 || d < -reach * 2.2 - 0.1) { if (d < 0) for (let c = k; c < Math.min(Z, k + B); c++) for (let b = j; b < Math.min(Y, j + B); b++) for (let a = i; a < Math.min(X, i + B); a++) v[at(a, b, c)] = y0 + b * step < 0 ? 1 : -1; continue; }
    const near = all.filter((_, q) => here[q]! < Math.max(d, 0) + reach * 2.4 + 0.2);
    close.set(block(i, j, k), near);
    for (let c = k; c < Math.min(Z, k + B); c++) for (let b = j; b < Math.min(Y, j + B); b++) for (let a = i; a < Math.min(X, i + B); a++) v[at(a, b, c)] = melted(near, x0 + a * step, y0 + b * step, z0 + c * step);
  }
  const ids = new Int32Array(X * Y * Z).fill(-1), pos: number[] = [], idx: number[] = [], from: Lump[][] = [];
  for (let k = 0; k < Z - 1; k++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
    let n = 0, sx = 0, sy = 0, sz = 0;
    const c = (a: number): number => v[at(i + (a & 1), j + ((a >> 1) & 1), k + (a >> 2))]!;
    for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) {
      if (a & bit) continue;
      const p = c(a), q = c(a | bit);
      if (p < 0 === q < 0) continue;
      const t = p / (p - q); n++;
      sx += (a & 1) + (bit === 1 ? t : 0); sy += ((a >> 1) & 1) + (bit === 2 ? t : 0); sz += (a >> 2) + (bit === 4 ? t : 0);
    }
    if (n) { ids[at(i, j, k)] = pos.length / 3; from.push(close.get(block(i, j, k)) ?? all); pos.push(x0 + (i + sx / n) * step, Math.max(0, y0 + (j + sy / n) * step), z0 + (k + sz / n) * step); }
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean): void => { if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) {
    const o = v[at(i, j, k)]! < 0;
    if (o !== v[at(i + 1, j, k)]! < 0) quad(ids[at(i, j - 1, k - 1)]!, ids[at(i, j, k - 1)]!, ids[at(i, j, k)]!, ids[at(i, j - 1, k)]!, !o);
    if (o !== v[at(i, j + 1, k)]! < 0) quad(ids[at(i - 1, j, k - 1)]!, ids[at(i - 1, j, k)]!, ids[at(i, j, k)]!, ids[at(i, j, k - 1)]!, !o);
    if (o !== v[at(i, j, k + 1)]! < 0) quad(ids[at(i - 1, j - 1, k)]!, ids[at(i, j - 1, k)]!, ids[at(i, j, k)]!, ids[at(i - 1, j, k)]!, !o);
  }
  const N = pos.length / 3, nor = new Float32Array(N * 3), si: number[] = [], sw: number[] = [], e = 0.006;
  for (let i = 0; i < N; i++) {
    const near = from[i]!, x = pos[i * 3]!, y = pos[i * 3 + 1]!, z = pos[i * 3 + 2]!, d = melted(near, x, y, z), nx = melted(near, x + e, y, z) - d, ny = melted(near, x, y + e, z) - d, nz = melted(near, x, y, z + e) - d, m = Math.hypot(nx, ny, nz) || 1;
    nor.set([nx / m, ny / m, nz / m], i * 3);
    pull(near, x, y, z, si, sw);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("aKind", new THREE.BufferAttribute(new Float32Array(N).fill(HIDE), 1));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4)); g.setIndex(idx);
  return g;
}

/** How long the hair grows on each spot, in meters: next to none on the face and shins, longest on the poll, crest and brisket. */
export function hairAt(x: number, y: number, z: number, calf: boolean): number {
  const dx = x - POLL[0], dy = y - POLL[1], c = Math.cos(HEAD_REST), s = Math.sin(HEAD_REST), u = dx * c + dy * s, v = dy * c - dx * s, side = Math.abs(z);
  if (x > 1.02 && u > -0.1) {
    const eye = Math.hypot(u - EYE_AT[0], v - EYE_AT[1], side - EYE_AT[2]), curls = smooth(v, -0.04, 0.03) * (1 - smooth(u, 0.02, 0.15));
    return (0.006 + 0.024 * curls + 0.007 * smooth(-v, 0.1, 0.2)) * smooth(eye, 0.022, 0.05) * (1 - smooth(u, 0.36, 0.42));
  }
  const crest = smooth(y + 0.21 * Math.max(0, x - 0.62), 1.14, 1.24) * smooth(x, 0.3, 0.6), under = smooth(x, 0.5, 0.8) * (1 - smooth(y, 0.72, 0.95)), belly = (1 - smooth(y, 0.55, 0.7)) * (1 - smooth(side, 0.12, 0.25)) * (1 - smooth(Math.abs(x), 0.4, 0.6));
  const bag = calf ? 1 : smooth(Math.hypot((x + 0.5 - DRAWN_IN) / 0.185, (y - 0.58) / 0.125, z / 0.135), 1, 1.25);
  const leg = y < 0.62 && !belly ? 0.3 + 0.7 * smooth(y, 0.4, 0.66) : 1;
  return (0.0135 + 0.012 * crest + 0.013 * under + 0.009 * belly) * leg * bag * smooth(y, 0.075, 0.12);
}

/** Give a plain shape one bone, or a mix that depends on where it is. */
function hang(geo: THREE.BufferGeometry, kind: number, on: BoneName | ((x: number, y: number, z: number) => [BoneName, BoneName, number])): THREE.BufferGeometry {
  const g = geo.clone(), p = g.attributes.position!, si: number[] = [], sw: number[] = [];
  g.deleteAttribute("uv");
  for (let i = 0; i < p.count; i++) { const [a, b, t] = typeof on === "string" ? [on, on, 0] as const : on(p.getX(i), p.getY(i), p.getZ(i)); si.push(boneIndex.get(a)!, boneIndex.get(b)!, 0, 0); sw.push(1 - t, t, 0, 0); }
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4)); g.setAttribute("aKind", new THREE.Float32BufferAttribute(new Float32Array(p.count).fill(kind), 1));
  return g;
}

/** Eyes, ears, the ear tag and the tail: too thin or too fine for the skin. */
function trimmings(fine: boolean): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [], rnd = seeded(77);
  for (const [q, s] of [["R", 1], ["L", -1]] as const) {
    const eye = face(EYE_AT[0], EYE_AT[1], EYE_AT[2] * s);
    out.push(hang(new THREE.SphereGeometry(0.024, fine ? 14 : 6, fine ? 10 : 4).translate(...eye), EYE, "head"));
    // An ear is a cupped leaf, held out level and a little back.
    const pos: number[] = [], idx: number[] = [], U = fine ? 9 : 4, V = fine ? 6 : 2, root = new THREE.Vector3(...boneAt(`ear${q}`)), out_ = new THREE.Vector3(-0.28, 0.12, s).normalize(), up = new THREE.Vector3(0.25, 1, 0).normalize(), front = new THREE.Vector3().crossVectors(up, out_).multiplyScalar(s).normalize();
    for (const back of [0, 1]) for (let i = 0; i <= U; i++) for (let j = 0; j <= V; j++) {
      const u = i / U, w = (j / V) * 2 - 1, half = 0.08 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + u * 0.9)), 0.75) + 0.004, cup = 0.05 * (1 - w * w) * Math.sin(Math.PI * Math.min(1, u * 0.8 + 0.15)) + back * 0.007 * (1 - w * w);
      const p = root.clone().addScaledVector(out_, u * 0.215 - 0.01).addScaledVector(up, w * half - u * u * 0.045).addScaledVector(front, -cup);
      pos.push(p.x, p.y, p.z);
      if (i < U && j < V) { const a = back * (U + 1) * (V + 1) + i * (V + 1) + j, b = a + V + 1; if ((back === 0) === (s > 0)) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    out.push(hang(g, EAR, `ear${q}`));
    if (s > 0) { const at = root.clone().addScaledVector(out_, 0.1).addScaledVector(up, -0.055).addScaledVector(front, 0.004); out.push(hang(new THREE.BoxGeometry(0.004, 0.07, 0.056).translate(at.x + 0.012, at.y, at.z), TAG, "earR")); }
  }
  // The tail, and the brush of long hair at the end of it.
  const line = new THREE.CatmullRomCurve3([[fit(-0.86), 1.225, 0], ...(["tail0", "tail1", "tail2", "tail3"] as const).map(boneAt), [fit(-1.03), 0.44, 0]].map((p) => new THREE.Vector3(...(p as P3))));
  const tie = (_x: number, y: number): [BoneName, BoneName, number] => { const [a, b, t] = y > 1.12 ? ["tail0", "tail0", 0] as const : y > 0.92 ? ["tail0", "tail1", 1 - smooth(y, 0.94, 1.1)] as const : y > 0.7 ? ["tail1", "tail2", 1 - smooth(y, 0.72, 0.88)] as const : ["tail2", "tail3", 1 - smooth(y, 0.5, 0.66)] as const; return [a, b, t]; };
  const tail = new THREE.TubeGeometry(line, fine ? 26 : 8, 1, fine ? 8 : 4), tp = tail.attributes.position!, tn = tail.attributes.normal!, uv = tail.attributes.uv!;
  for (let i = 0; i < tp.count; i++) { const r = 1 - (0.03 - 0.018 * Math.pow(uv.getX(i), 0.6)); tp.setXYZ(i, tp.getX(i) - tn.getX(i) * r, tp.getY(i) - tn.getY(i) * r, tp.getZ(i) - tn.getZ(i) * r); }
  out.push(hang(tail, HIDE, tie));
  for (let i = 0; i < (fine ? 44 : 5); i++) {
    const a = rnd() * 6.283, top = 0.6 - rnd() * 0.13, low = 0.33 - rnd() * 0.1 + (rnd() < 0.2 ? 0.08 : 0), r = fine ? 0.0095 : 0.022, sway = 0.006 + rnd() * 0.034;
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(fit(-1.033) + Math.cos(a) * 0.008, top, Math.sin(a) * 0.008), new THREE.Vector3(fit(-1.035) + Math.cos(a) * sway, (top + low) / 2, Math.sin(a) * sway), new THREE.Vector3(fit(-1.03) + Math.cos(a) * sway * 0.5, low, Math.sin(a) * sway * 0.5)]);
    const g = new THREE.TubeGeometry(c, fine ? 6 : 2, r, fine ? 4 : 3), p = g.attributes.position!, n = g.attributes.normal!, w = g.attributes.uv!;
    for (let j = 0; j < p.count; j++) { const k = r * Math.pow(w.getX(j), 2) * 0.95; p.setXYZ(j, p.getX(j) - n.getX(j) * k, p.getY(j) - n.getY(j) * k, p.getZ(j) - n.getZ(j) * k); }
    out.push(hang(g, SWITCH, tie));
  }
  return out;
}

/** A pair of short horns, out and then up. */
function horns(fine: boolean): THREE.BufferGeometry[] {
  return [1, -1].map((s) => {
    const line = new THREE.CatmullRomCurve3([face(-0.01, 0.035, 0.05 * s), face(-0.02, 0.05, 0.13 * s), face(0.02, 0.1, 0.205 * s), face(0.05, 0.18, 0.225 * s)].map((p) => new THREE.Vector3(...p)));
    const g = new THREE.TubeGeometry(line, fine ? 14 : 5, 0.026, fine ? 9 : 5), p = g.attributes.position!, n = g.attributes.normal!, uv = g.attributes.uv!;
    for (let i = 0; i < p.count; i++) { const k = 0.024 * Math.pow(uv.getX(i), 1.4); p.setXYZ(i, p.getX(i) - n.getX(i) * k, p.getY(i) - n.getY(i) * k, p.getZ(i) - n.getZ(i) * k); }
    return hang(g, HORN, "head");
  });
}

/** The most layers of hair ever drawn. */
const LAYERS = 10;
const made = new Map<string, THREE.BufferGeometry>(), furs: THREE.InstancedBufferGeometry[] = [];
const once = (key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry => { let g = made.get(key); if (!g) made.set(key, g = make()); return g; };
/** The bare skin, with the length of the hair at every corner. */
const hideShape = (calf: boolean, step: number): THREE.BufferGeometry => once(`skin${calf}${step}`, () => haired(skin(calf, step), (x, y, z) => hairAt(x, y, z, calf)));
function haired(g: THREE.BufferGeometry, long: (x: number, y: number, z: number) => number): THREE.BufferGeometry {
  const p = g.attributes.position!;
  return g.setAttribute("aHair", new THREE.Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => long(p.getX(i), p.getY(i), p.getZ(i))), 1));
}
/** The finished shape: `fine` for looking at, or a light one for the distance. */
export function cowShape(calf: boolean, fine: boolean, horned = false): THREE.BufferGeometry {
  return once(`${calf}${fine}${horned}`, () => mergeGeometries([hideShape(calf, fine ? 0.025 : 0.055), ...[...trimmings(fine), ...(horned ? horns(fine) : [])].map((g) => haired(g, () => 0))])!);
}
/** Her coat: the skin over again, once for each layer the hairs pass through on the way out. The card repeats it, so it's one thing to draw. */
export function furShape(calf: boolean): THREE.BufferGeometry {
  return once(`fur${calf}`, () => {
    const g = new THREE.InstancedBufferGeometry(), from = mergeGeometries([hideShape(calf, 0.04), ...trimmings(false).filter((q) => q.attributes.aKind!.getX(0) === EAR).map((q) => haired(q, () => 0.009))])!;
    g.setIndex(from.index);
    for (const [name, a] of Object.entries(from.attributes)) g.setAttribute(name, a);
    g.setAttribute("aLayer", new THREE.InstancedBufferAttribute(Float32Array.from({ length: LAYERS }, (_, i) => i + 1), 1));
    furs.push(g); return g;
  });
}
/** How much of the hair to draw from this far up. It's costly, and too small to see from high above. */
export const fur = { uLayers: { value: LAYERS }, uLong: { value: 1 }, uFur: { value: 1 } };
export function setFur(zoom: number, winter: number): void {
  const n = Math.round(THREE.MathUtils.clamp(LAYERS * 16 / zoom, 4, LAYERS));
  fur.uLayers.value = n; fur.uFur.value = 1 - smooth(zoom, FUR_GONE * 0.6, FUR_GONE); fur.uLong.value = (1 + 0.7 * winter) * fur.uFur.value;
  for (const g of furs) g.instanceCount = n;
}
export const FUR_GONE = 42;
