/**
 * How a tractor that bends in the middle rolls. Neither axle can slide sideways, so the joint is all it steers with:
 * the front half leads into a turn and the back half is drawn round after it.
 *
 * The game drives along a path by the back axle, and paths go from straight to full lock at once, which nothing on
 * wheels can. So the tractor is rolled along for real here, steering to stay on the path, and drawn where that puts it.
 */
import type { Pose } from "../config";
import { wrapPi } from "./dubins";
import type { PathPoint } from "./dubins";

/** The back axle, and how far the front half is turned from the back one. Positive turns toward increasing heading. */
export interface Rolled extends Pose { bend: number }

/** The most it bends, short of where the front and back tires would meet, and how fast the rams can do it (radians a second). */
export const MOST_BEND = 0.64, BEND_RATE = 0.9;
/** Meters it takes to steer back onto the path after being off it. */
const SETTLE = 2.2;
/** How far a tire may creep sideways for each meter it rolls. */
const GIVE = 0.1;

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

/** The bend that holds a curve of `k`, with the joint `half` meters from each axle. */
export const bendFor = (k: number, half: number): number => clamp(2 * Math.atan(k * half), -MOST_BEND, MOST_BEND);

/** Roll the back axle `ds` meters while the joint turns by `turn`, with no tire sliding. */
export function rollOn(p: Rolled, ds: number, turn: number, half: number): Rolled {
  const mid = p.bend + turn / 2, dh = (ds * Math.sin(mid) - half * turn) / (half * (1 + Math.cos(mid))), h = p.h + dh / 2;
  return { x: p.x + Math.cos(h) * ds, z: p.z + Math.sin(h) * ds, h: p.h + dh, bend: p.bend + turn };
}

/**
 * The bend it needs at each point of a path to keep both axles from sliding. Going ahead, the front half has to turn in
 * before the back axle reaches the curve, so this works back from the end. Backing up, the front follows, so it works on from the start.
 */
export function bendsAlong(path: PathPoint[], reverse: boolean, half: number, now: number): Float32Array {
  const n = path.length, out = new Float32Array(n), rate = (b: number, k: number): number => (Math.sin(b) - k * half * (1 + Math.cos(b))) / half;
  let b = reverse ? now : 0;
  for (let j = 0; j < n; j++) {
    const i = reverse ? j : n - 1 - j, from = reverse ? i - 1 : i + 1;
    if (j) b = clamp(b - rate(b, path[Math.min(i, from) + (reverse ? 1 : 0)]!.k) * Math.abs(path[i]!.s - path[from]!.s), -MOST_BEND, MOST_BEND);
    out[i] = b;
  }
  return out;
}

/** Roll on after `to`, `ds` meters along, steering for it. `want` is the bend it should have there, and `was` what it should have had a step ago. */
export function chase(p: Rolled, to: Pose, ds: number, want: number, was: number, half: number, dt: number): Rolled {
  const way = Math.sign(ds), most = BEND_RATE * dt;
  // Standing still, it turns the joint ready to set off.
  if (Math.abs(ds) < 0.15 * dt) return rollOn(p, ds, clamp(want - p.bend, -most, most), half);
  const dx = p.x - to.x, dz = p.z - to.z, c = Math.cos(to.h), s = Math.sin(to.h), on = dx * c + dz * s + ds, off = dz * c - dx * s, askew = wrapPi(p.h - to.h), more = p.bend - want, long = 2 * half;
  // Whichever axle leads is steered onto the line, and the other trails after it.
  const lead = way > 0 ? off + long * askew + half * more : off, slant = way > 0 ? askew + more : -askew;
  const steer = 2 * ((-2 / SETTLE) * slant - clamp(lead, -1.2, 1.2) / SETTLE ** 2) - more / half;
  const go = ds - clamp(on, -0.5, 0.5) * Math.min(0.6 * Math.abs(ds), 0.3);
  const turn = clamp(want - was + steer * Math.abs(ds), -most, most);
  const q = rollOn(p, go, clamp(p.bend + turn, -MOST_BEND, MOST_BEND) - p.bend, half);
  // Well off the path, it creeps back over by the little a heavy tire gives, too little to see.
  const scrub = -Math.sign(off) * clamp((Math.abs(off) - 0.3) * 0.08, 0, GIVE) * Math.abs(ds);
  return { ...q, x: q.x - s * scrub, z: q.z + c * scrub };
}
