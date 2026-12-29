/** Parts the implements and trailers share: shaped boxes, ribbed tires, disc blades, drawbar ends, jacks and fold rams. */
import * as THREE from "three";
import { Kit } from "../kit";
import { CAST, IRON, RUBBER, STEEL } from "./machines";
import { DARK, SILVER } from "./shapes";

/** The box's outline at one height: back, front, left, right, and how round its corners are. */
export interface Ring { y: number; x0: number; x1: number; z0: number; z1: number; r: number }

/** Steps round each corner. */
const ROUND = 4;

/** A skin stretched over rings, bottom first: flat sides, rounded corners and a crease at each ring. `floor` closes the bottom. */
export function hull(rings: Ring[], floor = true): THREE.BufferGeometry {
  // Each point of a ring, with the way the outline runs there.
  const trace = (g: Ring): { p: THREE.Vector3; t: THREE.Vector3 }[] => [[g.x1 - g.r, g.z1 - g.r], [g.x0 + g.r, g.z1 - g.r], [g.x0 + g.r, g.z0 + g.r], [g.x1 - g.r, g.z0 + g.r]].flatMap(([cx, cz], c) =>
    Array.from({ length: ROUND + 1 }, (_, i) => { const a = ((c + i / ROUND) * Math.PI) / 2; return { p: new THREE.Vector3(cx! + g.r * Math.cos(a), g.y, cz! + g.r * Math.sin(a)), t: new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)) }; }));
  const v: number[] = [], n: number[] = [], put = (p: THREE.Vector3, out: THREE.Vector3): void => { v.push(p.x, p.y, p.z); n.push(out.x, out.y, out.z); };
  for (let j = 1; j < rings.length; j++) {
    const a = trace(rings[j - 1]!), b = trace(rings[j]!), out = a.map((q, i) => b[i]!.p.clone().sub(q.p).cross(q.t).normalize());
    for (let i = 0; i < a.length; i++) {
      const k = (i + 1) % a.length;
      for (const [p, m] of [[a[i]!.p, i], [b[i]!.p, i], [b[k]!.p, k], [a[i]!.p, i], [b[k]!.p, k], [a[k]!.p, k]] as const) put(p, out[m]!);
    }
  }
  if (floor) {
    const a = trace(rings[0]!), g = rings[0]!, mid = new THREE.Vector3((g.x0 + g.x1) / 2, g.y, (g.z0 + g.z1) / 2), down = new THREE.Vector3(0, -1, 0);
    for (let i = 0; i < a.length; i++) for (const p of [mid, a[i]!.p, a[(i + 1) % a.length]!.p]) put(p, down);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
  return g;
}

/** One ring moved in by `by`, or out when it's negative. */
export const inset = (g: Ring, by: number, y = g.y): Ring => ({ y, x0: g.x0 + by, x1: g.x1 - by, z0: g.z0 + by, z1: g.z1 - by, r: Math.max(0.02, g.r - by) });

/** A raised band round a ring: a rim, or the fold where two panels meet. */
export function band(g: Ring, out: number, down: number, up: number): THREE.BufferGeometry {
  return hull([inset(g, 0, g.y - down), inset(g, -out, g.y - down), inset(g, -out, g.y + up), inset(g, 0.02, g.y + up), inset(g, 0.02, g.y - down)], false);
}

/** How far a box of rings reaches at height `y`: [back, front, left, right]. */
export function within(rings: Ring[], y: number): [number, number, number, number] {
  let j = 1;
  while (j < rings.length - 1 && rings[j]!.y < y) j++;
  const a = rings[j - 1]!, b = rings[j]!, t = THREE.MathUtils.clamp((y - a.y) / (b.y - a.y), 0, 1), at = (p: number, q: number): number => p + (q - p) * t;
  return [at(a.x0, b.x0), at(a.x1, b.x1), at(a.z0, b.z0), at(a.z1, b.z1)];
}

type At = [number, number, number];

/** A ribbed tire's casing round `at`, with its axle along z. */
export function casing(k: Kit, r: number, w: number, at: At = [0, 0, 0], sides = 32): void {
  const h = w / 2, inner = r * 0.58, groove = r - Math.min(0.03, r * 0.055);
  // Across half of it: [out from the axle, across]. A corner listed twice stays sharp.
  const wall: [number, number][] = [[inner, -0.7], [inner + 0.02, -0.86], [inner + (r - inner) * 0.4, -1], [r * 0.93, -0.97], [r * 0.975, -0.86], [r * 0.995, -0.72]];
  const tread = [-0.4, 0, 0.4].flatMap((c): [number, number][] => [[r, c - 0.08], [r, c - 0.08], [groove, c - 0.06], [groove, c - 0.06], [groove, c + 0.06], [groove, c + 0.06], [r, c + 0.08], [r, c + 0.08]]);
  const all = [...wall, ...tread, ...wall.map(([q, a]): [number, number] => [q, -a]).reverse()];
  k.add(new THREE.LatheGeometry(all.map(([q, a]) => new THREE.Vector2(q, a * h)), sides).rotateX(Math.PI / 2), "#1d1e1f", { at }, RUBBER);
}

/** A ribbed implement tire on a dished wheel. `side` is the side of the machine its face shows on. */
export function ribbed(k: Kit, side: 1 | -1, r: number, w: number, rim: string, at: At = [0, 0, 0], sides = 32): void {
  const inner = r * 0.58, RIM = { metal: 0.35, rough: 0.35 };
  casing(k, r, w, at, sides);
  const face: [number, number][] = [[0.001, 0.02], [inner * 0.42, 0.02], [inner * 0.5, -0.03], [inner * 0.86, -0.05], [inner * 0.92, w * 0.3], [inner * 1.04, w * 0.36], [inner * 1.04, w * 0.3]];
  for (const s of [1, -1]) k.add(new THREE.LatheGeometry(face.map(([a, b]) => new THREE.Vector2(a, b)), sides).rotateX(Math.PI / 2).rotateX(s > 0 ? 0 : Math.PI), rim, { at }, RIM);
  // Hub, cap and lug nuts, on the side that shows.
  k.add(new THREE.CylinderGeometry(inner * 0.24, inner * 0.3, 0.1, 16).rotateX(Math.PI / 2).translate(0, 0, side * 0.05), CAST, { at }, IRON)
    .add(new THREE.CylinderGeometry(inner * 0.13, inner * 0.13, 0.08, 12).rotateX(Math.PI / 2).translate(0, 0, side * 0.11), rim, { at }, RIM);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.add(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 6).rotateX(Math.PI / 2).translate(Math.cos(a) * inner * 0.41, Math.sin(a) * inner * 0.41, side * 0.045), "#8b8b86", { at }, STEEL); }
}

/** A disc blade, notched round the rim or plain. `dish` is how far its middle sits back from its edge, and which way. */
export function blade(r: number, notches: number, dish: number): THREE.BufferGeometry {
  // The rim, as [angle, out from the middle].
  const step = (Math.PI * 2) / (notches || 20), rim = Array.from({ length: notches || 20 }, (_, i) => i).flatMap((i): [number, number][] =>
    notches ? ([[0, r], [0.33, r], [0.66, r], [0.74, r * 0.84], [0.92, r * 0.84]] as const).map(([f, q]) => [(i + f) * step, q]) : [[i * step, r]]);
  const n = rim.length, v = [0, 0, dish], idx: number[] = [];
  // A ring part way out, then the rim, so it curves like a saucer.
  for (const edge of [false, true]) for (const [a, q] of rim) { const d = edge ? q : r * 0.55; v.push(Math.cos(a) * d, Math.sin(a) * d, dish * (1 - (d / r) ** 2)); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(0, 1 + i, 1 + j, 1 + i, 1 + n + i, 1 + n + j, 1 + i, 1 + n + j, 1 + j); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The front of a drawbar at height `y`: the clevis and pin that go over the tractor's hitch, and two safety chains. */
export function drawbarEnd(k: Kit, y = 0.58): void {
  for (const s of [1, -1]) k.box(0.26, 0.03, 0.16, CAST, { at: [-0.68, y + s * 0.07, 0] }, IRON).bar([-1.0, y - 0.06, s * 0.07], [-0.78, y - 0.2, s * 0.15], 0.012, DARK, IRON).bar([-0.78, y - 0.2, s * 0.15], [-0.56, y - 0.04, s * 0.08], 0.012, DARK, IRON);
  k.tube(0.032, 0.032, 0.24, "#8b8b86", { at: [-0.62, y + 0.02, 0] }, STEEL);
}

/** A drawbar jack: its leg holds the tongue up while parked, and swings forward out of the way once it's hitched. */
export class Jack {
  readonly group = new THREE.Group();
  private swing: number;

  constructor(mat: THREE.Material, x: number, private readonly y: number, z: number, hitched: boolean) {
    this.group.add(new Kit(110).bar([0, 0, 0], [0, 0.04 - y, 0], 0.05, CAST, IRON).box(0.2, 0.035, 0.18, CAST, { at: [0, 0.04 - y, 0] }, IRON).box(0.13, 0.12, 0.12, DARK, {}, IRON).bar([0, 0.07, 0], [0, 0.07, 0.18], 0.012, CAST, IRON).build(mat));
    this.group.position.set(x, y, z); this.swing = hitched ? Math.PI / 2 : 0;
  }

  /** `rise` is how much higher than built the mount now sits, and `tilt` the slope of the tongue it's on. */
  update(dt: number, hitched: boolean, rise = 0, tilt = 0): void {
    this.swing = THREE.MathUtils.clamp(this.swing + (hitched ? dt : -dt) * 1.3, 0, Math.PI / 2);
    this.group.position.y = this.y + rise; this.group.scale.y = this.group.position.y / this.y;
    this.group.rotation.z = this.swing - tilt * (this.swing / (Math.PI / 2));
  }
}

const ALONG = new THREE.Vector3(1, 0, 0), REACH = new THREE.Vector3();

/** A hydraulic ram that pivots at `from` and pulls on a lug at `lug` on a folding wing. Call `aim` once the wing has turned. */
export class Ram {
  readonly group = new THREE.Group();
  private readonly rod: THREE.Mesh;
  private readonly lug: THREE.Vector3;

  constructor(mat: THREE.Material, from: At, lug: At, private readonly barrel: number, r = 0.06) {
    this.rod = new Kit(111).bar([0, 0, 0], [1, 0, 0], r * 0.58, SILVER, STEEL).build(mat);
    this.rod.position.x = barrel - 0.05; this.group.position.set(...from); this.lug = new THREE.Vector3(...lug);
    this.group.add(new Kit(112).bar([0, 0, 0], [barrel, 0, 0], r, "#2b2e30", IRON).build(mat), this.rod);
  }

  /** `wing` has to share the ram's parent. */
  aim(wing: THREE.Object3D): void {
    const reach = REACH.copy(this.lug).applyQuaternion(wing.quaternion).add(wing.position).sub(this.group.position), length = reach.length();
    this.group.quaternion.setFromUnitVectors(ALONG, reach.divideScalar(length)); this.rod.scale.x = Math.max(0.05, length - this.barrel + 0.05);
  }
}

/** A drooping hose from `from` to a fitting at `lug` on a part that turns. It stretches as that does. */
export class Hose {
  readonly group = new THREE.Group();
  private readonly lug: THREE.Vector3;

  constructor(mat: THREE.Material, from: At, lug: At, droop = 0.16, r = 0.022) {
    this.group.position.set(...from); this.lug = new THREE.Vector3(...lug);
    this.group.add(new Kit(113).bar([0, 0, 0], [0.5, -droop, 0], r, "#141618").bar([0.5, -droop, 0], [1, 0, 0], r, "#141618").build(mat));
  }

  /** `wing` has to share the hose's parent. */
  aim(wing: THREE.Object3D): void {
    const reach = REACH.copy(this.lug).applyQuaternion(wing.quaternion).add(wing.position).sub(this.group.position), flat = Math.hypot(reach.x, reach.z);
    this.group.rotation.y = Math.atan2(-reach.z, reach.x); this.group.scale.x = flat;
  }
}
