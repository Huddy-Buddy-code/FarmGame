/**
 * Corn, from sprout to stubble. Near the camera every plant is a real shape.
 * Past that, rows are cut-out pictures of those same plants, first every row
 * and then every other; from way up the ground is simply painted. All of it
 * reads the trace maps, so corn vanishes exactly where the combine has been.
 */
import * as THREE from "three";
import type { Farm } from "../game/farm";
import { FIELDS } from "../game/land";
import { NOISE } from "./kit";
import { shade } from "./looks";
import { scatter } from "./scatter";
import type { Bit } from "./scatter";

/** Which way the camera looks across the land, as in the stage. */
export const YAW = (38 * Math.PI) / 180;
const N = FIELDS.length, FULL = 2.65;
/** For each field: its box (x0, x1, z0, z1), and its corn: height, how tan, how far tasseled, and how fresh the litter is once it's cut. */
export const cornIs = {
  uBox: { value: FIELDS.map((f) => { const x = f.poly.map((p) => p.x), z = f.poly.map((p) => p.z); return new THREE.Vector4(Math.min(...x) - 3, Math.max(...x) + 3, Math.min(...z) - 3, Math.max(...z) + 3); }) },
  uCorn: { value: FIELDS.map(() => new THREE.Vector4()) },
};

const c3 = (hex: string): string => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
/** `cornAt` says how the corn stands at a spot; `cornColor` is a leaf (0), stalk (1), tassel (2) or ear (3), `up` the plant from 0 to 1. */
export const CORN_GL = /* glsl */ `uniform vec4 uBox[${N}], uCorn[${N}];
  vec4 cornAt(vec2 w){ for (int i = 0; i < ${N}; i++) { vec4 b = uBox[i]; if (w.x > b.x && w.x < b.y && w.y > b.z && w.y < b.w) return uCorn[i]; } return vec4(0.0); }
  vec3 cornColor(float up, float part, float ripe, float tone, float young){
    float dry = clamp(ripe * 1.45 - 0.45 * tone * (1.0 - ripe) - up * 0.25 * (1.0 - ripe), 0.0, 1.0);
    vec3 green = mix(mix(${c3("#2f4a18")}, ${c3("#577530")}, up), ${c3("#7f9a45")}, young * 0.55);
    vec3 tan_ = mix(${c3("#8f7747")}, ${c3("#cdb682")}, 0.25 + 0.75 * tone);
    if (part > 0.5 && part < 1.5) { green = mix(${c3("#5b7434")}, ${c3("#86984e")}, tone); tan_ = ${c3("#a08a58")}; }
    if (part > 1.5) { green = ${c3("#b09a58")}; tan_ = ${c3("#a38a5c")}; }
    if (part > 2.5) { green = ${c3("#7c9440")}; tan_ = ${c3("#dcc896")}; }
    return mix(green, tan_, dry) * (0.82 + 0.36 * tone);
  }`;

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

/** Meters of row in the cut-out picture. It runs from a little below the ground to above the tassels, since it's taken from above. */
const ROW_LONG = 3.2, LOW = -0.8, HIGH = 3.5;
/**
 * Photograph a stretch of row the way the game's camera sees it, laid onto an
 * upright card, so that from the camera the card and the plants look alike.
 * Two pictures: light, part, shade, is anything there; and how far up the plant.
 * Each has green plants in the top half and dried, drooping ones below.
 */
function photograph(r: THREE.WebGLRenderer, rnd: () => number): [THREE.Texture, THREE.Texture] {
  const across = Math.tan(YAW), down = Math.tan((32 * Math.PI) / 180) / Math.cos(YAW), which = { value: 0 }, dry = { value: 0 }, scene = new THREE.Scene(), m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uWhich: which, uDry: dry },
    vertexShader: `attribute vec4 aPart; uniform float uDry; varying vec4 vC; varying float vUp; void main(){ vec3 q = position; if (aPart.x < 0.5) { q.y -= uDry * aPart.z * aPart.z * 0.42; q.xz *= 1.0 - 0.25 * uDry; } vec4 w = modelMatrix * vec4(q, 1.0); vUp = position.y / ${FULL}; vC = vec4(0.72 + 0.28 * smoothstep(-0.6, 0.5, w.z), aPart.x / 3.0, aPart.w, 1.0);
      gl_Position = vec4((w.x - w.z * ${across.toFixed(4)}) / ${(ROW_LONG / 2).toFixed(2)} - 1.0, (w.y - w.z * ${down.toFixed(4)} - ${LOW.toFixed(2)}) / ${((HIGH - LOW) / 2).toFixed(3)} - 1.0, -(w.z + w.x * 0.1 + w.y * 0.5) * 0.2, 1.0); }`,
    fragmentShader: "uniform float uWhich; varying vec4 vC; varying float vUp; void main(){ gl_FragColor = uWhich > 0.5 ? vec4(vUp, vUp, vUp, 1.0) : vC; }",
  });
  for (let i = 0; i < 13; i++) {
    const g = plant(rnd, 9), x = ((i + 0.5 + (rnd() - 0.5) * 0.5) / 13) * ROW_LONG, turn = rnd() * 6.283, tall = 0.9 + rnd() * 0.1, z = (rnd() - 0.5) * 0.1;
    for (const wrap of [-ROW_LONG, 0, ROW_LONG]) { const mesh = new THREE.Mesh(g, m); mesh.position.set(x + wrap, 0, z); mesh.rotation.y = turn; mesh.scale.y = tall; mesh.frustumCulled = false; scene.add(mesh); }
  }
  const color = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(), shot = (n: number): THREE.Texture => {
    const rt = new THREE.WebGLRenderTarget(1024, 2048, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, anisotropy: 4 });
    which.value = n;
    r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear();
    r.autoClear = false;
    for (const d of [0, 1]) { dry.value = d; rt.viewport.set(0, d ? 0 : 1024, 1024, 1024); r.setRenderTarget(rt); r.render(scene, new THREE.Camera()); }
    r.autoClear = true;
    return rt.texture;
  }, out: [THREE.Texture, THREE.Texture] = [shot(0), shot(1)];
  r.setRenderTarget(null); r.setClearColor(color, alpha);
  return out;
}

/** Patch of whole plants, and the two of cut-out rows. The first number is meters across. */
const NEAR = 56, ROWS = 307.2, WIDE = 1228.8;
const f1 = (v: number): string => v.toFixed(1);
/** How much of each level shows at a spot, 0 to 1. A coarser one shows only where the finer one doesn't. */
const LEVELS = /* glsl */ `
  float inPatch(vec2 w, float half_){ vec2 d = abs(w - uAt.xy); return 1.0 - smoothstep(half_ * 0.84, half_ * 0.98, max(d.x, d.y)); }
  float nearHere(vec2 w){ return inPatch(w, ${f1(NEAR / 2)}) * (1.0 - smoothstep(52.0, 80.0, uAt.z)); }
  float rowsHere(vec2 w){ return inPatch(w, ${f1(ROWS / 2)}) * (1.0 - smoothstep(125.0, 165.0, uAt.z)); }`;

export class CornField {
  readonly group = new THREE.Group();
  private readonly near: THREE.Mesh;
  private readonly rows: THREE.Mesh;
  private readonly wide: THREE.Mesh;
  private readonly litter = FIELDS.map(() => 0.2);

  constructor(r: THREE.WebGLRenderer, rnd: () => number) {
    const bit = (x: number, z: number, size = 1): Bit => ({ x, z, turn: rnd() * 6.283, size, tall: 1, leanX: 0, leanZ: 0, tone: rnd() });
    const GAP = 0.25, across = NEAR / GAP;
    this.near = scatter({
      across: NEAR, count: across * (NEAR / 0.8), shape: plant(rnd, 8), upright: true, fade: "", uniforms: { ...cornIs, uSun: shade.uSun }, head: `attribute vec4 aPart; uniform vec3 uSun; ${CORN_GL} ${LEVELS}`,
      place: (i) => bit(((i % across) + 0.5 + (rnd() - 0.5) * 0.4) * GAP, (Math.floor(i / across) + 0.5) * 0.8 + (rnd() - 0.5) * 0.05),
      vertex: /* glsl */ `vec4 corn = cornAt(root), under = trace(root, 0.0);
        keep = step(0.1 + 0.8 * hash21(aSpot.yx), nearHere(root)) * step(0.03, corn.x) * step(2.3, under.g) * step(under.b, 0.35);
        float size = corn.x / ${FULL} * (0.9 + 0.16 * vnoise(root * 0.06) + 0.1 * tone), spread = pow(size, 0.55), up = position.y / ${FULL};
        p = position;
        if (aPart.x > 1.5) p = mix(vec3(0.0, aPart.x > 2.5 ? 1.05 : 2.25, 0.0), p, corn.z); // no tassel or ear yet
        if (aPart.x < 0.5) { p.y -= corn.y * aPart.z * aPart.z * 0.42; p.xz *= 1.0 - 0.25 * corn.y; }
        p = vec3(cos(aSpot.z) * p.x + sin(aSpot.z) * p.z, p.y, cos(aSpot.z) * p.z - sin(aSpot.z) * p.x) * vec3(spread, size, spread);
        vec3 n = vec3(cos(aSpot.z) * normal.x + sin(aSpot.z) * normal.z, normal.y, cos(aSpot.z) * normal.z - sin(aSpot.z) * normal.x);
        float gust = sin(uWind * 1.5 + root.x * 0.13 + root.y * 0.09) * 0.6 + sin(uWind * 3.3 + root.x * 0.5 + tone * 3.0) * 0.3;
        p.x += gust * 0.09 * up * up * size * 2.0; p.z += gust * 0.04 * aPart.z * size;
        lift = max(0.0, under.r) * 0.5;
        // Deep in the crop it's dark; leaves facing the sun are brighter.
        float shut = smoothstep(0.4, 1.8, corn.x);
        tint = cornColor(up, aPart.x, corn.y, fract(aPart.w + tone * 0.6), 1.0 - smoothstep(0.1, 0.9, corn.x)) * mix(1.0, 0.16 + 0.95 * smoothstep(0.15, 0.95, up), shut) * (0.62 + 0.55 * abs(dot(normalize(n), uSun)));`,
    });

    const [look, ups] = photograph(r, rnd), photo = { value: look }, photoUp = { value: ups }, card = new THREE.BufferGeometry();
    card.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); card.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); card.setIndex([0, 1, 2, 0, 2, 3]);
    const cards = (size: number, long: number, apart: number, shows: string, spot: string, deep: string): THREE.Mesh => {
      const cols = Math.round(size / long), rows = Math.round(size / apart), varying = "varying vec3 vRow; varying vec2 vRoot;";
      return scatter({
        across: size, count: cols * rows, shape: card, upright: true, fade: "", shadow: true, noShadow: `mod(floor(root.y / ${f1(apart)}), 2.0) > 0.5`, uniforms: { ...cornIs, tRow: photo, tUp: photoUp },
        head: `${varying} ${CORN_GL}`, fragmentHead: `${varying} uniform sampler2D tRow, tUp; uniform vec3 uAt; ${NOISE} ${CORN_GL} ${LEVELS}`,
        place: (i) => bit(((i % cols) + 0.5) * long, (Math.floor(i / cols) + 0.5) * apart),
        vertex: /* glsl */ `vec4 corn = cornAt(root);
          keep = step(0.03, corn.x);
          float size = corn.x / ${FULL} * (0.94 + 0.16 * vnoise(root * 0.06) + 0.05 * tone);
          p = vec3(position.x * ${f1(long)}, mix(${LOW.toFixed(2)}, ${HIGH.toFixed(2)}, position.y) * size, (tone - 0.5) * 0.1);
          vRow = vec3(position.x * ${(long / ROW_LONG).toFixed(2)} + floor(tone * 15.0) / 15.0, position.y * 0.498 + 0.001 + 0.5 * step(corn.y, 0.35 + 0.3 * tone), tone); vMore = corn; vRoot = root + p.xz;
          p.x += sin(uWind * 1.5 + root.x * 0.13 + root.y * 0.09) * 0.12 * position.y * position.y * size;`,
        // Gone where it's been cut, driven down, or never planted.
        cutout: /* glsl */ `vec4 row = texture2D(tRow, vRow.xy); if (row.a < 0.35 + 0.3 * step(1.8, row.g * 3.0) * (1.0 - vMore.z)) discard;
          ${apart > 1
          // From far off the map is coarse, so look to either side of the seam between two passes.
          ? "aim(vRoot); if (max(trace(vRoot + vec2(0.0, 0.6), 0.0).g, trace(vRoot - vec2(0.0, 0.6), 0.0).g) < 2.3) discard;"
          : "aim(vRoot); vec4 underC = trace(vRoot, 0.0); if (underC.g < 2.3 || underC.b > 0.35) discard;"}`,
        fragment: /* glsl */ `if (${shows}) discard;
          row.rgb /= row.a; vec4 rowUp = texture2D(tUp, vRow.xy); float upC = rowUp.r / max(rowUp.a, 0.01), shut = smoothstep(0.4, 1.8, vMore.x), toneC = fract(row.b + vRow.z * 0.6 + floor(vRoot.x / 0.21) * 0.37);
          diffuseColor.rgb = cornColor(upC, floor(row.g * 3.0 + 0.5), vMore.y, toneC, 1.0 - smoothstep(0.1, 0.9, vMore.x)) * mix(1.0, ${deep} + (1.11 - ${deep}) * smoothstep(0.15, 0.95, upC), shut) * row.r * ${spot};`,
      });
    };
    this.rows = cards(ROWS, ROW_LONG, 0.8, "0.55 + 0.4 * hash21(floor(vRoot * vec2(5.0, 1.25))) < nearHere(vRoot) || 0.5 * hash21(floor(vRoot * vec2(1.0, 1.25)) + 3.0) > rowsHere(vRoot)", "1.0", "0.16");
    this.wide = cards(WIDE, 6.4, 1.6, "0.5 + 0.45 * hash21(floor(vRoot * vec2(1.0, 1.25)) + 3.0) < rowsHere(vRoot) || uAt.z < 100.0", "(0.8 + 0.2 * vnoise(vRoot * 0.12))", "0.5");
    this.group.add(this.near, this.rows, this.wide);
  }

  update(farm: Farm, zoom: number): void {
    let any = false;
    farm.soils.forEach((s, i) => {
      const c = s.corn(farm.moment), v = cornIs.uCorn.value[i]!;
      this.litter[i] = c ? 1 : Math.min(this.litter[i]!, farm.moment < 110 ? 1 - (0.8 * farm.moment) / 110 : 1);
      if (!c) { v.set(0, 0, 0, this.litter[i]!); return; }
      any ||= c.height > 0.02;
      v.set(c.height, c.tan, THREE.MathUtils.smoothstep(c.progress, 0.55, 0.68), 1);
    });
    this.near.visible = any && zoom < 82; this.rows.visible = any && zoom < 168; this.wide.visible = any && zoom > 98;
  }
}
