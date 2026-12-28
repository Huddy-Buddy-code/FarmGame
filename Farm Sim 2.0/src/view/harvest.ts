/** The machines that plant and harvest: planter, grain wagon and combine. */
import * as THREE from "three";
import { stand } from "./relief";
import { DUSK, Lamps } from "./lights";
import type { LampPlan } from "./lights";
import { AUGER, WAGON } from "../game/config";
import type { Auger } from "../game/config";
import type { Crop } from "../game/crop";
import { smallGrain } from "./grainhead";
import type { Tool, Tractor } from "../game/tractor";
import { Kit, MachineSkin, NOISE } from "./kit";
import { BLACK, CAST, CREAM, IRON, NameDecal, PAINT, RUBBER, SCALE, STEEL, dishGeo, farmer, tireGeo } from "./machines";
import type { Machine } from "./machines";
import { DARK, PLASTIC, SILVER, combineShape, radial } from "./shapes";

const lerp = THREE.MathUtils.lerp, ease = (t: number): number => t * t * (3 - 2 * t);

/** Loose grain: shelled corn is gold, wheat a paler brown. Grainy up close. */
const LOOSE = { corn: new THREE.MeshStandardMaterial({ color: "#c98f2e", roughness: 0.8 }), wheat: new THREE.MeshStandardMaterial({ color: "#bd9460", roughness: 0.85 }) };
// Marked as part of a machine up front, as only one of them is on it when it's built.
for (const m of [LOOSE.corn, LOOSE.wheat]) m.defines = { ...m.defines, STIFF: 1 };
for (const m of [LOOSE.corn, LOOSE.wheat]) m.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vP;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvP = (modelMatrix * vec4(position, 1.0)).xyz;");
  s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vP; ${NOISE}`).replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= 0.62 + 0.5 * vnoise(vP.xz * 34.0) + 0.25 * vnoise(vP.xz * 6.0);");
};
/** A heap filling a box `w` by `d`, highest at (px, pz). */
function heap(w: number, d: number, px: number, pz: number): THREE.Mesh {
  const g = new THREE.PlaneGeometry(w, d, 14, 10).rotateX(-Math.PI / 2), p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) p.setY(i, 0.42 * Math.exp(-(((p.getX(i) - px) / (w * 0.36)) ** 2 + ((p.getZ(i) - pz) / (d * 0.4)) ** 2)) + 0.015 * Math.sin(i * 7.7));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, LOOSE.corn);
  m.receiveShadow = true;
  return m;
}

export class PlanterModel {
  readonly root = new THREE.Group();
  private readonly lifter = new THREE.Group();
  private readonly discs: THREE.Mesh[] = [];
  readonly skin: MachineSkin;

  constructor(readonly unit: Tool) {
    this.root.scale.setScalar(SCALE);
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, k = new Kit(21);
    k.box(0.12, 0.12, 2.5, "#ffffff", { at: [-1.75, 0.62, 0] }, PAINT);
    for (const s of [1, -1]) k.bar([-1.75, 0.62, s * 0.36], [-1.08, 0.5, s * 0.36], 0.045, "#ffffff", PAINT).bar([-1.7, 0.66, s * 0.3], [-1.12, 1.18, 0], 0.04, "#ffffff", PAINT);
    k.bar([-0.45, 1.08, 0], [-1.12, 1.16, 0], 0.03, "#77797a", STEEL);
    for (const s of [1, -1]) {
      k.add(tireGeo(0.32, 0.15, 0.16), "#222223", { at: [-1.75, 0.32, s * 0.615] }, RUBBER).add(dishGeo(0.17, 0.07), CREAM, { at: [-1.75, 0.32, s * 0.615] }, { rough: 0.4 });
      // Marker arm, folded up.
      k.bar([-1.75, 0.68, s * 1.24], [-1.75, 1.75, s * 1.02], 0.025, "#ffffff", PAINT).tube(0.13, 0.13, 0.015, "#a7aaac", { at: [-1.75, 1.8, s * 1.0], rot: [1.4, 0, 0] }, STEEL);
    }
    // One big tank, blowing seed down to every row.
    k.round(0.72, 0.62, 1.5, 0.16, "#dde0de", { at: [-1.7, 1.18, 0] }, { rough: 0.35 }).round(0.6, 0.08, 1.2, 0.03, DARK, { at: [-1.7, 1.51, 0] }, PLASTIC).tube(0.15, 0.15, 0.2, DARK, { at: [-1.5, 0.82, 0.55], rot: [Math.PI / 2, 0, 0] }, PLASTIC, 18);
    for (const s of [1, -1]) k.box(0.03, 0.09, 0.09, "#b3261a", { at: [-1.83, 0.75, s * 1.15] }, { rough: 0.2 });
    for (let i = 0; i < 4; i++) {
      const z = (i - 1.5) * (0.8 / SCALE);
      k.bar([-1.95, 1.05, z * 0.6], [-2.34, 0.92, z], 0.022, BLACK, RUBBER);
      for (const y of [0.52, 0.7]) k.box(0.36, 0.03, 0.12, CAST, { at: [-1.98, y - 0.03, z], rot: [0, 0, 0.12] }, IRON);
      k.box(0.62, 0.09, 0.09, "#ffffff", { at: [-2.42, 0.5, z] }, PAINT); k.box(0.07, 0.36, 0.14, "#ffffff", { at: [-2.2, 0.5, z] }, PAINT);
      k.round(0.3, 0.24, 0.26, 0.06, DARK, { at: [-2.36, 0.78, z] }, PLASTIC);
      k.tube(0.09, 0.05, 0.16, BLACK, { at: [-2.36, 0.6, z] }, IRON); k.tube(0.02, 0.02, 0.5, BLACK, { at: [-1.98, 0.75, z + 0.1], rot: [0, 0, 0.5] }, RUBBER);
      k.bar([-2.7, 0.5, z], [-2.84, 0.2, z], 0.025, CAST, IRON);
      for (const s of [1, -1]) {
        const d = new Kit().tube(0.19, 0.19, 0.012, "#b4b7b9", { rot: [Math.PI / 2, 0, 0] }, STEEL, 22).box(0.02, 0.32, 0.02, "#77797a", {}, STEEL).build(mat);
        d.position.set(-2.42, 0.17, z + s * 0.03); d.rotation.y = s * 0.09; this.discs.push(d);
        const w = new Kit().add(tireGeo(0.16, 0.06, 0.09), "#262627", {}, RUBBER).add(dishGeo(0.09, 0.03), "#c9c4b4", {}, STEEL).build(mat);
        w.position.set(-2.86, 0.16, z + s * 0.065); w.rotation.x = s * 0.25; this.discs.push(w);
      }
    }
    this.lifter.add(k.build(mat), ...this.discs);
    this.root.add(this.lifter);
  }

  update(dt: number): void {
    const p = this.unit, pose = p.by?.pose ?? p.pose;
    stand(this.root, pose, 0.4, 3, 1.2);
    this.lifter.position.y = p.by ? lerp(-0.03, 0.36, ease(p.lift)) : 0;
    if (p.by && p.lift < 0.4) for (const d of this.discs) d.rotation.z -= (p.by.speed * dt) / (0.18 * SCALE);
    this.skin.update("#b8472a", p.fade);
  }
}

/** Panels between a rim and a smaller floor: the sloped lower half of a hopper. */
function funnel(top: [number, number, number, number], y1: number, bottom: [number, number, number, number], y0: number): THREE.BufferGeometry {
  const ring = ([x0, z0, x1, z1]: [number, number, number, number], y: number): number[][] => [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], a = ring(top, y1), b = ring(bottom, y0), v: number[] = [];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; for (const q of [a[i]!, b[j]!, b[i]!, a[i]!, a[j]!, b[j]!]) v.push(...q); }
  for (const q of [b[0]!, b[1]!, b[2]!, b[0]!, b[2]!, b[3]!]) v.push(...q);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
  return g;
}

/** Built at world size, axle at the origin, with the chute on the left. */
export class WagonModel {
  readonly root = new THREE.Group();
  private readonly wheels: THREE.Mesh[] = [];
  private readonly load = heap(4.1, 2.2, 0, 0);
  readonly skin: MachineSkin;
  private last: { x: number; z: number } | null = null;

  constructor(readonly unit: Tool, private readonly paint: string) {
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, k = new Kit(23), L = 2.1, W = 1.15;
    k.add(funnel([-L, -W, L, W], 1.72, [-0.42, -1.12, 0.42, -0.25], 0.98), "#e8e8e8", {}, PAINT);
    for (const s of [1, -1]) {
      k.box(L * 2, 1.02, 0.05, "#ffffff", { at: [0, 2.23, s * W] }, PAINT, 0.03).box(0.05, 1.02, W * 2, "#ffffff", { at: [s * L, 2.23, 0] }, PAINT, 0.03);
      k.box(L * 2 + 0.14, 0.09, 0.11, "#f0f0f0", { at: [0, 2.75, s * W] }, PAINT).box(0.11, 0.09, W * 2 + 0.1, "#f0f0f0", { at: [s * L, 2.75, 0] }, PAINT);
      k.box(L * 2 + 0.02, 0.2, 0.02, DARK, { at: [0, 1.84, s * (W + 0.03)] }, PLASTIC).box(L * 2, 0.035, 0.02, "#f1c33a", { at: [0, 2.0, s * (W + 0.035)] }, { rough: 0.4 }).box(0.06, 1, 0.06, "#e6e6e6", { at: [L - 0.03, 2.22, s * (W + 0.03)] }, PAINT).box(0.06, 1, 0.06, "#e6e6e6", { at: [-L + 0.03, 2.22, s * (W + 0.03)] }, PAINT);
      for (const t of [1, -1]) k.bar([t * 1.7, 1.75, s * 1.0], [t * 1.25, 0.74, s * 0.55], 0.05, CAST, IRON).bar([t * 0.3, 1.2, s * 0.6], [t * 1.25, 0.74, s * 0.55], 0.035, CAST, IRON);
      k.box(3.6, 0.14, 0.1, CAST, { at: [0.1, 0.7, s * 0.55] }, IRON);
      k.bar([1.85, 0.68, s * 0.55], [WAGON.tongue - 0.25, 0.62, 0], 0.055, CAST, IRON);
      k.tube(0.05, 0.05, 0.03, "#b3261a", { at: [-L - 0.05, 1.95, s * 0.95], rot: [0, 0, Math.PI / 2] }, { rough: 0.3 });
    }
    k.box(0.14, 0.14, 1.7, CAST, { at: [0, 0.56, 0] }, IRON).box(0.5, 0.08, 0.16, CAST, { at: [WAGON.tongue - 0.1, 0.62, 0] }, IRON);
    k.box(0.09, 0.5, 0.09, CAST, { at: [WAGON.tongue - 0.7, 0.4, 0.12] }, IRON); // jack stand
    // Chute and its door, and the wheel that opens it.
    k.box(0.8, 0.05, 0.75, "#c8ccca", { at: [0, 0.92, -1.42], rot: [-0.55, 0, 0] }, STEEL); for (const s of [1, -1]) k.box(0.04, 0.26, 0.75, "#ffffff", { at: [s * 0.4, 1.02, -1.42], rot: [-0.55, 0, 0] }, PAINT);
    k.add(new THREE.TorusGeometry(0.2, 0.018, 6, 20), BLACK, { at: [0.62, 1.55, -1.22] }, IRON);
    // The cover, rolled up along one side.
    k.tube(0.09, 0.09, L * 2 + 0.1, "#2c3033", { at: [0, 2.86, W], rot: [0, 0, Math.PI / 2] }, PLASTIC);
    this.root.add(k.build(mat));
    for (const s of [1, -1] as const) {
      const w = radial(mat, s, 0.56, 0.42, SILVER, 16);
      w.position.set(0, 0.56, s * 0.98); this.wheels.push(w); this.root.add(w);
    }
    this.root.add(this.load);
  }

  update(): void {
    const t = this.unit, p = t.pose, full = t.grain / t.room;
    if (this.last) { const d = (p.x - this.last.x) * Math.cos(p.h) + (p.z - this.last.z) * Math.sin(p.h); if (Math.abs(d) < 20) for (const w of this.wheels) w.rotation.z -= d / 0.56; }
    this.last = { x: p.x, z: p.z };
    stand(this.root, p, 1.8, 1.8, 0.9);
    this.load.visible = full > 0.004; this.load.material = LOOSE[t.crop];
    // The bottom is a funnel, so the first bushels rise fast in a small spot.
    const low = Math.min(1, full / 0.32) ** 0.45;
    this.load.position.set(0, full < 0.32 ? lerp(1.0, 1.72, low) : lerp(1.72, 2.52, (full - 0.32) / 0.68), lerp(-0.68, 0, low));
    this.load.scale.set(lerp(0.2, 1, low), lerp(0.35, 1, low), lerp(0.36, 1, low));
    this.skin.update(this.paint, t.fade);
  }
}

/** A header for corn or for wheat: what's drawn, the parts that turn, the reel if it has one, and how it folds, if it does. */
export interface Head { group: THREE.Object3D; spin: THREE.Object3D[]; reel?: THREE.Object3D[]; fold?: (open: number) => void }
type V3 = [number, number, number];
/** What sets one combine apart from another. Built at world size, with the axle at the origin the big one, up front. */
export interface CombinePlan {
  shape: (k: Kit) => THREE.Mesh;
  /** Name: along, up, out and size. Corn in the tank: length, width, along, and its height empty and full. */
  decal: [number, number, number, number]; load: [number, number, number, number, number]; driver: [number, number];
  /** Work lights on the cab, and one on the right at the back. */
  front: [number, number][]; frontZ: number[]; rear: V3; lamps: LampPlan;
  auger: Auger; /** How high it's hinged, and how far left. */ augerAt: [number, number];
  heads: Record<Crop, (mat: THREE.Material) => Head>; headAt: [number, number];
  big: { r: number; w: number; z: number[] }; small: { x: number; z: number; r: number; w: number }; rim: string; exhaust: V3;
}

/** A stretch of corn head from `z0` to `z1`: trough, screw, and rows of chains between long snouts. `ends` says which sides are the head's own. */
export function headPart(mat: THREE.Material, z0: number, z1: number, rows: number, ends: number[], snout = "#ffffff"): { group: THREE.Group; screw: THREE.Mesh } {
  const h = new Kit(27), long = z1 - z0, mid = (z0 + z1) / 2, wide = ends.length === 2 ? long + 0.3 : long;
  h.box(0.1, 0.8, wide, "#ffffff", { at: [1.62, -0.68, mid] }, PAINT).box(0.75, 0.06, wide, "#aeb2b3", { at: [1.95, -1.05, mid] }, STEEL).box(0.14, 0.12, wide, "#ffffff", { at: [1.62, -0.24, mid] }, PAINT);
  for (const s of ends) h.box(0.95, 0.75, 0.06, "#ffffff", { at: [2.0, -0.72, (s > 0 ? z1 : z0) + (ends.length === 2 ? s * 0.15 : 0)] }, PAINT);
  for (let i = 0; i <= rows; i++) {
    const z = z0 + i * 0.8, out = i === 0 ? -1 : i === rows ? 1 : 0, end = ends.includes(out);
    // A wing brings no snout of its own to the seam.
    if (out && !end && ends.length === 1) continue;
    h.add(new THREE.CylinderGeometry(0.03, 0.31, 1.75, 14).rotateZ(-Math.PI / 2), end || snout !== "#ffffff" ? snout : "#f2f2f2", { at: [3.2, -1.02, z], rot: [0, 0, -0.13], scale: [1, 0.85, end ? 0.75 : 0.95] }, snout === "#ffffff" ? PAINT : PLASTIC);
    h.round(0.75, 0.42, end ? 0.44 : 0.56, 0.12, "#ffffff", { at: [2.2, -0.86, z], rot: [0, 0, -0.16] }, PAINT);
  }
  for (let i = 0; i < rows; i++) {
    const z = z0 + (i + 0.5) * 0.8;
    for (const s of [1, -1]) { h.box(1.2, 0.05, 0.07, CAST, { at: [2.75, -0.98, z + s * 0.09], rot: [0, 0, -0.16] }, IRON); for (let j = 0; j < 7; j++) h.box(0.03, 0.05, 0.1, "#9b8a5e", { at: [2.25 + j * 0.17, -0.89 - j * 0.028, z + s * 0.06] }, IRON); }
  }
  const len = long + (ends.length === 2 ? 0.1 : 0), screw = new Kit(28).tube(0.13, 0.13, len, "#9da1a2", { at: [0, 0, mid], rot: [Math.PI / 2, 0, 0] }, STEEL);
  for (let z = z0 + 0.03; z < z1; z += 0.097) { const a = Math.abs(z) * 7; screw.box(0.3, 0.02, 0.09, "#b4b7b8", { at: [Math.cos(a) * 0.14, Math.sin(a) * 0.14, z], rot: [z > 0 ? 0.5 : -0.5, 0, a] }, STEEL); }
  const group = new THREE.Group(), turning = screw.build(mat);
  turning.position.set(1.98, -0.78, 0);
  group.add(h.build(mat), turning);
  return { group, screw: turning };
}

const fourRow = (mat: THREE.Material): Head => {
  const { group, screw } = headPart(mat, -1.6, 1.6, 4, [-1, 1]);
  group.add(new Kit(29).box(1.75, 0.62, 1.05, "#ffffff", { at: [0.8, -0.35, 0], rot: [0, 0, -0.42] }, PAINT).build(mat)); // feeder throat
  return { group, spin: [screw] };
};
const FOUR_ROW: CombinePlan = {
  shape: combineShape, decal: [-2.45, 2.72, 1.262, 2.3], load: [2.1, 2.1, -1.15, 3.24, 3.72], driver: [0.66, 2.3], front: [[2.265, 3.53]], frontZ: [0.35, 0.62, 0.88], rear: [-5.3, 2.98, 0.85],
  lamps: { ahead: [0.35, 0.88].flatMap((z) => [[2.32, 3.53, z], [2.32, 3.53, -z]] as V3[]), far: [[2.3, 3.53, 0], [18, 0, 0]], near: [[2.3, 3.5, 0], [7, 0, 0]], back: [[-5.36, 2.98, 0.85], [-9.5, 0, 3]], tail: [-5.74, 2.15, 1.02], beacons: [[0.5, 4.12, 0.86], [0.5, 4.12, -0.86]] },
  auger: AUGER, augerAt: [3.45, -1.05], heads: { corn: fourRow, wheat: smallGrain }, headAt: [1.0, 1.42], big: { r: 1, w: 0.74, z: [1.33] }, small: { x: -4.2, z: 1.05, r: 0.54, w: 0.36 }, rim: SILVER, exhaust: [-3.5, 4.05, -0.5],
};

export class CombineModel implements Machine {
  readonly root = new THREE.Group();
  readonly exhaust = new THREE.Vector3();
  private readonly body = new THREE.Group();
  private readonly carrier = new THREE.Group();
  private readonly heads: Record<Crop, Head>;
  private readonly auger = new THREE.Group();
  private readonly big: THREE.Object3D[] = [];
  private readonly small: { pivot: THREE.Group; wheel: THREE.Object3D }[] = [];
  private readonly load: THREE.Mesh;
  readonly skin: MachineSkin;
  private readonly decal = new NameDecal();
  private readonly lamps: Lamps;
  private readonly lens = new THREE.MeshStandardMaterial({ color: "#fff3d0", emissive: "#ffdf9a", emissiveIntensity: 0, roughness: 0.2 });
  private out = 0;
  private shake = 0;
  private readonly driver = farmer();

  constructor(readonly unit: Tractor, private readonly plan: CombinePlan = FOUR_ROW) {
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, k = new Kit(25), windows = plan.shape(k), [dx, dy, dz, size] = plan.decal, [lw, ld, lx] = plan.load;
    this.decal.mesh.children.forEach((m, i) => { m.position.set(dx, dy, (i ? -1 : 1) * dz); m.scale.setScalar(size); });
    this.load = heap(lw, ld, 0, 0); this.load.position.x = lx;
    this.driver.scale.setScalar(SCALE); this.driver.position.set(...plan.driver, 0);
    this.body.add(k.build(mat), this.decal.mesh, this.load, windows, this.driver);
    for (const s of [1, -1]) {
      for (const [x, y] of plan.front) for (const z of plan.frontZ) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.07), this.lens); m.position.set(x, y, s * z); m.rotation.y = Math.PI / 2; this.body.add(m); }
      const [x, y, z] = plan.rear, m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.24), this.lens); m.position.set(x, y, s * z); this.body.add(m);
    }
    this.lamps = new Lamps(this.body, this.lens, plan.lamps, true);

    // The unloading auger swings out to the left, and folds back along the side.
    const [ay, az] = plan.augerAt, reach = plan.auger.side + az;
    this.auger.add(new Kit(26).tube(0.17, 0.17, reach, "#ffffff", { at: [0, 0, -reach / 2], rot: [Math.PI / 2, 0, 0] }, PAINT, 18).tube(0.2, 0.2, 0.1, CAST, { at: [0, 0, -0.1], rot: [Math.PI / 2, 0, 0] }, IRON).tube(0.18, 0.15, 0.42, BLACK, { at: [0, -0.24, -reach + 0.05] }, RUBBER).tube(0.19, 0.19, 0.9, "#ffffff", { at: [0, -0.4, 0] }, PAINT).build(mat));
    this.auger.position.set(plan.auger.ahead, ay, az);
    this.body.add(this.auger);

    this.heads = { corn: plan.heads.corn(mat), wheat: plan.heads.wheat(mat) };
    this.carrier.add(this.heads.corn.group, this.heads.wheat.group);
    this.carrier.position.set(...plan.headAt, 0);
    this.root.add(this.body, this.carrier);

    for (const s of [1, -1] as const) {
      const { big, small } = plan;
      for (const z of big.z) { const w = radial(mat, s, big.r, big.w, plan.rim, 22); w.position.set(0, big.r, s * z); this.big.push(w); this.root.add(w); }
      const pivot = new THREE.Group(), f = radial(mat, s, small.r, small.w, plan.rim, 16);
      pivot.position.set(small.x, small.r, s * small.z); pivot.add(f); this.small.push({ pivot, wheel: f }); this.root.add(pivot);
    }
  }

  update(dt: number, real: number, time: number, night: number): void {
    const t = this.unit, plan = this.plan, { big, small, load, exhaust } = plan, tank = t.tool!, full = tank.grain / tank.room;
    stand(this.root, t.pose, 1, t.spec.wheelbase, 1.2);
    for (const w of this.big) w.rotation.z -= (t.speed * dt) / big.r;
    for (const f of this.small) { f.wheel.rotation.z -= (t.speed * dt) / small.r; f.pivot.rotation.y = t.steer; } // steers from the back
    this.shake += ((t.engineOn ? 1 : 0) - this.shake) * Math.min(1, dt * 4);
    this.body.position.y = Math.sin(time * 39) * 0.005 * this.shake;
    this.body.rotation.x = Math.sin(t.pose.x * 0.9 - t.pose.z * 1.7) * 0.006 * Math.min(1, Math.abs(t.speed) / 3);
    this.carrier.rotation.z = lerp(0, 0.14, ease(tank.lift));
    // In the shop the old header is set down out in front, and the new one comes in from there.
    const swap = t.work?.label.startsWith("Fitting") ? 1 - Math.abs(2 * t.work.done - 1) : 0;
    this.carrier.position.set(plan.headAt[0] + 3.4 * ease(Math.max(0, swap * 1.5 - 0.5)), plan.headAt[1] - 0.18 * ease(Math.min(1, swap * 3)), 0);
    const head = this.heads[tank.cuts];
    for (const h of [this.heads.corn, this.heads.wheat]) h.group.visible = h === head;
    head.fold?.(tank.open);
    if (t.cutting) for (const s of head.spin) s.rotation.z -= Math.min(dt * 9, 0.8);
    // The reel turns a little faster than the ground goes by.
    if (tank.lift < 0.5 && t.engineOn) for (const r of head.reel ?? []) r.rotation.z -= Math.min((Math.max(0.6, t.speed) * dt * 1.25) / 0.5, 0.5);
    this.out += ((t.calling || t.pouring ? 1 : 0) - this.out) * Math.min(1, dt * 1.6);
    this.auger.rotation.y = (1 - this.out) * (Math.PI / 2 - 0.03);
    this.load.visible = full > 0.01; this.load.material = LOOSE[tank.crop];
    this.load.position.y = lerp(load[3], load[4], full); this.load.scale.y = lerp(0.3, 1, full);
    this.driver.visible = t.engineOn || t.driving || t.order !== null;
    this.lamps.update(real, t.engineOn && night > DUSK, t.signaling);
    this.decal.set(t.name, t.fade); this.skin.update(t.paint, t.fade);
    this.exhaust.set(...exhaust).applyMatrix4(this.root.matrixWorld);
  }
}
