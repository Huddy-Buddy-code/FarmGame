/**
 * Turning round at the end of a row. Rows sit closer together than a machine
 * can turn, so going forward all the way takes a wide loop. Swinging out,
 * backing up a little and pulling in takes far less room.
 */
import type { Pose } from "../config";
import { STEP, advance, dubinsWays, joinPaths } from "./dubins";
import type { PathPoint, Turn } from "./dubins";

export interface Leg { path: PathPoint[]; reverse: boolean }

/** Stopping, backing up and setting off again takes about as long as driving this far. */
const SHIFT = 7;

/**
 * The best way from one pose to another: quick, and off the ground that `cost`
 * charges for, in meters of driving per meter driven. Infinity rules a way out.
 */
export function turnRound(from: Pose, to: Pose, radius: number, cost: (p: Pose) => number): Leg[] | null {
  const ways: { total: number; charge: (most: number) => number; legs: () => Leg[] }[] = [];
  /** What the ground along a stretch adds, giving up once it's more than `most`. */
  const toll = (length: number, at: (s: number) => Pose, most: number): number => { let c = 0; for (let s = 0.5; s < length && c < most; s += 1) c += cost(at(s)); return c; };
  const drive = (start: Pose, turn: Turn, d: number): PathPoint[] => {
    const n = Math.max(1, Math.ceil(Math.abs(d) / STEP));
    return Array.from({ length: n + 1 }, (_, i) => { const s = (d * i) / n; return { ...advance(start, turn, s, radius), s: Math.abs(s), k: turn / radius }; });
  };
  for (const w of dubinsWays(from, to, radius)) ways.push({ total: w.total, charge: (most) => toll(w.total, w.at, most), legs: () => [{ path: w.path(), reverse: false }] });
  for (const on of [0, 1.5, 3]) {
    const a = advance(from, 0, on, radius);
    for (const side of [1, -1] as const) for (let deg = 15; deg <= 105; deg += 15) {
      const swing = (deg * Math.PI * radius) / 180, b = advance(a, side, swing, radius);
      for (const turn of [-side as Turn, 0] as const) for (let d = 1.5; d <= 9; d += 1.5) {
        for (const w of dubinsWays(advance(b, turn, -d, radius), to, radius)) if (w.total < 25) ways.push({
          total: on + swing + d + w.total + SHIFT,
          charge: (most) => { let c = toll(on + swing, (s) => (s < on ? advance(from, 0, s, radius) : advance(a, side, s - on, radius)), most); if (c < most) c += toll(d, (s) => advance(b, turn, -s, radius), most - c); return c < most ? c + toll(w.total, w.at, most - c) : c; },
          legs: () => [{ path: on ? joinPaths(drive(from, 0, on), drive(a, side, swing)) : drive(a, side, swing), reverse: false }, { path: drive(b, turn, -d), reverse: true }, { path: w.path(), reverse: false }],
        });
      }
    }
  }
  // Shortest first, so the ground only needs looking at until nothing left could be better.
  ways.sort((p, q) => p.total - q.total);
  let best: (typeof ways)[number] | null = null, least = Infinity;
  for (const w of ways) {
    if (w.total >= least) break;
    const all = w.total + w.charge(least - w.total);
    if (all < least) { least = all; best = w; }
  }
  return best && best.legs();
}
