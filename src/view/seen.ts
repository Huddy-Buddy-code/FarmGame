/**
 * Leaves out what can't be seen. A patch of scattered plants is far bigger
 * than the view up close, and the graphics card would work out every stalk of
 * it. So each patch is sorted into small squares, and only the squares in view
 * are handed over. The picture comes out exactly the same.
 */
import * as THREE from "three";
import { FIELDS, LAND, depthIn } from "../game/land/land";
import { high } from "./land/relief";

/** Which way the camera faces. It never turns. */
export const YAW = (38 * Math.PI) / 180;

/** Grass grows off the fields; the rest only on the fields marked true, in the order of FIELDS. */
export type Where = "off" | boolean[];

/** How deep in each field a spot is, on a coarse grid, worked out the first time anyone asks. */
const DOT = 4, N = Math.ceil(LAND.size / DOT), depths = new Float32Array(N * N * FIELDS.length).fill(NaN);
function deep(x: number, z: number, field: number): number {
  const i = Math.floor((x - LAND.x0) / DOT), j = Math.floor((z - LAND.z0) / DOT);
  if (i < 0 || j < 0 || i >= N || j >= N) return -99;
  const o = (j * N + i) * FIELDS.length + field;
  if (Number.isNaN(depths[o]!)) depths[o] = depthIn(FIELDS[field]!, { x: LAND.x0 + (i + 0.5) * DOT, z: LAND.z0 + (j + 0.5) * DOT });
  return depths[o]!;
}

/** Whether anything that grows `where` can be within `near` of a spot. */
function belongs(where: Where, x: number, z: number, near: number): boolean {
  for (let f = 0; f < FIELDS.length; f++) {
    if (where === "off") { if (deep(x, z, f) > near) return false; }
    else if (where[f] && deep(x, z, f) > -near) return true;
  }
  return where === "off";
}

/** The ground in view: four edges, each with the side that's in. */
const edges = [0, 0, 0, 0].map(() => ({ x: 0, z: 0, d: 0 })), eye = new THREE.Vector3(), corner = new THREE.Vector3();
let flat = 0;
export function look(camera: THREE.PerspectiveCamera, ground: number): void {
  eye.copy(camera.position); flat = ground;
  const at = ([[-1, 1], [1, 1], [1, -1], [-1, -1]] as const).map(([x, y]) => { corner.set(x, y, 0.5).unproject(camera).sub(eye); const t = (flat - eye.y) / corner.y; return { x: eye.x + corner.x * t, z: eye.z + corner.z * t }; });
  const mx = (at[0]!.x + at[2]!.x) / 2, mz = (at[0]!.z + at[2]!.z) / 2;
  at.forEach((a, i) => {
    const b = at[(i + 1) % 4]!, l = Math.hypot(b.x - a.x, b.z - a.z), e = edges[i]!;
    e.x = (b.z - a.z) / l; e.z = (a.x - b.x) / l;
    if ((mx - a.x) * e.x + (mz - a.z) * e.z < 0) { e.x = -e.x; e.z = -e.z; }
    e.d = a.x * e.x + a.z * e.z;
  });
}
/** How far inside the view a spot on the land is. Negative outside it. Counts the lie of the land there. */
export function inView(x: number, z: number): number {
  const t = (flat - eye.y) / (high(x, z) - eye.y), px = eye.x + (x - eye.x) * t, pz = eye.z + (z - eye.z) * t;
  let d = Infinity;
  for (const e of edges) d = Math.min(d, px * e.x + pz * e.z - e.d);
  return d;
}

/** One patch, sorted into squares. */
export class Patch {
  private readonly cells: { x: number; z: number; start: number; count: number; got: boolean; want: boolean }[] = [];
  private readonly around: number;
  private readonly draws: { from: Float32Array; to: THREE.InstancedBufferAttribute }[];
  private sent = 0;

  /** `spots` and `more` hold four numbers for each piece, the first two being where it stands. `tall`: how far a piece, or its shadow, reaches from its foot. */
  constructor(private readonly mesh: THREE.Mesh, private readonly across: number, spots: number[], more: number[], private readonly tall: number, private readonly where: Where) {
    const wrap = across < 1e4, size = wrap ? across / 16 : 24, by = new Map<string, number[]>();
    for (let i = 0; i < spots.length / 4; i++) { const k = `${Math.floor(spots[i * 4]! / size)},${Math.floor(spots[i * 4 + 1]! / size)}`; const c = by.get(k); if (c) c.push(i); else by.set(k, [i]); }
    const sorted = [spots, more].map((from) => ({ old: from, from: new Float32Array(from.length) }));
    let n = 0;
    for (const [k, mine] of by) {
      const [i, j] = k.split(",").map(Number) as [number, number];
      this.cells.push({ x: (i + 0.5) * size, z: (j + 0.5) * size, start: n, count: mine.length, got: false, want: false });
      for (const m of mine) { for (const s of sorted) for (let q = 0; q < 4; q++) s.from[n * 4 + q] = s.old[m * 4 + q]!; n++; }
    }
    this.around = size / 2;
    this.draws = sorted.map(({ from }) => { const to = new THREE.InstancedBufferAttribute(new Float32Array(from.length), 4); to.setUsage(THREE.DynamicDrawUsage); return { from, to }; });
    const g = mesh.geometry as THREE.InstancedBufferGeometry;
    g.setAttribute("aSpot", this.draws[0]!.to); g.setAttribute("aMore", this.draws[1]!.to); g.instanceCount = 0;
  }

  /** Pick the squares to draw. (x, z) is the middle of the patch, `slack` how far past the view to go, so a small move changes nothing. */
  update(x: number, z: number, slack: number): void {
    if (!this.mesh.visible) return;
    const { across, around, cells, where } = this, pad = this.tall + around * 1.5, near = around * 1.42 + 4;
    let missing = false, want = 0;
    for (const c of cells) {
      // A square cut by the edge of the patch is in two places, or four.
      const x0 = across * Math.floor((x - c.x + around) / across + 0.5), x1 = across * Math.floor((x - c.x - around) / across + 0.5), z0 = across * Math.floor((z - c.z + around) / across + 0.5), z1 = across * Math.floor((z - c.z - around) / across + 0.5);
      let d = -Infinity;
      for (let i = 0; i < 4; i++) {
        if ((i & 1 && x1 === x0) || (i & 2 && z1 === z0)) continue;
        const px = c.x + (i & 1 ? x1 : x0), pz = c.z + (i & 2 ? z1 : z0), v = inView(px, pz);
        if (v > d && v > -pad - slack && belongs(where, px, pz, near)) d = v;
      }
      c.want = d > -Infinity;
      if (c.want) want += c.count;
      if (d > -pad && !c.got) missing = true;
    }
    if (!missing && this.sent <= want * 1.4 + 200) return;
    let n = 0;
    for (const c of cells) {
      c.got = c.want;
      if (!c.got) continue;
      for (const { from, to } of this.draws) (to.array as Float32Array).set(from.subarray(c.start * 4, (c.start + c.count) * 4), n * 4);
      n += c.count;
    }
    for (const { to } of this.draws) { to.clearUpdateRanges(); to.addUpdateRange(0, n * 4); to.needsUpdate = true; }
    this.sent = (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
  }
}

/** A sheet of ground cut into pieces, so only those in view are drawn. Its corners stay as they are; only the order of its triangles changes. */
export class Pieces {
  private readonly all: { x: number; z: number; r: number; start: number; count: number }[] = [];

  /** `key` sorts a triangle into its piece, by the middle of it and which corner it starts from. `where`: grass land, or the fields, or null for anywhere. `reach`: how far it sticks out past its foot. */
  constructor(private readonly mesh: THREE.Mesh, unit: number, key: (x: number, z: number, corner: number) => number, private readonly where: Where | null, private readonly reach = 0) {
    const g = mesh.geometry, p = g.attributes.position!.array, idx = g.index?.array ?? Uint32Array.from({ length: g.attributes.position!.count }, (_, i) => i), by = new Map<number, number[]>();
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i]! * 3, b = idx[i + 1]! * 3, c = idx[i + 2]! * 3, k = key((p[a]! + p[b]! + p[c]!) / 3, (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3, idx[i]!);
      const mine = by.get(k); if (mine) mine.push(i); else by.set(k, [i]);
    }
    const sorted = new Uint32Array(idx.length);
    let n = 0;
    for (const [, mine] of [...by].sort((a, b) => a[0] - b[0])) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      const start = n;
      for (const i of mine) for (let q = 0; q < 3; q++) {
        const v = sorted[n++] = idx[i + q]!, x = p[v * 3]!, z = p[v * 3 + 2]!;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      }
      this.all.push({ x: ((x0 + x1) / 2) * unit, z: ((z0 + z1) / 2) * unit, r: (Math.hypot(x1 - x0, z1 - z0) / 2) * unit, start, count: n - start });
    }
    g.setIndex(new THREE.BufferAttribute(sorted, 1));
    mesh.material = [mesh.material as THREE.Material];
  }

  /** (x, z) is where the sheet's middle has moved to. */
  update(x: number, z: number): void {
    const g = this.mesh.geometry;
    g.clearGroups();
    let start = 0, count = 0;
    for (const c of this.all) {
      // Big pieces reach the horizon, where the edges of the view mean little: always draw those.
      if (c.r < 400) {
        const px = c.x + x, pz = c.z + z;
        if (inView(px, pz) < -c.r * 1.1 - 4 - this.reach) continue;
        if (this.where && c.r < 90 && !belongs(this.where, px, pz, c.r + 6)) continue;
      }
      if (start + count !== c.start) { if (count) g.addGroup(start, count, 0); start = c.start; count = 0; }
      count += c.count;
    }
    if (count) g.addGroup(start, count, 0);
  }
}

/**
 * A crowd of the same thing standing all over the land, such as the trees of a
 * wood: sorted into squares, and only those in view handed over. The camera
 * always faces the same way, so they're kept nearest first, and the card skips
 * most of what's hidden behind.
 */
export class Crowd {
  /** What to draw them from, filled up to the count last given to `drawn`. */
  readonly to: THREE.InstancedBufferAttribute;
  private readonly cells: { ball: THREE.Sphere; start: number; count: number; got: boolean }[] = [];
  private readonly from: Float32Array;
  private readonly frustum = new THREE.Frustum(); private readonly sees = new THREE.Matrix4(); private readonly was = new THREE.Matrix4();
  private readonly wide = new THREE.Sphere();

  /** `all` holds `each` numbers for every one of them, with where it stands at `x` and `z`. `tall`: how far one reaches from its foot. `drawn` is told how many are in view. */
  constructor(all: ArrayLike<number>, private readonly each: number, x: number, z: number, tall: number, private readonly drawn: (count: number) => void, size = 40) {
    const count = all.length / each, by = new Map<string, number[]>(), near = (px: number, pz: number): number => px * Math.sin(YAW) + pz * Math.cos(YAW), nearOne = (i: number): number => near(all[i * each + x]!, all[i * each + z]!);
    for (let i = 0; i < count; i++) { const k = `${Math.floor(all[i * each + x]! / size)},${Math.floor(all[i * each + z]! / size)}`, c = by.get(k); if (c) c.push(i); else by.set(k, [i]); }
    const cells = [...by].map(([k, mine]) => { const [i, j] = k.split(",").map(Number) as [number, number]; return { x: (i + 0.5) * size, z: (j + 0.5) * size, mine: mine.sort((a, b) => nearOne(b) - nearOne(a)) }; });
    this.from = new Float32Array(all.length);
    let n = 0;
    for (const c of cells.sort((a, b) => near(b.x, b.z) - near(a.x, a.z))) {
      this.cells.push({ ball: new THREE.Sphere(new THREE.Vector3(c.x, tall / 2, c.z), size * 0.71 + tall / 2), start: n, count: c.mine.length, got: false });
      for (const m of c.mine) { for (let q = 0; q < each; q++) this.from[n * each + q] = all[m * each + q]!; n++; }
    }
    this.to = new THREE.InstancedBufferAttribute(new Float32Array(all.length), each);
    this.to.setUsage(THREE.DynamicDrawUsage);
  }

  /** Pick the squares to draw. A square stays in until it's well out of view, so moving back and forth changes nothing. */
  update(camera: THREE.PerspectiveCamera): void {
    this.sees.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (this.sees.equals(this.was)) return;
    this.was.copy(this.sees); this.frustum.setFromProjectionMatrix(this.sees);
    let changed = false;
    for (const c of this.cells) {
      this.wide.copy(c.ball); if (c.got) this.wide.radius += 6;
      const got = this.frustum.intersectsSphere(this.wide);
      if (got !== c.got) { c.got = got; changed = true; }
    }
    if (!changed) return;
    const { each, to } = this, out = to.array as Float32Array;
    let n = 0;
    for (const c of this.cells) if (c.got) { out.set(this.from.subarray(c.start * each, (c.start + c.count) * each), n * each); n += c.count; }
    to.clearUpdateRanges(); to.addUpdateRange(0, n * each); to.needsUpdate = true;
    this.drawn(n);
  }
}

/** Things that never move, welded into one big shape: a fence, a yard full of trees. */
const standing: Pieces[] = [];
/** Draw only the parts of one that are in view. `reach`: how far any of it shows from its foot, or throws a shadow. */
export function parts(mesh: THREE.Mesh, reach: number): THREE.Mesh {
  standing.push(new Pieces(mesh, 1, (x, z) => Math.floor((z + 5e4) / 20) * 8192 + Math.floor((x + 5e4) / 20), null, reach));
  return mesh;
}
/** Everything that stands still, once the view is set. */
export const crowds: Crowd[] = [];
export function stay(camera: THREE.PerspectiveCamera): void { for (const c of crowds) c.update(camera); for (const p of standing) p.update(0, 0); }
