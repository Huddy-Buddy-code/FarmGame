/**
 * Corn and wheat, from sprout to stubble. Near the camera every plant is a real shape.
 * Past that, rows are cut-out pictures of those same plants, first every row
 * and then every other; from way up the ground is simply painted. They trade
 * places plant by plant with distance from the camera, share one way of being
 * lit, and lose their detail evenly, so none of the changes show. All of it
 * reads the trace maps, so a crop vanishes exactly where the combine has been.
 * Wheat uses the same cards with its own picture, and stems of its own close up.
 */
import * as THREE from "three";
import type { Farm } from "../../game/farm";
import { ROW } from "../../game/config";
import { CORN, WHEAT } from "../../game/crops/crop";
import { FIELDS, depthIn } from "../../game/land/land";
import { lapInside, onLap } from "../../game/land/soil";
import { NOISE } from "../kit";
import { YAW } from "../seen";
import { shade } from "../sky/looks";
import { REAP_GL, reapIs, reaping } from "./reaping";
import { scatter, wind } from "./scatter";
import type { Bit } from "./scatter";
import { BEND, IN_ROW } from "../land/trace";

/** Which way the camera looks across the land, as in the stage. */
export { YAW };
const N = FIELDS.length, FULL = CORN.tall, SHORT = WHEAT.tall;
/** For each field: its box (x0, x1, z0, z1), and its corn: height, how tan, how far tasseled, and how fresh the litter is once it's cut. */
export const cornIs = {
  uBox: { value: FIELDS.map((f) => { const x = f.poly.map((p) => p.x), z = f.poly.map((p) => p.z); return new THREE.Vector4(Math.min(...x) - 3, Math.max(...x) + 3, Math.min(...z) - 3, Math.max(...z) + 3); }) },
  uCorn: { value: FIELDS.map(() => new THREE.Vector4()) },
  /** 1 where the crop is wheat, or its stubble. */
  uKind: { value: FIELDS.map(() => 0) },
  /** The clock the wind blows by. */
  uGust: wind,
  /** What the sun adds to leaves it shines through toward the camera, and how much it glances off the ones facing it. The camera always looks the same way, so this is worked out once a frame. */
  uGlow: { value: new THREE.Vector4() },
};

const c3 = (hex: string): string => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
/** `cornAt` says how the crop stands at a spot, and sets `wheaty` for the rest if it's wheat; `cornColor` is a leaf (0), stalk (1), tassel (2) or ear (3), `up` the plant from 0 to 1. */
export const CORN_GL = /* glsl */ `uniform vec4 uBox[${N}], uCorn[${N}]; uniform float uKind[${N}], uGust; uniform vec4 uGlow; float wheaty = 0.0;
  vec4 cornAt(vec2 w){ for (int i = 0; i < ${N}; i++) { vec4 b = uBox[i]; if (w.x > b.x && w.x < b.y && w.y > b.z && w.y < b.w) { wheaty = uKind[i]; return uCorn[i]; } } return vec4(0.0); }
  // Height as corn would have it: wheat closes in while it's a third as tall.
  float closes(float tall){ return tall * (1.0 + ${(CORN.tall / WHEAT.tall - 1).toFixed(2)} * wheaty); }
  vec3 wheatColor(float up, float part, float ripe, float tone, float young){
    float dry = clamp(ripe * 1.3 - 0.3 * tone * (1.0 - ripe) - (1.0 - up) * 0.25 * (1.0 - ripe), 0.0, 1.0);
    vec3 green = mix(mix(${c3("#2d4420")}, ${c3("#506b36")}, up), ${c3("#648340")}, young * 0.55), gold = mix(${c3("#8f7540")}, ${c3("#c3a565")}, 0.2 + 0.8 * tone);
    if (part > 1.5) { green = mix(${c3("#586f40")}, ${c3("#75885a")}, tone); gold = mix(${c3("#a5854a")}, ${c3("#d0b173")}, tone); }
    return mix(green, gold, dry) * (0.86 + 0.28 * tone);
  }
  vec3 cornColor(float up, float part, float ripe, float tone, float young){
    if (wheaty > 0.5) return wheatColor(up, part, ripe, tone, young);
    float dry = clamp(ripe * 1.45 - 0.45 * tone * (1.0 - ripe) - up * 0.25 * (1.0 - ripe), 0.0, 1.0);
    vec3 green = mix(mix(${c3("#233c17")}, ${c3("#43612b")}, up), ${c3("#6f8c42")}, young * 0.55);
    vec3 tan_ = mix(${c3("#7f6839")}, ${c3("#b89c66")}, 0.2 + 0.8 * tone);
    green = mix(green, ${c3("#7d7a35")}, smoothstep(0.42, 0.1, up) * smoothstep(0.45, 0.9, tone) * (1.0 - young) * 0.7); // the lowest leaves go first
    if (part > 0.5 && part < 1.5) { green = mix(${c3("#4c662f")}, ${c3("#728646")}, tone); tan_ = ${c3("#947d4c")}; }
    if (part > 1.5) { green = ${c3("#b09a58")}; tan_ = ${c3("#a38a5c")}; }
    if (part > 2.5) { green = ${c3("#7c9440")}; tan_ = ${c3("#cfb880")}; }
    return mix(green, tan_, dry) * (0.82 + 0.36 * tone);
  }
  // Where storms have laid it flat: in drifting patches. w holds one plus the share that's down.
  float cornLaid(vec2 p, float w){ return w <= 1.0 ? 0.0 : smoothstep(0.03, -0.03, vnoise(p * 0.045 + 3.0) * 0.68 + vnoise(p * 0.19 + 8.0) * 0.32 - 0.2 - 1.15 * (w - 1.0)); }
  // Deep in the crop it's dark. The taller the corn, the more it closes in.
  float cornDeep(float up, float tall){ return mix(1.0, 0.24 + 0.86 * smoothstep(0.1, 0.95, up), smoothstep(0.4, 1.8, closes(tall))); }
  // How the shade of a stand drifts across the field. Green corn is patchy; once it has dried it's much more even, with faint streaks along the rows.
  float cornTone(vec2 w, float ripe){ float patches = vnoise(w * 0.09) * 0.6 + vnoise(w * 0.31) * 0.4, swell = vnoise(w * vec2(0.008, 0.02) + 3.0), streak = vnoise(w * vec2(0.012, 0.3)); return 0.5 + (patches - 0.5) * mix(0.5, 0.12, ripe) + ((swell - 0.5) * 0.18 + (streak - 0.5) * 0.24) * ripe; }
  // How the crop is doing at a spot, 0 to 1 (dark and lush in the low ground, pale on the rises), and the gust going over it. Thin spots ripen first.
  vec2 cornLook(vec2 w, inout vec4 corn){
    float lush = smoothstep(0.25, 0.75, vnoise(w * 0.011 + 20.0) * 0.55 + vnoise(w * 0.037 + 40.0) * 0.45);
    corn.y = clamp(corn.y + (0.5 - lush) * 2.4 * corn.y * (1.0 - corn.y), 0.0, 1.0);
    return vec2(lush, smoothstep(0.42, 0.82, vnoise(vec2((w.x * 0.92 + w.y * 0.39) * 0.05 - uGust * 0.22, (w.y * 0.92 - w.x * 0.39) * 0.021)))); }
  // What that does to its color. Bent over, it shows its paler side.
  vec3 cornTint(vec2 look, float ripe){ return mix(mix(vec3(1.13, 1.05, 0.88), vec3(0.87, 0.93, 0.92), look.x), mix(vec3(1.1, 1.06, 1.0), vec3(0.87, 0.82, 0.78), look.x), ripe) * (1.0 + (look.y - 0.3) * mix(0.13, 0.24, wheaty)); }
  // What a whole stand comes to once single leaves are too small to see.
  vec3 cornFar(vec4 corn, float tone){ float young = 1.0 - smoothstep(0.1, 0.9, closes(corn.x)); return mix(cornColor(0.7, 0.0, corn.y, tone, young), cornColor(1.0, 2.0, corn.y, 0.5, young), mix(0.1, 0.55, wheaty) * corn.z) * cornDeep(mix(0.66, 0.74, wheaty), corn.x) * mix(vec3(0.72, 0.78, 0.8), vec3(0.76, 0.78, 0.77), wheaty) * (1.0 + 0.45 * uGlow.rgb); }`;

/** One plant at full height. `aPart` holds: what it is, how high it joins the stalk, how far along it is, and a shade. */
function plant(rnd: () => number, leaves: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], part: number[] = [], idx: number[] = [];
  const put = (x: number, y: number, z: number, n: [number, number, number], p: [number, number, number, number]): number => { pos.push(x, y, z); nor.push(...n); part.push(...p); return pos.length / 3 - 1; };
  for (let i = 0; i < 3; i++) { // stalk
    const a = (i / 3) * 6.283, c = Math.cos(a), s = Math.sin(a);
    put(c * 0.02, 0, s * 0.02, [c, 0, s], [1, 0, 0, 0.4]); put(c * 0.01, 2.3, s * 0.01, [c, 0, s], [1, 1, 1, 0.6]);
  }
  for (let i = 0; i < 3; i++) { const a = i * 2, b = ((i + 1) % 3) * 2; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  for (let i = 0; i < leaves; i++) {
    const t = i / (leaves - 1), y0 = 0.28 + t * 1.85, a = (i % 2) * Math.PI + (rnd() - 0.5) * 1.5, c = Math.cos(a), s = Math.sin(a), long = (0.62 + 0.3 * Math.sin(t * 2.7 + 0.3)) * (0.9 + rnd() * 0.25), wide = 0.05 + 0.012 * rnd(), rise = 0.36 + 0.28 * t + rnd() * 0.12, tone = rnd();
    let last = -1;
    for (let j = 0; j <= 3; j++) {
      // Up and out, then over and down at the tip.
      const u = j / 3, x = long * (u * 1.08 - 0.12 * u * u), y = y0 + rise * u * 1.7 - (rise * 1.7 + 0.12 - 0.3 * t) * u * u, w = j === 3 ? 0 : wide * (j === 0 ? 0.6 : 1), n: [number, number, number] = [-c * (u - 0.4) * -0.9, 0.8, -s * (u - 0.4) * -0.9];
      const p: [number, number, number, number] = [0, y0 / 2.4, u, tone];
      const l = put(c * x - s * w, y, s * x + c * w, n, p), r = j === 3 ? l : put(c * x + s * w, y, s * x - c * w, n, p);
      if (last >= 0) { idx.push(last, last + 1, l); if (r !== l) idx.push(last + 1, r, l); }
      last = l;
    }
  }
  for (let i = 0; i < 5; i++) { // tassel
    const a = i * 1.26, c = Math.cos(a), s = Math.sin(a), out = i ? 0.13 : 0.02, p: [number, number, number, number] = [2, 1, 0, 0.5];
    idx.push(put(-s * 0.012, 2.25, c * 0.012, [0, 1, 0], p), put(s * 0.012, 2.25, -c * 0.012, [0, 1, 0], p), put(c * out, FULL - (i ? 0.08 : 0), s * out, [0, 1, 0], p));
  }
  { // one ear, halfway up
    const a = rnd() * 6.283, c = Math.cos(a), s = Math.sin(a), p: [number, number, number, number] = [3, 0.45, 0, 0.6], b = put(c * 0.02, 1.02, s * 0.02, [c, 0, s], p), tip = put(c * 0.13, 1.3, s * 0.13, [c, 0.4, s], p);
    const l = put(c * 0.07 - s * 0.035, 1.17, s * 0.07 + c * 0.035, [c, 0, s], p), r = put(c * 0.07 + s * 0.035, 1.17, s * 0.07 - c * 0.035, [c, 0, s], p), f = put(c * 0.12, 1.15, s * 0.12, [c, 0, s], p);
    idx.push(b, l, f, b, f, r, l, tip, f, f, tip, r);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 4));
  g.setIndex(idx);
  return g;
}

/** A tuft of wheat at full height: stems, a leaf on each, and bearded heads. Parts are numbered as for corn. */
function tuft(rnd: () => number, stems: number, spread: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], part: number[] = [], idx: number[] = [];
  const put = (x: number, y: number, z: number, p: [number, number, number, number]): number => { pos.push(x, y, z); nor.push(0, 1, 0); part.push(...p); return pos.length / 3 - 1; };
  for (let i = 0; i < stems; i++) {
    const x = (rnd() - 0.5) * spread, z = (rnd() - 0.5) * spread, a = rnd() * 6.283, c = Math.cos(a), s = Math.sin(a), top = SHORT * (0.8 + rnd() * 0.09), lean = 0.03 + rnd() * 0.07, tone = rnd(), w = 0.0065, tx = x + c * lean, tz = z + s * lean;
    const stem = (u: number): [number, number, number, number] => [1, u, u, tone], b0 = put(x + s * w, 0, z - c * w, stem(0)), b1 = put(x - s * w, 0, z + c * w, stem(0)), t0 = put(tx + s * w * 0.7, top, tz - c * w * 0.7, stem(1)), t1 = put(tx - s * w * 0.7, top, tz + c * w * 0.7, stem(1));
    idx.push(b0, b1, t0, t0, b1, t1);
    // The head, nodding over the way the stem leans, from two sides so it never shows edge on.
    const long = 0.1 + rnd() * 0.03, hx = tx + c * 0.035, hz = tz + s * 0.035, head: [number, number, number, number] = [2, 0.9, 0, tone];
    for (const [ex, ez] of [[-s, c], [c, s]] as const) { const lo = put(tx, top - 0.005, tz, head), l = put((tx + hx) / 2 + ex * 0.014, top + long * 0.45, (tz + hz) / 2 + ez * 0.014, head), r = put((tx + hx) / 2 - ex * 0.014, top + long * 0.45, (tz + hz) / 2 - ez * 0.014, head), hi = put(hx + c * 0.02, top + long, hz + s * 0.02, [2, 0.9, 1, tone]); idx.push(lo, r, l, l, r, hi); }
    const la = a + 1.5 + rnd() * 3, lc = Math.cos(la), ls = Math.sin(la), y = SHORT * (0.25 + rnd() * 0.4), out = 0.12 + rnd() * 0.1, leaf = (u: number): [number, number, number, number] => [0, y / SHORT, u, tone];
    const l0 = put(x + ls * 0.008, y, z - lc * 0.008, leaf(0)), l1 = put(x - ls * 0.008, y, z + lc * 0.008, leaf(0)), m0 = put(x + lc * out * 0.6 + ls * 0.007, y + 0.12, z + ls * out * 0.6 - lc * 0.007, leaf(0.6)), m1 = put(x + lc * out * 0.6 - ls * 0.007, y + 0.12, z + ls * out * 0.6 + lc * 0.007, leaf(0.6)), e = put(x + lc * out, y + 0.09, z + ls * out, leaf(1));
    idx.push(l0, l1, m0, m0, l1, m1, m0, m1, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 4));
  g.setIndex(idx);
  return g;
}

/** Meters of row in the cut-out picture. It runs from a little below the ground to above the tassels, since it's taken from above. */
const ROW_LONG = 3.2, LOW = -0.8, HIGH = 3.5;
/**
 * Photograph a stretch of row the way the game's camera sees it, laid onto an
 * upright card, so that from the camera the card and the plants look alike.
 * Two pictures: light, how far up, shade, is anything there; and how much is
 * stalk, tassel and ear. Amounts blur evenly with distance, where a part number would speckle.
 * From the bottom up: dried, drooping corn, green corn, then the same for wheat, drawn stretched to be as tall as corn.
 */
function photograph(r: THREE.WebGLRenderer, rnd: () => number): [THREE.Texture, THREE.Texture] {
  const across = Math.tan(YAW), down = Math.tan((32 * Math.PI) / 180) / Math.cos(YAW), which = { value: 0 }, dry = { value: 0 }, stretch = { value: 1 }, scenes = [new THREE.Scene(), new THREE.Scene()] as const, m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uWhich: which, uDry: dry, uStretch: stretch },
    vertexShader: `attribute vec4 aPart; uniform float uDry, uStretch; varying vec4 vC; varying vec3 vPart; void main(){ vec3 q = position; if (aPart.x < 0.5) { q.y -= uDry * aPart.z * aPart.z * 0.42 / uStretch; q.xz *= 1.0 - 0.25 * uDry; } vec4 w = modelMatrix * vec4(q, 1.0); vPart = vec3(equal(vec3(aPart.x), vec3(1.0, 2.0, 3.0))); vC = vec4(0.8 + 0.2 * smoothstep(-0.6, 0.5, w.z), position.y * uStretch / ${FULL}, aPart.w, 1.0);
      gl_Position = vec4((w.x - w.z * ${across.toFixed(4)}) / ${(ROW_LONG / 2).toFixed(2)} - 1.0, ((w.y - w.z * ${down.toFixed(4)}) * uStretch - ${LOW.toFixed(2)}) / ${((HIGH - LOW) / 2).toFixed(3)} - 1.0, -(w.z + w.x * 0.1 + w.y * 0.5) * 0.2, 1.0); }`,
    fragmentShader: "uniform float uWhich; varying vec4 vC; varying vec3 vPart; void main(){ gl_FragColor = uWhich > 0.5 ? vec4(vPart, 1.0) : vC; }",
  });
  for (let i = 0; i < 13; i++) {
    const g = plant(rnd, 9), x = ((i + 0.5 + (rnd() - 0.5) * 0.5) / 13) * ROW_LONG, turn = rnd() * 6.283, tall = 0.9 + rnd() * 0.1, z = (rnd() - 0.5) * 0.1;
    for (const wrap of [-ROW_LONG, 0, ROW_LONG]) { const mesh = new THREE.Mesh(g, m); mesh.position.set(x + wrap, 0, z); mesh.rotation.y = turn; mesh.scale.y = tall; mesh.frustumCulled = false; scenes[0].add(mesh); }
  }
  // Wheat stands so thick that a card has a whole band of it, not one row.
  for (let i = 0; i < 260; i++) {
    const g = tuft(rnd, 4, 0.09), x = rnd() * ROW_LONG, z = (rnd() - 0.5) * 0.56, tall = 0.92 + rnd() * 0.12;
    for (const wrap of [-ROW_LONG, 0, ROW_LONG]) { if (Math.abs(x + wrap - ROW_LONG / 2) > ROW_LONG / 2 + 0.8) continue; const mesh = new THREE.Mesh(g, m); mesh.position.set(x + wrap, 0, z); mesh.scale.y = tall; mesh.frustumCulled = false; scenes[1].add(mesh); }
  }
  const color = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(), shot = (n: number): THREE.Texture => {
    const rt = new THREE.WebGLRenderTarget(1024, 4096, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, anisotropy: 4 });
    which.value = n;
    r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear();
    r.autoClear = false;
    for (const w of [0, 1] as const) for (const d of [0, 1]) { dry.value = d; stretch.value = w ? FULL / SHORT : 1; rt.viewport.set(0, w * 2048 + (d ? 0 : 1024), 1024, 1024); r.setRenderTarget(rt); r.render(scenes[w], new THREE.Camera()); }
    r.autoClear = true;
    return rt.texture;
  }, out: [THREE.Texture, THREE.Texture] = [shot(0), shot(1)];
  r.setRenderTarget(null); r.setClearColor(color, alpha);
  return out;
}

/** Patch of whole plants, and the two of cut-out rows. The first number is meters across. */
const NEAR = 56, ROWS = 307.2, WIDE = 1228.8;
const f1 = (v: number): string => v.toFixed(1);
/** How much of each level shows at a spot, 0 to 1, by distance from the camera. A coarser one is all there before the finer one starts to go, so no gaps open. */
const LEVELS = /* glsl */ `
  float inPatch(vec2 w, float half_){ vec2 d = abs(w - uAt.xy); return 1.0 - smoothstep(half_ * 0.9, half_ * 0.98, max(d.x, d.y)); }
  float upTo(vec2 w, float full, float none){ return 1.0 - smoothstep(full, none, length(cameraPosition - vec3(w.x, 1.5, w.y))); }
  float nearHere(vec2 w){ return inPatch(w, ${f1(NEAR / 2)}) * upTo(w, 34.0, 50.0); }
  float nearOnly(vec2 w){ return inPatch(w, ${f1(NEAR / 2 - 3)}) * upTo(w, 22.0, 34.0); }
  float rowsHere(vec2 w){ return inPatch(w, ${f1(ROWS / 2)}) * upTo(w, 165.0, 235.0); }
  float rowsOnly(vec2 w){ return inPatch(w, ${f1(ROWS / 2 - 10)}) * upTo(w, 110.0, 160.0); }`;

/** Where rows stand in the laps round every field. They bend, so they're short cards where they run toward the camera and long ones where they run across. */
function edgeRows(bit: (x: number, z: number) => Bit, at = 0.5): Bit[] {
  const out: Bit[] = [];
  for (const f of FIELDS) for (const e of f.edges) for (let row = 0; row < BEND / ROW; row++) {
    const deep = (row + at) * ROW, lap = lapInside(e, deep), past = e.closed ? 0 : 12;
    for (let s = -past, step = 0; s < lap.long + past; s += step) {
      const p = onLap(lap, s), level = Math.abs(Math.sin(p.h));
      step = level < 0.07 ? ROW_LONG : level < 0.35 ? 0.9 : 0.5;
      // Where two sides meet at a sharp corner, each row stops at the other side's.
      if (e.closed || Math.abs(depthIn(f, p) - deep) < 0.15) out.push({ ...bit(p.x, p.z), turn: step === ROW_LONG ? ROW_LONG : step * Math.abs(Math.cos(p.h)) + 0.5, leanX: row % 2 });
    }
  }
  return out;
}

export class CornField {
  readonly group = new THREE.Group();
  private readonly near: THREE.Mesh;
  private readonly stems: THREE.Mesh;
  private readonly rows: THREE.Mesh;
  private readonly between: THREE.Mesh[];
  private readonly wide: THREE.Mesh;
  private readonly edges: THREE.Mesh;
  private readonly litter = FIELDS.map(() => 0.2);
  /** Which fields have a crop standing. */
  private readonly standing = FIELDS.map(() => false);

  constructor(r: THREE.WebGLRenderer, rnd: () => number) {
    const bit = (x: number, z: number, size = 1): Bit => ({ x, z, turn: rnd() * 6.283, size, tall: 1, leanX: 0, leanZ: 0, tone: rnd() });
    const GAP = 0.25, across = NEAR / GAP;
    this.near = scatter({
      across: NEAR, count: across * (NEAR / 0.8), where: this.standing, tall: 4, shape: plant(rnd, 8), upright: true, fade: "", uniforms: { ...cornIs, ...reapIs, uSun: shade.uSun }, head: `attribute vec4 aPart; uniform vec3 uSun; ${IN_ROW} ${CORN_GL} ${LEVELS} ${REAP_GL}`,
      place: (i) => bit(((i % across) + 0.5 + (rnd() - 0.5) * 0.4) * GAP, (Math.floor(i / across) + 0.5) * 0.8 + (rnd() - 0.5) * 0.05),
      vertex: /* glsl */ `root = inRow(root); vec4 corn = cornAt(root), under = trace(root, 0.0);
        keep = (1.0 - wheaty) * step(0.0, landAt(root).r) * step(0.02 + 0.96 * hash21(floor(root * vec2(5.0, 1.25))), nearHere(root)) * step(0.03, corn.x) * step(under.b, 1.2);
        float on = onHeader(root);
        keep *= max(step(2.3, under.g), step(0.5, on));
        vec2 look = vec2(0.5, 0.0); if (keep >= 0.02) look = cornLook(root, corn);
        float size = corn.x / ${FULL} * (0.9 + 0.16 * vnoise(root * 0.06) + 0.1 * tone), spread = pow(size, 0.55), up = position.y / ${FULL};
        p = position;
        if (aPart.x > 1.5) p = mix(vec3(0.0, aPart.x > 2.5 ? 1.05 : 2.25, 0.0), p, corn.z); // no tassel or ear yet
        if (aPart.x < 0.5) { p.y -= corn.y * aPart.z * aPart.z * 0.42; p.xz *= 1.0 - 0.25 * corn.y; }
        p = vec3(cos(aSpot.z) * p.x + sin(aSpot.z) * p.z, p.y, cos(aSpot.z) * p.z - sin(aSpot.z) * p.x) * vec3(spread, size, spread);
        vec3 n = vec3(cos(aSpot.z) * normal.x + sin(aSpot.z) * normal.z, normal.y, cos(aSpot.z) * normal.z - sin(aSpot.z) * normal.x);
        float gust = sin(uWind * 1.5 + root.x * 0.13 + root.y * 0.09) * 0.6 + sin(uWind * 3.3 + root.x * 0.5 + tone * 3.0) * 0.3;
        float laid = cornLaid(root, corn.w); p.x += p.y * 0.85 * laid * (0.7 + 0.5 * tone); p.z += p.y * 0.35 * laid * (tone - 0.3); p.y *= 1.0 - (0.78 - 0.2 * tone) * laid;
        p.x += (gust * 0.18 + look.y * 0.16) * up * up * size; p.z += gust * 0.04 * aPart.z * size;
        float carried = rideIn(on, root, p, 0.0);
        lift = max(0.0, under.r) * 0.5 + carried;
        tint = cornColor(up, aPart.x, corn.y, fract(aPart.w + tone * 0.6), 1.0 - smoothstep(0.1, 0.9, corn.x)) * mix(cornDeep(up, corn.x), 1.6, rode) * cornTint(look, corn.y);
        // Leaves facing the sun are brighter. The ones it's behind let some through, yellower, and a few catch it like satin.
        vec3 flat_ = normalize(n * vec3(1.0, 0.5, 1.0)), eye = normalize(cameraPosition - vec3(root.x, p.y, root.y)); float lit = dot(flat_, uSun), leaf = step(aPart.x, 0.5), open = smoothstep(0.35, 0.9, up);
        float through = leaf * smoothstep(0.02, -0.12, lit * sign(dot(flat_, eye)));
        tint *= mix(vec3(0.72 + 0.44 * abs(lit)), mix(vec3(1.5, 1.42, 0.62), vec3(1.34, 1.12, 0.78), corn.y) * (0.6 + 0.55 * open), through);
        tint += vec3(0.20, 0.23, 0.19) * leaf * open * (1.0 - 0.6 * corn.y) * pow(abs(dot(flat_, normalize(uSun + eye))), 18.0);`,
    });
    // It carries its own shade, the same at every distance. The shadow map would darken only the near plants.
    this.near.receiveShadow = false;

    // Wheat, close up. Where it's been cut, the bottoms of the stems are left as stubble.
    const EACH = 0.28, many = NEAR / EACH;
    this.stems = scatter({
      across: NEAR, count: many * many, where: FIELDS.map(() => true), tall: 2, shape: tuft(rnd, 5, EACH * 1.15), upright: true, fade: "", uniforms: { ...cornIs, ...reapIs, uSun: shade.uSun }, head: `attribute vec4 aPart; uniform vec3 uSun; ${CORN_GL} ${LEVELS} ${REAP_GL}`,
      place: (i) => bit(((i % many) + 0.5 + (rnd() - 0.5) * 0.8) * EACH, (Math.floor(i / many) + 0.5 + (rnd() - 0.5) * 0.8) * EACH),
      vertex: /* glsl */ `vec4 corn = cornAt(root), under = trace(root, 0.0);
        float stands = step(0.03, corn.x) * step(2.3, under.g) * step(under.b, 1.2), stub = step(under.g, 0.4) * step(0.12 + 0.5 * tone, min(corn.w, 1.0));
        float on = onHeader(root);
        if (on > 0.0) stands = step(0.03, corn.x) * step(under.b, 1.2); // on the head, though its ground is already cut
        keep = wheaty * step(0.0, landAt(root).r) * step(0.02 + 0.96 * hash21(floor(root * vec2(5.0, 4.0))), nearHere(root)) * max(stands, stub);
        vec2 look = vec2(0.5, 0.0); if (keep >= 0.02) look = cornLook(root, corn);
        float size = corn.x / ${SHORT} * (0.92 + 0.14 * vnoise(root * 0.06) + 0.08 * tone), up = position.y / ${SHORT};
        p = position;
        if (stands < 0.5) { size = 1.0; up *= 0.6; p = aPart.x > 0.5 && aPart.x < 1.5 ? vec3(p.x, p.y * (0.16 + 0.07 * tone) * (1.0 - 0.7 * smoothstep(0.2, 0.5, under.b)), p.z) : vec3(0.0); }
        else {
          if (aPart.x > 1.5) p = mix(vec3(p.x, 0.76, p.z), p, corn.z); // no heads yet
          if (aPart.x > 1.5) p.y -= corn.y * aPart.z * 0.03;
          if (aPart.x < 0.5) p.y -= corn.y * aPart.z * 0.16;
        }
        p = vec3(cos(aSpot.z) * p.x + sin(aSpot.z) * p.z, p.y, cos(aSpot.z) * p.z - sin(aSpot.z) * p.x) * vec3(1.0, size, 1.0);
        // Wind runs over it in slow waves.
        float gust = sin(uWind * 1.3 + root.x * 0.21 + root.y * 0.13) * 0.6 + sin(uWind * 2.7 + root.x * 0.6 + tone * 2.0) * 0.25;
        float laid = cornLaid(root, corn.w) * stands; p.x += p.y * 0.85 * laid * (0.7 + 0.5 * tone); p.z += p.y * 0.35 * laid * (tone - 0.3); p.y *= 1.0 - (0.75 - 0.2 * tone) * laid;
        p.x += (gust * 0.06 + look.y * 0.2) * up * up * size * stands;
        float carried = stands > 0.5 ? rideIn(on, root, p, 1.0) : 0.0;
        lift = max(0.0, under.r) * 0.5 - (1.0 - stands) * uDeep + carried;
        float shown = fract(aPart.w + tone * 0.6);
        tint = stands > 0.5 ? cornColor(up, aPart.x, corn.y, shown, 1.0 - smoothstep(0.1, 0.9, closes(corn.x))) * mix(cornDeep(up, corn.x), 1.6, rode) * (0.9 + 0.2 * shown) * cornTint(look, corn.y) * (1.0 + uGlow.rgb * up * (0.5 + shown)) : wheatColor(1.0, 1.0, 1.0, shown, 0.0) * (0.45 + 3.4 * p.y);`,
    });
    this.stems.receiveShadow = false;

    const [look, ups] = photograph(r, rnd), photo = { value: look }, photoUp = { value: ups }, card = new THREE.BufferGeometry();
    card.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); card.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); card.setIndex([0, 1, 2, 0, 2, 3]);
    /** Upright cards along every row. `round` has the ones that follow the edges of the fields: where they stand and how wide they are. */
    const cards = (size: number, long: number, apart: number, shows: string, round?: Bit[], between = false): THREE.Mesh => {
      const cols = Math.round(size / long), rows = Math.round(size / apart), varying = "varying vec3 vRow; varying vec2 vRoot, vSide; varying float vKind, vOdd; varying vec4 vLook;", wide = round ? "aSpot.z" : f1(long);
      return scatter({
        across: size, count: round?.length ?? cols * rows, where: this.standing, tall: 16, shape: card, upright: true, fade: "", shadow: true, noShadow: between ? "true" : round ? "aMore.y > 0.5" : `mod(floor(root.y / ${f1(apart)}), 2.0) > 0.5`, uniforms: { ...cornIs, tRow: photo, tUp: photoUp },
        head: `${varying} ${CORN_GL}`, fragmentHead: `${varying} uniform sampler2D tRow, tUp; uniform vec3 uAt; ${NOISE} ${CORN_GL} ${LEVELS}`,
        place: (i) => round?.[i] ?? bit(((i % cols) + 0.5) * long, (Math.floor(i / cols) + (between ? 1 : 0.5)) * apart),
        vertex: /* glsl */ `vec4 corn = cornAt(root);
          keep = step(0.03, corn.x)${between ? " * wheaty" : ""}; vKind = wheaty; vOdd = aMore.y;
          // All this drifts slowly enough to work out at the corners, instead of at every dot.
          vec2 here = root + vec2(position.x * ${wide}, 0.0), look = cornLook(here, corn); vLook = vec4(cornTint(look, corn.y), cornTone(here, corn.y));
          float size = corn.x / ${FULL} * (0.94 + 0.16 * vnoise(root * 0.06) + 0.05 * tone);
          p = vec3(position.x * ${wide}, mix(${LOW.toFixed(2)}, ${HIGH.toFixed(2)}, position.y) * size, (tone - 0.5) * 0.1);
          vSide = vec2(position.x, ${wide});
          vRow = vec3(position.x * ${wide} / ${f1(ROW_LONG)} + floor(tone * 15.0) / 15.0, position.y * 0.248 + 0.001 + 0.25 * step(corn.y, 0.35 + 0.3 * tone) + 0.5 * wheaty, tone); vMore = corn; vRoot = root + p.xz;
          p.y *= 1.0 - 0.72 * cornLaid(root + p.xz, corn.w);
          p.x += sin(uWind * 1.5 + root.x * 0.13 + root.y * 0.09) * 0.12 * position.y * position.y * size + look.y * 0.16 * position.y * position.y * size;`,
        // Gone where it's been cut, driven down, or never planted. No tassels before their time.
        cutout: /* glsl */ `wheaty = vKind; vec4 row = texture2D(tRow, vRow.xy), kind = texture2D(tUp, vRow.xy) / max(row.a, 0.01); float finest = length(fwidth(vRoot));
          // From far off the gaps between leaves close up. Pinholes there would only glitter.
          // A narrow card's sides are ragged, so no leaf ends in a straight cut.
          if (row.a * (1.0 - kind.g * (1.0 - vMore.z))${round ? " * (vSide.y > 3.0 ? 1.0 : smoothstep(-0.05, 0.24, (0.5 - abs(vSide.x)) * vSide.y))" : ""} < mix(0.4, 0.06, smoothstep(0.05, 0.2, finest))) discard;
          ${round ? "" : `if (landAt(vRoot).r < ${f1(BEND)}) discard;`}
          ${round
          ? "aim(vRoot); vec4 underC = trace(vRoot, 0.0); if (finest > 0.12) underC = max(max(underC, trace(vRoot + vec2(0.0, 0.6), 0.0)), max(trace(vRoot - vec2(0.0, 0.6), 0.0), max(trace(vRoot + vec2(0.6, 0.0), 0.0), trace(vRoot - vec2(0.6, 0.0), 0.0)))); if (underC.g < 2.3 || (finest < 0.12 && underC.b > 1.2)) discard;"
          : apart > 1
          // From far off the map is coarse, so look to either side of the seam between two passes.
          ? "aim(vRoot); if (max(trace(vRoot + vec2(0.0, 0.6), 0.0).g, trace(vRoot - vec2(0.0, 0.6), 0.0).g) < 2.3) discard;"
          : "aim(vRoot); vec4 underC = trace(vRoot, 0.0); if (underC.g < 2.3 || underC.b > 1.2) discard;"}`,
        fragment: /* glsl */ `if (${shows}) discard;
          row.rgb /= row.a; kind = clamp(kind, 0.0, 1.0);
          // Single leaves blur into the stand as they get too small to see.
          float apartC = length(cameraPosition - vec3(vRoot.x, 1.5, vRoot.y)), blurC = smoothstep(60.0, 260.0, apartC);
          float toneC = mix(fract(row.b + vRow.z * 0.6 + floor(vRoot.x / 0.21) * 0.37), vLook.a, blurC), young = 1.0 - smoothstep(0.1, 0.9, closes(vMore.x));
          vec3 inkC = cornColor(row.g, 0.0, vMore.y, toneC, young) * max(0.0, 1.0 - kind.r - kind.g - kind.b) + cornColor(row.g, 1.0, vMore.y, toneC, young) * kind.r + cornColor(row.g, 2.0, vMore.y, toneC, young) * kind.g + cornColor(row.g, 3.0, vMore.y, toneC, young) * kind.b;
          // Some leaves have the sun behind them, and some catch it.
          inkC *= 1.0 + uGlow.rgb * row.g * 1.7 * smoothstep(0.35, 0.9, row.b); inkC += vec3(0.075, 0.085, 0.07) * uGlow.a * smoothstep(0.7, 0.95, row.b) * smoothstep(0.4, 0.9, row.g) * (1.0 - 0.6 * vMore.y);
          // A lone wheat card shows its dark foot as a fleck, so that lightens with distance.
          diffuseColor.rgb = mix(inkC * cornDeep(mix(row.g, 0.75, wheaty * smoothstep(45.0, 110.0, apartC)), vMore.x) * row.r, cornFar(vMore, toneC), blurC * 0.8) * vLook.rgb;`,
      });
    };
    const cell = "hash21(floor(vRoot * vec2(5.0, 1.25)))", clump = "hash21(floor(vRoot * vec2(1.0, 1.25)) + 3.0)";
    this.rows = cards(ROWS, ROW_LONG, 0.8, `0.02 + 0.96 * ${cell} < nearOnly(vRoot) * (1.0 - vKind) || 0.02 + 0.96 * ${clump} > rowsHere(vRoot)`);
    this.wide = cards(WIDE, 6.4, 1.6, `0.02 + 0.96 * ${clump} < rowsOnly(vRoot)`);
    this.edges = cards(1e5, 1, 0.8, `0.02 + 0.96 * ${cell} < nearOnly(vRoot) * (1.0 - vKind) || (vOdd > 0.5 && 0.02 + 0.96 * ${clump} > rowsHere(vRoot))`, edgeRows(bit));
    // Wheat stands closer than corn, so it has another card between each two rows.
    this.between = [cards(ROWS, ROW_LONG, 0.8, `0.02 + 0.96 * ${clump} > rowsHere(vRoot)`, undefined, true), cards(1e5, 1, 0.8, "false", edgeRows(bit, 1), true)];
    this.group.add(...this.between, this.near, this.stems, this.rows, this.wide, this.edges);
  }

  update(farm: Farm, zoom: number): void {
    reaping(farm);
    // The camera looks away from (sin YAW, cos YAW). Low sun ahead of it shines through the crop; behind it, it glances off.
    const sun = shade.uSun.value, ahead = -(sun.x * Math.sin(YAW) + sun.z * Math.cos(YAW)), day = shade.uDay.value, through = THREE.MathUtils.smoothstep(ahead, -0.1, 0.6) * day;
    cornIs.uGlow.value.set(0.42 * through, 0.3 * through, -0.12 * through, THREE.MathUtils.smoothstep(-ahead, -0.3, 0.7) * day);
    let any = false, corn = false, wheat = false;
    farm.soils.forEach((s, i) => {
      const c = s.stand(farm.moment), v = cornIs.uCorn.value[i]!, w = s.crop === "wheat";
      cornIs.uKind.value[i] = Number(w); wheat ||= w; this.standing[i] = c !== null && c.height > 0.02;
      this.litter[i] = c ? 1 : Math.min(this.litter[i]!, farm.moment < 110 ? 1 - (0.8 * farm.moment) / 110 : 1);
      if (!c) { v.set(0, 0, 0, this.litter[i]!); return; }
      any ||= c.height > 0.02; corn ||= !w;
      v.set(c.height, c.tan, THREE.MathUtils.smoothstep(c.progress, w ? 0.48 : 0.55, w ? 0.62 : 0.68), 1 + farm.flattened(s));
    });
    this.near.visible = corn && zoom < 42; this.stems.visible = wheat && zoom < 42; this.rows.visible = any && zoom < 178; for (const m of this.between) m.visible = wheat && any && zoom < 178; this.wide.visible = any && zoom > 30; this.edges.visible = any;
  }
}
