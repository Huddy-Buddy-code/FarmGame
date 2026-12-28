/**
 * The land you look at: yard, grass, gravel, and the real countryside from the
 * aerial photo, all one surface. The fields in it are drawn by soilart.ts, and
 * where machines have been comes from trace.ts.
 */
import * as THREE from "three";
import { KINDS, depthInBox } from "../../game/buildings";
import { OBSTACLES, YARD } from "../../game/config";
import type { Pose } from "../../game/config";
import type { Farm } from "../../game/farm";
import type { Pt } from "../../game/land/land";
import { FIELDS, LAND, ROADS, depthIn, wooded, lineDistance } from "../../game/land/land";
import { GRASS, GRASS_MAP, bakeGrass } from "./grass";
import { NOISE, seeded } from "../kit";
import { COUNTRY, PHOTO } from "./country";
import { shade } from "../sky/looks";
import { groundMesh, level } from "./relief";
import { Pieces } from "../seen";
import { SNOW_GL, lying } from "./snow";
import { Curl, MESH_JUMP, bakeSoil, buildField, fieldPieces, lin } from "./soilart";
import type { SoilMaps } from "./soilart";
import { BEND, TRACE, Traces, traced } from "./trace";
import { soften } from "../plants/treeshade";
import { SHOT_GL, shots } from "../photos";
import { YARD_GL, paintYard, yarded } from "./yard";

const MAP_N = 1024, half = (v: number): number => THREE.DataUtils.toHalfFloat(Math.max(-8, Math.min(BEND + 3, v)));

/** A box round each road, with room to spare. Past that it's too far off to matter. */
const NEAR_ROAD = ROADS.map((r) => { const x = r.line.map((p) => p.x), z = r.line.map((p) => p.z), m = r.half + 15; return [Math.min(...x) - m, Math.max(...x) + m, Math.min(...z) - m, Math.max(...z) + m] as const; });
/** Meters from the nearest road's middle (which side by its sign), that road's half width, and how near a crossing it is. */
function road(p: Pt): { side: number; half: number; depth: number; cross: number } {
  let best = { side: 0, half: 0, depth: -Infinity }, next = -Infinity;
  for (let k = 0; k < ROADS.length; k++) {
    const r = ROADS[k]!, b = NEAR_ROAD[k]!;
    if (p.x < b[0] || p.x > b[1] || p.z < b[2] || p.z > b[3]) continue;
    let far = Infinity, side = 0;
    for (let i = 1; i < r.line.length; i++) {
      const a = r.line[i - 1]!, b = r.line[i]!, dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
      const ox = p.x - a.x - dx * t, oz = p.z - a.z - dz * t, d = Math.hypot(ox, oz);
      if (d < far) { far = d; side = dx * oz - dz * ox < 0 ? -d : d; }
    }
    if (r.half - far > best.depth) { next = best.depth; best = { side, half: r.half, depth: r.half - far }; } else next = Math.max(next, r.half - far);
  }
  return { ...best, cross: THREE.MathUtils.smoothstep(next, -7, -0.5) };
}

/** How deep inside a field, road, wood or building's ground each spot is, a little past the laps of a field. With it, where each spot lies across the road. */
function landMap(): THREE.DataArrayTexture {
  const N = MAP_N, data = new Uint16Array(N * N * 8), lanes = data.subarray(N * N * 4);
  const boxes = FIELDS.map((f) => { const x = f.poly.map((p) => p.x), z = f.poly.map((p) => p.z); return [Math.min(...x) - 8, Math.max(...x) + 8, Math.min(...z) - 8, Math.max(...z) + 8] as const; });
  // Woods come in big squares; round their corners off.
  const shady = new Float32Array(257 * 257);
  for (let j = 0; j <= 256; j++) for (let i = 0; i <= 256; i++) { const x = LAND.x0 + (i / 256) * LAND.size, z = LAND.z0 + (j / 256) * LAND.size; let n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (wooded(x + a * 7, z + b * 7)) n += 1 / 9; shady[j * 257 + i] = n; }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const p = { x: LAND.x0 + ((i + 0.5) / N) * LAND.size, z: LAND.z0 + ((j + 0.5) / N) * LAND.size }, o = (j * N + i) * 4;
    let inside = -8;
    FIELDS.forEach((f, k) => { const b = boxes[k]!; if (p.x > b[0] && p.x < b[1] && p.z > b[2] && p.z < b[3]) inside = Math.max(inside, depthIn(f, p)); });
    const r = road(p);
    lanes[o] = half(r.side); lanes[o + 1] = half(r.half); lanes[o + 2] = half(r.cross);
    data[o] = half(inside); data[o + 1] = half(r.depth); data[o + 2] = half(shady[(j >> 2) * 257 + (i >> 2)]!); data[o + 3] = half(-8);
  }
  const t = new THREE.DataArrayTexture(data, N, N, 2);
  t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/** A few points turned into a smooth, winding line. */
const winding = (pts: [number, number][]): [number, number][] => new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z))).getPoints(pts.length * 7).map((p) => [p.x, p.z]);

/** The farmyard, painted once at startup: r = bare dirt, g = under a building, b = wheel ruts, a = lawn. */
function groundPlan(): THREE.DataTexture {
  const W = 368, H = 448, data = new Uint8Array(W * H * 4);
  const box = (x: number, z: number, cx: number, cz: number, hx: number, hz: number, r: number): number => {
    const dx = Math.abs(x - cx) - hx + r, dz = Math.abs(z - cz) - hz + r;
    return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0) - r;
  };
  const line = (x: number, z: number, pts: [number, number][], w: number): number => {
    let best = Infinity;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!;
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
      best = Math.min(best, Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t));
    }
    return best - w;
  };
  // Drives and paths: two ruts with worn grass between them.
  const PATHS = ([[[-49, -58], [-48.4, -48], [-48, -38], [-46, -30]], [[-34, -22], [-22, -13], [-8, -9.5], [9, -9.5]], [[-40, -14], [-49, -8], [-54, 0], [-51, 7], [-42, 9], [-31, 7], [-21, 2], [-13, -5], [-6, -9.5]]] as [number, number][][]).map(winding), walk = winding([[-54, 0], [-56, 6], [-58, 12]]);
  const soft = (d: number, edge: number): number => Math.max(0, Math.min(1, 0.5 - d / edge));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = YARD.x0 + ((i + 0.5) / W) * (YARD.x1 - YARD.x0), z = YARD.z0 + ((j + 0.5) / H) * (YARD.z1 - YARD.z0);
    const yard = Math.min(
      box(x, z, -42, -24, 20, 13, 7), box(x, z, -62, -32, 9, 5, 3), box(x, z, -38, -38, 9, 5, 2), line(x, z, [[-62, -14], [-46, -13]], 3.2));
    const o = (j * W + i) * 4, path = Math.min(...PATHS.map((p) => line(x, z, p, 0))), open = soft(yard, 5);
    data[o] = 255 * Math.max(open, 0.42 * soft(path - 2.1, 1.6), 0.75 * soft(line(x, z, walk, 0.5), 1));
    data[o + 2] = 255 * Math.exp(-(((path - 0.92) / 0.4) ** 2)) * (1 - 0.55 * open);
    data[o + 1] = OBSTACLES.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) ? 255 : 0;
    data[o + 3] = 255 * soft(box(x, z, -65, 23, 13, 12, 5), 4);
  }
  const t = new THREE.DataTexture(data, W, H);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export class Ground {
  readonly group = new THREE.Group();
  readonly plan = groundPlan();
  readonly soilMaps: SoilMaps;
  private readonly now = { value: 0 };
  private readonly traces: Traces;
  private readonly field: THREE.Mesh;
  private readonly fieldPieces: Pieces; private readonly topPieces: Pieces;
  private readonly middle = { value: new THREE.Vector2() };
  /** The earth rolling off each tractor's plow, made as they turn up. */
  private readonly curls: { curl: Curl; travelled: number; last: Pose | null; bite: number }[] = [];
  private readonly land: THREE.DataArrayTexture;
  private built = -1;
  /** The pasture, a little over: west, north, east and south sides. */
  private readonly pen = { value: new THREE.Vector4(1, 1, 0, 0) };
  private readonly grass: THREE.Texture;
  private readonly top = groundMesh(PHOTO.x0, PHOTO.z0, PHOTO.size);

  constructor(renderer: THREE.WebGLRenderer) {
    this.land = landMap();
    this.grass = bakeGrass(renderer, seeded(41));
    this.traces = new Traces(renderer);
    traced.tLand.value = this.land;
    this.soilMaps = { soil: bakeSoil(renderer), now: this.now };
    this.field = buildField(this.soilMaps, this.middle);
    this.group.add(this.field); this.fieldPieces = fieldPieces(this.field);
    this.topPieces = this.buildTop();
  }

  private buildTop(): Pieces {
    const m = new THREE.MeshStandardMaterial({ roughness: 1 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, traced, shade, yarded, shots, lying, { tPlan: { value: this.plan }, tSoil: { value: this.soilMaps.soil }, uFallen: shade.uFallen, tGrass: { value: this.grass }, uPen: this.pen });
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vW, vTip;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvW = position.xz; vTip = aLie.yz;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", /* glsl */ `#include <common>
        varying vec2 vW, vTip; uniform sampler2D tPlan, tSoil; uniform float uWet, uFallen, uSnow, uRain, uTick; uniform vec4 uPen; ${NOISE} ${TRACE} ${COUNTRY} ${GRASS} ${GRASS_MAP} ${YARD_GL} ${SNOW_GL} ${SHOT_GL}
        const vec2 Y0 = vec2(${YARD.x0.toFixed(1)}, ${YARD.z0.toFixed(1)}), YS = vec2(${(YARD.x1 - YARD.x0).toFixed(1)}, ${(YARD.z1 - YARD.z0).toFixed(1)});
        vec2 slope; float gloss;
        // Meters of ground under each pixel. Whatever is finer than that can't be seen, so it isn't worked out, and doesn't shimmer as the view slides.
        float spread;
        float speck(vec2 p, float freq){ float k = smoothstep(0.35, 0.9, freq * spread); return k >= 1.0 ? 0.5 : mix(vnoise(p), 0.5, k); }
        float cloudy(vec2 p, float freq){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * speck(p, freq); p = p * 2.03 + 17.1; freq *= 2.03; a *= 0.5; } return s; }
        float bump(float x, float at, float w){ x = (x - at) / w; return exp(-x * x); }
        // Loose stones: x is how much stone is here, y its shade. Fades out from afar.
        vec2 stones(float freq, float shift, float cover){ float shown_ = 1.0 - smoothstep(0.25, 0.7, freq * spread); if (shown_ <= 0.0 || cover <= 0.0 || uDeep > 0.09) return vec2(0.0, 0.5); // nor under snow
          vec2 p = vW * freq + shift, c = floor(p), f = fract(p); vec2 best = vec2(0.0, 0.5);
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)); float h = hash21(c + g);
            if (h > cover) continue;
            vec2 o = vec2(hash21(c + g + 7.7), hash21(c + g + 3.1)) * 0.8 + 0.1; vec2 q = g + o - f; float a = h * 40.0; q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q; q.x *= 1.5;
            float m = 1.0 - smoothstep(0.24, 0.32, length(q) / (0.5 + 1.0 * hash21(c + g + 1.9))); if (m > best.x) best = vec2(m, hash21(c + g + 5.3)); }
          return vec2(best.x * shown_, best.y); }
        // Bump detail fades as it gets too small to see, instead of shimmering.
        vec2 grit(float freq, float amp){ float e = 0.35 / freq; float k = 1.0 - smoothstep(0.12, 0.45, freq * spread); if (k <= 0.0 || uDeep > 0.09) return vec2(0.0);
          float a = vnoise(vW * freq);
          return k * amp * vec2(vnoise((vW + vec2(e, 0.0)) * freq) - a, vnoise((vW + vec2(0.0, e)) * freq) - a) / e; }`)
        .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        spread = length(fwidth(vW)); vec4 land = landAt(vW); float inside = land.r;
        if (inside > 0.72) discard; // the field itself is drawn by soilart.ts
        vec2 inYard = min(vW - Y0, Y0 + YS - vW); float rim = min(inYard.x, inYard.y);
        vec4 plan = texture2D(tPlan, (vW - Y0) / YS) * step(0.0, rim);
        aim(vW); float trk = min(1.0, traceGrad(vW, dFdx(vW), dFdy(vW)).b);
        float n1 = cloudy(vW * 0.07, 0.07), n2 = cloudy(vW * 0.45 + 9.0, 0.45), n3 = speck(vW * 3.2, 3.2), n4 = speck(vW * 9.0, 9.0);
        gloss = 0.0;
        // Which kinds of ground there are to work out here at all.
        float home = smoothstep(0.5, 11.0, rim + (n2 - 0.5) * 9.0), pad = smoothstep(-0.9, 0.7, land.a + (n2 - 0.5) * 1.6 + (n3 - 0.5) * 0.5);
        // The same broken earth the fields are made of, wherever the ground is bare.
        vec4 so1 = texture2D(tSoil, vW / 3.2), so2 = texture2D(tSoil, mat2(0.8, -0.6, 0.6, 0.8) * vW / 2.1 + 0.37); float crumb = 0.62 * so1.r + 0.38 * so2.r, grain = mix(so1.a, so2.a, 0.5);

        slope = grit(2.2, 0.05) + grit(7.0, 0.02);

        // How the yard has been used. Wheels sweep the lanes smooth; stones end up along the edges.
        vec3 wear = wearAt(vW), grown = growthAt(vW); float packed = smoothstep(0.1, 0.75, wear.b + (n2 - 0.5) * 0.5 + (n3 - 0.5) * 0.2), rimmed = smoothstep(0.95, 0.5, plan.r) * (1.0 - packed);
        // Between the lanes, where nothing drives, grass keeps a toehold.
        float idle = plan.r <= 0.0 ? 0.0 : (1.0 - smoothstep(0.02, 0.3, wear.b)) * (1.0 - smoothstep(0.05, 0.3, wear.r)) * smoothstep(0.42, 0.62, cloudy(vW * 0.16 + 21.0, 0.16)); plan.r *= 1.0 - 0.52 * idle;
        bool worked = max(home, pad) > 0.0 || inside > -2.9; 
        // The photos are laid a little large, so a stone is still a stone from the camera's height.
        // Real stone, from photographs: crushed rock, and dirt with pebbles set in it.
        Shot rock = Shot(vec3(1.0), vec2(0.0), 0.5), stony = rock;
        if (spread < 0.4) { vec2 dx_ = dFdx(vW), dy_ = dFdy(vW); float swap = vnoise(vW * 0.45 + 70.0);
          if (land.g > -1.2 || worked) rock = spreadShot(0, vW / 4.4, dx_ / 4.4, dy_ / 4.4, swap);
          if (worked) stony = spreadShot(1, vW / 4.2, dx_ / 4.2, dy_ / 4.2, swap); }
        float studs = 0.0; vec2 lean = vec2(0.0), roadLean = lean;

        // Gravel: wheels pack pale tracks and throw the loose stone to the middle and the sides. A farm lane keeps grass down its middle.
        vec4 lay = roadAt(vW);
        float road = smoothstep(-0.25, 0.25, land.g + (n3 - 0.5) * 0.5 + (n2 - 0.5) * 1.1), wide = step(3.0, lay.g), lane = 1.0 - step(2.2, lay.g);
        vec3 gravel = vec3(0.0); float mane = 0.0, windrow = 0.0, driven = 0.0;
        if (land.g > -1.2) {
        float across_ = abs(lay.r + (vnoise(vW * 0.05) - 0.5) * 0.5), track = max(bump(across_, mix(0.88, 1.72, wide), 0.62), wide * bump(across_, 0.0, 0.66));
        track = mix(mix(track, 0.6, 0.5 * (1.0 - lane) * vnoise(vW * 0.09 + 5.0)), 0.6, lay.b) * (0.78 + 0.44 * vnoise(vW * 0.21 + 2.0));
        driven = clamp(track, 0.0, 1.0); float loose = (1.0 - track) * smoothstep(-0.2, 0.6, land.g);
        windrow = bump(land.g, 0.55, 0.32) * (1.0 - lay.b) * vnoise(vW * 0.3 + 8.0);
        gravel = mix(${lin("#978b74")}, ${lin("#b6ab94")}, clamp(track, 0.0, 1.0)) * (0.8 + 0.28 * n1 + 0.14 * speck(vW * 14.0, 14.0)) * 1.03;
        // Packed tracks are ground down to fines; loose stone lies proud.
        gravel *= mix(vec3(1.0), rock.c, 0.6 + 0.4 * clamp(loose, 0.0, 1.0)); roadLean = rock.tilt * (0.35 + 0.5 * clamp(loose, 0.0, 1.0)); gravel *= (1.0 + 0.1 * windrow) * (1.0 - 0.1 * trk);
        mane = lane * (1.0 - lay.b) * (1.0 - smoothstep(0.22, 0.5, across_ + (n3 - 0.5) * 0.3)); road *= 1.0 - 0.8 * mane; }

        slope *= 1.0 - road * 0.6;
        // The road stands a little proud, with a ditch down each side.
        float ditch = bump(land.g, -3.3, 1.25) * (1.0 - lane) * (1.0 - lay.b);
        if (land.g > -7.5) {
          vec2 out_ = vec2(landAt(vW + vec2(1.7, 0.0)).g - landAt(vW - vec2(1.7, 0.0)).g, landAt(vW + vec2(0.0, 1.7)).g - landAt(vW - vec2(0.0, 1.7)).g) / 3.4;
          slope += out_ * (0.1 * ditch * (land.g + 3.3) / 1.25 + road * (0.06 - 0.12 * windrow * (land.g - 0.55) / 0.32)) * (1.0 - lay.b) * (1.0 - 0.6 * lane);
        }
        if (plan.b > 0.02) { vec2 r_ = vec2(0.25, 0.0) / YS; slope += 0.16 * vec2(texture2D(tPlan, (vW - Y0) / YS - r_).b - texture2D(tPlan, (vW - Y0) / YS + r_).b, texture2D(tPlan, (vW - Y0 - vec2(0.0, 0.25)) / YS).b - texture2D(tPlan, (vW - Y0 + vec2(0.0, 0.25)) / YS).b); }

        // A scuffed lip of bare dirt where grass meets the field.
        float lip = inside < -2.9 ? 0.0 : smoothstep(-0.8, -0.1, inside + (n2 - 0.5) * 1.6 + (n3 - 0.5) * 0.7 + (n4 - 0.5) * 0.5 + (crumb - 0.35) * 0.9);
        // Grass, dead or green by the season, with earth showing where it's thin or driven on.
        vec2 lea = meadow(vW); vec3 blade = grassAt(vW), usual = grassMean(); float mown = smoothstep(0.35, 0.65, grown.b + (n2 - 0.5) * 0.2); blade = mix(blade, usual, 0.4 * mown);
        vec3 plain_ = grassColor(usual.r, usual.g, lea), dead = grassColor(blade.r, blade.g, lea);
        dead = mix(dead, ${lin("#5d4c36")} * (0.8 + 0.4 * n4), clamp(0.3 * smoothstep(0.55, 0.78, n2) * (1.0 - blade.r) + trk * 0.6, 0.0, 1.0));
        // Not one lawn: mower stripes by the house, darker clover, thin sandy spots, and flowers while it's green.
        dead *= mix(vec3(1.0), vec3(0.94, 1.05, 0.9) * (0.97 + 0.11 * smoothstep(-0.25, 0.25, sin((vW.y + vW.x * 0.08) * 2.85))), mown);
        float clover = smoothstep(0.56, 0.66, cloudy(vW * 0.19 + 90.0, 0.19) + (n3 - 0.5) * 0.12), poor = smoothstep(0.6, 0.72, cloudy(vW * 0.12 + 140.0, 0.12) + (n3 - 0.5) * 0.1) * (1.0 - mown);
        dead = mix(dead, dead * vec3(0.68, 0.86, 0.82), clover * 0.75 * uGreen); dead = mix(dead, mix(dead, ${lin("#7d7448")} * (0.7 + 0.5 * n4), 0.3), poor);
        if (uGreen > 0.5 && spread < 0.08) {
        vec2 fl = stones(9.0, 1.0, 0.05 * smoothstep(0.52, 0.75, vnoise(vW * 0.16 + 12.0))), wh = stones(14.0, 5.0, 0.12 * clover);
        float bloom = smoothstep(0.55, 0.9, uGreen) * (1.0 - 0.5 * mown); dead = mix(dead, mix(${lin("#e0b52e")}, ${lin("#ece6d2")}, step(0.85, fl.y)), fl.x * bloom * 0.7); dead = mix(dead, ${lin("#c9c9b8")}, wh.x * bloom * 0.45); }
        // Yard: packed, rutted, stony.
        vec3 yd = vec3(0.0);
        if (worked) {
        yd = mix(${lin("#8d7a60")}, ${lin("#6b5a45")}, n2) * (0.72 + 0.3 * n3 + 0.2 * n4);
        // Pebbles show through the dirt where wheels have thrown or washed it off; the tallest come up first.
        float cover = clamp((0.6 + 0.9 * (n2 - 0.4)) * (1.0 - 0.4 * packed) + 0.35 * rimmed, 0.0, 0.95); studs = mix(smoothstep(-0.13, 0.13, stony.x - 1.02 + cover), cover, smoothstep(0.02, 0.09, spread));
        yd *= mix(0.68 + 0.5 * crumb + 0.3 * grain, 0.8 + 0.25 * crumb + 0.22 * grain, packed) * mix(vec3(1.0), stony.c, 0.7);
        yd = mix(yd, mix(yd, ${lin("#93866f")}, 0.5) * mix(vec3(1.0), stony.c, 0.95), studs);
        float mottled = cloudy(vW * 0.23 + 50.0, 0.23); yd *= mix(0.78 + 0.34 * mottled, 1.0, packed);
        yd = mix(yd, ${lin("#a3927a")} * (0.78 + 0.16 * n3 + 0.16 * n4), packed * 0.55);
        // Low spots that never quite dry out.
        float seep = smoothstep(0.52, 0.66, cloudy(vW * 0.13 + 61.0, 0.13) + 0.05 * n3) * (1.0 - 0.75 * packed) * (1.0 - smoothstep(0.1, 0.5, wear.r)); yd = mix(yd, ${lin("#4f4030")} * (0.8 + 0.35 * n4), seep * 0.62);
        // Crushed stone at the doors, thinning out where it's been tracked away.
        float crushed = smoothstep(0.32, 0.72, wear.r + (n2 - 0.5) * 0.95 + (rock.x - 0.5) * 0.5);
        vec3 stone = ${lin("#938a7a")} * (0.98 + 0.2 * (n1 - 0.5)) * rock.c;
        yd = mix(yd, stone, crushed * 0.92); lean = rock.tilt * crushed * 0.9 + stony.tilt * (1.0 - crushed) * mix(0.3, 0.9, studs) * (1.0 - 0.4 * packed);
        float oil = smoothstep(0.12, 0.6, wear.g + (n3 - 0.5) * 0.25 + (n4 - 0.5) * 0.15); yd *= mix(vec3(1.0), vec3(0.4, 0.385, 0.4), oil * 0.85); gloss = max(gloss, oil * 0.34);
        yd = mix(yd, ${lin("#4a3b2b")} * (0.8 + 0.4 * n4), uWet * (0.55 + 0.35 * n2)); yd *= 1.0 - trk * 0.32; }
        // Grass gives way bit by bit: thin and trampled first, then tufts, then bare ground. Wheels keep their ruts clean.
        float ragged = (n2 - 0.5) * 0.4 + (n3 - 0.5) * 0.4 + (n4 - 0.5) * 0.3, worn = smoothstep(0.12, 0.5, plan.r + (n2 - 0.5) * 0.35), bare = max(smoothstep(0.4, 0.62, plan.r + ragged), smoothstep(0.35, 0.65, plan.b + ragged * 0.6));
        bare = max(bare, smoothstep(0.35, 0.6, wear.r + (n2 - 0.5) * 0.5 + ragged * 0.8));
        // Under parked machines and trees: thin, yellowed, and down to dirt in places.
        float tired = max(grown.r, grown.g * 0.75), litter = smoothstep(0.12, 0.62, grown.g + (n2 - 0.5) * 0.55 + (n3 - 0.5) * 0.3); worn = max(worn, smoothstep(0.1, 0.6, tired + (n2 - 0.5) * 0.4)); bare = max(bare, smoothstep(0.62, 0.95, tired + ragged * 1.1) * 0.8);
        yd *= 1.0 - 0.16 * plan.b;
        vec3 col = vec3(0.0); float pool = 0.0;
        if (worked) {
        col = mix(mix(dead, mix(${lin("#7b6b4a")}, ${lin("#938058")}, n4) * (0.75 + 0.4 * n3), worn * 0.55), yd, bare);
        // Shaded ground under a tree: dark earth, twigs, and whatever leaves have come down.
        vec2 lv = stones(11.0, 7.0, 0.25 + 0.6 * uFallen); vec3 shady = mix(${lin("#40352a")}, ${lin("#6b5a42")}, 0.55 * n3 + 0.45 * n4) * 0.92;
        shady = mix(shady, mix(${lin("#6e4a26")}, ${lin("#b98a45")}, lv.y), lv.x * (0.35 + 0.55 * uFallen)); col = mix(col, mix(col, shady, 0.88), litter);
        // In the pasture it's trodden mud, pocked with hoofprints, and not stone.
        float pen = step(uPen.x, vW.x) * step(vW.x, uPen.z) * step(uPen.y, vW.y) * step(vW.y, uPen.w);
        if (pen * pad > 0.0) { vec2 hoofs = stones(3.6, 11.0, 0.8); vec3 mire = mix(${lin("#54422f")}, ${lin("#836d51")}, clamp(crumb * 0.8 + (n2 - 0.4) * 1.1, 0.0, 1.0)) * (0.66 + 0.45 * grain + 0.2 * n3) * (1.0 - 0.45 * uWet) * (1.0 - 0.34 * hoofs.x * hoofs.y);
          yd = mix(mire, mire * vec3(1.05, 1.0, 0.78), smoothstep(0.5, 0.7, n1)); lean = grit(3.6, 0.09); }
        col = mix(col, yd, pad);
        vec3 crust = mix(${lin("#4a3d2c")}, ${lin("#75664b")}, clamp(so1.g * 0.5 + crumb * 0.7 + (n2 - 0.5) * 0.6, 0.0, 1.0)) * (0.7 + 0.5 * grain);
        crust = mix(crust, mix(${lin("#645333")}, ${lin("#b8a272")}, so1.b), smoothstep(0.12, 0.3, so1.b) * 0.5);
        col = mix(col, crust * (1.0 - 0.45 * uWet), lip * 0.95);
        // Standing water in the low spots and wheel ruts.
        float low = cloudy(vW * 0.17 + 31.0, 0.17) * 0.93 + 0.045 * n3 + trk * 0.1;
        pool = uWet * smoothstep(0.575, 0.592, low) * max(smoothstep(0.55, 0.9, plan.r), plan.b) * (1.0 - pad) * (1.0 - lip);
        float damp = uWet * smoothstep(0.42, 0.575, low) * plan.r;
        col = mix(col * (1.0 - 0.5 * damp), mix(${lin("#2a231b")}, ${lin("#7d8486")}, 0.35 + 0.45 * n2), pool); }
        float bared = max(road, max(bare, pad)); slope *= 1.0 - 0.75 * bared; // the photos bring their own bumps
        slope += (grit(5.0, 0.05) + grit(13.0, 0.025)) * (1.0 - 0.8 * bared);
        { float near_ = 1.0 - smoothstep(0.012, 0.05, spread); slope += near_ * max(max(bare, pad) * (0.8 - 0.55 * packed), lip) * 0.05 * vec2(texture2D(tSoil, (vW + vec2(0.02, 0.0)) / 3.2).r - so1.r, texture2D(tSoil, (vW + vec2(0.0, 0.02)) / 3.2).r - so1.r) / 0.02; }
        slope -= mix(lean * max(bare, pad), roadLean, road); slope *= 1.0 - pool;
        // Raindrops ring the puddles.
        if (uRain > 0.02 && pool > 0.2 && spread < 0.05) { vec2 q_ = vW * 3.4, c_ = floor(q_); float h_ = hash21(c_), t_ = fract(uTick * 1.3 + h_ * 7.0); vec2 d_ = fract(q_) - 0.5 - 0.25 * (vec2(hash21(c_ + 3.0), hash21(c_ + 8.0)) - 0.5); float r_ = length(d_);
          slope += pool * step(h_, uRain) * normalize(d_ + 1e-4) * sin((r_ - t_ * 0.5) * 55.0) * exp(-pow((r_ - t_ * 0.5) * 14.0, 2.0)) * (1.0 - t_) * 0.35; }
        gloss = max(max(gloss, uWet * 0.32), pool * 0.93);
        // The yard runs out into the real land around it: the photo from a distance, grass and earth up close.
        vec3 wild = uDeep > 0.09 ? dead : country(vW); // the photo doesn't show through snow
        float near_ = 1.0 - smoothstep(0.05, 0.4, spread);
        // The photo gives the lay of the land; the grass gives it its nap.
        // Its light and dark carry over; its color mostly comes from our own grass, so yard, roadside and pasture are one land.
        float lit = dot(wild, vec3(0.33)) / max(dot(plain_, vec3(0.33)), 0.01), from_ = lit - 1.05, shown = 1.05 + from_ / (1.0 + abs(from_) * (from_ > 0.0 ? 3.4 : 4.2)) * mix(0.7, 1.0, uGreen); wild *= shown / max(lit, 0.05);
        vec3 sward = plain_ * mix(1.0, shown, mix(0.75, 0.3, near_));
        // Tussocks and thin spots, to fill in between a blade of grass and a pixel of photo.
        float tuss = vnoise(vW * vec2(0.55, 0.8)) * 0.5 + speck(vW * 1.7 + 3.0, 1.7) * 0.3 + n3 * 0.2;
        // Pasture grows in tussocks, some of it gone to seed, with greener dung spots.
        sward *= 0.8 + 0.4 * tuss; sward = mix(sward, sward * vec3(1.3, 1.14, 0.95), smoothstep(0.5, 0.7, vnoise(vW * vec2(0.21, 0.3) + 33.0)) * 0.5); sward *= mix(vec3(1.0), vec3(0.72, 0.84, 0.72), smoothstep(0.62, 0.74, vnoise(vW * 0.42 + 19.0)) * 0.55 * uGreen);
        wild = mix(wild, sward, mix(0.62, 0.92, near_)) * mix(vec3(1.0), dead / max(plain_, vec3(0.004)), 0.8);
        wild = mix(wild, mix(mix(${lin("#4a3a28")}, ${lin("#75603f")}, n4 * 0.6 + n3 * 0.4), ${lin("#4c5230")} * (0.75 + 0.5 * n4), 0.55 * uGreen), smoothstep(0.1, 1.0, land.b) * 0.65);
        wild = mix(wild, ${lin("#4d3e2b")} * (1.0 - 0.35 * uWet), trk * 0.6) * (1.0 - 0.22 * uWet);
        col = mix(wild, col, max(max(lip * 0.85, home), pad));
        // Lush and dark down in the ditch, mown short and dusty by the gravel.
        float verge = (1.0 - lane) * smoothstep(-8.0, -5.0, land.g) * (1.0 - road) * (1.0 - bare * home) * (1.0 - pad);
        col *= 1.0 - verge * 0.2 * ditch; col = mix(col, ${lin("#8f8467")} * (0.75 + 0.4 * n4), smoothstep(-1.5, -0.1, land.g + (n2 - 0.5) * 1.4 + (n4 - 0.5) * 0.8) * 0.55 * (1.0 - road));
        col = mix(col, gravel * mix(vec3(0.72, 0.7, 0.66), vec3(0.42, 0.4, 0.37), uWet), road);
        float turf = (1.0 - road) * (1.0 - pad) * (1.0 - bare) * (1.0 - lip);
        slope *= mix(max(near_, 0.35), 1.0, max(max(home, pad), smoothstep(-7.0, -5.0, land.g))) * (1.0 - 0.85 * turf * (1.0 - ditch));
        // Snow fills the hollows first and goes from the high spots last. Grass taller than it's deep stands out of it.
        if (uSnow > 0.0) {
          vec2 dx_ = dFdx(vW), dy_ = dFdy(vW); float swept = drifted(vW, spread), press = pressed(vW, dx_, dy_), thin_ = 1.0 - smoothstep(0.03, 0.13, uDeep);
          float plowed_ = road * (1.0 - lane), lies = 0.36 * n1 + 0.26 * n2 + 0.14 * n3 + 0.1 * crumb - 0.5 * swept - 0.3 * ditch + 0.35 * trk * (1.0 - uSnow) + 0.18 * packed * bare * home;
          float snow_ = smoothstep(0.0, 0.6, uSnow * 1.5 - lies);
          // Traffic keeps the wheel tracks of a real road worn down to grey, stony ice, and shoves the rest to the sides.
          float worn_ = plowed_ * smoothstep(0.35, 0.85, driven + (n2 - 0.5) * 0.5 + (n3 - 0.5) * 0.3), bank = plowed_ * bump(land.g, 0.15, 0.55) * (1.0 - lay.b);
          float rank = smoothstep(0.42, 0.78, vnoise(vW * 0.11 + 80.0) * 0.7 + tuss * 0.3) * (1.0 - mown), grows = 0.22 * (1.0 + 0.5 * n2) * (1.0 - 0.5 * mown) * (1.0 + 0.8 * verge * ditch + 1.1 * rank), depth_ = uDeep * (1.0 + 2.4 * swept);
          float tips = turf * (1.0 - press) * smoothstep(0.0, 0.05, grows * blade.r - depth_) * smoothstep(0.2, 0.6, blade.r);
          tips = mix(turf * (1.0 - press) * 0.3 * rank * smoothstep(-0.02, 0.16, grows * 0.6 - depth_), tips, near_) * (1.0 - smoothstep(0.12, 0.24, uDeep)); col = mix(col, ${lin("#a68c58")} * (0.7 + 0.5 * n4), snow_ * min(1.0, tips * 1.6));
          vec3 white = snowColor(swept, press); white *= 0.95 + 0.1 * n4 * near_; white += glint(vW, spread) * 0.9;
          white = mix(white, vec3(0.30, 0.31, 0.325) * (0.75 + 0.5 * n4), worn_ * 0.72);
          snow_ *= 1.0 - max(tips * 0.85, max(press * (0.25 + 0.55 * thin_), worn_ * (0.22 + 0.5 * thin_)) * (0.55 + 0.9 * n4));
          vec2 tip_ = mix(1.4, 0.9, home) * driftTip(vW, spread, swept);
          if (press > 0.0 || spread < 0.06) { float e = max(0.03, spread); tip_ -= min(uDeep, 0.1) * vec2(pressed(vW + vec2(e, 0.0), dx_, dy_) - press, pressed(vW + vec2(0.0, e), dx_, dy_) - press) / e * (1.0 - smoothstep(0.05, 0.2, spread)); }
          col = mix(col, white, snow_); slope = mix(slope, slope * 0.2 + tip_, snow_); gloss = mix(gloss, 0.12 + 0.25 * worn_, snow_);
        }
        slope += vTip; diffuseColor.rgb = col;`)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = 1.0 - gloss;")
        .replace("#include <normal_fragment_maps>", "normal = normalize((viewMatrix * vec4(normalize(vec3(-slope.x, 1.0, -slope.y)), 0.0)).xyz);");
      soften(s);
    };
    const top = new THREE.Mesh(this.top, m);
    m.defines = { ...m.defines, LAID: 1 }; top.frustumCulled = false;
    // Last of the solid things, so no work goes into ground hidden under trees and roofs. The finest blades still come after.
    top.renderOrder = this.field.renderOrder = 0.5;
    top.receiveShadow = true;
    this.group.add(top);
    return new Pieces(top, 1, (x, z) => Math.floor((x + 5e4) / 64) * 4096 + Math.floor((z + 5e4) / 64), "off");
  }

  /** Draw only the ground in view. */
  show(): void { this.fieldPieces.update(this.middle.value.x, this.middle.value.y); this.topPieces.update(0, 0); }

  /** Catch up with what the machines did. (x, z) is where the camera is looking. */
  update(farm: Farm, x: number, z: number): void {
    this.now.value = farm.clock;
    this.traces.update(farm.marks, x, z, this.now.value);
    this.middle.value.set(Math.round(x / MESH_JUMP) * MESH_JUMP, Math.round(z / MESH_JUMP) * MESH_JUMP);

    paintYard(farm); level(farm, this.top);
    if (farm.built !== this.built) { this.built = farm.built; this.clearGround(farm); }

    farm.tractors.forEach((t, i) => {
      if (!this.curls[i]) { this.curls[i] = { curl: new Curl(this.soilMaps), travelled: 0, last: null, bite: 0 }; this.group.add(this.curls[i].curl.mesh); }
      const c = this.curls[i]!, p = t.toolPose, moved = c.last ? (p.x - c.last.x) * Math.cos(p.h) + (p.z - c.last.z) * Math.sin(p.h) : 0;
      c.last = { ...p };
      c.travelled += moved;
      c.bite += ((t.cutting === "plow" ? 1 : 0) - c.bite) * Math.min(1, Math.abs(moved) * 1.6);
      c.curl.update(p, t.plow?.side ?? 0, !t.plow || t.plow.lift > 0.5 ? 0 : c.bite, c.travelled, t.plow?.bottoms);
    });
  }

  /** Gravel instead of grass where buildings stand and machines pull up to them. */
  private clearGround(farm: Farm): void {
    const data = this.land.image.data as unknown as Uint16Array, dot = LAND.size / MAP_N;
    for (let o = 3; o < MAP_N * MAP_N * 4; o += 4) data[o] = half(-8);
    const deep = new Map<number, number>();
    for (const b of farm.buildings) {
      if (b.fixed && !KINDS[b.kind].drive) continue;
      // Some gravel runs out to the road.
      const k = KINDS[b.kind], area: typeof k.area = [k.area[0], k.area[1], k.area[2] + (k.drive ?? 0), k.area[3]], r = Math.hypot(area[2] - area[0], area[3] - area[1]) + 8;
      for (let j = Math.floor((b.z - r - LAND.z0) / dot); j <= (b.z + r - LAND.z0) / dot; j++) for (let i = Math.floor((b.x - r - LAND.x0) / dot); i <= (b.x + r - LAND.x0) / dot; i++) {
        if (i < 0 || j < 0 || i >= MAP_N || j >= MAP_N) continue;
        const d = depthInBox(b, area, LAND.x0 + (i + 0.5) * dot, LAND.z0 + (j + 0.5) * dot), n = j * MAP_N + i;
        if (d > (deep.get(n) ?? -8)) { deep.set(n, d); data[n * 4 + 3] = half(d); }
      }
    }
    // Where the cattle stand about, the grass has given up.
    if (farm.herd) { const { x0, z0, x1, z1 } = farm.herd.land; this.pen.value.set(x0, z0, x1 + 6, z1); }
    for (const { a, b, half: wide } of farm.herd?.worn ?? []) {
      const r = wide + 3, at = (v: number, from: number): number => Math.floor((v - from) / dot);
      for (let j = at(Math.min(a.z, b.z) - r, LAND.z0); j <= at(Math.max(a.z, b.z) + r, LAND.z0); j++) for (let i = at(Math.min(a.x, b.x) - r, LAND.x0); i <= at(Math.max(a.x, b.x) + r, LAND.x0); i++) {
        const x = LAND.x0 + (i + 0.5) * dot, z = LAND.z0 + (j + 0.5) * dot, d = wide - lineDistance({ x, z }, [a, { x: b.x + 0.01, z: b.z }]) + wide * 0.13 * (Math.sin(x * 0.61 + z * 0.37) + Math.sin(z * 0.83 - x * 0.29) + 0.7 * Math.sin(x * 1.9 + z * 1.3)), n = j * MAP_N + i;
        if (d > (deep.get(n) ?? -8)) { deep.set(n, d); data[n * 4 + 3] = half(d); }
      }
    }
    this.land.needsUpdate = true;
  }
}
