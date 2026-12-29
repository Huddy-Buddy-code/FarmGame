/**
 * Building models out of simple shapes.
 *
 * A Kit collects shapes, each with its own color and finish, and welds them
 * into one mesh, so a whole barn or tractor costs one draw call.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { Dirt } from "../game/machines/dirt";
import { soften } from "./plants/treeshade";
import { shade, SNOW } from "./sky/looks";
import { SHOT_GL, shots } from "./photos";

interface Place3 { at?: [number, number, number]; rot?: [number, number, number]; scale?: [number, number, number] | number }
export interface Finish {
  /** Takes the machine's paint color; the shape's own color only shades it. */
  paint?: boolean;
  metal?: number;
  rough?: number;
}

/** Repeatable randomness, so the farm looks the same every time. */
export function seeded(seed: number): () => number {
  let s = seed;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const color = new THREE.Color();
const matrix = new THREE.Matrix4(), quat = new THREE.Quaternion(), euler = new THREE.Euler(), pos = new THREE.Vector3(), scl = new THREE.Vector3();

export class Kit {
  private parts: THREE.BufferGeometry[] = [];
  private rnd: () => number;
  constructor(seed = 1) { this.rnd = seeded(seed); }

  /** `jitter` varies brightness per shape, so repeated boards don't look stamped. */
  add(geo: THREE.BufferGeometry, hex: string, place: Place3 = {}, finish: Finish = {}, jitter = 0): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
    const [x, y, z] = place.at ?? [0, 0, 0], [rx, ry, rz] = place.rot ?? [0, 0, 0];
    const s = place.scale ?? 1;
    if (typeof s === "number") scl.setScalar(s); else scl.set(...s);
    matrix.compose(pos.set(x, y, z), quat.setFromEuler(euler.set(rx, ry, rz)), scl);
    g.applyMatrix4(matrix);
    color.set(hex);
    if (jitter) color.multiplyScalar(1 + (this.rnd() - 0.5) * 2 * jitter);
    const n = g.attributes.position!.count;
    const c = new Float32Array(n * 3), f = new Float32Array(n * 3), hub = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { color.toArray(c, i * 3); f[i * 3] = finish.paint ? 1 : 0; f[i * 3 + 1] = finish.metal ?? 0; f[i * 3 + 2] = finish.rough ?? 0.8; hub[i * 2] = x; hub[i * 2 + 1] = y; }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    g.setAttribute("aFinish", new THREE.BufferAttribute(f, 3));
    g.setAttribute("aHub", new THREE.BufferAttribute(hub, 2)); // so rubber runs round its own axle, wherever that is
    this.parts.push(g);
    return this;
  }

  box(w: number, h: number, d: number, hex: string, place?: Place3, finish?: Finish, jitter?: number): this {
    return this.add(new THREE.BoxGeometry(w, h, d), hex, place, finish, jitter);
  }
  round(w: number, h: number, d: number, r: number, hex: string, place?: Place3, finish?: Finish): this {
    return this.add(new RoundedBoxGeometry(w, h, d, r < 0.025 ? 1 : r < 0.05 ? 2 : 3, r), hex, place, finish); // small corners need fewer facets
  }
  /** Cylinder along y unless rotated. */
  tube(r0: number, r1: number, len: number, hex: string, place?: Place3, finish?: Finish, sides = 16): this {
    return this.add(new THREE.CylinderGeometry(r0, r1, len, sides), hex, place, finish);
  }
  /** A round bar between two points. */
  bar(a: [number, number, number], b: [number, number, number], r: number, hex: string, finish?: Finish, sides = 8): this {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), dir = vb.clone().sub(va), len = dir.length();
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    const mid = va.add(vb).multiplyScalar(0.5);
    return this.tube(r, r, len, hex, { at: [mid.x, mid.y, mid.z], rot: [e.x, e.y, e.z] }, finish, sides);
  }

  /** Takes in everything from another kit, at a different size. */
  join(other: Kit, scale: number): this {
    for (const g of other.parts) {
      const hub = g.attributes.aHub!;
      for (let i = 0; i < hub.count; i++) hub.setXY(i, hub.getX(i) * scale, hub.getY(i) * scale);
      this.parts.push(g.scale(scale, scale, scale));
    }
    other.parts = [];
    return this;
  }

  /** Tips everything in it over about x, then about z, and moves it to `at`. */
  turn(x: number, at: [number, number, number], z = 0): this {
    matrix.compose(pos.set(...at), quat.setFromEuler(euler.set(x, 0, z)), scl.setScalar(1));
    for (const g of this.parts) g.applyMatrix4(matrix);
    return this;
  }

  build(material: THREE.Material): THREE.Mesh {
    const geo = mergeGeometries(this.parts);
    if (!geo) throw new Error("Shapes couldn't be merged");
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = mesh.receiveShadow = true;
    this.parts = [];
    return mesh;
  }
}

/** Reads each shape's metal and roughness. Used for buildings and props. `age` runs from 0, just built, to 1: paint fades and flakes, tin rusts. */
export function propMaterial(age = 0.25): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uWet: shade.uWet, uSnow: shade.uSnow, uAge: { value: age } }, shots);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 aFinish; varying vec3 vFinish; varying vec3 vP, vL;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFinish = aFinish; vL = position; vP = (modelMatrix * vec4(position, 1.0)).xyz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vFinish; varying vec3 vP, vL; uniform float uWet, uSnow, uAge; float rusted, snowed; vec3 leaning = vec3(0.0); ${NOISE} ${SHOT_GL}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        { // Kept up, but outdoors: faint runs of grime, and mud splashed up from below.
          float big = vnoise3(vP * vec3(0.55, 0.4, 0.55)), run = vnoise3(vP * vec3(5.0, 0.45, 5.0)), fine = vnoise3(vP * vec3(17.0, 4.0, 17.0));
          vec3 c = diffuseColor.rgb, kept = c * (0.72 + 0.1 * big + 0.06 * fine); float g = dot(c, vec3(0.3, 0.6, 0.1));
          run = mix(run, 0.5 + 0.35 * (big - 0.5), smoothstep(0.7, 0.95, abs(normalize(cross(dFdx(vP), dFdy(vP))).y))); // floors don't streak
          c = mix(c, vec3(g), 0.34) * (0.42 + 0.62 * run * (0.5 + big));
          c = mix(c, mix(vec3(0.17, 0.125, 0.08), vec3(0.075, 0.052, 0.034), uWet), smoothstep(1.3, 0.0, vP.y + run * 0.7) * 0.8);
          c = mix(c, kept, (1.0 - 0.6 * smoothstep(0.7, 0.0, vP.y + run * 0.4)) * (1.0 - 0.3 * uAge));
          vec3 facing = abs(normalize(cross(dFdx(vP), dFdy(vP)))); float roof_ = smoothstep(0.35, 0.6, facing.y), wood_ = step(0.86, vFinish.z) * step(vFinish.y, 0.1), tin_ = step(0.5, vFinish.y) * step(0.2, vFinish.z);
          // Boards and sheets are mapped along their own faces: u across, v down. Each board gets its own piece of the photo.
          vec3 out_ = normalize((vec4(vNormal, 0.0) * viewMatrix).xyz), across = abs(out_.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(-out_.z, 0.0, out_.x)), along = cross(out_, across);
          vec2 at = vec2(dot(vP, across), dot(vP, along)), dx_ = dFdx(at), dy_ = dFdy(at); float px = length(abs(dx_) + abs(dy_)), sheet_ = 1.0 - step(0.004, abs(vFinish.z - 0.42)); tin_ = max(tin_, sheet_);
          // Paint: sun-bleached in broad patches, flaking off in long strips down to grey wood, worst near the ground and the eaves.
          float bleach = smoothstep(0.35, 0.75, vnoise3(vP * vec3(0.35, 0.22, 0.35) + 9.0)), flake = vnoise3(vP * vec3(3.0, 0.7, 3.0) + 4.0) * 0.5 + vnoise3(vP * 0.8 + 30.0) * 0.5 + 0.14 * smoothstep(2.2, 0.2, vP.y);
          c = mix(c, mix(c, vec3(dot(c, vec3(0.33))), 0.3) * 1.16 + 0.012, bleach * wood_ * uAge * 0.75);
          if (wood_ > 0.5) {
            float gone = uAge * smoothstep(0.35, 0.8, uAge) * (1.0 - roof_) * (0.05 + 0.44 * smoothstep(0.42, 0.68, flake)), own = dot(vColor.rgb, vec3(31.0, 17.0, 11.0));
            Shot old_ = shot(2, at / 1.5 + vec2(own, own * 1.7), dx_ / 1.5, dy_ / 1.5); float seen = 1.0 - smoothstep(0.04, 0.14, px), light_ = dot(old_.c, vec3(0.33));
            // The photo knows which paint lets go first. From afar only the share that's gone is left.
            float peeled = mix(gone, smoothstep(-0.05, 0.05, gone - old_.x), seen) * smoothstep(0.0, 0.05, gone), edge = seen * smoothstep(0.09, 0.0, abs(gone - old_.x)) * smoothstep(0.0, 0.05, gone);
            c *= mix(1.0, clamp(light_ / 0.72, 0.6, 1.4), 0.3 * seen * (0.4 + 0.6 * uAge) * (1.0 - peeled));
            c = mix(c, vec3(0.185, 0.165, 0.140) * mix(0.6 + 0.7 * fine, clamp(light_ / 2.1, 0.45, 1.5), seen), peeled * 0.92) * (1.0 - 0.22 * edge * uAge);
            leaning = (across * old_.tilt.x + along * old_.tilt.y) * (0.35 + 0.5 * uAge);
          }
          // Tin: rust starts in spots and seams, and runs down from there.
          vec3 down = roof_ > 0.5 ? vP * vec3(2.6, 0.5, 0.5) : vP * vec3(3.6, 0.35, 3.6);
          float rust_ = vnoise3(down + 13.0) * 0.5 + vnoise3(vP * 0.55 + 70.0) * 0.42 + vnoise3(vP * 7.0) * 0.16;
          if (sheet_ > 0.5) { // corrugated: ribs run down the sheet, and rust starts where the photo's did
            Shot iron = shot(3, at / 1.8, dx_ / 1.8, dy_ / 1.8); float light_ = dot(iron.c, vec3(0.33));
            c *= mix(1.0, clamp(light_, 0.4, 1.5), 0.35 + 0.4 * uAge); rust_ += (iron.x - 0.06) * 0.2 + (1.0 - light_) * 0.14;
            leaning = (across * iron.tilt.x + along * iron.tilt.y) * 0.6;
          }
          float galv_ = 1.0 - step(0.004, abs(vFinish.z - 0.36)), hay_ = 1.0 - step(0.004, abs(vFinish.z - 0.84)), floor_ = 1.0 - step(0.004, abs(vFinish.z - 0.83)), poured = max(floor_, 1.0 - step(0.004, abs(vFinish.z - 0.82)));
          if (galv_ + hay_ + poured > 0.5) { // round things, mapped from whichever side they face most
            vec3 ax = abs(out_), Px = dFdx(vP), Py = dFdy(vP), U, V; vec2 on, ox, oy;
            if (ax.y > max(ax.x, ax.z)) { U = vec3(1.0, 0.0, 0.0); V = vec3(0.0, 0.0, 1.0); on = vP.xz; ox = Px.xz; oy = Py.xz; }
            else { bool side = ax.x > ax.z; U = side ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0); V = vec3(0.0, -1.0, 0.0); on = vec2(side ? vP.z : vP.x, -vP.y); ox = vec2(side ? Px.z : Px.x, -Px.y); oy = vec2(side ? Py.z : Py.x, -Py.y); }
            Shot it; float deep = 0.0;
            if (galv_ > 0.5) { // ribs run round a bin; its roof is flat sheet. Rust weeps down from the seams.
              it = shot(4, on / 1.1, ox / 1.1, oy / 1.1); deep = (1.0 - smoothstep(0.35, 0.5, ax.y)) * (1.0 - smoothstep(0.012, 0.03, px)); // gone before they'd shimmer
              c *= mix(1.0, dot(it.c, vec3(0.33)), 0.8) * (0.86 + 0.28 * vnoise3(vP * vec3(0.9, 0.3, 0.9) + 40.0)) * mix(1.0, 0.82 + 0.3 * it.x, deep); deep *= 0.75;
              rust_ = vnoise3(vP * vec3(7.0, 0.55, 7.0) + 13.0) * 0.46 + vnoise3(vP * vec3(0.7, 0.45, 0.7) + 70.0) * 0.46 + fine * 0.1;
            } else if (hay_ > 0.5) {
              float own = dot(vColor.rgb, vec3(31.0, 17.0, 11.0)), k = 1.15; it = spreadShot(5, on / k + own, ox / k, oy / k, vnoise3(vP * 2.3 + own)); deep = 0.8;
              c *= clamp(dot(it.c, vec3(0.33)), 0.25, 2.2) * mix(vec3(1.0), mix(vec3(0.84, 0.86, 0.72), vec3(1.12, 1.03, 0.92), big), 0.7);
            } else {
              float k = 3.4; it = spreadShot(6, on / k, ox / k, oy / k, vnoise3(vP * 0.4 + 5.0)); deep = 0.8;
              c *= mix(vec3(1.0), it.c, 0.85) * (0.88 + 0.24 * vnoise3(vP * 0.5 + 60.0)) * (1.0 - 0.55 * it.x);
              if (floor_ > 0.5 && ax.y > 0.9) { vec2 j_ = abs(fract(vL.xz / 3.2 + 0.5) - 0.5) * 3.2; float w_ = max(0.018, px * 0.6); c *= 1.0 - 0.42 * min(1.0, 0.03 / w_) * (1.0 - smoothstep(w_ * 0.5, w_, min(j_.x, j_.y))); } // saw cuts
            }
            leaning = (U * it.tilt.x + V * it.tilt.y) * deep;
          }
          rusted = mix(smoothstep(0.62, 0.78, rust_), smoothstep(0.6, 0.74, rust_) * 0.9, galv_) * tin_ * uAge; c = mix(c, mix(vec3(0.090, 0.046, 0.026), vec3(0.190, 0.098, 0.052), fine), rusted * mix(0.58, 0.72, galv_));
          snowed = smoothstep(0.55, 0.85, abs(out_.y)) * smoothstep(0.0, 0.25, uSnow * 1.25 - 0.55 * vnoise3(vP * vec3(0.5, 0.5, 0.5) + 3.0) - 0.15 * fine);
          diffuseColor.rgb = mix(c * (1.0 - 0.18 * uWet), ${SNOW} * (0.84 + 0.2 * big + 0.05 * fine), snowed);
        }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(mix(vFinish.z, 0.9, rusted * 0.8) * (1.0 - 0.35 * uWet), 0.95, snowed);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vFinish.y * (1.0 - rusted * 0.8) * (1.0 - snowed);")
      .replace("#include <normal_fragment_maps>", "normal = normalize(normal + (viewMatrix * vec4(leaning * (1.0 - snowed), 0.0)).xyz);");
  };
  return m;
}

export const NOISE = /* glsl */ `
float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1,0)), f.x), mix(hash21(i + vec2(0,1)), hash21(i + vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
float hash31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x), mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x), mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;

/** How much a machine's age shows in its paint. */
const KEPT = 0.32;

/** Works out what a spot is made of from its finish, and lays the right photo there. Tires are mapped round their own axle. */
const REAL_GL = /* glsl */ `{
  vec3 Lx = dFdx(vSelf), Ly = dFdy(vSelf), face = abs(normalize(cross(Lx, Ly)));
  vec2 spoke = vSelf.xy - vHub; bool rubber = vFinish.y < 0.01 && abs(vFinish.z - 0.94) < 0.005, steel = vFinish.x < 0.5 && vFinish.y > 0.85, iron = !steel && vFinish.x < 0.5 && vFinish.y > 0.45 && vFinish.z > 0.205, /* chrome and bare aluminum stay bright */ coat = vFinish.x > 0.5 || (vFinish.y > 0.3 && !iron && !steel);
  vec2 at, ox, oy;
  if (rubber && face.z < 0.6) { float r = max(0.05, length(spoke)); vec2 t = vec2(-spoke.y, spoke.x) / r; at = vec2(atan(spoke.y, spoke.x) * r, vSelf.z); ox = vec2(dot(Lx.xy, t), Lx.z); oy = vec2(dot(Ly.xy, t), Ly.z); }
  else if (face.z >= max(face.x, face.y)) { at = vSelf.xy; ox = Lx.xy; oy = Ly.xy; }
  else if (face.y > face.x) { at = vSelf.xz; ox = Lx.xz; oy = Ly.xz; }
  else { at = vSelf.zy; ox = Lx.zy; oy = Ly.zy; }
  if (rubber) { // Grit in the molding, brown dust in the hollows, and pale scuffs where it stands proud.
    Shot g = shot(9, at / 0.9, ox / 0.9, oy / 0.9); float worn = vnoise3(vSelf * 5.0), lum = clamp(g.c.r, 0.3, 2.2);
    vec3 c = diffuseColor.rgb * mix(1.0, lum, 0.9) * 1.25;
    c = mix(c, vec3(0.115, 0.09, 0.066), clamp(0.10 + 0.45 * (1.0 - g.x) * worn + 0.22 * smoothstep(0.45, 0.8, nBig), 0.0, 0.6));
    diffuseColor.rgb = c + 0.02 * smoothstep(0.6, 0.95, g.x); gloss = 0.12 * (0.5 - g.x) - 0.06;
    dent = -vec2(dot(g.tilt, ox), dot(g.tilt, oy)) * 0.9;
    if (face.z > 0.6) { // ribs molded round the sidewall, too fine to see from afar
      float r = length(spoke), k = 95.0, seen = 1.0 - smoothstep(0.8, 1.9, fwidth(r) * k), band = smoothstep(0.0, 0.5, sin(r * 21.0)), rib = smoothstep(-0.2, 0.7, sin(r * k)) * band;
      vec2 out_ = spoke / max(r, 0.01); float lean_ = cos(r * k) * step(-0.2, sin(r * k)) * band * 0.8 * seen;
      diffuseColor.rgb *= 1.0 + (0.75 * rib - 0.3 * band) * seen; dent += lean_ * vec2(dot(out_, Lx.xy), dot(out_, Ly.xy));
    }
  } else if (steel) { // Worn bright, with fine scratches. It only spots with rust as it ages.
    Shot g = shot(8, at / 1.6, ox / 1.6, oy / 1.6); float spot = smoothstep(0.45, 0.8, g.x * 0.55 + nBig * 0.5) * aged;
    diffuseColor.rgb = mix(min(diffuseColor.rgb * 1.3, vec3(0.8)) * (0.94 + 0.12 * nBig), vec3(0.12, 0.07, 0.042), spot * 0.7);
    gloss = 0.45 * spot + 0.1 * aged; dent = -vec2(dot(g.tilt, ox), dot(g.tilt, oy)) * (0.06 + 0.35 * aged);
  } else if (iron) {
    Shot g = shot(8, at / 1.6, ox / 1.6, oy / 1.6); float old_ = smoothstep(0.35, 0.75, g.x * 0.55 + nBig * 0.5) * (0.35 + 0.65 * step(0.1, vFinish.z - 0.28)) * (0.3 + 0.7 * aged);
    vec3 c = diffuseColor.rgb * mix(1.0, clamp(dot(g.c, vec3(0.33)), 0.45, 1.8), 0.35 + 0.4 * aged);
    diffuseColor.rgb = mix(c, mix(vec3(0.085, 0.05, 0.032), vec3(0.15, 0.085, 0.05), nMid) * clamp(g.c.g, 0.5, 1.5), old_ * 0.6);
    gloss = 0.3 * old_ - 0.08 * (1.0 - g.x); dent = -vec2(dot(g.tilt, ox), dot(g.tilt, oy)) * 0.5;
  } else if (coat) { // Paint: smudged, faintly wavy, and chipped through to primer and steel.
    Shot g = shot(7, at / 0.9, ox / 0.9, oy / 0.9), h = shot(8, at / 0.7 + 0.3, ox / 0.7, oy / 0.7);
    bared = max(smoothstep(0.52, 0.8, g.x), smoothstep(0.8, 0.9, (1.0 - h.x) * 0.45 + nMid * 0.35 + nFine * 0.25)) * mix(0.04, 1.0, aged);
    diffuseColor.rgb *= mix(1.0, clamp(g.c.r, 0.6, 1.5) * (0.92 + 0.16 * h.x), 0.15 + 0.85 * aged); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.155, 0.15), bared);
    gloss = (0.1 * (nBig - 0.4) + 0.08 * h.x) * aged + 0.15 * bared; dent = -vec2(dot(g.tilt, ox), dot(g.tilt, oy)) * (0.04 + 0.5 * aged);
  }
}`;

/**
 * A machine's surface: paint that fades and rusts with age, under dirt that
 * comes from the machine's own 3D dirt grid (so washing a spot cleans a spot).
 */
export class MachineSkin {
  readonly material: THREE.MeshStandardMaterial;
  private readonly root: THREE.Object3D;
  private readonly dirt: Dirt;
  private readonly tex: THREE.Data3DTexture;
  private seen = -1;
  private readonly u;

  constructor(root: THREE.Object3D, dirt: Dirt) {
    this.root = root;
    this.dirt = dirt;
    this.tex = new THREE.Data3DTexture(new Uint8Array(dirt.cells.length), Dirt.NX, Dirt.NY, Dirt.NZ);
    this.tex.format = THREE.RedFormat;
    this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;
    this.tex.unpackAlignment = 1;
    const b = dirt.box;
    this.u = {
      uPaint: { value: new THREE.Color("#888") }, uFade: { value: 0 }, uFrost: { value: 0 }, uDirt: { value: this.tex },
      uInv: { value: new THREE.Matrix4() },
      uWet: shade.uWet, uLo: { value: new THREE.Vector3(b.x0, b.y0, b.z0) }, uSpan: { value: new THREE.Vector3(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0) },
    };
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u, shots);
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>
        attribute vec3 aFinish; attribute vec2 aHub; varying vec3 vFinish; varying vec3 vBody; varying vec3 vSelf; varying vec2 vHub; uniform mat4 uInv;`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>
        vFinish = aFinish; vSelf = position; vHub = aHub; vBody = (uInv * modelMatrix * vec4(position, 1.0)).xyz;`);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
        varying vec3 vFinish; varying vec3 vBody; varying vec3 vSelf; varying vec2 vHub;
        uniform vec3 uPaint; uniform float uFade, uWet, uFrost; float snowed; uniform highp sampler3D uDirt; uniform vec3 uLo; uniform vec3 uSpan;
        ${NOISE}
        float mudAmt, rustAmt, aged, dusty;
        ${SHOT_GL}
        vec2 dent = vec2(0.0); float gloss = 0.0, bared = 0.0; // slope across the screen, change in roughness, and bare metal showing`)
        .replace("#include <color_fragment>", `#include <color_fragment>
        aged = clamp(uFade / ${KEPT}, 0.0, 1.0);
        float nBig = vnoise3(vSelf * 3.1), nMid = vnoise3(vSelf * 11.0), nFine = vnoise3(vSelf * 37.0);
        if (vFinish.x > 0.5) {
          float grey = dot(uPaint, vec3(0.33));
          vec3 chalk = mix(uPaint, vec3(grey), 0.45) * 0.8 + 0.09;
          diffuseColor.rgb *= mix(uPaint, chalk, aged * aged * 0.6 * (0.65 + 0.35 * nBig));
        }
        { // Oil stain, bleached patches and stone chips.
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))), 0.26) * (0.56 + 0.5 * nBig * (0.6 + 0.6 * nMid)), ${KEPT} * mix(0.15, 1.3, aged));
          float chip = smoothstep(0.74, 0.78, nFine * 0.6 + nMid * 0.45) * vFinish.x * mix(0.03, 0.35 + 0.65 * uFade, aged); // new paint is whole
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.038, 0.032), chip * 0.85);
        }
        ${REAL_GL}
        rustAmt = step(0.12, vFinish.z) * step(0.05, vFinish.x + vFinish.y) * uFade * (0.4 + 0.6 * vFinish.x) * smoothstep(0.62, 0.72, nBig * 0.45 + nMid * 0.4 + nFine * 0.25 + 0.06 * uFade); // plastic doesn't rust
        if (vFinish.z > 0.93 && vFinish.y < 0.01) rustAmt = 0.0; // tires don't rust
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.16, 0.055, 0.02), vec3(0.32, 0.12, 0.04), nFine), rustAmt * 0.9);
        float d = texture(uDirt, clamp((vBody - uLo) / uSpan, 0.03, 0.97)).r;
        mudAmt = smoothstep(0.0, 0.42, d - (0.62 - 0.62 * d) * (nMid * 0.6 + nFine * 0.4));
        vec3 mud = mix(vec3(0.105, 0.066, 0.04), vec3(0.24, 0.165, 0.105), nMid) * (1.0 - mix(0.25, 0.6, uWet));
        diffuseColor.rgb = mix(diffuseColor.rgb, mud, mudAmt * 0.93);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.23, 0.16) * (1.0 - mix(0.2, 0.65, uWet)), clamp(d * 0.35, 0.0, 0.3) * (1.0 - mudAmt));
        dusty = clamp(d * 2.2, 0.0, 1.0);
        snowed = uFrost > 0.0 ? smoothstep(0.6, 0.85, abs(normalize(cross(dFdx(vBody), dFdy(vBody))).y)) * smoothstep(0.0, 0.3, uFrost * 1.2 - 0.5 * nBig - 0.25 * nMid) : 0.0; diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW}, snowed);`)
        .replace("#include <roughnessmap_fragment>", `float roughnessFactor = vFinish.x > 0.5 ? mix(0.2, 0.62, aged) : vFinish.z;
        roughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.6), dusty * 0.8);
        roughnessFactor = clamp(roughnessFactor + gloss, 0.12, 1.0);
        roughnessFactor = mix(roughnessFactor, 0.95 - 0.4 * uWet * mudAmt, max(mudAmt, rustAmt)); roughnessFactor = mix(roughnessFactor, 0.95, snowed);`)
        .replace("#include <metalnessmap_fragment>", `float metalnessFactor = vFinish.y * (1.0 - max(max(mudAmt, rustAmt), snowed));
        metalnessFactor = mix(metalnessFactor, 0.7, bared * (1.0 - max(mudAmt, snowed)));`)
        .replace("#include <normal_fragment_maps>", `
        { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection;
          normal = normalize(abs(det) * normal - sign(det) * (dent.x * r1 + dent.y * r2) * (1.0 - 0.8 * max(mudAmt, snowed))); }`);
      // The sky mirrored in clean paint and bare steel. Worked out from the light that's there, so it costs no extra picture.
      s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", `
        #if NUM_HEMI_LIGHTS > 0
        { float shine = (1.0 - dusty) * (1.0 - max(max(mudAmt, rustAmt), snowed)), steely = step(0.85, vFinish.y);
          if (shine > 0.01 && (vFinish.x > 0.5 || steely > 0.5)) {
            vec3 from = normalize(vViewPosition); float up = inverseTransformDirection(reflect(-from, normal), viewMatrix).y, edge = pow(1.0 - clamp(dot(normal, from), 0.0, 1.0), 5.0);
            vec3 seen = mix(hemisphereLights[0].groundColor * 0.35, hemisphereLights[0].skyColor * mix(1.5, 0.75, smoothstep(0.0, 0.8, up)), smoothstep(-0.12, 0.1, up));
            outgoingLight += seen * shine * mix(vec3((0.05 + 0.7 * edge) * (1.0 - aged) * (1.0 - bared)), diffuseColor.rgb * 0.5 * (1.0 - 0.6 * aged), steely);
          } }
        #endif
        #include <opaque_fragment>`);
      soften(s);
    };
  }

  /** How much snow has settled on it. */
  set frost(v: number) { this.u.uFrost.value = v; }

  update(paint: THREE.ColorRepresentation, fade: number): void {
    this.u.uPaint.value.set(paint);
    this.u.uFade.value = fade * KEPT;
    this.root.updateWorldMatrix(true, false);
    this.u.uInv.value.copy(this.root.matrixWorld).invert();
    if (this.seen === this.dirt.version) return;
    this.seen = this.dirt.version;
    const data = this.tex.image.data as unknown as Uint8Array;
    this.dirt.cells.forEach((c, i) => { data[i] = Math.round(c * 255); });
    this.tex.needsUpdate = true;
  }
}
