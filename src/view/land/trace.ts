/**
 * What machines have done to the ground, as pictures the ground shaders can read.
 *
 * The farm keeps every furrow and tire track as a shape (game/marks.ts). Here
 * they're drawn into four square maps, each a few times coarser than the last:
 * a fine one around the camera, two wider ones, and one of the whole land. The
 * near ones follow the camera by wrapping around: moving only draws the
 * strip that just came into range. So the cost stays the same however big the
 * land gets, and however many machines are on it.
 *
 * Channels: r = height in meters, g = plowed (above 1: how much trash shows; 3: planted),
 * b = packed by tires (above 1: rolled over standing corn), a = when it was turned.
 */
import * as THREE from "three";
import { CUT_WIDTH, HEADLAND_STRIPS, PLOW_WIDTH, ROW } from "../../game/config";
import { LAND } from "../../game/land/land";
import { CUT, REAPED, SOWN, STRIDE } from "../../game/land/marks";
import type { Marks } from "../../game/land/marks";
import { WINTER } from "../../game/crops/weather";
import { NOISE } from "../kit";
import { SNOW_DOTS, SNOW_MAPS, lying } from "./snow";

const TILES = 16, BATCH = 4096;
/** Width in meters and in dots of each map, finest first. */
const MAPS = [[76.8, 3072], [204.8, 2048], [640, 2048], [LAND.size, 2048]] as const;

const none = (): THREE.Texture => new THREE.Texture();
/** The maps, for any material that needs to know what's underfoot. */
export const traced = {
  tG0: { value: none() }, tG1: { value: none() }, tG2: { value: none() }, tG3: { value: none() }, tLand: { value: new THREE.DataArrayTexture() as THREE.Texture },
  /** Center x, center z, and size of the maps that move. */
  uG0: { value: new THREE.Vector3(0, 0, 1) }, uG1: { value: new THREE.Vector3(0, 0, 1) }, uG2: { value: new THREE.Vector3(0, 0, 1) },
};

const f1 = (v: number): string => v.toFixed(2);
/** How many times smaller a coarser map's copies need to be than the finest map's. */
const coarser = (i: number): string => f1(Math.log2((MAPS[i]![0] / MAPS[i]![1]) / (MAPS[0][0] / MAPS[0][1])));
/** `aim(w)` picks the finest maps covering a spot; the rest read from them. */
export const TRACE = /* glsl */ `uniform sampler2D tG0, tG1, tG2, tG3; uniform sampler2DArray tLand; uniform vec3 uG0, uG1, uG2; float k0 = 0.0, k1 = 0.0, k2 = 0.0;
  float within(vec2 w, vec3 g){ vec2 a = abs(w - g.xy) / g.z; return 1.0 - smoothstep(0.37, 0.44, max(a.x, a.y)); }
  void aim(vec2 w){ k0 = within(w, uG0); k1 = k0 < 1.0 ? within(w, uG1) : 1.0; k2 = k1 < 1.0 ? within(w, uG2) : 1.0; }
  vec4 trace(vec2 w, float lod){ vec4 c = vec4(0.0);
    if (k2 < 1.0) c = textureLod(tG3, w / ${f1(LAND.size)}, max(0.0, lod - ${coarser(3)}));
    if (k1 < 1.0 && k2 > 0.0) c = mix(c, textureLod(tG2, w / uG2.z, max(0.0, lod - ${coarser(2)})), k2);
    if (k0 < 1.0 && k1 > 0.0) c = mix(c, textureLod(tG1, w / uG1.z, max(0.0, lod - ${coarser(1)})), k1);
    if (k0 > 0.0) c = mix(c, textureLod(tG0, w / uG0.z, lod), k0); return c; }
  vec4 traceGrad(vec2 w, vec2 dx, vec2 dy){ vec4 c = vec4(0.0);
    if (k2 < 1.0) c = textureGrad(tG3, w / ${f1(LAND.size)}, dx / ${f1(LAND.size)}, dy / ${f1(LAND.size)});
    if (k1 < 1.0 && k2 > 0.0) c = mix(c, textureGrad(tG2, w / uG2.z, dx / uG2.z, dy / uG2.z), k2);
    if (k0 < 1.0 && k1 > 0.0) c = mix(c, textureGrad(tG1, w / uG1.z, dx / uG1.z, dy / uG1.z), k1);
    if (k0 > 0.0) c = mix(c, textureGrad(tG0, w / uG0.z, dx / uG0.z, dy / uG0.z), k0); return c; }
  // r = meters inside a field, g = meters inside a road, b = woods, a = meters inside a building's ground; negative is outside.
  vec4 landAt(vec2 w){ return textureLod(tLand, vec3((w - vec2(${f1(LAND.x0)}, ${f1(LAND.z0)})) / ${f1(LAND.size)}, 0.0), 0.0); }
  // r = meters from the middle of the nearest road, g = its half width, b = how near a crossing.
  vec4 roadAt(vec2 w){ return textureLod(tLand, vec3((w - vec2(${f1(LAND.x0)}, ${f1(LAND.z0)})) / ${f1(LAND.size)}, 1.0), 0.0); }`;

/** How deep the laps round the edge of a field go. Rows there bend with the edge; further in, they run straight. */
export const BEND = HEADLAND_STRIPS * PLOW_WIDTH;
/** `inRow(w)` slides something standing near the edge of a field onto the nearest row there. What was spread across the row ends up spread along it. */
export const IN_ROW = /* glsl */ `vec2 inRow(vec2 w){ float d = landAt(w).r; if (d < 0.0 || d > ${f1(BEND)}) return w;
    vec2 g = vec2(landAt(w + vec2(1.5, 0.0)).r - landAt(w - vec2(1.5, 0.0)).r, landAt(w + vec2(0.0, 1.5)).r - landAt(w - vec2(0.0, 1.5)).r); g /= max(length(g), 0.001);
    float off = (floor(d / ${f1(ROW)}) + 0.5) * ${f1(ROW)} - d; return w + (g + vec2(-g.y, g.x)) * off; }`;

const VERT = /* glsl */ `attribute vec4 a, b, c; attribute vec2 k; uniform vec4 uRect; uniform float uNow, uFirst; varying vec2 vUv, vP; varying float vT, vSeed, vKind;
  void main(){
    // The planter and the combine work a touch wider than their rows, so no sliver of what was there shows between two passes.
    float side = k.x > ${CUT}.5 ? mix(-0.06, 1.06, position.x) : position.x;
    vP = mix(mix(a.xy, a.zw, side), mix(b.xy, b.zw, side), position.y); vUv = vec2(side, mix(c.x, c.y, position.y)); vT = mix(c.z, c.w, position.y); vSeed = k.y; vKind = k.x;
    // Depth is time: whatever happened last ends up on top, whatever order it's drawn in.
    gl_Position = vec4((vP - uRect.xy) / uRect.zw * 2.0 - 1.0, 0.98 - 1.96 * (vT - uFirst) / (uNow - uFirst + 1.0), 1.0); }`;

/**
 * What one plow bottom leaves behind. Across the strip, from the uncut side:
 * a clean wall, the open furrow, then the slice it just turned over, broken
 * into chunks that sit at their own heights and angles.
 */
const CUT_FRAG = /* glsl */ `varying vec2 vUv, vP; varying float vT, vSeed, vKind; uniform float uDot; ${NOISE}
  void main(){
    // On the map of the whole land a dot is as wide as a furrow. Picking single spots would turn rows into wide bands, so draw what they come to on average.
    if (uDot > 0.5 && vKind < ${SOWN}.5) { gl_FragColor = vKind > ${CUT}.5 ? vec4(0.0, 3.0, 0.0, vT) : vec4(0.047, 1.1, 0.0, vT); return; }
      if (vKind > ${REAPED}.5) { // Disced: stirred shallow into a row for every pair of blades, heaped where two gangs meet, and strewn with clods.
      if (uDot > 0.5) { gl_FragColor = vec4(0.0, 1.55, 0.0, vT); return; }
      float n1 = vnoise(vP * 2.1 + 5.0), n2 = vnoise(vP * 8.0), n3 = vnoise(vP * 19.0 + 2.0);
      float x = vUv.x * ${PLOW_WIDTH.toFixed(2)}, wob = x + (vnoise(vP * 0.9) - 0.5) * 0.2 + (n1 - 0.5) * 0.07;
      float rows = 0.05 * cos(wob * 6.283 / 0.53) * (0.5 + n1) + 0.018 * cos(wob * 6.283 / 0.27);
      // Each side of a strip is a gang's end: a ridge thrown there, and a furrow beside it. Measured from the edge itself, so both strips draw it alike.
      float e = abs(x - ${PLOW_WIDTH.toFixed(2)} * floor(x / ${PLOW_WIDTH.toFixed(2)} + 0.5)) + (n1 - 0.5) * 0.14;
      float seam = 0.1 * exp(-pow(e / 0.24, 2.0)) * (0.6 + 0.8 * vnoise(vP * 1.3 + 11.0)) - 0.075 * exp(-pow((e - 0.55) / 0.2, 2.0));
      // Clods: a lump here and there in a grid of small cells, few of them big.
      vec2 at = vP / 0.19, cell = floor(at), part = at - cell; float clod = 0.0;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 o = vec2(float(i), float(j)), id = mod(cell + o, 241.0); float big = hash21(id + 7.0); big *= big;
        float d = length(o + vec2(hash21(id + 17.3), hash21(id + 41.7)) - part + (n2 - 0.5) * 0.5);
        clod = max(clod, big * (1.0 - smoothstep(0.1 + 0.3 * big, 0.3 + 0.6 * big, d)));
      }
      float h = -0.04 + rows + seam + clod * 0.085 + (n1 - 0.5) * 0.04 + (n2 - 0.5) * 0.045 + (n3 - 0.5) * 0.04;
      // Chopped stalks settle in the low spots and leave the clods and crests bare.
      float trash = smoothstep(0.27, 0.64, n1 * 0.55 + n2 * 0.45 - (rows + seam) * 1.8) * (1.0 - smoothstep(0.15, 0.4, clod));
      gl_FragColor = vec4(h, 1.15 + 0.8 * trash, 0.0, vT); return;
    }
    if (vKind > ${SOWN}.5) { // Cut over by the combine: back to bare ground and stubble.
      gl_FragColor = vec4((vnoise(vP * 3.0) - 0.5) * 0.02, 0.0, 0.0, vT); return;
    }
    if (vKind > ${CUT}.5) { // Planted: worked down fine, with a pressed groove along each of the four rows. Wheat has four times as many, and shallower.
      float fine = step(0.1, fract(vKind)), r = abs(fract(vUv.x * 4.0 * (1.0 + 3.0 * fine)) - 0.5) * 0.8 * (1.0 - 0.5 * fine), crumbs = vnoise(vP * 9.0) * 0.6 + vnoise(vP * 23.0) * 0.4;
      float ridge = 0.045 * smoothstep(0.03, 0.08, r) * (1.0 - smoothstep(0.1, 0.27, r)), slot = -0.035 * (1.0 - smoothstep(0.015, 0.05, r)) * (0.7 + 0.3 * step(0.3, fract(vUv.y * 5.0)));
      gl_FragColor = vec4(-0.015 + (ridge + slot) * (1.0 - 0.55 * fine) + (crumbs - 0.5) * 0.045 + (vnoise(vP * 1.7) - 0.5) * 0.03, 3.0, 0.0, vT); return;
    }
    float q = vUv.x * ${CUT_WIDTH.toFixed(3)}, d = vUv.y, n1 = vnoise(vP * 2.3), n2 = vnoise(vP * 7.0 + 3.0), n3 = vnoise(vP * 17.0 + 9.0);
    if (q < 0.05 * n2 || q > ${CUT_WIDTH.toFixed(3)} - 0.2 * n2 - 0.1 * n1) discard;
    // Chunks: the slice cracks every half meter or so, at a slant.
    float wild = vnoise(vec2(d * 0.33, vSeed * 3.7)), along = d / 0.85 + vSeed * 7.7 + (vnoise(vec2(d * 0.7, vSeed)) - 0.5) * 2.2 + (n1 - 0.5) * 0.9 + q * 0.55, id = floor(along), fr = fract(along);
    float r1 = hash21(vec2(id, vSeed)), r2 = hash21(vec2(id + 3.3, vSeed)), r3 = hash21(vec2(id + 9.1, vSeed));
    float crack = smoothstep(0.0, 0.16, min(fr, 1.0 - fr) + (n2 - 0.5) * 0.16);
    float x = (q - 0.72 - (r1 - 0.5) * 0.2) / 0.84, peak = 0.085 + 0.15 * r2;
    float shape = x < 0.3 ? smoothstep(-0.06, 0.3, x) : 1.0 - 0.82 * smoothstep(0.3, 1.05, x);
    float slice = (shape * peak + (fr - 0.5) * (r3 - 0.5) * 0.12) * mix(mix(0.9, 0.25, smoothstep(0.3, 0.7, wild)), 1.0, crack) - 0.02 + (n1 - 0.5) * 0.07 + (n2 - 0.5) * mix(0.05, 0.13, wild) + (n3 - 0.5) * 0.06;
    float floor_ = -0.175 + 0.05 * smoothstep(0.55, 0.9, n2) + 0.05 * smoothstep(0.35, 0.7, q) * n1 + (n3 - 0.5) * 0.025;
    float h = mix(floor_, slice, smoothstep(0.62, 0.8, q + (n2 - 0.5) * 0.16));
    h = mix(0.0, h, smoothstep(0.0, 0.07, q));
    // Stalks gather where one slice meets the next.
    float trash = smoothstep(0.42, 0.75, vnoise(vec2(d * 1.3, vSeed * 5.0))) * exp(-pow((q - 0.8) / 0.13, 2.0)) + 0.5 * smoothstep(0.62, 0.8, n1) * smoothstep(1.1, 1.5, q);
    gl_FragColor = vec4(h, 1.0 + clamp(trash, 0.0, 1.0), 0.0, vT);
  }`;

const TIRE_FRAG = /* glsl */ `varying vec2 vUv, vP; varying float vKind; ${NOISE}
  void main(){
    float side = abs(vUv.x - 0.5) * 2.0;
    float lug = vKind < 0.5 ? step(0.45, fract(vUv.y * 2.6 + side * 0.55 + step(0.5, vUv.x) * 0.5)) : step(0.4, fract(vUv.x * 3.0));
    float v = (1.0 - smoothstep(0.8, 1.0, side)) * (0.5 + 0.5 * lug) * (0.75 + 0.25 * vnoise(vP * 2.0));
    v += step(0.1, fract(vKind)) * smoothstep(0.0, 0.3, v);
    gl_FragColor = vec4(-9.0, -9.0, v, -9.0); // keeps the larger value, so only "packed" changes
  }`;

/** The same tires in snow: a trough pressed flat, barred by the lugs. */
const SNOW_FRAG = /* glsl */ `varying vec2 vUv, vP; varying float vSeed, vKind; ${NOISE}
  void main(){
    float side = abs(vUv.x - 0.5) * 2.0, lug = vKind < 0.5 ? step(0.45, fract(vUv.y * 2.6 + side * 0.55 + step(0.5, vUv.x) * 0.5)) : step(0.4, fract(vUv.x * 3.0));
    float v = (1.0 - smoothstep(0.72, 1.0, side + (vnoise(vP * 5.0) - 0.5) * 0.3)) * (0.62 + 0.38 * lug) * (0.8 + 0.2 * vnoise(vP * 2.0));
    gl_FragColor = vec4(v, v * mod(-1.0 - vSeed, ${f1(WINTER)}), 0.0, 1.0);
  }`;

/** A hoofprint in snow: two claws close together, and a scuff behind where she dragged it out. */
const HOOF_FRAG = /* glsl */ `varying vec2 vUv, vP; varying float vSeed; uniform float uDot;
  void main(){
    vec2 p = vUv * 2.0 - 1.0; float claw = length(vec2((abs(p.x) - 0.36) / 0.62, (p.y - 0.12) / 0.84)), scuff = length(vec2(p.x / 0.5, (p.y + 0.55) / 0.45));
    float v = max(1.0 - smoothstep(0.75, 1.05, claw), 0.45 * (1.0 - smoothstep(0.5, 1.0, scuff)));
    v *= uDot > 0.06 ? 0.6 : 1.0; // on the coarser map a dot is as wide as a hoof
    gl_FragColor = vec4(v, v * mod(-1.0 - vSeed, ${f1(WINTER)}), 0.0, 1.0);
  }`;
/** How many of the maps are fine enough to show a hoof. */
const HOOFED = 2;

/** Draws a batch of marks in one go, one box per mark. */
class Brush {
  private readonly buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(BATCH * STRIDE), STRIDE);
  private readonly scene = new THREE.Scene();
  private readonly shape = new THREE.InstancedBufferGeometry();
  readonly u = { uRect: { value: new THREE.Vector4() }, uNow: { value: 0 }, uFirst: { value: 0 }, uDot: { value: 0 } };

  constructor(frag: string) {
    const cut = frag === CUT_FRAG;
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    this.shape.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3));
    this.shape.setIndex([0, 1, 2, 1, 3, 2]);
    ([["a", 4, 0], ["b", 4, 4], ["c", 4, 8], ["k", 2, 12]] as const).forEach(([name, size, at]) => this.shape.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, size, at)));
    const m = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: frag, side: THREE.DoubleSide, depthTest: true, depthWrite: cut, depthFunc: THREE.LessEqualDepth });
    if (cut) m.blending = THREE.NoBlending;
    else Object.assign(m, { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    const mesh = new THREE.Mesh(this.shape, m);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  /** Draw marks out of `data`, `at` listing where each one starts. */
  draw(r: THREE.WebGLRenderer, cam: THREE.Camera, data: ArrayLike<number>, at: number[]): void {
    const out = this.buffer.array as Float32Array;
    for (let from = 0; from < at.length; from += BATCH) {
      const n = Math.min(BATCH, at.length - from);
      for (let i = 0; i < n; i++) { const o = at[from + i]!; for (let k = 0; k < STRIDE; k++) out[i * STRIDE + k] = data[o + k]!; }
      this.buffer.clearUpdateRanges();
      this.buffer.addUpdateRange(0, n * STRIDE);
      this.buffer.needsUpdate = true;
      this.shape.instanceCount = n;
      r.render(this.scene, cam);
    }
  }
}

const mod = (a: number, n: number): number => ((a % n) + n) % n;

/** One map: a wall of tiles that wraps, each holding some square of the world. */
class Level {
  readonly target: THREE.WebGLRenderTarget;
  private readonly tile: number;
  private readonly held = new Array<string>(TILES * TILES).fill("");
  private i0 = 0;
  private j0 = 0;
  stale = false;

  constructor(readonly size: number, readonly texels: number) {
    this.tile = size / TILES;
    this.target = new THREE.WebGLRenderTarget(texels, texels, {
      type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8,
    });
  }

  forget(): void { this.held.fill(""); }

  /** Center on a spot. Returns the blocks of the world that now need drawing. */
  center(x: number, z: number): THREE.Vector4[] {
    this.i0 = Math.round(x / this.tile) - TILES / 2; this.j0 = Math.round(z / this.tile) - TILES / 2;
    const need = new Set<number>();
    for (let a = 0; a < TILES; a++) for (let b = 0; b < TILES; b++) {
      const i = this.i0 + a, j = this.j0 + b, slot = mod(j, TILES) * TILES + mod(i, TILES), id = `${i},${j}`;
      if (this.held[slot] !== id) { this.held[slot] = id; need.add(a * TILES + b); }
    }
    // Group neighbors, without crossing the seam where the map wraps.
    const out: THREE.Vector4[] = [], seam = (v: number): boolean => mod(v, TILES) === 0;
    for (let a = 0; a < TILES; a++) for (let b = 0; b < TILES; b++) {
      if (!need.has(a * TILES + b)) continue;
      let w = 1, h = 1;
      while (b + h < TILES && !seam(this.j0 + b + h) && need.has(a * TILES + b + h)) h++;
      const column = (at: number): boolean => { for (let k = 0; k < h; k++) if (!need.has(at * TILES + b + k)) return false; return true; };
      while (a + w < TILES && !seam(this.i0 + a + w) && column(a + w)) w++;
      for (let p = 0; p < w; p++) for (let q = 0; q < h; q++) need.delete((a + p) * TILES + b + q);
      out.push(new THREE.Vector4((this.i0 + a) * this.tile, (this.j0 + b) * this.tile, w * this.tile, h * this.tile));
    }
    return out;
  }

  /** Everything the map holds now, cut along the seams, where it touches a box. */
  *pieces(x0: number, z0: number, x1: number, z1: number): Generator<THREE.Vector4> {
    const cuts = (from: number): [number, number][] => { const s = from + mod(-from, TILES), e = from + TILES; return s === from ? [[from, e]] : [[from, s], [s, e]]; };
    for (const [ia, ib] of cuts(this.i0)) for (const [ja, jb] of cuts(this.j0)) {
      const t = this.tile;
      if (ib * t > x0 && ia * t < x1 && jb * t > z0 && ja * t < z1) yield new THREE.Vector4(ia * t, ja * t, (ib - ia) * t, (jb - ja) * t);
    }
  }

  /** Point the target at the part of the map that holds a block of the world. */
  open(rect: THREE.Vector4, target: THREE.WebGLRenderTarget = this.target): void {
    const n = target.width, k = n / this.size, x = Math.round(mod(rect.x, this.size) * k) % n, y = Math.round(mod(rect.y, this.size) * k) % n;
    target.viewport.set(x, y, Math.round(rect.z * k), Math.round(rect.w * k));
    target.scissor.copy(target.viewport);
    target.scissorTest = true;
  }
}

export class Traces {
  private readonly levels = MAPS.map(([size, texels]) => new Level(size, texels));
  private readonly cut = new Brush(CUT_FRAG);
  private readonly tire = new Brush(TIRE_FRAG);
  private readonly print = new Brush(SNOW_FRAG);
  private readonly hoof = new Brush(HOOF_FRAG);
  /** Tracks in snow, one layer for each map. Left alone until there are any. */
  private readonly snow = new THREE.WebGLArrayRenderTarget(SNOW_DOTS, SNOW_DOTS, SNOW_MAPS, {
    format: THREE.RGFormat, type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4,
  });
  private printed = false;
  private winter = 0;
  /** Which of the wide maps gets its smaller copies redone next. */
  private turn = 0;
  private stale = false;
  private readonly empty = new THREE.Scene();
  private readonly cam = new THREE.Camera();
  private version = -1;

  constructor(private readonly r: THREE.WebGLRenderer) {
    [traced.tG0, traced.tG1, traced.tG2, traced.tG3].forEach((t, i) => { t.value = this.levels[i]!.target.texture; });
    // Get both brushes ready now, so the first furrow doesn't stutter.
    r.setRenderTarget(this.levels[0]!.target);
    for (const b of [this.cut, this.tire]) b.draw(r, this.cam, new Float32Array(STRIDE), [0]);
    lying.tSnow.value = this.snow.texture;
    this.sweep();
    for (const b of [this.print, this.hoof]) b.draw(r, this.cam, new Float32Array(STRIDE), [0]);
    r.setRenderTarget(null);
  }

  /** Wipe the snow clean of tracks. */
  private sweep(): void {
    const s = this.snow, r = this.r, color = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
    s.scissorTest = false; s.viewport.set(0, 0, SNOW_DOTS, SNOW_DOTS);
    r.setClearColor(0x000000, 0);
    for (let i = 0; i < SNOW_MAPS; i++) { r.setRenderTarget(s, i); r.clear(true, false, false); }
    r.setClearColor(color, alpha);
    this.printed = false; this.stale = true; lying.uTracked.value = 0;
  }

  private paint(level: Level, rect: THREE.Vector4, data: ArrayLike<number>, at: number[], wipe: boolean): void {
    const cuts: number[] = [], tires: number[] = [];
    for (const o of at) (data[o + 12]! >= CUT ? cuts : tires).push(o);
    if (!wipe && !at.length) return;
    level.open(rect);
    this.r.setRenderTarget(level.target);
    if (wipe) this.r.clear(true, true, false); else this.r.clear(false, true, false);
    for (const b of [this.cut, this.tire]) { b.u.uRect.value.copy(rect); b.u.uDot.value = level.size / level.texels; }
    this.cut.draw(this.r, this.cam, data, cuts);
    this.tire.draw(this.r, this.cam, data, tires);
    level.stale = true;
    const prints = tires.filter((o) => data[o + 13]! < 0 && Math.floor((-1 - data[o + 13]!) / WINTER) === lying.winter);
    if (!prints.length && !(wipe && this.printed)) return;
    level.open(rect, this.snow);
    this.r.setRenderTarget(this.snow, this.levels.indexOf(level));
    if (wipe && this.printed) this.r.clear(true, false, false);
    this.print.u.uRect.value.copy(rect);
    this.print.draw(this.r, this.cam, data, prints);
    this.stale = true; if (prints.length) { this.printed = true; lying.uTracked.value = 1; }
  }

  /** Hoofprints go on over whatever tracks are there. */
  private step(level: Level, rect: THREE.Vector4, data: ArrayLike<number>, at: number[]): void {
    if (!at.length) return;
    level.open(rect, this.snow);
    this.r.setRenderTarget(this.snow, this.levels.indexOf(level));
    this.hoof.u.uRect.value.copy(rect); this.hoof.u.uDot.value = level.size / level.texels;
    this.hoof.draw(this.r, this.cam, data, at);
    this.stale = this.printed = true; lying.uTracked.value = 1;
  }

  /** Catch up with the farm, for a camera looking at (x, z). */
  update(marks: Marks, x: number, z: number, now: number): void {
    const r = this.r, auto = r.autoClear, color = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
    r.autoClear = false;
    r.setClearColor(0x000000, 0);
    this.cut.u.uNow.value = this.tire.u.uNow.value = this.print.u.uNow.value = now;
    this.cut.u.uFirst.value = this.tire.u.uFirst.value = this.print.u.uFirst.value = marks.first;
    this.snow.texture.generateMipmaps = false;
    const { hooves } = lying, version = marks.version + hooves.version * 1e6;
    if (version !== this.version || lying.winter !== this.winter) { this.winter = lying.winter; if (this.printed) this.sweep(); this.version = version; marks.fresh = []; hooves.fresh = []; for (const l of this.levels) l.forget(); }
    const f = marks.fresh, fresh: number[] = [];
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let o = 0; o < f.length; o += STRIDE) {
      fresh.push(o);
      for (let k = 0; k < 8; k += 2) { x0 = Math.min(x0, f[o + k]!); x1 = Math.max(x1, f[o + k]!); z0 = Math.min(z0, f[o + k + 1]!); z1 = Math.max(z1, f[o + k + 1]!); }
    }
    const steps = hooves.fresh; let hx0 = Infinity, hz0 = Infinity, hx1 = -Infinity, hz1 = -Infinity;
    const stepped = Array.from({ length: steps.length / STRIDE }, (_, i) => i * STRIDE);
    for (const o of stepped) { hx0 = Math.min(hx0, steps[o]! - 1); hx1 = Math.max(hx1, steps[o]! + 1); hz0 = Math.min(hz0, steps[o + 1]! - 1); hz1 = Math.max(hz1, steps[o + 1]! + 1); }
    this.turn = (this.turn % (MAPS.length - 1)) + 1;
    this.levels.forEach((l, i) => {
      l.target.texture.generateMipmaps = false;
      const whole = i === MAPS.length - 1, cx = whole ? LAND.x0 + LAND.size / 2 : x, cz = whole ? LAND.z0 + LAND.size / 2 : z;
      const all = (m: Marks, q: THREE.Vector4): number[] => m.near(q.x, q.y, q.x + q.z, q.y + q.w).map((id) => id * STRIDE);
      for (const rect of l.center(cx, cz)) { this.paint(l, rect, marks.data, all(marks, rect), true); if (i < HOOFED && hooves.count) this.step(l, rect, hooves.data, all(hooves, rect)); }
      if (fresh.length) for (const rect of l.pieces(x0, z0, x1, z1)) this.paint(l, rect, f, fresh, false);
      if (i < HOOFED && steps.length) for (const rect of l.pieces(hx0, hz0, hx1, hz1)) this.step(l, rect, steps, stepped);
      l.target.texture.generateMipmaps = true;
      // The nearest map every time. The wide ones take turns: that's a lot of dots to go over, and a few hundredths of a second late doesn't show from up there.
      if (!l.stale || (i && i !== this.turn)) return;
      l.stale = false;
      r.setRenderTarget(l.target);
      r.render(this.empty, this.cam); // drawing nothing still refreshes the smaller copies used from afar
    });
    this.snow.texture.generateMipmaps = true;
    if (this.stale) { this.stale = false; r.setRenderTarget(this.snow, 0); r.render(this.empty, this.cam); }
    [traced.uG0, traced.uG1, traced.uG2].forEach((u, i) => u.value.set(x, z, MAPS[i]![0]));
    marks.fresh = []; hooves.fresh = [];
    r.setRenderTarget(null);
    r.autoClear = auto;
    r.setClearColor(color, alpha);
  }
}
