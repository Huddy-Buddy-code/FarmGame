/**
 * Photographs of real gravel, stony dirt, peeling paint, rusty tin, galvanized
 * iron, straw, concrete, machine paint, worn iron and rubber, from Poly Haven (CC0; see photos/README.md). They share one stack of pictures,
 * because the ground is already at the graphics card's limit of sixteen.
 *
 * Each photo is two pictures: its color, and its bumps with one extra channel.
 * Colors are used relative to the photo's own average, so the game still picks
 * the color of the road and the photo only says what it's made of. From afar a
 * photo averages out to exactly 1, and nothing shifts as you zoom.
 */
import * as THREE from "three";

const SIZE = 1024;
/** In the order they're stacked. The extra channel is height, height, how long the paint holds on, rust, height, height, cracks, chips, rust, and height. `mean` is the picture's average color. */
const SHOTS = [
  { mean: [0.6694, 0.6535, 0.6105], urls: [new URL("./photos/gravel.webp", import.meta.url).href, new URL("./photos/gravel.bump.webp", import.meta.url).href] },
  { mean: [0.5845, 0.529, 0.4297], urls: [new URL("./photos/stony.webp", import.meta.url).href, new URL("./photos/stony.bump.webp", import.meta.url).href] },
  { mean: [0.2794, 0.2618, 0.2277], urls: [new URL("./photos/paint.webp", import.meta.url).href, new URL("./photos/paint.bump.webp", import.meta.url).href] },
  { mean: [0.472, 0.4653, 0.4563], urls: [new URL("./photos/tin.webp", import.meta.url).href, new URL("./photos/tin.bump.webp", import.meta.url).href] },
  { mean: [0.6669, 0.702, 0.6857], urls: [new URL("./photos/galvanized.webp", import.meta.url).href, new URL("./photos/galvanized.bump.webp", import.meta.url).href] },
  { mean: [0.3322, 0.3144, 0.2879], urls: [new URL("./photos/straw.webp", import.meta.url).href, new URL("./photos/straw.bump.webp", import.meta.url).href] },
  { mean: [0.4893, 0.4301, 0.3412], urls: [new URL("./photos/concrete.webp", import.meta.url).href, new URL("./photos/concrete.bump.webp", import.meta.url).href] },
  { mean: [0.2513, 0.2513, 0.2513], urls: [new URL("./photos/enamel.webp", import.meta.url).href, new URL("./photos/enamel.bump.webp", import.meta.url).href] },
  { mean: [0.3415, 0.2607, 0.2081], urls: [new URL("./photos/iron.webp", import.meta.url).href, new URL("./photos/iron.bump.webp", import.meta.url).href] },
  { mean: [0.3015, 0.3015, 0.3015], urls: [new URL("./photos/rubber.webp", import.meta.url).href, new URL("./photos/rubber.bump.webp", import.meta.url).href] },
];

function stack(data: Uint8Array, size: number): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(data, size, size, SHOTS.length * 2);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
/** Until they've loaded, plain averages stand in. */
export const shots = { tShots: { value: stack(new Uint8Array(SHOTS.flatMap((s) => [...s.mean.map((v) => Math.round(v * 255)), 255, 128, 128, 128, 255])), 1) } };

/** Fetch the pictures and swap them in. If any is missing, the plain colors stay. */
export async function loadShots(): Promise<void> {
  const c = document.createElement("canvas"); c.width = c.height = SIZE;
  const g = c.getContext("2d", { willReadFrequently: true })!, data = new Uint8Array(SIZE * SIZE * 4 * SHOTS.length * 2);
  const pics = await Promise.all(SHOTS.flatMap((s) => s.urls).map(async (src) => { const i = new Image(); i.src = src; await i.decode(); return i; }));
  pics.forEach((p, i) => { g.drawImage(p, 0, 0); data.set(g.getImageData(0, 0, SIZE, SIZE).data, i * SIZE * SIZE * 4); });
  shots.tShots.value.dispose();
  shots.tShots.value = stack(data, SIZE);
}

const lin = (v: number[]): string => `vec3(${v.map((c) => (c ** 2.2).toFixed(5)).join(", ")})`;
export const SHOT_GL = /* glsl */ `uniform highp sampler2DArray tShots;
  // c: color against the photo's average. tilt: which way the surface leans, along u and v. x: the extra channel.
  struct Shot { vec3 c; vec2 tilt; float x; };
  Shot shot(int i, vec2 uv, vec2 dx, vec2 dy){
    vec3 mean = ${SHOTS.map((s, i) => (i < SHOTS.length - 1 ? `i == ${i} ? ` : "") + lin(s.mean)).join(" : ")};
    vec3 c = textureGrad(tShots, vec3(uv, float(i * 2)), dx, dy).rgb, b = textureGrad(tShots, vec3(uv, float(i * 2 + 1)), dx, dy).rgb;
    return Shot(pow(c, vec3(2.2)) / mean, vec2(b.r * 2.0 - 1.0, 1.0 - b.g * 2.0), b.b); }
  // Laid twice, turned and shifted, swapping from one to the other stone by stone, so it never repeats in rows.
  Shot spreadShot(int i, vec2 p, vec2 dx, vec2 dy, float swap){
    const mat2 R = mat2(0.788, 0.616, -0.616, 0.788);
    Shot a = shot(i, p, dx, dy), b = shot(i, R * p * 0.9 + 0.37, R * dx * 0.9, R * dy * 0.9); b.tilt = b.tilt * R;
    float k = smoothstep(-0.18, 0.18, swap - 0.5 + (b.x - a.x) * 0.35);
    return Shot(mix(a.c, b.c, k), mix(a.tilt, b.tilt, k), mix(a.x, b.x, k)); }`;
