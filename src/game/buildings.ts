/**
 * Buildings you can put up, turn and move. Each has its own frame: `f` runs
 * out of the front, `s` to its right, both from the middle, so a building
 * works the same whichever way it faces.
 */
import { RIGS, TOOLS } from "./config";
import type { Auger, Pose } from "./config";
import type { Crop } from "./crops/crop";
import { CHUTE } from "./cattle/herd";
import type { Stop } from "./cattle/herd";
import type { Pt } from "./land/land";

export type BuildKind = "leanto" | "shed" | "longshed" | "barn" | "fuel" | "wash" | "shop" | "bin" | "bins" | "elevator" | "salebarn";
export type Service = "fuel" | "wash" | "shop" | "grain";
/** A box in a building's own frame: [f0, s0, f1, s1]. */
export type Box = [number, number, number, number];

interface KindInfo {
  name: string; blurb: string; price: number; height: number;
  /** Side to side, and front to back. */
  w: number; d: number;
  bays: number;
  /** Ground it needs, including room to pull up. */
  area: Box;
  /** What drivers steer around, and what stops you when you're driving. */
  solid: Box[]; walls: Box[];
  service?: Service;
  /** Where a machine stops to be served. `h` is off the building's own heading. */
  spot?: { f: number; s: number; h: number };
  /** Bushels it holds. The elevator buys instead of storing. */
  room?: number;
  /** How far its gravel runs on past its own ground, to reach the road. */
  drive?: number;
}

/** A bay fits a tractor with a plow still on. */
export const BAY = { w: 5.6, d: 11 };

function shed(name: string, blurb: string, price: number, bays: number): KindInfo {
  const w = bays * BAY.w + 0.6, d = BAY.d, x = d / 2, y = w / 2;
  return { name, blurb, price, height: 5, w, d, bays, area: [-x, -y, x + 7, y], solid: [[-x, -y, x, y]], walls: [[-x, -y, -x + 0.4, y], [-x, -y, x, -y + 0.3], [-x, y - 0.3, x, y]] };
}

export const KINDS: Record<BuildKind, KindInfo> = {
  leanto: shed("Lean-to", "Room for one machine out of the weather.", 2400, 1),
  shed: shed("Machine shed", "Two bays, open front.", 4300, 2),
  longshed: shed("Long shed", "Four bays for a growing fleet.", 7800, 4),
  barn: { ...shed("Old barn", "", 0, 3), height: 9, w: 18, d: 12, area: [-6, -9, 13, 9], solid: [[-6, -9, 6, 9]], walls: [[-6, -9, -5.6, 9], [-6, -9, 6, -8.7], [-6, 8.7, 6, 9]] },
  fuel: { name: "Fuel tank", blurb: "Put one near far fields to save the drive.", price: 1900, height: 4, w: 6, d: 3.4, bays: 0, area: [-1.8, -5, 7.8, 5], solid: [[-1.5, -2.6, 1.7, 2.6]], walls: [[-1.5, -2.6, 1.7, 2.6]], service: "fuel", spot: { f: 5.7, s: -0.5, h: -Math.PI / 2 } },
  wash: { name: "Wash pad", blurb: "Mud holds rust. This gets it off.", price: 1600, height: 2.5, w: 12, d: 9.5, bays: 0, area: [-1.6, -6.4, 9.2, 6.4], solid: [[-1.1, -2.7, 1.1, 2.7]], walls: [[-1.1, -2.7, 1.1, 2.7]], service: "wash", spot: { f: 5.6, s: 0, h: -Math.PI / 2 } },
  shop: { name: "Workshop", blurb: "", price: 0, height: 6, w: 15, d: 9, bays: 0, area: [-4.5, -7.5, 12, 7.5], solid: [], walls: [], service: "shop", spot: { f: 10.6, s: 1.5, h: -Math.PI / 2 } },
  // For grain, the spot is the hopper it gets poured into.
  bin: { name: "Grain bin", blurb: "Holds 5,000 bushels until the price is right.", price: 6800, height: 7.5, w: 7, d: 7, bays: 0, area: [-3.8, -7, 9.5, 7], solid: [[-3.5, -3.5, 3.5, 3.5]], walls: [[-3.2, -3.2, 3.2, 3.2]], service: "grain", spot: { f: 5, s: 0, h: -Math.PI / 2 }, room: 5000 },
  bins: { name: "Old grain bins", blurb: "", price: 0, height: 7, w: 13, d: 8, bays: 0, area: [-4, -7, 11, 7], solid: [], walls: [], service: "grain", spot: { f: 7.4, s: 1, h: -Math.PI / 2 }, room: 4500 },
  elevator: { name: "Grain elevator", blurb: "", price: 0, height: 30, w: 34, d: 12, bays: 0, area: [-6, -17, 13, 17], solid: [[-6, -17, 6, 17]], walls: [[-6, -17, 6, 17]], service: "grain", spot: { f: 8.5, s: 3, h: -Math.PI / 2 }, room: Infinity, drive: 15 },
  // Pens on its right, with a gate out the front where trailers load.
  salebarn: { name: "Sale barn", blurb: "", price: 0, height: 7, w: 30, d: 14, bays: 0, area: [-7, -15, 15, 15], solid: [[-7, -15, 7, 15]], walls: [[-7, -15, 7, 15]], drive: 15 },
};
/** What's on the build menu. */
export const FOR_SALE: BuildKind[] = ["leanto", "shed", "longshed", "bin", "fuel", "wash"];

export interface Building { id: number; kind: BuildKind; x: number; z: number; h: number; /** Came with the farm and can't be moved. */ fixed?: boolean; /** Bushels in it. */ grain?: number; /** What kind. It's corn unless it says otherwise. */ crop?: Crop }
export type Placed = Pick<Building, "kind" | "x" | "z" | "h">;

/** From a building's own frame to the farm's. */
export const outOf = (b: Pose, f: number, s: number): Pt => ({ x: b.x + Math.cos(b.h) * f - Math.sin(b.h) * s, z: b.z + Math.sin(b.h) * f + Math.cos(b.h) * s });
/** And back. */
export function into(b: Pose, x: number, z: number): { f: number; s: number } {
  const dx = x - b.x, dz = z - b.z, c = Math.cos(b.h), n = Math.sin(b.h);
  return { f: dx * c + dz * n, s: dz * c - dx * n };
}

/** Meters inside a box in a building's frame; negative outside. */
export function depthInBox(b: Pose, box: Box, x: number, z: number): number {
  const { f, s } = into(b, x, z), df = Math.max(box[0] - f, f - box[2]), ds = Math.max(box[1] - s, s - box[3]);
  return df > 0 && ds > 0 ? -Math.hypot(df, ds) : -Math.max(df, ds);
}

export const corners = (b: Pose, box: Box): Pt[] => [outOf(b, box[0], box[1]), outOf(b, box[2], box[1]), outOf(b, box[2], box[3]), outOf(b, box[0], box[3])];

/** Where a machine stands to be served. For grain, that puts its own spout over the hopper. */
export function spotOf(b: Building, auger: Auger | null = null): Pose {
  const s = KINDS[b.kind].spot!, at = { ...outOf(b, s.f, s.s), h: b.h + s.h };
  if (KINDS[b.kind].service !== "grain") return at;
  const { ahead, side: off } = auger ?? RIGS.wagon.spout!, along = -ahead;
  return { x: at.x + Math.cos(at.h) * along - Math.sin(at.h) * off, z: at.z + Math.sin(at.h) * along + Math.cos(at.h) * off, h: at.h };
}

/** Where a trailer loads at the sale barn, its back door `tail` behind the tractor's axle. */
export function saleStop(b: Building, tail: number): Stop {
  const front = KINDS.salebarn.d / 2, s = 10;
  return { spot: { ...outOf(b, front + CHUTE.out, s - CHUTE.along - tail), h: b.h - Math.PI / 2 }, inside: outOf(b, front - 3, s), turn: outOf(b, front + CHUTE.out - 0.3, s + 0.4) };
}

/** Where a machine stands in a bay: nose to the front, tail (and plow) clear of the back wall. A wagon stands on its own axle, and goes in `deep`. */
export function bayPose(b: Building, bay: number, deep = false): Pose {
  const k = KINDS[b.kind];
  return { ...outOf(b, -k.d / 2 + (deep ? 2.8 : TOOLS.plow.tail) + 0.8, (bay - (k.bays - 1) / 2) * BAY.w), h: b.h };
}
/** The bay a spot under the roof is in. */
export const bayAt = (b: Building, p: Pt): number => { const n = KINDS[b.kind].bays; return Math.min(n - 1, Math.max(0, Math.floor(into(b, p.x, p.z).s / BAY.w + n / 2))); };
/** How far a machine in a bay drives forward before it can turn. */
export const BAY_EXIT = BAY.d + 0.6;
/** The same, from any spot in any shed. */
export const wayOut = (b: Building, p: Pt): number => KINDS[b.kind].d / 2 + 6.4 - into(b, p.x, p.z).f;

/** Do two boxes, each in its own frame, overlap? */
export function overlap(a: Pose, boxA: Box, b: Pose, boxB: Box): boolean {
  const pa = corners(a, boxA), pb = corners(b, boxB);
  for (const h of [a.h, a.h + Math.PI / 2, b.h, b.h + Math.PI / 2]) {
    const on = (p: Pt): number => p.x * Math.cos(h) + p.z * Math.sin(h), A = pa.map(on), B = pb.map(on);
    if (Math.max(...A) <= Math.min(...B) || Math.max(...B) <= Math.min(...A)) return false;
  }
  return true;
}
