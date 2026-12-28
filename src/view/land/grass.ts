/**
 * Grass, near and far.
 *
 * At startup thousands of blades are photographed from the game's own camera
 * angle onto a square that repeats. Laid on the ground, it looks like standing
 * grass from any height, and blurs evenly with distance instead of shimmering.
 * Up close, real blades grow out of it in the very same colors.
 */
import * as THREE from "three";
import { YAW } from "../plants/corn";

/** Width of the repeating square in meters, and the tallest blade in it. */
const TILE = 8, TALLEST = 0.34;
/** How far the top of something leans away from the camera when flattened onto the ground, for each meter it's tall. */
const LEAN = 1 / Math.tan((32 * Math.PI) / 180), AWAY = [-Math.sin(YAW) * LEAN, -Math.cos(YAW) * LEAN] as const;

/** r = how far up the blade, g = which blade, b = how matted it is there; a is unused. */
export function bakeGrass(r: THREE.WebGLRenderer, rnd: () => number): THREE.Texture {
  const pos: number[] = [], more: number[] = [];
  for (let i = 0; i < 74000; i++) {
    // Blades grow in loose clumps, some standing, some lying over.
    const x = rnd() * TILE, z = rnd() * TILE, clump = 0.5 + 0.25 * Math.sin((x / TILE) * 6.283 * 3 + 2 * Math.sin((z / TILE) * 6.283 * 2)) + 0.25 * Math.sin((z / TILE) * 6.283 * 5 + 1.7 * Math.sin((x / TILE) * 6.283 * 3));
    const h = (0.07 + 0.2 * rnd()) * (0.86 + 0.24 * clump), a = rnd() * 6.283, out = h * (0.25 + 1.1 * rnd() ** 2), w = 0.004 + 0.005 * rnd(), c = Math.cos(a), s = Math.sin(a), tone = rnd();
    const at = (t: number, side: number): [number, number, number] => [x + c * out * t * t - s * w * side * (1 - t * t), h * (1.6 * t - 0.6 * t * t), z + s * out * t * t + c * w * side * (1 - t * t)];
    const q = [at(0, -1), at(0, 1), at(0.55, -1), at(0.55, 1), at(1, 0)];
    for (const ox of x < 1 ? [0, TILE] : x > TILE - 1 ? [0, -TILE] : [0]) for (const oz of z < 1 ? [0, TILE] : z > TILE - 1 ? [0, -TILE] : [0])
      for (const n of [0, 1, 2, 2, 1, 3, 2, 3, 4]) { const v = q[n]!; pos.push(v[0] + ox, v[1], v[2] + oz); more.push(tone, clump); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aMore", new THREE.Float32BufferAttribute(more, 2));
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `attribute vec2 aMore; varying vec3 vC; void main(){ vC = vec3(position.y / ${TALLEST}, aMore); vec2 g = position.xz + vec2(${AWAY[0].toFixed(5)}, ${AWAY[1].toFixed(5)}) * position.y; gl_Position = vec4(g / ${TILE.toFixed(1)} * 2.0 - 1.0, 0.9 - position.y * 2.0, 1.0); }`,
    fragmentShader: "varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }",
  });
  const rt = new THREE.WebGLRenderTarget(2048, 2048, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
  const scene = new THREE.Scene(), mesh = new THREE.Mesh(g, m), color = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
  mesh.frustumCulled = false; scene.add(mesh);
  r.setRenderTarget(rt); r.setClearColor(new THREE.Color().setRGB(0.05, 0.4, 0.5), 1); r.clear(); r.render(scene, new THREE.Camera());
  r.setRenderTarget(null); r.setClearColor(color, alpha);
  g.dispose(); m.dispose();
  return rt.texture;
}

/** The one place grass gets its color, for the ground and for blades alike. Needs NOISE and uGreen. */
export const GRASS = /* glsl */ `
  // Slow changes across a pasture: x = lush to thin, y = brighter and darker.
  vec2 meadow(vec2 w){ vec2 a = mat2(0.8, 0.6, -0.6, 0.8) * w, b = mat2(0.28, 0.96, -0.96, 0.28) * w;
    return vec2(vnoise(a * 0.021 + 3.0) * 0.55 + vnoise(b * 0.06) * 0.45, vnoise(b * 0.043 + 40.0) * 0.6 + vnoise(a * 0.17 + 9.0) * 0.4); }
  vec3 grassColor(float up, float tone, vec2 m){
    float t = clamp(up * 1.25, 0.0, 1.0);
    vec3 dead = mix(vec3(0.105, 0.082, 0.040), mix(vec3(0.225, 0.172, 0.082), vec3(0.330, 0.268, 0.140), tone), t);
    vec3 live = mix(vec3(0.044, 0.060, 0.018), mix(vec3(0.088, 0.136, 0.032), vec3(0.160, 0.198, 0.060), tone), t);
    live = mix(live, dead * vec3(0.80, 0.86, 0.66), 0.42 * smoothstep(0.35, 0.8, m.x));
    dead = mix(dead, live * 1.15, 0.22 * smoothstep(0.6, 0.25, m.x)); // a little green hangs on in the low spots
    return mix(dead, live, uGreen) * (0.86 + 0.28 * m.y);
  }`;
export const GRASS_MAP = /* glsl */ `uniform sampler2D tGrass;
  // Two far-apart looks at the same square, traded off in soft patches so the repeat never shows.
  vec3 grassAt(vec2 w){ vec2 p = w / ${TILE.toFixed(1)}; float k = smoothstep(0.42, 0.58, vnoise(w * 0.19 + 70.0)); return mix(texture2D(tGrass, p).rgb, texture2D(tGrass, p + vec2(0.37, 0.61)).rgb, k); }
  vec3 grassMean(){ return textureLod(tGrass, vec2(0.5), 11.0).rgb; }`;
