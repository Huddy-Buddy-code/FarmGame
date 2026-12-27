/**
 * The rise and fall of the ground. The farm's rules all work on a flat map; this
 * lifts what's drawn on it. One picture of heights is shared by every material,
 * so whatever stands on the ground goes up and down with the ground under it.
 * Machines are the exception: they're stiff, so they get tilted as a whole.
 */
import * as THREE from "three";
import { KINDS, depthInBox } from "../game/buildings";
import { YARD } from "../game/config";
import type { Farm } from "../game/farm";
import { FIELDS, LAND, REACH, ROADS, depthIn, lineDistance, wooded } from "../game/land";

const smooth = THREE.MathUtils.smoothstep, half = THREE.DataUtils.toHalfFloat;
/** Fine map of heights, and the coarse one it's built on: just the lie of the land, without roads and ditches. */
const N = 2048, DOT = LAND.size / N, M = 257, WIDE = LAND.size / (M - 1);

/** A smooth hump-and-hollow pattern, about -1 to 1. */
const roll = (x: number, z: number, long: number, s: number): number => { const a = x / long, b = z / long; return (Math.sin(a * 6.283 + s + 1.3 * Math.sin(b * 4.1 + s * 2)) + Math.sin(b * 5.4 + s * 3.1 + 1.1 * Math.sin(a * 3.7 + s))) / 2; };
/** Meters outside a rectangle. */
const outside = (x: number, z: number, x0: number, z0: number, x1: number, z1: number): number => Math.hypot(Math.max(x0 - x, x - x1, 0), Math.max(z0 - z, z - z1, 0));

const broad = new Float32Array(M * M);
{
  // Woods stand along the creek, so the land falls away toward them.
  const low = new Float32Array(M * M);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    let n = 0; const x = LAND.x0 + i * WIDE, z = LAND.z0 + j * WIDE;
    for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) if (wooded(x + a * 14, z + b * 14)) n += 1 / 81;
    low[j * M + i] = n;
  }
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const x = LAND.x0 + i * WIDE, z = LAND.z0 + j * WIDE, edge = Math.min(i, j, M - 1 - i, M - 1 - j) * WIDE;
    const far = smooth(outside(x, z, -88, -66, 12, 22), 0, 110), rises = 4.2 * roll(x, z, 430, 0.6) + 1.5 * roll(x, z, 165, 2.2);
    broad[j * M + i] = (rises * far + 0.4 * roll(x, z, 70, 4) * smooth(outside(x, z, -84, -56, 6, 16), 0, 30) * (1 - far) - 3.6 * smooth(low[j * M + i]!, 0.08, 0.7) * far) * smooth(edge, 0, 140);
  }
}

function sample(map: Float32Array, n: number, u: number, v: number): number {
  const x = THREE.MathUtils.clamp(u, 0, n - 1.001), y = THREE.MathUtils.clamp(v, 0, n - 1.001), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, o = j * n + i;
  return (map[o]! * (1 - a) + map[o + 1]! * a) * (1 - b) + (map[o + n]! * (1 - a) + map[o + n + 1]! * a) * b;
}
/** The lie of the land at a spot, without roads and ditches. */
export const lie = (x: number, z: number): number => sample(broad, M, (x - LAND.x0) / WIDE, (z - LAND.z0) / WIDE);

/** Where a track or a drive meets the road, there's a pipe and no ditch. */
const CROSSINGS: [number, number][] = [[-49, -55], [9, -9.5], [0, -9.5]];
const base = new Float32Array(N * N), now = new Float32Array(N * N), shared = new Uint16Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) base[j * N + i] = lie(LAND.x0 + (i + 0.5) * DOT, LAND.z0 + (j + 0.5) * DOT);
{
  // Roads: a crowned bed a little above the land, with a ditch down each side.
  const near = new Map<number, number[]>(), OUT = 8;
  ROADS.forEach((r, k) => {
    for (let s = 1; s < r.line.length; s++) {
      const a = r.line[s - 1]!, b = r.line[s]!, long = Math.hypot(b.x - a.x, b.z - a.z), wide = Math.ceil((r.half + OUT) / DOT) + 1;
      for (let d = 0; d <= long; d += DOT * 4) {
        const ci = Math.floor((a.x + ((b.x - a.x) * d) / long - LAND.x0) / DOT), cj = Math.floor((a.z + ((b.z - a.z) * d) / long - LAND.z0) / DOT);
        const flat = Math.abs(b.x - a.x) > Math.abs(b.z - a.z);
        for (let q = -wide; q <= wide; q++) for (let w = -2; w <= 2; w++) {
          const i = ci + (flat ? w : q), j = cj + (flat ? q : w);
          if (i < 0 || j < 0 || i >= N || j >= N) continue;
          const o = j * N + i, had = near.get(o);
          if (!had) near.set(o, [k]); else if (!had.includes(k)) had.push(k);
        }
      }
    }
  });
  for (const [o, roads] of near) {
    const p = { x: LAND.x0 + ((o % N) + 0.5) * DOT, z: LAND.z0 + (Math.floor(o / N) + 0.5) * DOT };
    let bed = 0, ditch = 0, best = -99, next = -99;
    for (const k of roads) {
      const r = ROADS[k]!, d = r.half - lineDistance(p, r.line), lane = r.half < 2.2;
      bed = Math.max(bed, (lane ? 0.12 : 0.3) * smooth(d, -1.7, 0.1) + (lane ? 0.03 : 0.1) * smooth(d, 0, r.half));
      if (!lane) ditch = Math.max(ditch, 0.55 * smooth(d, -5.6, -3.2) * (1 - smooth(d, -3, -0.9)));
      if (d > best) { next = best; best = d; } else next = Math.max(next, d);
    }
    let pipe = smooth(next, -8.5, -4);
    for (const [x, z] of CROSSINGS) pipe = Math.max(pipe, 1 - smooth(Math.hypot(p.x - x, p.z - z), 5, 10));
    // Ditches never cut into a field.
    for (const f of FIELDS) if (Math.abs(p.x - f.center.x) < 260 && Math.abs(p.z - f.center.z) < 200) pipe = Math.max(pipe, smooth(depthIn(f, p), -2.2, 0));
    base[o] = base[o]! + bed - ditch * (1 - pipe);
  }
}

const picture = new THREE.DataTexture(shared, N, N, THREE.RedFormat, THREE.HalfFloatType);
picture.minFilter = picture.magFilter = THREE.LinearFilter;
// Every material takes a copy of the shared settings. They should all get this same picture.
picture.clone = () => picture;

/** How high the ground is drawn at a spot. */
export const high = (x: number, z: number): number => sample(now, N, (x - LAND.x0) / DOT - 0.5, (z - LAND.z0) / DOT - 0.5);

let built = -1;
/** Level the ground under each building, sloping back to the land around it, and set the ground's mesh to match. */
export function level(farm: Farm, mesh: THREE.BufferGeometry): void {
  if (farm.built === built) return;
  built = farm.built;
  now.set(base);
  for (const b of farm.buildings) {
    const { area } = KINDS[b.kind], drive: typeof area = b.kind === "elevator" ? [area[0], area[1], area[2] + 15, area[3]] : area, OUT = 17, r = Math.hypot(Math.max(-area[0], area[2]), Math.max(-area[1], area[3])) + OUT, at = lie(b.x, b.z);
    const i0 = Math.max(0, Math.floor((b.x - r - LAND.x0) / DOT)), i1 = Math.min(N - 1, (b.x + r - LAND.x0) / DOT), j0 = Math.max(0, Math.floor((b.z - r - LAND.z0) / DOT)), j1 = Math.min(N - 1, (b.z + r - LAND.z0) / DOT);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const o = j * N + i, x = LAND.x0 + (i + 0.5) * DOT, z = LAND.z0 + (j + 0.5) * DOT, w = smooth(depthInBox(b, area, x, z), -9, -0.8), here = lie(x, z);
      now[o] = now[o]! + (at - here) * w + Math.max(0, here - base[o]!) * smooth(depthInBox(b, drive, x, z), -2.2, -0.4); // any ditch there is filled in
    }
  }
  for (let o = 0; o < now.length; o++) shared[o] = half(now[o]!);
  picture.needsUpdate = true;
  const p = mesh.attributes.position!, l = mesh.attributes.aLie!, e = 0.9;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    if (outside(x, z, LAND.x0, LAND.z0, LAND.x0 + LAND.size, LAND.z0 + LAND.size) > 2) continue; // flat out there
    l.setXYZ(i, high(x, z), (high(x + e, z) - high(x - e, z)) / (2 * e), (high(x, z + e) - high(x, z - e)) / (2 * e));
  }
  l.needsUpdate = true;
}

export const RELIEF = /* glsl */ `
#define HAS_RELIEF
varying float vRaise;
#ifdef LAID
attribute vec3 aLie; // the ground itself carries its heights with it: how high, and which way it tips
#else
uniform highp sampler2D tHigh;
float highAt(vec2 w){ return textureLod(tHigh, (w - vec2(${LAND.x0.toFixed(2)}, ${LAND.z0.toFixed(2)})) / ${LAND.size.toFixed(2)}, 0.0).r; }
/** Which way it tips: rise per meter along x and z. */
vec2 tipAt(vec2 w){ return vec2(highAt(w + vec2(0.9, 0.0)) - highAt(w - vec2(0.9, 0.0)), highAt(w + vec2(0.0, 0.9)) - highAt(w - vec2(0.0, 0.9))) / 1.8; }
#endif
`;
{
  const c = THREE.ShaderChunk, swap = (name: "project_vertex" | "worldpos_vertex", from: string, to: string): void => {
    if (!c[name].includes(from)) throw new Error("three.js changed how it places shapes: see relief.ts");
    c[name] = c[name].replace(from, to);
  };
  c.clipping_planes_pars_vertex += RELIEF;
  swap("project_vertex", "mvPosition = modelViewMatrix * mvPosition;", `#ifdef LAID
      vRaise = aLie.x;
    #elif defined( HAS_RELIEF )
      vRaise = highAt((modelMatrix * mvPosition).xz);
    #endif
    mvPosition = modelViewMatrix * mvPosition;
    #if defined( HAS_RELIEF ) && ! defined( STIFF )
      mvPosition += viewMatrix * vec4(0.0, vRaise, 0.0, 0.0);
    #endif`);
  swap("worldpos_vertex", "worldPosition = modelMatrix * worldPosition;", `worldPosition = modelMatrix * worldPosition;
    #if defined( HAS_RELIEF ) && ! defined( STIFF )
      worldPosition.y += vRaise;
    #endif`);
  for (const s of Object.values(THREE.ShaderLib)) if (s.vertexShader.includes("<project_vertex>")) s.uniforms.tHigh = { value: picture };
  // three.js decides what's out of view from where things would be on flat ground. Judge by where they're really drawn.
  const flat = THREE.Frustum.prototype.intersectsSphere, moved = new THREE.Sphere();
  THREE.Frustum.prototype.intersectsSphere = function (s: THREE.Sphere): boolean {
    const up = high(s.center.x, s.center.z);
    moved.copy(s); moved.center.y += up / 2; moved.radius += Math.abs(up) / 2 + Math.min(2.5, 0.4 + s.radius * 0.1);
    return flat.call(this, moved);
  };
}
/** For shaders written from scratch. */
export const reliefIs = { tHigh: { value: picture } };

const stiffShadow = new THREE.MeshDepthMaterial();
stiffShadow.defines = { STIFF: 1 };
/** Mark a machine as one that tilts as a whole instead of draping over the ground. */
export function stiffen(root: THREE.Object3D): void {
  root.rotation.order = "YZX";
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const m of [o.material].flat() as THREE.Material[]) if (!m.defines?.STIFF) { m.defines = { ...m.defines, STIFF: 1 }; m.needsUpdate = true; }
    o.customDepthMaterial = stiffShadow;
  });
}
/** Stand a machine on the ground: wheels `ahead` and `back` of its middle, and `side` to each side. */
export function stand(root: THREE.Object3D, p: { x: number; z: number; h: number }, ahead: number, back: number, side: number): void {
  const c = Math.cos(p.h), s = Math.sin(p.h), up = (dx: number, dz: number): number => high(p.x + c * dx - s * dz, p.z + s * dx + c * dz);
  const fl = up(ahead, -side), fr = up(ahead, side), bl = up(-back, -side), br = up(-back, side), f = (fl + fr) / 2, b = (bl + br) / 2;
  root.position.set(p.x, b + ((f - b) * back) / (ahead + back), p.z);
  root.rotation.set(Math.atan2(fl + bl - fr - br, side * 4), -p.h, Math.atan2(f - b, ahead + back));
}

/** The ground as a mesh: small squares along roads and ditches, bigger ones where it's gentle, bigger still far off. */
export function groundMesh(x0: number, z0: number, size: number): THREE.BufferGeometry {
  const UNITS = 4096, U = size / UNITS, W = UNITS + 1, used = new Uint8Array(W * W), cells: [number, number, number][] = [];
  const land = [LAND.x0, LAND.z0, LAND.x0 + LAND.size, LAND.z0 + LAND.size] as const, reach = [REACH.x0, REACH.z0, REACH.x1, REACH.z1] as const;
  const away = (i: number, j: number, n: number, [a, b, c, d]: readonly [number, number, number, number]): boolean => x0 + (i + n) * U < a || x0 + i * U > c || z0 + (j + n) * U < b || z0 + j * U > d;
  const split = (i: number, j: number, n: number): void => {
    let want = n;
    const mid = { x: x0 + (i + n / 2) * U, z: z0 + (j + n / 2) * U }, r = n * U * 0.71;
    if (n > 256) want = 256;
    else if (n > 1 && !away(i, j, n, land)) {
      want = away(i, j, n, reach) ? 16 : 4;
      if (ROADS.some((q) => lineDistance(mid, q.line) < q.half + 6.5 + r)) want = 1;
      else if (n > 2 && !away(i, j, n, [YARD.x0, YARD.z0, YARD.x1, YARD.z1])) want = 2;
    }
    if (want < n) { const h = n / 2; split(i, j, h); split(i + h, j, h); split(i, j + h, h); split(i + h, j + h, h); return; }
    cells.push([i, j, n]);
    for (const [a, b] of [[0, 0], [n, 0], [0, n], [n, n]] as const) used[(j + b) * W + i + a] = 1;
  };
  split(0, 0, UNITS);
  const pos: number[] = [], idx: number[] = [], ids = new Map<number, number>();
  const id = (i: number, j: number): number => { const k = j * W + i; let n = ids.get(k); if (n === undefined) { ids.set(k, n = pos.length / 3); pos.push(x0 + i * U, 0, z0 + j * U); } return n; };
  for (const [i, j, n] of cells) {
    // Go round the edge, stopping wherever a smaller neighbor has a corner, so no cracks open.
    const rim: number[] = [];
    for (let k = 0; k < n; k++) if (used[(j + k) * W + i]) rim.push(id(i, j + k));
    for (let k = 0; k < n; k++) if (used[(j + n) * W + i + k]) rim.push(id(i + k, j + n));
    for (let k = n; k > 0; k--) if (used[(j + k) * W + i + n]) rim.push(id(i + n, j + k));
    for (let k = n; k > 0; k--) if (used[j * W + i + k]) rim.push(id(i + k, j));
    if (rim.length === 4) { idx.push(rim[0]!, rim[1]!, rim[2]!, rim[0]!, rim[2]!, rim[3]!); continue; }
    const c = id(i + n / 2, j + n / 2);
    rim.forEach((a, k) => idx.push(c, a, rim[(k + 1) % rim.length]!));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute("aLie", new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  g.setIndex(idx);
  return g;
}
