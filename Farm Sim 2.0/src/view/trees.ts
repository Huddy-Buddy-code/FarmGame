/** Trees and brush: limbs that fork like real ones, and leaves in clusters at their ends. */
import * as THREE from "three";
import type { TreeKind } from "../game/config";
import { seeded } from "./kit";
import type { Kit } from "./kit";
import { LEAF_CARD, shade } from "./looks";
import { wind } from "./scatter";

const BARK = { rough: 0.9 };

/** A bare tree's limbs, forking `levels` times. */
export function branches(k: Kit, x: number, z: number, h: number, rnd: () => number, levels: number, sides = 5, girth = 1): void {
  const grow = (a: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, left: number): void => {
    const b = a.clone().addScaledVector(dir, len);
    k.bar([a.x, a.y, a.z], [b.x, b.y, b.z], rad, left > 1 ? "#5a4c3e" : "#6b5c4b", BARK, left > 1 ? sides : 3);
    if (!left) return;
    const n = left === levels ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * 6.28 + rnd() * 1.4, out = 0.55 + rnd() * 0.4;
      const d = dir.clone().multiplyScalar(1 - out * 0.55).add(new THREE.Vector3(Math.cos(t) * out, 0.18, Math.sin(t) * out)).normalize();
      grow(a.clone().lerp(b, 0.62 + 0.38 * rnd()), d, len * (0.6 + rnd() * 0.18), rad * 0.52, left - 1);
    }
  };
  grow(new THREE.Vector3(x, 0, z), new THREE.Vector3((rnd() - 0.5) * 0.1, 1, (rnd() - 0.5) * 0.1).normalize(), h * 0.38, h * 0.024 * girth, levels);
}

let sprigArt: THREE.Texture | null = null;
/** Sprigs drawn inside a diamond, for the cards that make up a tree. Small leaves: r = shade, g = is anything there. Needles: b and a, likewise. */
function sprig(): THREE.Texture {
  if (sprigArt) return sprigArt;
  const N = 128, r = seeded(77), out = new Uint8Array(N * N * 4);
  const draw = (at: number, count: number, reach: number, shape: (g: CanvasRenderingContext2D) => void): void => {
    const c = document.createElement("canvas"), g = c.getContext("2d")!;
    c.width = c.height = N;
    for (let i = 0; i < count; i++) {
      let x = 0, y = 0;
      do { x = r() * 2 - 1; y = r() * 2 - 1; } while (Math.abs(x) + Math.abs(y) > reach);
      const v = Math.round(178 + r() * 77);
      g.save(); g.translate(((x + 1) * N) / 2, ((y + 1) * N) / 2); g.rotate(Math.atan2(y, x) + (r() - 0.5) * 1.6);
      g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); shape(g); g.fill(); g.restore();
    }
    // Clear spots keep a leafy brightness, so edges don't pick up a black rim.
    const d = g.getImageData(0, 0, N, N).data;
    for (let i = 0; i < d.length; i += 4) { out[i + at] = d[i + 3]! < 200 ? 215 : d[i]!; out[i + at + 1] = d[i + 3]!; }
  };
  draw(0, 26, 0.78, (g) => g.ellipse(0, 0, 13, 5.6, 0, 0, 6.3));
  draw(2, 120, 0.8, (g) => g.rect(-12, -1.3, 24, 2.6));
  sprigArt = new THREE.DataTexture(out, N, N);
  Object.assign(sprigArt, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4, needsUpdate: true });
  return sprigArt;
}

interface Cluster { x: number; y: number; z: number; r: number }
/** How each kind of tree is built: where it forks, how far its limbs reach out, and how upright it grows. */
const HABIT: Record<Exclude<TreeKind, "fir">, { fork: number; out: number; rise: number; limbs: number; girth: number }> = {
  oak: { fork: 0.2, out: 0.95, rise: 0.3, limbs: 6, girth: 0.03 },
  maple: { fork: 0.2, out: 0.72, rise: 0.5, limbs: 6, girth: 0.024 },
  gold: { fork: 0.24, out: 0.5, rise: 0.7, limbs: 5, girth: 0.021 },
};

/** Collects trees and brush, then welds all their leaves into one mesh. */
export class Grove {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  /** Each leaf's center, and how early it falls: 0 is never. Sides of the card carry +2. */
  private card: number[] = [];
  private at: number[] = [];
  constructor(private readonly trunks: Kit, private readonly rnd: () => number) {}

  /** A tapering length of limb. */
  private limb(a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, sides: number, hex: string): void {
    const dir = b.clone().sub(a), g = new THREE.CylinderGeometry(rb, ra, dir.length(), sides, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    this.trunks.add(g, hex, {}, BARK, 0.06);
  }

  tree(x: number, z: number, h: number, colors: string[], kind: TreeKind): void {
    if (kind === "fir") { this.spruce(x, z, h, colors); return; }
    const r = this.rnd, k = HABIT[kind], ends: Cluster[] = [], up = new THREE.Vector3(0, 1, 0), LEVELS = 3;
    const grow = (a: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, left: number): void => {
      // Every limb bends a little, and turns up toward the light.
      const mid = a.clone().addScaledVector(dir, len * 0.5), on = dir.clone().add(new THREE.Vector3((r() - 0.5) * 0.4, k.rise * 0.45, (r() - 0.5) * 0.4)).normalize(), b = mid.clone().addScaledVector(on, len * 0.5);
      const sides = [4, 5, 7, 11][left]!, hex = left > 1 ? "#5b4e41" : "#66594a";
      this.limb(a, mid, rad, rad * 0.8, sides, hex); this.limb(mid, b, rad * 0.8, rad * 0.62, sides, hex);
      if (left < 2) ends.push({ x: b.x, y: b.y, z: b.z, r: h * (left ? 0.115 : 0.095) * (0.85 + r() * 0.3) });
      if (!left) return;
      const n = left === LEVELS ? k.limbs : 3, turn = r() * 6.28;
      for (let i = 0; i < n; i++) {
        // The first one carries on; the rest fan out around it.
        const lead = i === 0, az = turn + i * 2.4 + (r() - 0.5) * 0.5, out = (lead ? 0.15 : k.out) * (0.8 + r() * 0.4);
        const d = on.clone().multiplyScalar(lead ? 1 : 0.55).add(new THREE.Vector3(Math.cos(az) * out, k.rise * 0.6 + (left === LEVELS ? 0.12 * (i % 3) : 0), Math.sin(az) * out)).normalize();
        grow(left === LEVELS || lead ? b : mid.clone().lerp(b, r()), d, (left === LEVELS ? h * 0.33 : len * 0.66) * (0.85 + r() * 0.3), rad * 0.62 * (lead ? 0.85 : 0.6), left - 1);
      }
    };
    const root = new THREE.Vector3(x, 0, z), lean = up.clone().add(new THREE.Vector3((r() - 0.5) * 0.12, 0, (r() - 0.5) * 0.12)).normalize();
    this.limb(root, root.clone().addScaledVector(lean, h * 0.05), h * k.girth * 1.7, h * k.girth, 11, "#54483c"); // roots flare
    grow(root, lean, h * k.fork, h * k.girth, LEVELS);
    this.leaves(ends, colors, 74, 0.2);
  }

  /** Brush: a few leafy lumps straight out of the ground. */
  shrub(x: number, z: number, size: number, colors: string[]): void {
    const r = this.rnd, ends: Cluster[] = [];
    for (let i = 0; i < 6; i++) { const a = i * 2.4 + r(), d = i ? size * (0.25 + r() * 0.35) : 0; ends.push({ x: x + Math.cos(a) * d, y: size * (i ? 0.25 + r() * 0.35 : 0.62), z: z + Math.sin(a) * d, r: size * (0.28 + r() * 0.14) }); }
    this.leaves(ends, colors, 60, 0.12);
  }

  /** Fill clusters with leaves, lit and shaded as parts of one crown. */
  private leaves(ends: Cluster[], colors: string[], each: number, leaf: number): void {
    const r = this.rnd, lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity), c = new THREE.Color();
    for (const e of ends) { lo.min(new THREE.Vector3(e.x - e.r, e.y - e.r, e.z - e.r)); hi.max(new THREE.Vector3(e.x + e.r, e.y + e.r, e.z + e.r)); }
    const mid = lo.clone().lerp(hi, 0.5), half = hi.clone().sub(lo).multiplyScalar(0.5), p = new THREE.Vector3(), n = new THREE.Vector3(), from = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
    mid.y -= half.y * 0.25;
    for (const e of ends) {
      const tone = 0.9 + r() * 0.2, hue = colors[Math.floor(r() * colors.length)]!;
      for (let i = 0; i < each; i++) {
        const y = r() * 1.8 - 0.8, a = r() * 6.283, s = Math.sqrt(1 - Math.min(1, y * y)), deep = 0.4 + 0.7 * Math.sqrt(r());
        n.set(Math.cos(a) * s, y, Math.sin(a) * s);
        p.set(e.x + n.x * e.r * deep, Math.max(0.05, e.y + n.y * e.r * 0.72 * deep), e.z + n.z * e.r * deep);
        from.set((p.x - mid.x) / half.x, (p.y - mid.y) / (half.y * 1.25), (p.z - mid.z) / half.z);
        const open = Math.min(1, from.length());
        u.set(r() - 0.5, (r() - 0.5) * 0.6, r() - 0.5).normalize(); v.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(u).normalize();
        n.multiplyScalar(0.5).addScaledVector(from, 0.7); n.y += 0.4; n.normalize();
        c.set(r() < 0.6 ? hue : colors[Math.floor(r() * colors.length)]!).multiplyScalar(tone * (0.64 + 0.46 * THREE.MathUtils.smoothstep(open, 0.3, 0.95)) * (0.88 + 0.12 * from.y) * (0.93 + r() * 0.14));
        this.put(p, u, v, leaf * (1.45 + r() * 1.1), n, c, 0.001 + r() * 0.98);
      }
    }
  }

  /** Boughs in tiers, each drooping and lifting again at the tip, hung with needles. */
  private spruce(x: number, z: number, h: number, colors: string[]): void {
    const r = this.rnd, c = new THREE.Color(), p = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3(), TIERS = Math.round(h * 2.4);
    this.limb(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, h * 0.97, z), h * 0.02, h * 0.003, 8, "#4d4035");
    for (let i = 0; i < TIERS; i++) {
      const t = 0.05 + (0.93 * (i + r() * 0.6)) / TIERS, reach = h * 0.215 * (1 - t) ** 0.85 + 0.12, boughs = Math.round(10 - 5 * t), turn = r() * 6.28;
      for (let b = 0; b < boughs; b++) {
        const az = turn + (b / boughs) * 6.283 + (r() - 0.5) * 0.35, long = reach * (0.8 + r() * 0.35), cx = Math.cos(az), cz = Math.sin(az), many = Math.round(5 + long * 8), tone = 0.86 + r() * 0.28;
        if (long > 0.7) this.limb(new THREE.Vector3(x, h * t, z), new THREE.Vector3(x + cx * long * 0.7, h * t - long * 0.12, z + cz * long * 0.7), 0.035, 0.012, 3, "#54463a");
        for (let j = 0; j < many; j++) {
          const s = 0.12 + 0.88 * Math.sqrt(r()), side = (r() - 0.5) * 0.7 * long * s, y = h * t + long * (0.05 * s - 0.42 * s * s + 0.2 * s * s * s) - Math.abs(side) * 0.18;
          p.set(x + cx * long * s - cz * side, Math.max(0.12, y), z + cz * long * s + cx * side);
          u.set(cx - (cz * side) / long, -0.25 + 0.4 * s - r() * 0.2, cz + (cx * side) / long).normalize(); v.set(-cz + (r() - 0.5) * 0.7, (r() - 0.5) * 1.1, cx + (r() - 0.5) * 0.7).cross(u).cross(u).normalize();
          n.set(cx * 0.75, 0.62, cz * 0.75).normalize();
          c.set(colors[Math.floor(r() * colors.length)]!).multiplyScalar(tone * (0.5 + 0.62 * s) * (0.92 + r() * 0.16));
          this.put(p, u, v, (0.34 + 0.24 * r()) * Math.min(1.3, 0.75 + long * 0.3), n, c, 0);
        }
      }
    }
  }

  /** One card, a diamond `s` long each way. */
  private put(p: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3, s: number, n: THREE.Vector3, c: THREE.Color, falls: number): void {
    const base = this.pos.length / 3;
    for (const [a, b] of [[-1, 0], [0, -0.7], [1, 0], [0, 0.7]] as const) {
      this.pos.push(p.x + (u.x * a + v.x * b) * s, p.y + (u.y * a + v.y * b) * s, p.z + (u.z * a + v.z * b) * s);
      this.nor.push(n.x, n.y, n.z); this.at.push(a, b / 0.7); this.col.push(c.r, c.g, c.b); this.card.push(p.x, p.y, p.z, falls + (b ? 2 : 0));
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** A plain ball of leaves, for woods seen from afar. It keeps its twigs when they fall. */
  blob(x: number, y: number, z: number, rad: number, squash: number, colors: string[], n: number, leaf: number): void {
    const r = this.rnd, c = new THREE.Color(), nrm = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const cosT = r() * 1.75 - 0.75, ph = r() * 6.283, sinT = Math.sqrt(1 - Math.min(1, cosT * cosT));
      nrm.set(Math.cos(ph) * sinT, cosT, Math.sin(ph) * sinT);
      const depth = 0.72 + r() * 0.36;
      p.set(x + nrm.x * rad * depth, y + nrm.y * rad * squash * depth, z + nrm.z * rad * depth);
      u.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(nrm).normalize(); v.crossVectors(nrm, u).addScaledVector(nrm, (r() - 0.5) * 1.1).normalize();
      const s = leaf * (1.45 + r() * 1.1);
      // Shade the undersides and the inner leaves.
      c.set(colors[Math.floor(r() * colors.length)]!).multiplyScalar((0.66 + 0.34 * ((depth - 0.72) / 0.36)) * (0.8 + 0.2 * cosT) * (0.92 + r() * 0.16));
      nrm.y += 0.6;
      this.put(p, u, v, s, nrm, c, 0.99);
    }
  }

  build(): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute("aCard", new THREE.Float32BufferAttribute(this.card, 4)); g.setAttribute("aAt", new THREE.Float32BufferAttribute(this.at, 2)); g.setIndex(this.idx);
    g.normalizeNormals();
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uWind: wind, uLeaves: shade.uLeaves, uLeafSize: shade.uLeafSize, uTurn: shade.uTurn, tSprig: { value: sprig() } });
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uWind, uLeaves, uLeafSize, uTurn; attribute vec4 aCard; attribute vec2 aAt; varying vec3 vSprig;").replace("#include <begin_vertex>", `#include <begin_vertex>
        vec3 p = transformed; ${LEAF_CARD} transformed = p;
        vSprig = vec3(aAt * 0.5 + 0.5, falls < 0.0005 ? -1.0 : gone);
        // Green until they turn. Evergreens never do.
        vColor.rgb = mix(vColor.rgb, vec3(0.40, 0.56, 0.17) * (0.1 + 0.74 * dot(vColor.rgb, vec3(0.4))), (1.0 - uTurn) * step(0.0005, falls));
        vColor.rgb = mix(vColor.rgb * vec3(0.84, 0.82, 0.78), vec3(0.15, 0.125, 0.1), gone);
        // A light breeze, in real meters whatever the size of the tree: the crown leans a hand's width, leaves stir on the spot.
        vec3 spot = aCard.xyz; float grown = 1.0;
        #ifdef USE_INSTANCING
        grown = length(instanceMatrix[1].xyz); spot = (instanceMatrix * vec4(spot, 1.0)).xyz;
        #endif
        float sway = sin(uWind * 0.6 + spot.x * 0.05 + spot.z * 0.04) + 0.35 * sin(uWind * 1.4 + spot.x * 0.21);
        vec3 stir = vec3(sway * 0.00035 * spot.y * spot.y, 0.0, 0.0) + 0.007 * sin(uWind * vec3(1.9, 2.3, 1.7) + spot.zxy * 5.0);
        #ifdef USE_INSTANCING
        stir = stir * mat3(instanceMatrix) / (grown * grown);
        #endif
        transformed += stir;`);
      // Leaves are cards: light both faces the same.
      s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;")
        .replace("#include <common>", "#include <common>\nuniform sampler2D tSprig; varying vec3 vSprig;")
        .replace("#include <color_fragment>", `#include <color_fragment>
          if (vSprig.z < 0.5) { vec4 art = texture2D(tSprig, vSprig.xy); vec2 leafy = vSprig.z < -0.5 ? art.ba : art.rg; if (leafy.y < mix(0.45, 0.2, smoothstep(0.05, 0.3, fwidth(vSprig.x)))) discard; diffuseColor.rgb *= leafy.x; }`);
    };
    const mesh = new THREE.Mesh(g, m);
    return mesh; // shade comes from TreeShade: a crisp shadow map speckles leaves
  }
}

