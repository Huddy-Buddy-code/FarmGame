/**
 * Every mark machines have left on the ground, kept as shapes rather than as a
 * picture. The view draws only the ones near the camera, as finely as it likes,
 * so the land can be any size. Straight runs are kept as one long mark.
 *
 * Each mark is a strip between two edges, stored as STRIDE numbers:
 * start edge (ax az bx bz), end edge, distance at each end, time at each end,
 * kind, and a seed so no two furrows look alike. A tire track in snow has a
 * seed below zero: -1 less the inches that had fallen by then.
 */
export const STRIDE = 14;
export const TIRE_REAR = 0, TIRE_FRONT = 1, CUT = 2, SOWN = 3, REAPED = 4, DISCED = 5;
/** Added to a tire's kind while it rolls over standing corn. Only then is the corn knocked down: driving over seed does it no harm. */
export const FLATTENS = 0.25;
/** Added to a planted strip's kind for wheat, which goes in at four times as many rows. */
export const NARROW = 0.25;
const BIN = 16, LONGEST = 40;

/** One wheel, one plow bottom, or four rows of any wider tool, as it goes along. */
export interface Track { kind: number; seed: number; d: number; last: [number, number, number, number, number] | null; open: number }
export const track = (kind: number): Track => ({ kind, seed: 0, d: 0, last: null, open: -1 });

export class Marks {
  data = new Float32Array(STRIDE * 4096);
  count = 0;
  /** Strips laid since the view last looked. The view empties it. */
  fresh: number[] = [];
  /** Goes up when old marks were removed and everything must be redrawn. */
  version = 0;
  private bins = new Map<number, number[]>();

  /** `most` is how many to keep before the oldest are let go. */
  constructor(private readonly most = 90000) {}

  clear(): void { this.count = 0; this.fresh = []; this.bins.clear(); this.version++; }

  /** Take up a saved record. */
  load(data: Float32Array, first: number): void {
    this.data = new Float32Array(Math.max(data.length, STRIDE * 4096));
    this.data.set(data);
    this.count = data.length / STRIDE;
    this.first = first;
    this.fresh = [];
    this.keep(() => true);
  }

  lift(t: Track): void { t.last = null; t.open = -1; t.d = 0; }

  /** Carry a track on to a new edge, from (ax, az) to (bx, bz). */
  lay(t: Track, ax: number, az: number, bx: number, bz: number, time: number): void {
    const l = t.last;
    if (!l) { t.last = [ax, az, bx, bz, time]; t.seed = Math.abs(ax * 0.37 + az * 0.71 + bz * 3.1) % 50; return; }
    const mx = (ax + bx - l[0] - l[2]) / 2, mz = (az + bz - l[1] - l[3]) / 2, moved = Math.hypot(mx, mz);
    if (moved < 0.03) return;
    if (moved > 6) { this.lift(t); return; }
    const d = t.d + moved, o = t.open * STRIDE, D = this.data;
    // Nobody drawing? Drop the backlog; the view can redraw from the full record.
    if (this.fresh.length > 200000) { this.fresh = []; this.version++; }
    this.fresh.push(l[0], l[1], l[2], l[3], ax, az, bx, bz, t.d, d, l[4], time, t.kind, t.seed);
    let extended = false;
    if (t.open >= 0 && t.open < this.count && D[o + 9]! - D[o + 8]! < LONGEST) {
      // Still going the same way, and not swinging round?
      const sx = (D[o + 4]! + D[o + 6]! - D[o]! - D[o + 2]!) / 2, sz = (D[o + 5]! + D[o + 7]! - D[o + 1]! - D[o + 3]!) / 2, s = Math.hypot(sx, sz);
      const ex = bx - ax, ez = bz - az, qx = D[o + 2]! - D[o]!, qz = D[o + 3]! - D[o + 1]!;
      // The longer it is, the less it may turn, or it would cut the corner of a wide bend.
      const straight = Math.cos(Math.min(0.08, 0.12 / s));
      if ((sx * mx + sz * mz) / (s * moved) > straight && (ex * qx + ez * qz) / (Math.hypot(ex, ez) * Math.hypot(qx, qz)) > straight) {
        D[o + 4] = ax; D[o + 5] = az; D[o + 6] = bx; D[o + 7] = bz; D[o + 9] = d; D[o + 11] = time;
        extended = true;
      }
    }
    if (!extended) {
      t.open = this.add([l[0], l[1], l[2], l[3], ax, az, bx, bz, t.d, d, l[4], time, t.kind, t.seed]);
    }
    this.file(t.open, Math.min(l[0], l[2], ax, bx), Math.min(l[1], l[3], az, bz), Math.max(l[0], l[2], ax, bx), Math.max(l[1], l[3], az, bz));
    t.d = d;
    t.last = [ax, az, bx, bz, time];
  }

  private add(mark: number[]): number {
    if (this.count >= this.most) this.prune();
    if ((this.count + 1) * STRIDE > this.data.length) { const bigger = new Float32Array(this.data.length * 2); bigger.set(this.data); this.data = bigger; }
    this.data.set(mark, this.count * STRIDE);
    return this.count++;
  }

  /** One mark all by itself, such as a hoofprint: its middle, which way it points, and half its length and width. */
  stamp(x: number, z: number, h: number, long: number, wide: number, seed: number): void {
    const fx = Math.cos(h) * long, fz = Math.sin(h) * long, sx = -Math.sin(h) * wide, sz = Math.cos(h) * wide;
    const mark = [x - fx - sx, z - fz - sz, x - fx + sx, z - fz + sz, x + fx - sx, z + fz - sz, x + fx + sx, z + fz + sz, 0, long * 2, 0, 0, TIRE_REAR, seed], r = long + wide;
    if (this.fresh.length > 200000) { this.fresh = []; this.version++; }
    this.fresh.push(...mark);
    this.file(this.add(mark), x - r, z - r, x + r, z + r);
  }

  private file(id: number, x0: number, z0: number, x1: number, z1: number): void {
    for (let j = Math.floor(z0 / BIN); j <= Math.floor(z1 / BIN); j++) for (let i = Math.floor(x0 / BIN); i <= Math.floor(x1 / BIN); i++) {
      const key = i * 4096 + j, bin = this.bins.get(key);
      if (!bin) this.bins.set(key, [id]);
      else if (bin[bin.length - 1] !== id) bin.push(id);
    }
  }

  /** Marks touching a rectangle, oldest first. */
  near(x0: number, z0: number, x1: number, z1: number): number[] {
    const ids = new Set<number>();
    for (let j = Math.floor(z0 / BIN); j <= Math.floor(z1 / BIN); j++) for (let i = Math.floor(x0 / BIN); i <= Math.floor(x1 / BIN); i++) for (const id of this.bins.get(i * 4096 + j) ?? []) ids.add(id);
    return [...ids].sort((a, b) => a - b);
  }

  /** Forget the older half of the tire tracks. Field work is never forgotten. */
  private prune(): void {
    let tires = 0, seen = 0;
    for (let i = 0; i < this.count; i++) if (this.data[i * STRIDE + 12]! < CUT) tires++;
    this.keep((kind) => kind >= CUT || seen++ >= tires / 2);
  }

  /** When the ground was last worked. */
  get newest(): number { let t = 0; for (let i = 0; i < this.count; i++) if (this.data[i * STRIDE + 12]! >= CUT) t = Math.max(t, this.data[i * STRIDE + 11]!); return t; }

  /** The oldest time on record. */
  first = 0;
  /**
   * Set the clock back to zero, making everything so far that much older. Done
   * whenever days are skipped, so times stay small and exact.
   */
  rewind(by: number): void {
    this.first = 0;
    for (let i = 0; i < this.count; i++) { const o = i * STRIDE; this.data[o + 10]! -= by; this.data[o + 11]! -= by; this.first = Math.min(this.first, this.data[o + 10]!); }
    this.version++;
  }

  /** Drop every mark that isn't wanted, going by its kind and its middle. */
  keep(wanted: (kind: number, x: number, z: number) => boolean): void {
    const D = this.data;
    let n = 0;
    this.bins.clear();
    for (let i = 0; i < this.count; i++) {
      const o = i * STRIDE;
      if (!wanted(D[o + 12]!, (D[o]! + D[o + 2]! + D[o + 4]! + D[o + 6]!) / 4, (D[o + 1]! + D[o + 3]! + D[o + 5]! + D[o + 7]!) / 4)) continue;
      D.copyWithin(n * STRIDE, o, o + STRIDE);
      const s = n++ * STRIDE, len = Math.max(1, Math.ceil((D[s + 9]! - D[s + 8]!) / 8));
      for (let k = 0; k < len; k++) {
        const at = (e: number, f: number): number => D[s + e]! + (D[s + e + 4]! - D[s + e]!) * f, a = k / len, b = (k + 1) / len;
        this.file(n - 1, Math.min(at(0, a), at(2, a), at(0, b), at(2, b)), Math.min(at(1, a), at(3, a), at(1, b), at(3, b)), Math.max(at(0, a), at(2, a), at(0, b), at(2, b)), Math.max(at(1, a), at(3, a), at(1, b), at(3, b)));
      }
    }
    this.count = n;
    this.version++;
  }
}
