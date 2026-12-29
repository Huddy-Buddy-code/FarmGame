/** Curved bodywork: one smooth skin, worked out as a surface, and separate panels that lie on it with real gaps between them. */
import * as THREE from "three";
import type { Finish, Kit } from "../kit";

/** Something that changes along the length of a machine: give it x. */
export type Run = (x: number) => number;
/** A line through points of [x, value], back to front, with its corners eased over `soft` to each side. */
export function run(points: [number, number][], soft = 0.15): Run {
  const line = (x: number): number => {
    let i = 1;
    while (i < points.length - 1 && points[i]![0] < x) i++;
    const [a, p] = points[i - 1]!, [b, q] = points[i]!;
    return p + (q - p) * THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  };
  return (x) => { let sum = 0; for (let i = -3; i <= 3; i++) sum += line(x + (i / 3) * soft); return sum / 7; };
}

/** The skin's shape. Both sides are the same. */
export interface Hide {
  back: number; front: number;
  /** Half its width, its top edge and its bottom edge. */
  half: Run; top: Run; low: Run;
  /** How round it is along the top, down the back corners and down the front ones. */
  shoulder: number; turn: number; nose: number;
  /** How far the bottom edge draws in under. */
  tuck: number;
}

/**
 * A point on the skin. `v` goes round it: 0 is the bottom edge, 1 where the shoulder starts, 2 where it ends, and 3 the middle of the top.
 */
function on(h: Hide, x: number, v: number, s: number): THREE.Vector3 {
  x = THREE.MathUtils.clamp(x, h.back, h.front);
  const inset = (r: number, d: number): number => (d < r ? r - Math.sqrt(Math.max(0, r * r - (r - d) ** 2)) : 0), by = inset(h.turn, x - h.back) + inset(h.nose, h.front - x);
  const w = h.half(x) - by, t = h.top(x) - by * 0.8, r = h.shoulder, low = h.low(x);
  if (v <= 1) return new THREE.Vector3(x, low + (t - r - low) * v, s * (w - h.tuck * (1 - v) ** 2.5));
  if (v <= 2) { const a = (v - 1) * Math.PI / 2; return new THREE.Vector3(x, t - r + r * Math.sin(a), s * (w - r + r * Math.cos(a))); }
  return new THREE.Vector3(x, t, s * (w - r) * (3 - v));
}
const round = (h: Hide, x: number, y: number): number => { const low = h.low(x), by = on(h, x, 1, 1).y; return THREE.MathUtils.clamp((y - low) / (by - low), 0, 1); };
/** How far out the side is at a place on it. */
export const reach = (h: Hide, x: number, y: number): number => on(h, x, round(h, x, y), 1).z;

function normal(h: Hide, x: number, v: number, s: number): THREE.Vector3 {
  const e = 0.004, a = on(h, x + e, v, s).sub(on(h, x - e, v, s)), b = on(h, x, Math.min(3, v + e), s).sub(on(h, x, Math.max(0, v - e), s));
  return b.cross(a).multiplyScalar(-s).normalize();
}

/** Collects triangles that face the way their corners do. */
class Sheet {
  private readonly v: number[] = [];
  private readonly n: number[] = [];
  tri(...c: [THREE.Vector3, THREE.Vector3][]): void {
    const [a, b, d] = c as [[THREE.Vector3, THREE.Vector3], [THREE.Vector3, THREE.Vector3], [THREE.Vector3, THREE.Vector3]];
    const face = b[0].clone().sub(a[0]).cross(d[0].clone().sub(a[0]));
    if (face.lengthSq() < 1e-14) return;
    for (const [p, n] of face.dot(a[1].clone().add(b[1]).add(d[1])) < 0 ? [a, d, b] : [a, b, d]) { this.v.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); }
  }
  quad(a: [THREE.Vector3, THREE.Vector3], b: [THREE.Vector3, THREE.Vector3], c: [THREE.Vector3, THREE.Vector3], d: [THREE.Vector3, THREE.Vector3]): void { this.tri(a, b, c); this.tri(a, c, d); }
  /** A grid of points, with a rolled edge turned in all round it, so it reads as sheet metal. */
  grid(rows: [THREE.Vector3, THREE.Vector3][][], edge: number): this {
    const m = rows.length - 1, n = rows[0]!.length - 1;
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) this.quad(rows[i]![j]!, rows[i + 1]![j]!, rows[i + 1]![j + 1]!, rows[i]![j + 1]!);
    if (!edge) return this;
    const rim = [...rows[0]!, ...rows.slice(1).map((r) => r[n]!), ...rows[m]!.slice(0, n).reverse(), ...rows.slice(1, m).map((r) => r[0]!).reverse()];
    const mid = rim.reduce((q, [p]) => q.add(p), new THREE.Vector3()).divideScalar(rim.length);
    rim.forEach(([p, up], i) => {
      const [q, up2] = rim[(i + 1) % rim.length]!, out = q.clone().sub(p).cross(up).normalize();
      if (out.dot(p.clone().sub(mid)) < 0) out.negate();
      this.quad([p, out], [q, out], [q.clone().addScaledVector(up2, -edge), out], [p.clone().addScaledVector(up, -edge), out]);
    });
    return this;
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.v, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    return g;
  }
}

export interface Panel {
  x0: number; x1: number;
  /** Its bottom edge and its top edge, as heights. Left out, they're the skin's own. */
  lo?: Run; hi?: Run;
  /** Instead of a top edge: how far it wraps over the top, from 1 at the shoulder to 3 at the middle. */
  over?: number;
  /** How far it stands off the skin, and how deep its edge is. */
  out?: number; edge?: number;
  sides?: (1 | -1)[];
}

/** Lays a panel on the skin. */
export function panel(k: Kit, h: Hide, p: Panel, hex: string, finish: Finish): void {
  const { x0, x1, out = 0.02, edge = 0.03 } = p, xs = [x0, x1], lines = [h.half, h.top, p.lo ?? h.low, ...(p.hi ? [p.hi] : [])];
  // Along it, only as many places as its lines need: close where they bend, and none where they run straight.
  const n = Math.max(1, Math.round((x1 - x0) / 0.06)), at = (i: number): number => x0 + ((x1 - x0) * i) / n;
  for (let last = 0, i = 1; i < n; i++) {
    const a = at(last), b = at(i + 1), bent = lines.some((f) => { for (let j = last + 1; j <= i; j++) if (Math.abs(f(at(j)) - (f(a) + ((f(b) - f(a)) * (at(j) - a)) / (b - a))) > 0.004) return true; return false; });
    if (bent) { xs.push(at(i)); last = i; }
  }
  // Close together where it goes round a corner.
  for (let i = 1; i < 7; i++) { const c = 1 - Math.cos((i / 6) * (Math.PI / 2)); for (const x of [h.back + h.turn * c, h.front - h.nose * c]) if (x > x0 + 0.004 && x < x1 - 0.004) xs.push(x); }
  xs.sort((a, b) => a - b);
  const both = p.over === 3 && !p.sides; // meets in the middle of the top, so it's one sheet
  const grids = (p.sides ?? [1, -1] as const).map((s) => xs.map((x) => {
      const from = p.lo ? round(h, x, p.lo(x)) : 0, to = p.hi ? round(h, x, p.hi(x)) : 1, vs = [0, 0.12, 0.3, 0.55, 0.8, 1].map((f) => from + (to - from) * f);
      if (p.over) for (let v = 1.2; v < p.over + 0.001; v += 0.2) vs.push(Math.min(v, p.over));
      return vs.map((v): [THREE.Vector3, THREE.Vector3] => { const n = normal(h, x, v, s); return [on(h, x, v, s).addScaledVector(n, out), n]; });
  }));
  for (const g of both ? [grids[0]!.map((row, i) => [...row, ...grids[1]![i]!.slice(0, -1).reverse()])] : grids) k.add(new Sheet().grid(g, edge).build(), hex, {}, finish);
}

/** The back of it, bowed out by `bow`, from the bottom edge up to the top, or between `lo` and `hi`. */
export function tail(k: Kit, h: Hide, bow: number, hex: string, finish: Finish, out = 0.02, lo?: number, hi?: number, wide = 1): void {
  const x = h.back, top = on(h, x, 2, 1).y, low = h.low(x), vs = [0, 0.15, 0.35, 0.6, 0.8, 1, 1.25, 1.5, 1.75, 2];
  const heights = lo === undefined ? vs.map((v) => on(h, x, v, 1)) : Array.from({ length: 7 }, (_, i) => { const y = lo + ((hi! - lo) * i) / 6; return on(h, x, round(h, x, y), 1).setY(y); });
  const at = (p: THREE.Vector3, u: number): THREE.Vector3 => { const f = (p.y - low) / (top - low); return new THREE.Vector3(x - out - bow * (1 - (u * wide) ** 2) * (1 - f ** 4), p.y, p.z * u * wide); };
  const rows = heights.map((p) => Array.from({ length: 11 }, (_, i): [THREE.Vector3, THREE.Vector3] => {
    const u = i / 5 - 1, here = at(p, u), e = 0.02, y = (d: number): THREE.Vector3 => p.clone().setY(THREE.MathUtils.clamp(p.y + d, low, top));
    const n = at(p, u + e).sub(at(p, u - e)).cross(at(y(e), u).sub(at(y(-e), u))).normalize();
    return [here, n.x > 0 ? n.negate() : n];
  }));
  k.add(new Sheet().grid(rows, 0.03).build(), hex, {}, finish);
}

/** One level of an open bin: its height, back, front and half width, and how much is cut off each corner. */
export interface Level { y: number; x0: number; x1: number; half: number; cut: number }
const corners = (l: Level, inset: number): THREE.Vector3[] => {
  const { y } = l, a = l.x0 + inset, b = l.x1 - inset, h = l.half - inset, c = Math.max(0.01, l.cut - inset * 0.6);
  return [[b, c - h], [b, h - c], [b - c, h], [a + c, h], [a, h - c], [a, c - h], [a + c, -h], [b - c, -h]].map(([x, z]) => new THREE.Vector3(x!, y, z!));
};
/** An eight-sided bin of flat sheets, with an inside and an outside `thick` apart. */
export function bin(levels: Level[], thick: number): { outside: THREE.BufferGeometry; inside: THREE.BufferGeometry; rim: THREE.BufferGeometry } {
  const skin = (inset: number, way: 1 | -1): THREE.BufferGeometry => {
    const s = new Sheet();
    for (let i = 1; i < levels.length; i++) {
      const a = corners(levels[i - 1]!, inset), b = corners(levels[i]!, inset), mid = new THREE.Vector3((levels[i]!.x0 + levels[i]!.x1) / 2, levels[i]!.y, 0);
      for (let j = 0; j < 8; j++) {
        const m = (j + 1) % 8, n = a[m]!.clone().sub(a[j]!).cross(b[j]!.clone().sub(a[j]!)).normalize();
        if (n.dot(a[j]!.clone().add(a[m]!).multiplyScalar(0.5).sub(mid).setY(0)) * way < 0) n.negate();
        s.quad([a[j]!, n], [a[m]!, n], [b[m]!, n], [b[j]!, n]);
      }
    }
    return s.build();
  };
  const top = levels[levels.length - 1]!, a = corners(top, -0.012), b = corners(top, thick + 0.012), up = new THREE.Vector3(0, 1, 0), rim = new Sheet();
  const low = (p: THREE.Vector3): THREE.Vector3 => p.clone().setY(p.y - 0.045), mid = new THREE.Vector3((top.x0 + top.x1) / 2, top.y, 0);
  for (let j = 0; j < 8; j++) {
    const m = (j + 1) % 8, out = a[m]!.clone().sub(a[j]!).cross(up).normalize();
    if (out.dot(a[j]!.clone().sub(mid)) < 0) out.negate();
    const back = out.clone().negate();
    rim.quad([a[j]!, up], [a[m]!, up], [b[m]!, up], [b[j]!, up]); rim.quad([a[j]!, out], [a[m]!, out], [low(a[m]!), out], [low(a[j]!), out]); rim.quad([b[j]!, back], [b[m]!, back], [low(b[m]!), back], [low(b[j]!), back]);
  }
  return { outside: skin(0, 1), inside: skin(thick, -1), rim: rim.build() };
}
/** The folds down its corners, as lines to run a stiffener along. */
export const folds = (a: Level, b: Level): [THREE.Vector3, THREE.Vector3][] => { const p = corners(a, 0), q = corners(b, 0); return p.map((c, i) => [c, q[i]!]); };
/** Its size at height `y`. */
export function levelAt(levels: Level[], y: number): Level {
  let i = 1;
  while (i < levels.length - 1 && levels[i]!.y < y) i++;
  const a = levels[i - 1]!, b = levels[i]!, t = THREE.MathUtils.clamp((y - a.y) / (b.y - a.y), 0, 1), mix = (p: number, q: number): number => p + (q - p) * t;
  return { y, x0: mix(a.x0, b.x0), x1: mix(a.x1, b.x1), half: mix(a.half, b.half), cut: mix(a.cut, b.cut) };
}
