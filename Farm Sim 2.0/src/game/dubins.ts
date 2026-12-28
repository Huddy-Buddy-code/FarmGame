/**
 * Paths a tractor can actually drive.
 *
 * A tractor can't slide sideways or turn on the spot, so getting from one
 * position-and-heading to another takes a mix of tight arcs and straights.
 * The shortest such path is always one of six shapes (Dubins, 1957).
 */
import type { Pose } from "./config";

export interface PathPoint extends Pose {
  /** Distance from the start of the path. */
  s: number;
  /** Curvature, 1/m. Positive turns toward increasing heading. */
  k: number;
  /** Getting to this point is done backing up. */
  back?: boolean;
}

const TAU = Math.PI * 2;
export const STEP = 0.25;

export function wrapTau(a: number): number { return ((a % TAU) + TAU) % TAU; }
/** Signed smallest angle, (-pi, pi]. */
export function wrapPi(a: number): number { const w = wrapTau(a); return w > Math.PI ? w - TAU : w; }

export type Turn = 1 | 0 | -1; // 1 = heading increases, -1 = decreases, 0 = straight
interface Word { turns: [Turn, Turn, Turn]; lens: [number, number, number]; total: number }

function words(from: Pose, to: Pose, r: number): Word[] {
  const dx = to.x - from.x, dz = to.z - from.z;
  const d = Math.hypot(dx, dz) / r;
  const theta = d > 1e-9 ? Math.atan2(dz, dx) : 0;
  const a = wrapTau(from.h - theta), b = wrapTau(to.h - theta);
  const sa = Math.sin(a), sb = Math.sin(b), ca = Math.cos(a), cb = Math.cos(b), cab = Math.cos(a - b);
  const out: Word[] = [];
  const push = (turns: [Turn, Turn, Turn], t: number, p: number, q: number): void => {
    // A turn of 359.9999 degrees is rounding noise, not a real loop.
    const clean = (v: number): number => (TAU - v < 1e-6 ? 0 : v);
    const lens: [number, number, number] = [clean(t) * r, (turns[1] === 0 ? p : clean(p)) * r, clean(q) * r];
    out.push({ turns, lens, total: lens[0] + lens[1] + lens[2] });
  };

  const lsl = 2 + d * d - 2 * cab + 2 * d * (sa - sb);
  if (lsl >= 0) {
    const t = Math.atan2(cb - ca, d + sa - sb);
    push([1, 0, 1], wrapTau(-a + t), Math.sqrt(lsl), wrapTau(b - t));
  }
  const rsr = 2 + d * d - 2 * cab + 2 * d * (sb - sa);
  if (rsr >= 0) {
    const t = Math.atan2(ca - cb, d - sa + sb);
    push([-1, 0, -1], wrapTau(a - t), Math.sqrt(rsr), wrapTau(-b + t));
  }
  const lsr = -2 + d * d + 2 * cab + 2 * d * (sa + sb);
  if (lsr >= 0) {
    const p = Math.sqrt(lsr);
    const t = Math.atan2(-ca - cb, d + sa + sb) - Math.atan2(-2, p);
    push([1, 0, -1], wrapTau(-a + t), p, wrapTau(-b + t));
  }
  const rsl = -2 + d * d + 2 * cab - 2 * d * (sa + sb);
  if (rsl >= 0) {
    const p = Math.sqrt(rsl);
    const t = Math.atan2(ca + cb, d - sa - sb) - Math.atan2(2, p);
    push([-1, 0, 1], wrapTau(a - t), p, wrapTau(b - t));
  }
  const rlr = (6 - d * d + 2 * cab + 2 * d * (sa - sb)) / 8;
  if (Math.abs(rlr) <= 1) {
    const p = wrapTau(TAU - Math.acos(rlr));
    const t = wrapTau(a - Math.atan2(ca - cb, d - sa + sb) + p / 2);
    push([-1, 1, -1], t, p, wrapTau(a - b - t + p));
  }
  const lrl = (6 - d * d + 2 * cab + 2 * d * (sb - sa)) / 8;
  if (Math.abs(lrl) <= 1) {
    const p = wrapTau(TAU - Math.acos(lrl));
    const t = wrapTau(-a + Math.atan2(cb - ca, d + sa - sb) + p / 2);
    push([1, -1, 1], t, p, wrapTau(b - a - t + p));
  }
  return out;
}

/** Keep to a circle, or a straight line, for `ds` meters. Backwards if it's negative. */
export function advance(p: Pose, turn: Turn, ds: number, r: number): Pose {
  if (turn === 0) return { x: p.x + Math.cos(p.h) * ds, z: p.z + Math.sin(p.h) * ds, h: p.h };
  const h = p.h + (turn * ds) / r;
  return { x: p.x + (turn * r) * (Math.sin(h) - Math.sin(p.h)), z: p.z - (turn * r) * (Math.cos(h) - Math.cos(p.h)), h };
}

function sample(from: Pose, w: Word, r: number): PathPoint[] {
  const pts: PathPoint[] = [];
  let base = from, s0 = 0;
  w.turns.forEach((turn, i) => {
    const len = w.lens[i]!;
    if (len < 1e-6) return;
    const n = Math.max(1, Math.ceil(len / STEP));
    for (let j = pts.length ? 1 : 0; j <= n; j++) {
      const ds = (len * j) / n;
      pts.push({ ...advance(base, turn, ds, r), s: s0 + ds, k: turn / r });
    }
    base = advance(base, turn, len, r);
    s0 += len;
  });
  if (pts.length === 0) pts.push({ ...from, s: 0, k: 0 });
  return pts;
}

/** Every drivable path between two poses, shortest first. */
export function dubinsPaths(from: Pose, to: Pose, r: number): PathPoint[][] {
  return words(from, to, r).sort((a, b) => a.total - b.total).map((w) => sample(from, w, r));
}

/** A way that isn't drawn out: `at` moves it to any distance along, without leaving anything behind to clean up. */
export class Walk {
  x = 0; z = 0; h = 0;
  /** Which way it's facing, as cosine and sine. */
  cos = 1; sin = 0;
  total = 0;
  private r = 1;
  private word: Word | null = null;
  private readonly bases: Pose[] = [];

  set(from: Pose, w: Word, r: number): void {
    this.word = w; this.r = r; this.total = w.total;
    this.bases[0] = from; this.bases[1] = advance(from, w.turns[0], w.lens[0], r); this.bases[2] = advance(this.bases[1], w.turns[1], w.lens[1], r);
  }
  at(s: number): void {
    const { turns, lens } = this.word!, i = s <= lens[0] ? 0 : s <= lens[0] + lens[1] ? 1 : 2, turn = turns[i]!, p = this.bases[i]!, ds = i === 0 ? s : i === 1 ? s - lens[0] : s - lens[0] - lens[1];
    this.h = p.h + (turn * ds) / this.r; this.cos = Math.cos(this.h); this.sin = Math.sin(this.h);
    if (turn) { this.x = p.x + turn * this.r * (this.sin - Math.sin(p.h)); this.z = p.z - turn * this.r * (this.cos - Math.cos(p.h)); }
    else { this.x = p.x + this.cos * ds; this.z = p.z + this.sin * ds; }
  }
}
const walk = new Walk();
/** The shortest drivable path that passes a test, not drawn out until it's wanted. */
export function dubinsFirst(from: Pose, to: Pose, r: number, ok: (way: Walk) => boolean): { total: number; path: () => PathPoint[] } | null {
  for (const w of words(from, to, r).sort((a, b) => a.total - b.total)) { walk.set(from, w, r); if (ok(walk)) return { total: w.total, path: () => sample(from, w, r) }; }
  return null;
}

/** The same ways, not drawn out yet: how long each is, and where it gets to after `s` meters. In no order. */
export function dubinsWays(from: Pose, to: Pose, r: number): { total: number; at: (s: number) => Pose; path: () => PathPoint[] }[] {
  return words(from, to, r).map((w) => ({
    total: w.total, path: () => sample(from, w, r),
    at: (s) => { let p = from; for (let i = 0; i < 3 && s > 0; s -= w.lens[i]!, i++) p = advance(p, w.turns[i]!, Math.min(s, w.lens[i]!), r); return p; },
  }));
}

export function dubinsLength(from: Pose, to: Pose, r: number): number {
  const dx = (to.x - from.x) / r, dz = (to.z - from.z) / r, d2 = dx * dx + dz * dz, d = Math.sqrt(d2), theta = d > 1e-9 ? Math.atan2(dz, dx) : 0, a = wrapTau(from.h - theta), b = wrapTau(to.h - theta);
  const sa = Math.sin(a), sb = Math.sin(b), ca = Math.cos(a), cb = Math.cos(b), cab = ca * cb + sa * sb, clean = (v: number): number => { const w = wrapTau(v); return TAU - w < 1e-6 ? 0 : w; };
  let best = Infinity;
  const lsl = 2 + d2 - 2 * cab + 2 * d * (sa - sb), rsr = 2 + d2 - 2 * cab + 2 * d * (sb - sa), lsr = -2 + d2 + 2 * cab + 2 * d * (sa + sb), rsl = -2 + d2 + 2 * cab - 2 * d * (sa + sb);
  if (lsl >= 0) { const t = Math.atan2(cb - ca, d + sa - sb); best = clean(t - a) + Math.sqrt(lsl) + clean(b - t); }
  if (rsr >= 0) { const t = Math.atan2(ca - cb, d - sa + sb); best = Math.min(best, clean(a - t) + Math.sqrt(rsr) + clean(t - b)); }
  if (lsr >= 0) { const p = Math.sqrt(lsr); if (p < best) { const t = Math.atan2(-ca - cb, d + sa + sb) - Math.atan2(-2, p); best = Math.min(best, clean(t - a) + p + clean(t - b)); } }
  if (rsl >= 0) { const p = Math.sqrt(rsl); if (p < best) { const t = Math.atan2(ca + cb, d - sa - sb) - Math.atan2(2, p); best = Math.min(best, clean(a - t) + p + clean(b - t)); } }
  // Three turns in a row are only ever the shortest close by.
  if (d < 4) {
    const rlr = (6 - d2 + 2 * cab + 2 * d * (sa - sb)) / 8, lrl = (6 - d2 + 2 * cab + 2 * d * (sb - sa)) / 8;
    if (Math.abs(rlr) <= 1) { const p = wrapTau(TAU - Math.acos(rlr)), t = wrapTau(a - Math.atan2(ca - cb, d - sa + sb) + p / 2); best = Math.min(best, clean(t) + clean(p) + clean(a - b - t + p)); }
    if (Math.abs(lrl) <= 1) { const p = wrapTau(TAU - Math.acos(lrl)), t = wrapTau(-a + Math.atan2(cb - ca, d + sa - sb) + p / 2); best = Math.min(best, clean(t) + clean(p) + clean(b - a - t + p)); }
  }
  return best * r;
}

export function straight(from: Pose, length: number): PathPoint[] {
  const n = Math.max(1, Math.ceil(Math.abs(length) / STEP));
  return Array.from({ length: n + 1 }, (_, i) => {
    const d = (length * i) / n;
    return { x: from.x + Math.cos(from.h) * d, z: from.z + Math.sin(from.h) * d, h: from.h, s: Math.abs(d), k: 0 };
  });
}

/**
 * How a machine has to drive for its tool to follow a line. A tool fixed `back`
 * meters behind the axle swings wide in a bend, so the axle keeps to the inside.
 */
export function guiding(line: Pose[], back: number): PathPoint[] {
  const n = line.length, h = line.map((q) => q.h), fade = (i: number, j: number): number => Math.exp(-Math.hypot(line[i]!.x - line[j]!.x, line[i]!.z - line[j]!.z) / Math.max(0.01, Math.abs(back)));
  // A tool behind only settles working back from the end of the line, and one in front from its start.
  if (back > 0) for (let i = n - 2; i >= 0; i--) h[i] = line[i]!.h + wrapPi(h[i + 1]! - line[i]!.h) * fade(i, i + 1);
  else for (let i = 1; i < n; i++) h[i] = line[i]!.h + wrapPi(h[i - 1]! - line[i]!.h) * fade(i, i - 1);
  const out: PathPoint[] = [];
  let s = 0;
  line.forEach((q, i) => {
    const p = { x: q.x + Math.cos(h[i]!) * back, z: q.z + Math.sin(h[i]!) * back, h: h[i]! }, was = out[i - 1], d = was ? Math.hypot(p.x - was.x, p.z - was.z) : 0;
    s += d;
    if (was) was.k = wrapPi(p.h - was.h) / Math.max(d, 1e-6);
    out.push({ ...p, s, k: was?.k ?? 0 });
  });
  return out;
}

/** Join paths end to end into one, renumbering distance. */
export function joinPaths(...paths: PathPoint[][]): PathPoint[] {
  const out: PathPoint[] = [];
  let s0 = 0;
  for (const p of paths) {
    p.forEach((pt, i) => { if (i > 0 || out.length === 0) out.push({ ...pt, s: pt.s + s0 }); });
    s0 += p[p.length - 1]?.s ?? 0;
  }
  return out;
}
