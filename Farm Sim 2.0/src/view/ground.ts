/**
 * The land you look at: yard, grass, gravel, and the real countryside from the
 * aerial photo, all one surface. The fields in it are drawn by soilart.ts, and
 * where machines have been comes from trace.ts.
 */
import * as THREE from "three";
import { KINDS, depthInBox } from "../game/buildings";
import { OBSTACLES, YARD } from "../game/config";
import type { Pose } from "../game/config";
import type { Farm } from "../game/farm";
import { FIELDS, LAND, depthIn, depthInRoad, wooded } from "../game/land";
import { NOISE } from "./kit";
import { COUNTRY, PHOTO } from "./country";
import { shade } from "./looks";
import { Curl, MESH_JUMP, bakeSoil, buildField, lin } from "./soilart";
import type { SoilMaps } from "./soilart";
import { TRACE, Traces, traced } from "./trace";
import { soften } from "./treeshade";

const MAP_N = 1024, half = (v: number): number => THREE.DataUtils.toHalfFloat(Math.max(-8, Math.min(8, v)));

/** How deep inside a field, road, wood or building's ground each spot is, out to 8 m. */
function landMap(): THREE.DataTexture {
  const N = MAP_N, data = new Uint16Array(N * N * 4);
  const boxes = FIELDS.map((f) => { const x = f.poly.map((p) => p.x), z = f.poly.map((p) => p.z); return [Math.min(...x) - 8, Math.max(...x) + 8, Math.min(...z) - 8, Math.max(...z) + 8] as const; });
  // Woods come in big squares; round their corners off.
  const shady = new Float32Array(257 * 257);
  for (let j = 0; j <= 256; j++) for (let i = 0; i <= 256; i++) { const x = LAND.x0 + (i / 256) * LAND.size, z = LAND.z0 + (j / 256) * LAND.size; let n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (wooded(x + a * 7, z + b * 7)) n += 1 / 9; shady[j * 257 + i] = n; }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const p = { x: LAND.x0 + ((i + 0.5) / N) * LAND.size, z: LAND.z0 + ((j + 0.5) / N) * LAND.size }, o = (j * N + i) * 4;
    let inside = -8;
    FIELDS.forEach((f, k) => { const b = boxes[k]!; if (p.x > b[0] && p.x < b[1] && p.z > b[2] && p.z < b[3]) inside = Math.max(inside, depthIn(f, p)); });
    data[o] = half(inside); data[o + 1] = half(depthInRoad(p)); data[o + 2] = half(shady[(j >> 2) * 257 + (i >> 2)]!); data[o + 3] = half(-8);
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** The farmyard, painted once at startup: r = bare dirt, g = under a building, a = lawn. */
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
  const soft = (d: number, edge: number): number => Math.max(0, Math.min(1, 0.5 - d / edge));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = YARD.x0 + ((i + 0.5) / W) * (YARD.x1 - YARD.x0), z = YARD.z0 + ((j + 0.5) / H) * (YARD.z1 - YARD.z0);
    const yard = Math.min(
      box(x, z, -42, -24, 20, 13, 7), box(x, z, -62, -32, 9, 5, 3), box(x, z, -38, -38, 9, 5, 2),
      line(x, z, [[-49, -61], [-49, -30]], 2.6), line(x, z, [[-32, -22], [-20, -12], [-8, -9], [10, -9]], 2.4),
      line(x, z, [[-40, -14], [-54, 0], [-51, 8], [-32, 8], [-21, 1]], 2.3), line(x, z, [[-54, 0], [-58, 12]], 1.6), line(x, z, [[-62, -14], [-46, -13]], 3.2),
    );
    const o = (j * W + i) * 4;
    data[o] = 255 * soft(yard, 3);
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
  private readonly middle = { value: new THREE.Vector2() };
  private readonly curls: { curl: Curl; travelled: number; last: Pose | null; bite: number }[] = [];
  private readonly land = landMap();
  private built = -1;

  constructor(renderer: THREE.WebGLRenderer, tractors: number) {
    this.traces = new Traces(renderer);
    traced.tLand.value = this.land;
    this.soilMaps = { soil: bakeSoil(renderer), now: this.now };
    this.field = buildField(this.soilMaps, this.middle);
    for (let i = 0; i < tractors; i++) this.curls.push({ curl: new Curl(this.soilMaps), travelled: 0, last: null, bite: 0 });
    this.group.add(this.field, ...this.curls.map((c) => c.curl.mesh));
    this.buildTop();
  }

  private buildTop(): void {
    const m = new THREE.MeshStandardMaterial({ roughness: 1 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, traced, shade, { tPlan: { value: this.plan } });
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xz;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", /* glsl */ `#include <common>
        varying vec2 vW; uniform sampler2D tPlan; uniform float uWet; ${NOISE} ${TRACE} ${COUNTRY}
        const vec2 Y0 = vec2(${YARD.x0.toFixed(1)}, ${YARD.z0.toFixed(1)}), YS = vec2(${(YARD.x1 - YARD.x0).toFixed(1)}, ${(YARD.z1 - YARD.z0).toFixed(1)});
        vec2 slope; float gloss;
        // Straw lying every which way, thinning to its average color from afar.
        float straw(vec2 p, float f){ float s = 0.0; p += (vec2(vnoise(p * 2.3), vnoise(p * 2.3 + 17.0)) - 0.5) * 0.22; for (int i = 0; i < 4; i++) { float a = float(i) * 0.83 + 0.25; vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * p; s = max(s, smoothstep(0.62, 0.8, vnoise(vec2(q.x * f * 0.14, q.y * f) + float(i) * 9.0))); }
          return mix(0.3, s, 1.0 - smoothstep(0.25, 0.8, f * length(fwidth(p)))); }
        // Loose stones: x is how much stone is here, y its shade. Fades out from afar.
        vec2 stones(vec2 p, float cover){ vec2 c = floor(p), f = fract(p); vec2 best = vec2(0.0, 0.5);
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)); float h = hash21(c + g);
            if (h > cover) continue;
            vec2 o = vec2(hash21(c + g + 7.7), hash21(c + g + 3.1)) * 0.8 + 0.1; vec2 q = g + o - f; float a = h * 40.0; q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q; q.x *= 1.5;
            float m = 1.0 - smoothstep(0.24, 0.32, length(q) / (0.5 + 1.0 * hash21(c + g + 1.9))); if (m > best.x) best = vec2(m, hash21(c + g + 5.3)); }
          return vec2(best.x * (1.0 - smoothstep(0.25, 0.7, length(fwidth(p)))), best.y); }
        // Bump detail fades as it gets too small to see, instead of shimmering.
        vec2 grit(float freq, float amp){ float e = 0.35 / freq; float k = 1.0 - smoothstep(0.12, 0.45, freq * length(fwidth(vW)));
          float a = vnoise(vW * freq);
          return k * amp * vec2(vnoise((vW + vec2(e, 0.0)) * freq) - a, vnoise((vW + vec2(0.0, e)) * freq) - a) / e; }`)
        .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        vec4 land = landAt(vW); float inside = land.r;
        if (inside > 0.72) discard; // the field itself is drawn by soilart.ts
        vec2 inYard = min(vW - Y0, Y0 + YS - vW); float rim = min(inYard.x, inYard.y);
        vec4 plan = texture2D(tPlan, (vW - Y0) / YS) * step(0.0, rim);
        aim(vW); float trk = min(1.0, traceGrad(vW, dFdx(vW), dFdy(vW)).b);
        float n1 = fbm(vW * 0.07), n2 = fbm(vW * 0.45 + 9.0), n3 = vnoise(vW * 3.2), n4 = vnoise(vW * 9.0);
        gloss = 0.0;

        slope = grit(2.2, 0.05) + grit(7.0, 0.02);

        vec2 st = stones(vW * 7.0, 0.35 + 0.3 * n2), st2 = stones(vW * 15.0 + 4.0, 0.5);

        float road = smoothstep(-0.3, 0.3, land.g + (n3 - 0.5) * 0.6);
        vec3 gravel = ${lin("#a9a294")} * (0.86 + 0.16 * vnoise(vW * 14.0) + 0.2 * (stones(vW * 9.0, 0.8).y - 0.5)) * (0.9 + 0.12 * cos((land.g - 2.7) * 3.4)) * (1.0 - 0.12 * trk);

        // Gravel worn in around the buildings you put up.
        float pad = smoothstep(-0.9, 0.7, land.a + (n2 - 0.5) * 1.6 + (n3 - 0.5) * 0.5);
        slope *= 1.0 - road * 0.6;

        // A scuffed lip of bare dirt where grass meets the field.
        float lip = smoothstep(-1.3, 0.1, inside + (n2 - 0.5) * 1.6 + (n3 - 0.5) * 0.6);
        // Grass over bare earth, dead or green by the season.
        vec3 dead = mix(${lin("#5b5236")}, ${lin("#857450")}, smoothstep(0.3, 0.7, n1 * 0.6 + n2 * 0.5));
        dead = mix(dead, ${lin("#565a35")}, plan.a * 0.55 + 0.2 * smoothstep(0.5, 0.7, n1));
        dead = mix(dead, mix(${lin("#46562a")}, ${lin("#6f7a3c")}, smoothstep(0.3, 0.7, n1 * 0.6 + n2 * 0.5)), uGreen);
        dead = mix(dead * 0.55, dead * 1.25, straw(vW, 24.0) * 0.6 + n4 * 0.4);
        dead = mix(dead, ${lin("#4d3e2b")}, clamp(smoothstep(0.56, 0.72, n2) * 0.55 + trk * 0.8, 0.0, 1.0));
        // Yard: packed, rutted, stony.
        vec3 yd = mix(${lin("#8d7a60")}, ${lin("#6b5a45")}, n2) * (0.72 + 0.3 * n3 + 0.2 * n4);
        yd = mix(yd, mix(${lin("#6a6154")}, ${lin("#a89c88")}, st.y), st.x * 0.7); yd = mix(yd, mix(${lin("#5c5345")}, ${lin("#9a8d78")}, st2.y), st2.x * 0.6);
        yd = mix(yd, ${lin("#4a3b2b")} * (0.8 + 0.4 * n4), uWet * (0.55 + 0.35 * n2)); yd *= 1.0 - trk * 0.32;
        vec3 col = mix(dead, yd, smoothstep(0.25, 0.7, plan.r + (n2 - 0.5) * 0.7 + (n3 - 0.5) * 0.35));
        col = mix(col, yd, pad);
        col = mix(col, mix(${lin("#514130")}, ${lin("#7d6a50")}, n3) * (0.7 + 0.5 * n4) * (1.0 - 0.45 * uWet), lip * 0.85);
        // Standing water in the low spots and wheel ruts.
        float low = fbm(vW * 0.17 + 31.0) * 0.93 + 0.045 * n3 + trk * 0.1;
        float pool = uWet * smoothstep(0.575, 0.592, low) * smoothstep(0.55, 0.9, plan.r) * (1.0 - pad) * (1.0 - lip);
        float damp = uWet * smoothstep(0.42, 0.575, low) * plan.r;
        col = mix(col * (1.0 - 0.5 * damp), mix(${lin("#2a231b")}, ${lin("#7d8486")}, 0.35 + 0.45 * n2), pool);
        slope += grit(5.0, 0.05) + grit(13.0, 0.025); slope *= 1.0 - pool;
        gloss = max(max(gloss, uWet * 0.32), pool * 0.93);
        // The yard runs out into the real land around it: the photo from a distance, grass and earth up close.
        float home = smoothstep(0.5, 11.0, rim + (n2 - 0.5) * 9.0);
        vec3 wild = country(vW); float near_ = 1.0 - smoothstep(0.03, 0.16, length(fwidth(vW)));
        wild = mix(wild, dead * clamp(dot(wild, vec3(0.33)) / 0.1, 0.55, 1.5) * mix(vec3(1.0), wild / max(dot(wild, vec3(0.33)), 0.01), 0.6), near_ * 0.62);
        wild = mix(wild, mix(${lin("#3d2f20")}, ${lin("#6e5638")}, n4 * 0.6 + n3 * 0.4), smoothstep(0.3, 0.9, land.b) * 0.7);
        wild = mix(wild, ${lin("#4d3e2b")} * (1.0 - 0.35 * uWet), trk * 0.6) * (1.0 - 0.22 * uWet);
        col = mix(wild, col, max(max(lip * 0.85, home), pad));
        col = mix(col, gravel * mix(vec3(0.72, 0.7, 0.66), vec3(0.42, 0.4, 0.37), uWet), road);
        slope *= mix(near_, 1.0, max(home, pad));
        diffuseColor.rgb = col;`)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = 1.0 - gloss;")
        .replace("#include <normal_fragment_maps>", "normal = normalize((viewMatrix * vec4(normalize(vec3(-slope.x, 1.0, -slope.y)), 0.0)).xyz);");
      soften(s);
    };
    const top = new THREE.Mesh(new THREE.PlaneGeometry(PHOTO.size, PHOTO.size).rotateX(-Math.PI / 2), m);
    top.position.set(PHOTO.x0 + PHOTO.size / 2, 0, PHOTO.z0 + PHOTO.size / 2);
    top.receiveShadow = true;
    this.group.add(top);
  }

  /** Catch up with what the machines did. (x, z) is where the camera is looking. */
  update(farm: Farm, x: number, z: number): void {
    this.now.value = farm.clock;
    this.traces.update(farm.marks, x, z, this.now.value);
    this.middle.value.set(Math.round(x / MESH_JUMP) * MESH_JUMP, Math.round(z / MESH_JUMP) * MESH_JUMP);

    if (farm.built !== this.built) { this.built = farm.built; this.clearGround(farm); }

    farm.tractors.forEach((t, i) => {
      const c = this.curls[i]!, p = t.pose, moved = c.last ? (p.x - c.last.x) * Math.cos(p.h) + (p.z - c.last.z) * Math.sin(p.h) : 0;
      c.last = { ...p };
      c.travelled += moved;
      c.bite += ((t.cutting === "plow" ? 1 : 0) - c.bite) * Math.min(1, Math.abs(moved) * 1.6);
      c.curl.update(p, t.plow?.side ?? 0, !t.plow || t.plow.lift > 0.5 ? 0 : c.bite, c.travelled);
    });
  }

  /** Gravel instead of grass where buildings stand and machines pull up to them. */
  private clearGround(farm: Farm): void {
    const data = this.land.image.data as unknown as Uint16Array, dot = LAND.size / MAP_N;
    for (let o = 3; o < data.length; o += 4) data[o] = half(-8);
    const deep = new Map<number, number>();
    for (const b of farm.buildings) {
      if (b.fixed && b.kind !== "elevator") continue;
      // The elevator's gravel runs out to the road.
      const k = KINDS[b.kind], area: typeof k.area = b.fixed ? [k.area[0], k.area[1], k.area[2] + 15, k.area[3]] : k.area, r = Math.hypot(area[2] - area[0], area[3] - area[1]) + 8;
      for (let j = Math.floor((b.z - r - LAND.z0) / dot); j <= (b.z + r - LAND.z0) / dot; j++) for (let i = Math.floor((b.x - r - LAND.x0) / dot); i <= (b.x + r - LAND.x0) / dot; i++) {
        if (i < 0 || j < 0 || i >= MAP_N || j >= MAP_N) continue;
        const d = depthInBox(b, area, LAND.x0 + (i + 0.5) * dot, LAND.z0 + (j + 0.5) * dot), n = j * MAP_N + i;
        if (d > (deep.get(n) ?? -8)) { deep.set(n, d); data[n * 4 + 3] = half(d); }
      }
    }
    this.land.needsUpdate = true;
  }
}
