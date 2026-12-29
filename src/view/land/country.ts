/**
 * The real countryside around the farm: public aerial photos of a creek bottom
 * in Story County, Iowa, with north to the back, at true size. Trees stand
 * where the photo shows trees.
 *
 * Photos: USDA NAIP, served by the USGS National Map (public domain).
 */
import * as THREE from "three";
import { LAND, PIXEL, at } from "../../game/land/land";
import { woodTrees } from "../../game/driving/solid";
import { Kit, seeded } from "../kit";
import { shade } from "../sky/looks";
import { Grove } from "../plants/trees";
import { Crowd, crowds } from "../seen";

const TILES = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile";
const ZOOM = 16, ACROSS = 10;
/** The web-map tile at the corner of the photo. */
const COL = 15767, ROW = 24300;
const corner = at([-512, -512]);
/** Where the photo lies on our land. */
export const PHOTO = { x0: corner.x, z0: corner.z, size: ACROSS * 256 * PIXEL };

/** The photo as ground color, shifted from summer toward late fall by the season, with close-up detail added. */
export const COUNTRY = /* glsl */ `
uniform sampler2D tPhoto; uniform vec4 uPhotoRect; uniform float uPhotoOn, uGreen;
// Noise that settles to its average, and costs nothing, once it's too fine to see. px = meters under each pixel.
float fine(vec2 p, float freq, float px){ float k = 1.0 - smoothstep(0.2, 0.7, freq * px); return k <= 0.0 ? 0.5 : mix(0.5, vnoise(p), k); }
vec3 country(vec2 w){
  float px = length(fwidth(w)); vec2 q = w + (vec2(fine(w * 0.9, 0.9, px), fine(w * 0.9 + 40.0, 0.9, px)) - 0.5) * 0.9;
  vec2 at_ = (q - uPhotoRect.xy) / uPhotoRect.zw; vec3 p = texture2D(tPhoto, at_).rgb;
  // Bring out the small shapes and flatten the big stains.
  vec3 around = textureLod(tPhoto, at_, 4.0).rgb, region = textureLod(tPhoto, at_, 7.0).rgb;
  p = max(mix(around, region, 0.45) + (p - around) * 1.35, 0.0);
  float lum = dot(p, vec3(0.3, 0.6, 0.1)), green = smoothstep(0.0, 0.035, p.g - max(p.r, p.b));
  float woods = green * (1.0 - smoothstep(0.03, 0.075, lum));
  vec3 fall = lum * vec3(1.25, 1.0, 0.62) + vec3(0.03, 0.023, 0.012);
  p = mix(p, mix(fall, lum * vec3(1.35, 1.15, 0.85) + 0.018, woods), green * 0.88 * (1.0 - uGreen));
  vec3 plain = uPhotoOn >= 1.0 ? vec3(0.0) : mix(vec3(0.11, 0.09, 0.045), vec3(0.17, 0.135, 0.075), fbm(w * 0.05)) * mix(vec3(1.0), vec3(0.62, 0.95, 0.6), uGreen);
  p = mix(p, mix(lum * vec3(1.3, 1.1, 0.8) + vec3(0.024, 0.018, 0.012), lum * vec3(1.0, 1.25, 0.5) + vec3(0.026, 0.036, 0.010), uGreen), 1.0 - smoothstep(0.02, 0.07, lum)); // no blue shadows
  p.b = min(p.b, p.r * 0.72); p.g = min(p.g, p.r * (1.02 + 0.5 * uGreen));
  p *= mix(vec3(0.62, 0.575, 0.49), vec3(0.66, 0.68, 0.46), uGreen); p /= 1.0 + max(0.0, dot(p, vec3(0.33)) - 0.08) * 4.0;
  // Tree shadows and wet spots in the photo read as holes from here, so lift them toward the land around.
  float bright = dot(p, vec3(0.33)); p *= max(1.0, mix(1.0, 0.075 / max(bright, 0.004), 0.8));
  p = mix(plain, p, uPhotoOn);
  float d = fine(w * 1.3, 1.3, px) * 0.35 + fine(w * 5.0, 5.0, px) * 0.35 + fine(w * 19.0, 19.0, px) * 0.3;
  return p * (0.64 + 0.72 * d);
}`;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => ok(i);
    i.onerror = () => fail(new Error("An aerial photo didn't load"));
    i.src = src;
  });
}

/** The same shape with its triangles in order of size. */
function biggestFirst(from: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = from.index ? from.toNonIndexed() : from, p = g.attributes.position!, n = p.count / 3, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const size = Array.from({ length: n }, (_, i) => { a.fromBufferAttribute(p, i * 3); b.fromBufferAttribute(p, i * 3 + 1).sub(a); c.fromBufferAttribute(p, i * 3 + 2).sub(a); return b.cross(c).length(); });
  const order = size.map((_, i) => i).sort((i, j) => size[j]! - size[i]!);
  for (const at of Object.values(g.attributes)) { const old = at.array.slice(), w = at.itemSize * 3; order.forEach((from_, to) => { for (let q = 0; q < w; q++) at.array[to * w + q] = old[from_ * w + q]!; }); }
  return g;
}

export class Country {
  readonly group = new THREE.Group();
  /** Every tree on our own land, for the shade they cast. Not what's drawn: that's only the ones in view. */
  readonly woods: THREE.InstancedMesh[];
  /** Trees past the edge of our land. */
  readonly beyond = new THREE.Group();

  /** The wide photo, once it's here, for the map in the corner. */
  photo: HTMLCanvasElement | null = null;

  private readonly crowns: THREE.BufferGeometry[] = [];
  /** Trunks and limbs, the thickest first. */
  private readonly limbs: THREE.BufferGeometry[] = [];
  private readonly bulk = { value: 1 };

  constructor() {
    this.woods = this.plant(woodTrees().map((p) => [p.x, p.z]), this.group);
    this.group.add(this.beyond);
  }

  /** From high up a leaf is smaller than a pixel: draw fewer, each bigger to match, so the woods look just as full. */
  thin(zoom: number): void {
    const kept = THREE.MathUtils.clamp(200 / zoom, 0.2, 1);
    this.bulk.value = 1 / Math.sqrt(kept);
    for (const g of this.crowns) g.setDrawRange(0, Math.floor((g.index!.count / 6) * kept) * 6);
    // Twigs go from sight sooner than trunks.
    const stout = THREE.MathUtils.clamp(260 / zoom, 0.35, 1);
    for (const g of this.limbs) g.setDrawRange(0, Math.floor((g.attributes.position!.count / 3) * stout) * 3);
  }

  /** Fetch the photos and plant the woods. Rejects if there's no connection. */
  async load(): Promise<void> {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = ACROSS * 256;
    const g = canvas.getContext("2d", { willReadFrequently: true })!;
    await Promise.all(Array.from({ length: ACROSS * ACROSS }, async (_, n) => {
      const i = n % ACROSS, j = Math.floor(n / ACROSS);
      g.drawImage(await loadImage(`${TILES}/${ZOOM}/${ROW + j}/${COL + i}`), i * 256, j * 256);
    }));
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false;
    t.anisotropy = 8;
    shade.tPhoto.value = t;
    shade.uPhotoRect.value.set(PHOTO.x0, PHOTO.z0, PHOTO.size, PHOTO.size);
    shade.uPhotoOn.value = 1;
    this.photo = canvas;
    this.plant(this.findWoods(g.getImageData(0, 0, canvas.width, canvas.height)), this.beyond);
  }

  /** Past our own land: woods are the dark, uneven green in the photo; crops are smooth. */
  private findWoods(img: ImageData): [number, number][] {
    const { x0, z0, size } = PHOTO, n = img.width, rnd = seeded(5), spots: [number, number][] = [];
    const lum = (i: number, j: number): number => { const o = (j * n + i) * 4; return img.data[o]! * 0.3 + img.data[o + 1]! * 0.6 + img.data[o + 2]! * 0.1; };
    const APART = 15;
    for (let z = z0 + 4; z < z0 + size - 4; z += APART) for (let x = x0 + 4; x < x0 + size - 4; x += APART) {
      const px = x + (rnd() - 0.5) * 12, pz = z + (rnd() - 0.5) * 12;
      if (px > LAND.x0 && px < LAND.x0 + LAND.size && pz > LAND.z0 && pz < LAND.z0 + LAND.size) continue;
      const i = Math.round(((px - x0) / size) * n), j = Math.round(((pz - z0) / size) * n);
      if (i < 5 || j < 5 || i > n - 6 || j > n - 6) continue;
      let sum = 0, sq = 0;
      for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) { const l = lum(i + a, j + b); sum += l; sq += l * l; }
      const mean = sum / 81, spread = Math.sqrt(Math.max(0, sq / 81 - mean * mean)), o = (j * n + i) * 4;
      if (mean < 88 && spread > 8.5 && img.data[o + 1]! >= img.data[o]!) spots.push([px, pz]);
    }
    return spots;
  }

  /** Plant trees of a few kinds. Each kind is one thing to draw, holding only the trees in view. Gives back every tree there is, for the shade. */
  private plant(spots: [number, number][], into: THREE.Group): THREE.InstancedMesh[] {
    const KINDS = 4, TALL = 16, BLOCK = 340, rr = seeded(90), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
    // How tall each one is and how it's turned, dealt out block by block.
    const blocks = new Map<string, [number, number][]>(), kinds: THREE.Matrix4[][] = Array.from({ length: KINDS }, () => []);
    spots.forEach((s, i) => { const key = `${i % KINDS},${Math.floor(s[0] / BLOCK)},${Math.floor(s[1] / BLOCK)}`, b = blocks.get(key); if (b) b.push(s); else blocks.set(key, [s]); });
    for (const [key, mine] of blocks) for (const [x, z] of mine) { const h = 12 + rr() * 8; kinds[Number(key[0])]!.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, rr() * 6.28), new THREE.Vector3(h, h, h).divideScalar(TALL))); }
    return Array.from({ length: KINDS }, (_, v) => {
      const k = new Kit(30 + v), r = seeded(60 + v), grove = new Grove(k, r);
      grove.tree(0, 0, TALL, ["#927c52", "#a07f4c", "#7f6c48"], v % 2 ? "maple" : "oak", true);
      const crown = grove.build(this.bulk), at = kinds[v]!;
      this.crowns.push(crown.geometry);
      const wood = k.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
      wood.geometry = biggestFirst(wood.geometry); this.limbs.push(wood.geometry);
      const all = [crown, wood].map((part) => {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, at.length);
        at.forEach((a, i) => inst.setMatrixAt(i, a));
        return inst;
      });
      if (!at.length) return all;
      const seen = all.map((a) => { const m = new THREE.InstancedMesh(a.geometry, a.material, 0); m.frustumCulled = false; into.add(m); return m; });
      const crowd = new Crowd(all[0]!.instanceMatrix.array, 16, 12, 14, 20, (n) => { for (const m of seen) m.count = n; });
      for (const m of seen) m.instanceMatrix = crowd.to;
      crowds.push(crowd);
      return all;
    }).flat();
  }
}
