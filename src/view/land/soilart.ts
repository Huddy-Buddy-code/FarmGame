/**
 * Soil up close.
 *
 * One seamless square of broken earth and straw is worked out at startup, then
 * laid over the fields. The maps in trace.ts hold the big shapes, where the
 * furrows and slices are; this holds the clods and crumbs that sit on them.
 */
import * as THREE from "three";
import { BIG_BOTTOMS, BOTTOMS, FURROW } from "../../game/config";
import { FIELDS } from "../../game/land/land";
import { CORN_GL, cornIs } from "../plants/corn";
import { WEED_GL, weedsAre } from "../plants/weeds";
import { NOISE } from "../kit";
import { shade } from "../sky/looks";
import { SNOW_GL, lying } from "./snow";
import { scatter } from "../plants/scatter";
import { Pieces } from "../seen";
import { BEND, TRACE, traced } from "./trace";
import { soften } from "../plants/treeshade";

/** Size of the seamless square, in meters. */
const TILE = 3.2;
const TIME_UNIT = 1000;
/** How much drier planted ground looks than its age, in those units. */
const SEEDBED = "0.34";
export const lin = (hex: string): string => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };

/** r = clod height, g = shade of each clod, b = straw (0 none, brighter is paler), a = fine grain. */
export function bakeSoil(r: THREE.WebGLRenderer): THREE.Texture {
  const rt = new THREE.WebGLRenderTarget(2048, 2048, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
  const m = new THREE.ShaderMaterial({
    depthTest: false, blending: THREE.NoBlending,
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: /* glsl */ `varying vec2 vUv;
      vec4 h4(vec2 p, float n, float s){ p = mod(p, n) + s * 17.31; vec4 q = fract(vec4(p.xyx, p.y) * vec4(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
      float vn(vec2 p, float n, float s){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h4(i, n, s).x, h4(i + vec2(1, 0), n, s).x, f.x), mix(h4(i + vec2(0, 1), n, s).x, h4(i + vec2(1, 1), n, s).x, f.x), f.y); }
      // Broken lumps: flat-ish faces tipped at odd angles, with gaps between. x = height, y = shade.
      vec2 lumps(vec2 uv, float n, float s, float keep){ vec2 p = uv * n; p += (vec2(vn(p * 2.0, n * 2.0, s + 5.0), vn(p * 2.0, n * 2.0, s + 6.0)) - 0.5) * 0.5;
        vec2 c = floor(p), f = fract(p), at = vec2(0.0); float d1 = 9.0, d2 = 9.0; vec4 id = vec4(0.0);
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)); vec4 h = h4(c + g, n, s); vec2 o = g + 0.1 + 0.8 * h.xy - f; float d = dot(o, o);
          if (d < d1) { d2 = d1; d1 = d; id = h; at = o; } else if (d < d2) d2 = d; }
        d1 = sqrt(d1); d2 = sqrt(d2);
        float edge = smoothstep(0.02, 0.32, d2 - d1), tip = dot(at, vec2(cos(id.z * 6.28), sin(id.z * 6.28))) * 0.7;
        return vec2(step(id.w, keep) * edge * clamp(0.35 + 0.65 * id.z + tip, 0.0, 1.0) * (1.0 - 0.55 * d1), id.x); }
      // Scattered stalks and leaf. x = how surely it's straw, y = its paleness.
      vec2 stalks(vec2 uv, float n, float s, float len, float wid, float keep){ vec2 p = uv * n, c = floor(p), f = fract(p), best = vec2(0.0);
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)); vec4 h = h4(c + g, n, s); if (h.w > keep) continue;
          vec2 o = f - g - h.xy; float a = h.z * 6.28; o = mat2(cos(a), -sin(a), sin(a), cos(a)) * o; o.y += o.x * o.x * (h.x - 0.5) * 0.3; float l = len * (0.18 + 0.82 * h.y * h.y);
          float in_ = (1.0 - smoothstep(wid * 0.75, wid, abs(o.y))) * (1.0 - smoothstep(l * 0.94, l, abs(o.x)));
          float tone = (0.42 + 0.58 * fract(h.w * 57.0)) * (0.78 + 0.22 * smoothstep(-wid, wid, o.y)) * (0.86 + 0.14 * step(0.25, fract(o.x * 9.0 + h.x)));
          if (in_ > 0.4) best = vec2(in_, tone); }
        return best; }
      void main(){
        vec2 a = lumps(vUv, 9.0, 1.0, 0.75), b = lumps(vUv, 21.0, 2.0, 0.85), c = lumps(vUv, 48.0, 3.0, 0.9), d = lumps(vUv, 110.0, 4.0, 0.9);
        float fine = vn(vUv * 256.0, 256.0, 7.0) * 0.6 + vn(vUv * 512.0, 512.0, 8.0) * 0.4;
        float under = 0.1 + 0.2 * vn(vUv * 6.0, 6.0, 9.0), h = under; vec2 pick = vec2(under, 0.5);
        // Bigger lumps ride on top of smaller ones.
        vec2 l[4]; l[0] = vec2(under + d.x * 0.16, d.y); l[1] = vec2(under + c.x * 0.3, c.y); l[2] = vec2(under + b.x * 0.48 + d.x * 0.04, b.y); l[3] = vec2(under + a.x * 0.7 + c.x * 0.06, a.y);
        for (int i = 0; i < 4; i++) if (l[i].x > pick.x) pick = l[i];
        h = pick.x + (fine - 0.5) * 0.07;
        vec2 s = stalks(vUv, 9.0, 11.0, 0.8, 0.045, 0.45), t = stalks(vUv, 19.0, 12.0, 0.8, 0.05, 0.6), u = stalks(vUv, 44.0, 13.0, 0.8, 0.075, 0.7), w = stalks(vUv, 13.0, 14.0, 0.42, 0.11, 0.35), y = stalks(vUv, 80.0, 15.0, 0.7, 0.12, 0.6);
        float straw = 0.0; if (y.x > 0.5) straw = y.y * 0.7; if (u.x > 0.5) straw = u.y * 0.85; if (w.x > 0.5) straw = w.y * 0.95; if (t.x > 0.5) straw = t.y; if (s.x > 0.5) straw = s.y;
        gl_FragColor = vec4(clamp(h, 0.0, 1.0), pick.y, straw, fine);
      }`,
  });
  const scene = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  quad.frustumCulled = false;
  scene.add(quad);
  r.setRenderTarget(rt);
  r.render(scene, new THREE.Camera());
  r.setRenderTarget(null);
  return rt.texture;
}

/** Height of field ground, big shapes only, pressed down under wheels. */
const FIELD_HEIGHT = /* glsl */ `
  float settle(vec4 f){ float pk = min(f.b, 1.0), pl = smoothstep(0.3, 0.7, f.g); return mix(f.r, -0.035 + (pk - 0.72) * 0.11, smoothstep(0.12, 0.5, pk) * 0.92 * pl) - (1.0 - pl) * pk * 0.012; }
  float ground(vec2 w, float lod){ return settle(trace(w, lod)); }`;

/** Colors of turned earth, shared by the field, loose clods and the soil on the blades. */
const EARTH = /* glsl */ `uniform float uNow, uWet;
  vec3 earth(float turned, float high, float tone, float grain, out float moist){
    float age = max(uNow - turned, 0.0) * ${TIME_UNIT.toFixed(1)};
    float dry = (1.0 - exp(-age / 260.0)) * (0.3 + 0.7 * high) * (1.0 - 0.85 * uWet);
    moist = 1.0 - dry;
    vec3 c = mix(mix(${lin("#241c14")}, ${lin("#362a1f")}, tone), mix(${lin("#4b4032")}, ${lin("#6b5e49")}, tone), dry);
    return c * (0.72 + 0.5 * grain) * (1.0 - 0.3 * uWet);
  }`;

export interface SoilMaps { soil: THREE.Texture; now: { value: number } }

/** The highest a ridge of soil gets, in meters. */
const TALLEST = "0.42";

/** Finest spacing of the ground mesh, and how many steps it reaches each way before doubling. */
const STEP = 0.105, REACH = 192, RINGS = 3;
/** The mesh moves in jumps this big, so its corners always land on the same spots. */
export const MESH_JUMP = STEP * 2 ** RINGS;

/** A sheet that's fine in the middle and coarser outward. y holds each corner's ring. */
function sheet(): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  for (let ring = 0; ring < RINGS; ring++) {
    const s = 2 ** ring, inner = ring ? REACH / 2 : 0, base = pos.length / 3, n = REACH * 2 + 1;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pos.push((i - REACH) * s, ring, (j - REACH) * s);
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      if (inner && Math.max(Math.abs(i + 0.5 - REACH), Math.abs(j + 0.5 - REACH)) < inner) continue;
      const a = base + j * n + i;
      idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  }
  // Beyond that no furrows show, only the lie of the land: bigger and bigger squares. Each ring starts a square early and tucks under the one inside it.
  const HALF = 24;
  let e = REACH * 2 ** (RINGS - 1);
  for (let ring = 0; ring < 5; ring++, e *= 2) {
    const s = e / HALF, base = pos.length / 3, n = HALF * 4 + 1;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pos.push((i - HALF * 2) * s, Math.max(Math.abs(i - HALF * 2), Math.abs(j - HALF * 2)) < HALF ? RINGS + 1 : RINGS, (j - HALF * 2) * s);
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      if (Math.max(Math.abs(i + 0.5 - HALF * 2), Math.abs(j + 0.5 - HALF * 2)) < HALF - 1) continue;
      const a = base + j * n + i;
      idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  }
  // Then four big sides out to the horizon.
  const f = 90000, base = pos.length / 3;
  for (const [x, z] of [[-e, -e], [e, -e], [e, e], [-e, e], [-f, -f], [f, -f], [f, f], [-f, f]] as const) pos.push(x, RINGS, z);
  for (let k = 0; k < 4; k++) { const a = base + k, b = base + ((k + 1) % 4); idx.push(a + 4, a, b + 4, b + 4, a, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  return g;
}

/** Every field, as real, shaped ground. One sheet that follows the camera; `at` is its middle. */
export function buildField(maps: SoilMaps, at: { value: THREE.Vector2 }): THREE.Mesh {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, traced, cornIs, weedsAre, lying, { uMid: at, tSoil: { value: maps.soil }, uNow: maps.now, uWet: shade.uWet, uSnow: shade.uSnow, uSun: shade.uSun, uDay: shade.uDay });
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nvarying vec3 vW; varying vec2 vTip; uniform vec2 uMid; ${TRACE} ${FIELD_HEIGHT}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        // Toward a ring's outer edge, in-between corners slide onto the next ring's, so no cracks open.
        float cell = exp2(position.y); vec2 g = position.xz / cell; float out_ = max(abs(g.x), abs(g.y)) / ${REACH.toFixed(1)};
        g -= mod(g, 2.0) * smoothstep(0.8, 0.97, out_) * step(position.y, ${(RINGS - 1).toFixed(1)} - 0.5);
        vec2 at = uMid + g * cell * ${STEP}; aim(at);
        float flat_ = position.y > ${(RINGS - 1).toFixed(1)} - 0.5 ? smoothstep(0.98, 0.8, position.y > ${RINGS.toFixed(1)} - 0.5 ? 1.0 : out_) : 1.0;
        transformed = vec3(at.x, 0.012 + ground(at, 1.0 + position.y) * smoothstep(0.6, 1.2, landAt(at).r) * flat_ - 0.3 * step(${RINGS.toFixed(1)} + 0.5, position.y), at.y);
        vW = transformed + vec3(0.0, highAt(at), 0.0); vTip = tipAt(at);`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", /* glsl */ `#include <common>
      varying vec3 vW; varying vec2 vTip; uniform sampler2D tSoil; uniform vec3 uSun; uniform float uDay, uSnow; ${NOISE} ${TRACE} ${FIELD_HEIGHT} ${EARTH} ${CORN_GL} ${WEED_GL} ${SNOW_GL}
      const mat2 TURN = mat2(0.8, -0.6, 0.6, 0.8);
      float lodS; float amp;
      // Two layers of the same square, one turned and shrunk, so the repeat never shows.
      float clod(vec2 p, float lod){ return 0.62 * textureLod(tSoil, p / ${TILE.toFixed(1)}, lod).r + 0.38 * textureLod(tSoil, TURN * p / 2.1 + 0.37, lod + 0.6).r; }
      float relief(vec2 p){ return ground(p, 0.0) + (amp > 0.0 ? amp * clod(p, lodS) : 0.0); }
      vec2 slopeAll; float roughV; float sunlit; float nook; float roofed;`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        vec2 w0 = vW.xz, dx = dFdx(w0), dy = dFdy(w0); float px = max(length(dx), length(dy)), inside = landAt(w0).r;
        if (inside < 0.42 * vnoise(w0 * 0.9) + 0.2 * vnoise(w0 * 5.0) + 0.08 * vnoise(w0 * 19.0)) discard;
        aim(w0);
        lodS = max(0.0, log2(px * 2048.0 / ${TILE.toFixed(1)}) - 0.5);
        vec4 f0 = traceGrad(w0, dx, dy); float pl0 = smoothstep(0.3, 0.7, f0.g), press = smoothstep(0.15, 0.7, f0.b), bed = smoothstep(2.2, 2.8, f0.g);
        amp = mix(0.03 * (1.0 - smoothstep(0.02, 0.06, uDeep)), 0.15 * (1.0 - 0.75 * press) * (1.0 - 0.55 * bed), pl0) * (1.0 - smoothstep(0.03, 0.12, px));
        // Slide each spot to where the eye really meets the clods.
        vec3 V = normalize(cameraPosition - vW); vec2 run = V.xz / max(V.y, 0.25) * amp, p = w0; float t = 0.0, was = 0.0, gapWas = 0.0;
        if (amp > 0.004) for (int i = 0; i < 12; i++) { float gap = (1.0 - t) - clod(w0 - run * t, lodS);
          if (gap <= 0.0) { t = mix(was, t, gapWas / max(gapWas - gap, 1e-4)); break; } was = t; gapWas = gap; t += 1.0 / 12.0; }
        p = w0 - run * min(t, 1.0);

        vec4 f = traceGrad(p, dx, dy); f.b = min(f.b, 1.0); vec4 s1 = textureGrad(tSoil, p / ${TILE.toFixed(1)}, dx / ${TILE.toFixed(1)}, dy / ${TILE.toFixed(1)}), s2 = textureGrad(tSoil, TURN * p / 2.1 + 0.37, TURN * dx / 2.1, TURN * dy / 2.1);
        float plowed = smoothstep(0.3, 0.7, f.g), big = settle(f), lump = 0.62 * s1.r + 0.38 * s2.r, tone = mix(s1.g, s2.g, 0.4), grain = mix(s1.a, s2.a, 0.5);
        float patchy = fbm(p * 0.6 + 7.0), afar = smoothstep(0.03, 0.14, px);
        // Round the edge, everything runs with the edge.
        float deep = landAt(p).r; vec2 run_ = deep < ${BEND.toFixed(1)} ? vec2(p.x + p.y, deep) : p;
        // How the ground lies: slow swells, long streaks the way the machines run, and only a little cloudiness.
        float swell = vnoise(mat2(0.9, 0.44, -0.44, 0.9) * p * vec2(0.008, 0.017) + 11.0) * 0.6 + vnoise(p * 0.03 + 5.0) * 0.4, streak = vnoise(run_ * vec2(0.012, 0.33)) * 0.6 + vnoise(run_ * vec2(0.03, 0.9) + vec2(9.0, 0.0)) * 0.4;
        float cloudy = fbm(p * 0.09), calm = 0.5 + (cloudy - 0.47) * 0.35 + (swell - 0.5) * 0.4 + (streak - 0.5) * 0.35, broad = mix(cloudy, calm, max(afar, 1.0 - plowed));

        // Turned earth: dark where it's fresh or low, pale where sun and wind reach it.
        float moist; float high = clamp(smoothstep(-0.14, 0.17, big) * 0.65 + lump * 0.75 + (broad - 0.5) * 0.7, 0.0, 1.0);
        // A seedbed is worked so fine it dries almost at once, so one pass hardly differs from the next.
        vec3 soil = earth(f.a - ${SEEDBED} * bed, high, clamp(tone * 0.7 + broad * 0.5, 0.0, 1.0), grain, moist);
        soil = mix(soil, soil * vec3(0.66, 0.64, 0.63), press);
        float s1in = smoothstep(0.12, 0.3, s1.b), s2in = smoothstep(0.12, 0.3, s2.b), far = smoothstep(0.012, 0.05, px);
        s1in = mix(s1in, s1.b * 1.35, far); s2in = mix(s2in, s2.b * 1.35, far);
        float some = clamp((f.g - 1.0) * 1.5, 0.0, 1.0) * (1.0 - bed) + 0.16 * smoothstep(0.5, 0.7, patchy);
        vec3 stalk1 = mix(${lin("#645333")}, ${lin("#c4ad7a")}, mix(s1.b, 0.62, far)), stalk2 = mix(${lin("#584b31")}, ${lin("#a89566")}, mix(s2.b, 0.62, far));
        soil = mix(soil, stalk1 * 0.82, clamp(s1in * some, 0.0, 1.0) * 0.95);

        // Stubble ground: crusted soil under a mat of stalks and leaf, thinner between rows.
        vec4 corn = cornAt(p); float often = 7.854 * (1.0 + 3.0 * wheaty), blur = 1.0 / (1.0 + 3.0 * wheaty);
        float row = 0.5 + 0.5 * cos((run_.y - 0.4) * often + (patchy - 0.5) * 1.2) * (1.0 - smoothstep(0.12 * blur, 0.32 * blur, px));
        // Wheat leaves clean, bright straw.
        vec3 straw = mix(vec3(1.0), vec3(1.26, 1.16, 0.96), wheaty); stalk1 *= straw; stalk2 *= straw;
        vec3 crust = mix(${lin("#493d2b")}, ${lin("#716247")}, clamp(tone * 0.5 + lump * 0.6 + (broad - 0.5), 0.0, 1.0)) * (0.7 + 0.5 * grain) * (1.0 - 0.45 * uWet);
        // Fresh behind the combine it's all husks and leaf. A winter rots most of that away.
        float husks = min(corn.w, 1.0) * (1.0 - 0.45 * smoothstep(0.2, 0.7, f.b));
        crust = mix(crust, mix(${lin("#8d744a")}, ${lin("#c9b07c")}, clamp(grain * 0.7 + (patchy - 0.35), 0.0, 1.0)) * straw * (0.55 + 0.6 * lump), husks * (0.42 + 0.3 * row));
        float cover = clamp(0.75 * husks + 0.36 + 0.5 * row - 0.2 + ((patchy - 0.5) * 2.4 + (broad - 0.5) * 1.2) * (1.0 - 0.6 * smoothstep(0.03, 0.2, px)) + (vnoise(p * 3.1) - 0.5) * 0.7, 0.04, 1.0) * (1.0 - 0.6 * smoothstep(0.2, 0.7, f.b));
        vec2 off = -uSun.xz * 0.012; float under = max(smoothstep(0.12, 0.3, textureLod(tSoil, (p - off) / ${TILE.toFixed(1)}, lodS).b), smoothstep(0.12, 0.3, textureLod(tSoil, TURN * (p - off) / 2.1 + 0.37, lodS).b));
        crust *= 1.0 - 0.5 * under * cover * (1.0 - far);
        vec3 mat_ = mix(crust, stalk2 * 0.86, clamp(s2in * (0.12 + cover * 1.1), 0.0, 1.0));
        mat_ = mix(mat_, stalk1 * (0.95 + 0.3 * husks), clamp(s1in * (0.02 + cover * 1.15), 0.0, 1.0));
        // Each pass of the combine leaves its own band, and the ends of the field are run over crosswise.
        float band = (step(0.5, fract(p.y / 12.8)) - 0.5) * smoothstep(0.02, 0.1, px) * (1.0 - smoothstep(0.8, 3.0, px)), ends = smoothstep(${(BEND + 1.2).toFixed(1)}, ${BEND.toFixed(1)}, inside);
        mat_ *= (0.8 + 0.35 * broad) * (1.0 + 0.07 * band * (1.0 - ends) - 0.05 * ends) * (1.0 - 0.22 * f.b) * (1.0 - 0.3 * uWet);
        float lip = 1.0 - smoothstep(0.3, 2.2, inside + (patchy - 0.5) * 2.0);
        mat_ = mix(mat_, crust, lip * 0.7);
        // Weeds between the rows, once they're too small to see one by one.
        vec2 weed = weedAt(p); if (bed > 0.0 && weed.x + weed.y > 0.0) { float much = weed.x + weed.y, tuft = vnoise(p * 0.13) * 0.22 + vnoise(p * 1.1 + 4.0) * 0.43 + vnoise(p * 3.7) * 0.35;
          soil = mix(soil, weedColor(tone, weed.y / much) * 0.82, bed * (1.0 - 0.5 * press) * smoothstep(0.02, 0.09, px) * clamp(much * smoothstep(0.72 - 0.45 * much, 0.85 - 0.3 * much, tuft + 0.12) * 0.9 + 0.12 * much, 0.0, 0.8)); }
        // Under corn it's shaded; from high up, the corn is painted on.
        float up_ = closes(corn.x), shut = smoothstep(0.3, 1.7, up_); roofed = bed * max(smoothstep(0.3, 1.0, up_), smoothstep(0.05, 0.2, up_) * smoothstep(0.06, 0.2, px)); float line = 0.5 + 0.5 * cos((run_.y - 0.4) * often), thin = 1.0 - smoothstep(0.1 * blur, 0.35 * blur, px);
        line = mix(mix(0.4, 0.7, wheaty), pow(line, 3.0 - 2.0 * wheaty), thin);
        vec3 leafy = vec3(0.0); if (bed > 0.0 && up_ > 0.03) { vec2 look = cornLook(p, corn); leafy = cornFar(corn, cornTone(p, corn.y)) * cornTint(look, corn.y) * (1.0 - 0.3 * cornLaid(p, corn.w)); }
        soil = mix(soil, mix(soil * 0.45, leafy * 0.42, 0.65), shut * bed); // light comes down through the leaves in their color
        soil = mix(soil, leafy * mix(1.0, 0.75 + 0.3 * line, shut), bed * smoothstep(0.03, 0.2, up_) * mix(line * smoothstep(0.03, 0.12, px) * min(1.0, 0.35 + up_), smoothstep(mix(0.12, 0.04, wheaty), mix(0.3, 0.1, wheaty), px), shut));
        diffuseColor.rgb = mix(mat_, soil, plowed);

        // Lie of the ground, from its true height on every side.
        float e1 = max(0.03, px), e2 = max(0.005, px * 0.8);
        slopeAll = vec2(ground(p + vec2(e1, 0.0), 0.0) - ground(p - vec2(e1, 0.0), 0.0), ground(p + vec2(0.0, e1), 0.0) - ground(p - vec2(0.0, e1), 0.0)) / (2.0 * e1);
        if (amp > 0.0) slopeAll += amp * vec2(clod(p + vec2(e2, 0.0), lodS) - clod(p - vec2(e2, 0.0), lodS), clod(p + vec2(0.0, e2), lodS) - clod(p - vec2(0.0, e2), lodS)) / (2.0 * e2) * 0.8;

        // Clods and ridges throw their own shadows across the soil.
        float h0 = relief(p), climb = uSun.y / max(length(uSun.xz), 0.05), dark = 0.0; vec2 toSun = normalize(uSun.xz);
        // Nothing out there stands higher than this, so past where the light clears it there's no shade to find.
        float most = ${TALLEST} + amp - h0;
        // Nor is any wanted under a crop that hides the soil, or from so high up that flat ground has nothing on it to throw one.
        float painted = shut * bed * smoothstep(0.05, 0.18, px), reach = 0.018 + px * 0.5; if (painted < 0.99 && (amp > 0.0 || plowed > 0.01) && (uDeep < 0.06 || plowed > 0.01)) for (int i = 0; i < 11; i++) { if (dark >= 1.0 || reach * climb > most) break; dark = max(dark, (relief(p + toSun * reach) - h0 - reach * climb) / (0.012 + reach * 0.16)); reach *= 1.46; }
        sunlit = 1.0 - clamp(dark, 0.0, 1.0) * mix(0.5, 1.0, plowed);
        nook = mix(1.0, (0.42 + 0.58 * smoothstep(-0.19, 0.06, big)) * (0.45 + 0.75 * smoothstep(0.08, 0.6, lump)), plowed);
        // Freshly sheared faces have a wet shine before they dry.
        roughV = mix(0.96, 0.6, plowed * moist * moist * smoothstep(0.35, 0.65, tone) * (1.0 - 0.6 * far)); roughV = mix(roughV, 0.45, uWet * plowed * 0.5);

        // Rain lies in the bottoms of the furrows.
        float pool = uWet * plowed * smoothstep(-0.1, -0.135, big + lump * 0.05) * smoothstep(0.42, 0.55, patchy * 0.5 + broad * 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${lin("#4a4a44")}, pool * 0.8); slopeAll *= 1.0 - pool; roughV = mix(roughV, 0.08, pool); sunlit = mix(sunlit, 1.0, pool);
        sunlit = mix(sunlit, 1.0, painted); nook = mix(nook, 1.0, painted); slopeAll *= 1.0 - painted;
        // Snow fills the furrows and lies between the rows, with the ridges and stalks standing out of it.
        if (uSnow > 0.0) {
          float lies = 0.14 * patchy + 0.08 * broad + 0.12 * streak + plowed * (1.0 - bed) * 0.95 * smoothstep(-0.06, 0.2, big + lump * 0.08) + 0.16 * lump + (1.0 - plowed) * mix(0.75 * max(row, max(s1in, s2in)), 0.68, far) + 0.18 * f.b * (1.0 - uSnow), swept = drifted(p, px), press = pressed(p, dx, dy);
          float snow_ = smoothstep(0.0, 0.4, uSnow * 1.25 + smoothstep(0.08, 0.25, uDeep) * 0.6 - lies + 0.5 * swept) * (1.0 - painted) * (1.0 - press * (0.35 + 0.4 * (1.0 - smoothstep(0.03, 0.13, uDeep))) * (0.5 + 0.9 * grain));
          // From high up the stalks run together: an even, thin cover, not patches.
          diffuseColor.rgb = mix(diffuseColor.rgb, ${lin("#a88d58")} * (0.75 + 0.4 * grain), 0.55 * uSnow * far * (1.0 - plowed) * (1.0 - painted));
          snow_ = mix(snow_, clamp(uSnow * (1.06 + 0.5 * swept) - 0.3 * press - 0.12 - 0.25 * (1.0 - bed) * smoothstep(-0.05, 0.1, big), 0.0, 1.0) * (1.0 - painted), 0.7 * far * plowed);
          snow_ = mix(snow_, clamp(uSnow * (0.96 - 0.62 * row + 0.5 * swept + 0.25 * (streak - 0.5) + 0.38 * smoothstep(0.06, 0.2, uDeep)), 0.0, 1.0) * (1.0 - painted) * (1.0 - 0.5 * press), far * (1.0 - plowed));
          diffuseColor.rgb = mix(diffuseColor.rgb, snowColor(swept, press) * (0.93 + 0.12 * grain) + glint(p, px) * 0.9, snow_); slopeAll *= 1.0 - 0.6 * snow_; slopeAll += snow_ * 1.2 * driftTip(p, px, swept);
          if (press > 0.0 || px < 0.04) { float e = max(0.03, px); slopeAll -= snow_ * min(uDeep, 0.1) * vec2(pressed(p + vec2(e, 0.0), dx, dy) - press, pressed(p + vec2(0.0, e), dx, dy) - press) / e * (1.0 - smoothstep(0.05, 0.2, px)); }
          nook = mix(nook, 1.0, 0.8 * snow_); roughV = mix(roughV, 0.9, snow_); sunlit = mix(sunlit, 1.0, 0.5 * snow_);
        }
        slopeAll += vTip;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = roughV;")
      .replace("#include <normal_fragment_maps>", "normal = normalize((viewMatrix * vec4(normalize(vec3(-slopeAll.x, 1.0, -slopeAll.y)), 0.0)).xyz);")
      // Ground under corn is already painted in its shade. The corn's own shadow on top would turn every gap black.
      .replace("#include <lights_fragment_begin>", THREE.ShaderChunk.lights_fragment_begin.replace("? getShadow( directional", "? roofed + (1.0 - roofed) * getShadow( directional"))
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= mix(1.0, sunlit, uDay); reflectedLight.directSpecular *= mix(1.0, sunlit, uDay);
        reflectedLight.indirectDiffuse *= nook; reflectedLight.indirectSpecular *= nook;`);
    soften(s);
  };
  const mesh = new THREE.Mesh(sheet(), m);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}
/** Cut that sheet into pieces: each fine ring in 8 by 8, and one for each of the wide rings outside. */
export function fieldPieces(mesh: THREE.Mesh): Pieces {
  const corners = (REACH * 2 + 1) ** 2, wide = 97 ** 2;
  return new Pieces(mesh, STEP, (x, z, corner) => {
    const ring = Math.floor(corner / corners);
    if (ring >= RINGS) return 1000 + Math.floor((corner - RINGS * corners) / wide);
    const size = (REACH / 4) * 2 ** ring;
    return ring * 100 + (Math.floor(z / size) + 4) * 8 + Math.floor(x / size) + 4;
  }, FIELDS.map(() => true));
}

/** A lump of earth: a squashed, knocked-about ball. */
export function clodGeometry(seed: number, detail = 1): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.72 + 0.22 * Math.sin(x * 3.1 + seed) + 0.2 * Math.sin(y * 4.3 + seed * 2.1) * Math.cos(z * 3.7 - seed) + 0.1 * Math.sin((x + z) * 7 + seed);
    p.setXYZ(i, x * k, y * k * 0.74, z * k);
  }
  g.computeVertexNormals(); // unshared corners, so faces stay sharp
  return g;
}

// ---- The plow at work --------------------------------------------------------

/** The slices of earth riding up the plow and rolling over, one per bottom. */
export class Curl {
  readonly mesh: THREE.Mesh;
  private readonly u;
  constructor(maps: SoilMaps) {
    this.u = { uCount: { value: BOTTOMS }, uGone: { value: 0 }, uUp: { value: 0 }, tSoil: { value: maps.soil }, uNow: maps.now, uWet: shade.uWet };
    const NU = 30, NV = 12, pos: number[] = [], idx: number[] = [];
    // Stored as (how far along the plow, how far across the slice, which bottom).
    for (let b = 0; b < BIG_BOTTOMS; b++) {
      const base = pos.length / 3;
      for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) pos.push(i / NU, j / NV, b);
      for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = base + i * (NV + 1) + j, c = a + NV + 1; idx.push(a, a + 1, c, c, a + 1, c + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide, flatShading: true });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nuniform float uGone, uUp, uCount; varying vec3 vS; ${NOISE}`)
        .replace("#include <begin_vertex>", /* glsl */ `
          float u = position.x, v = position.y, b = position.z, wall = ${FURROW.toFixed(2)} * (uCount * 0.5 - 1.0 - b);
          float x = -(1.72 + 0.65 * b) - 1.42 * u, key = uGone + x;
          float n = vnoise(vec2(key * 3.1, v * 3.0 + b * 9.0)), n2 = vnoise(vec2(key * 8.0, v * 7.0 + b * 5.0));
          float th = 2.5 * smoothstep(0.04, 0.92, u + (n - 0.5) * 0.16), r = (1.0 - v) * mix(0.74, 0.56, u) * (0.82 + 0.34 * n);
          float lump = ((n - 0.45) * 0.2 + (n2 - 0.5) * 0.2) * smoothstep(0.05, 0.5, u);
          float across = wall + 0.8 + 0.12 * u - cos(th) * r + sin(th) * lump, up = sin(th) * r + cos(th) * lump;
          up = up * mix(1.0, 0.55, smoothstep(0.7, 1.0, u)) + 0.02 + 0.05 * u;
          vS = vec3(key, v, u);
          vec3 transformed = vec3(x, up * uUp - 0.3 * (1.0 - uUp), across); if (b >= uCount) transformed = vec3(0.0, -9.0, 0.0);`);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vS; uniform sampler2D tSoil; ${EARTH}`)
        .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
          vec4 t = texture2D(tSoil, vec2(vS.x, vS.y * 0.7) / ${TILE.toFixed(1)}); float moist;
          vec3 fresh = earth(uNow, 0.4, t.g, t.a, moist) * (0.35 + 1.1 * t.r);
          vec3 topside = mix(${lin("#6a5540")}, ${lin("#b39b70")}, smoothstep(0.1, 0.5, t.b)) * (0.7 + 0.4 * t.a);
          diffuseColor.rgb = mix(topside, fresh, smoothstep(0.08, 0.34, vS.z + (t.r - 0.4) * 0.3));`);
      soften(s);
    };
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }

  /** `side` 1 throws the other way; `amount` 0..1 is how fully it's cutting. */
  update(pose: { x: number; z: number; h: number }, side: number, amount: number, travelled: number, bottoms = BOTTOMS): void {
    this.u.uCount.value = bottoms;
    this.mesh.visible = amount > 0.02;
    this.mesh.position.set(pose.x, 0, pose.z);
    this.mesh.rotation.y = -pose.h;
    this.mesh.scale.z = side ? -1 : 1;
    this.u.uUp.value = amount;
    this.u.uGone.value = travelled % 1000;
  }
}

/** Loose clods lying on the turned ground. Always there, shown once it's plowed. */
export function looseClods(maps: SoilMaps, rnd: () => number, on: boolean[]): THREE.Group {
  const group = new THREE.Group();
  for (const [count, across, detail, lo, hi] of [[30000, 64, 0, 0.022, 0.065], [17000, 96, 1, 0.055, 0.15]] as const) {
    group.add(scatter({
      across, count, where: on, shape: clodGeometry(2 + detail * 5, detail), uniforms: { uNow: maps.now, uWet: shade.uWet }, head: FIELD_HEIGHT, fragmentHead: EARTH,
      place: () => ({ x: rnd() * across, z: rnd() * across, turn: rnd() * 6.28, size: lo + (hi - lo) * rnd() ** 2.4, tall: 0.75 + rnd() * 0.4, leanX: 0, leanZ: 0, tone: rnd() }),
      vertex: /* glsl */ `vec4 f = trace(root, 0.0); f.b = min(f.b, 1.0);
        keep *= smoothstep(0.5, 0.8, f.g) * (1.0 - 0.75 * smoothstep(2.2, 2.8, f.g)) * (1.0 - 0.9 * smoothstep(0.2, 0.6, f.b));
        lift = 0.03 + settle(f) + aSpot.w * 0.25;
        vMore = vec4(f.a - ${SEEDBED} * smoothstep(2.2, 2.8, f.g), smoothstep(-0.14, 0.17, lift), tone, clamp(position.y * 0.5 + 0.6, 0.0, 1.0));`,
      fragment: "float moist; diffuseColor.rgb = earth(vMore.x, clamp(vMore.y * 0.5 + vMore.w * 0.6, 0.0, 1.0), vMore.z, 0.35 + 0.4 * vMore.z, moist) * (0.45 + 0.6 * vMore.w);",
    }));
  }
  return group;
}
