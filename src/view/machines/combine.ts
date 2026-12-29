/** A combine: its body, the header it carries, the spout that swings out to unload, the grain in its tank, and everything on it that moves. */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Auger } from "../../game/config";
import type { Crop } from "../../game/crops/crop";
import type { Tractor } from "../../game/machines/tractor";
import { MachineSkin } from "../kit";
import { stand } from "../land/relief";
import { spout } from "./combinebody";
import type { Turning, V3 } from "./combinebody";
import { LOOSE, heap } from "./harvest";
import { levelAt } from "./hide";
import type { Level } from "./hide";
import { DUSK, Lamps } from "./lights";
import type { LampPlan } from "./lights";
import { NameDecal, SCALE, farmer } from "./machines";
import type { Machine } from "./machines";
import { wheel } from "./wheels";

const lerp = THREE.MathUtils.lerp, ease = (t: number): number => t * t * (3 - 2 * t);

/** A header for corn or for wheat: what's drawn, the parts that turn, the reel if it has one, and how it folds, if it does. */
export interface Head { group: THREE.Object3D; spin: THREE.Object3D[]; reel?: THREE.Object3D[]; fold?: (open: number) => void }

/** What a combine's body comes with. */
export interface CombineShape {
  body: THREE.Object3D[]; lenses: THREE.BufferGeometry[]; steering: THREE.Object3D; turning: Turning[]; lamps: LampPlan; smoke: V3;
  /** Where the name goes on its side: along, up, out, how big, and how far the panel leans in toward the back. */
  name: { x: number; y: number; out: number; size: number; lean: number };
}
/** What sets one combine apart from another. Built at world size, with the axle at the origin the big one, up front. */
export interface CombinePlan {
  build: (mat: THREE.Material) => CombineShape;
  tank: Level[]; driver: [number, number];
  auger: Auger;
  /** The spout: how high its collar is and how far left, how thick it is, and how far it tips up as it swings out. */
  spout: { y: number; z: number; r: number; rise: number; boot: string };
  heads: Record<Crop, (mat: THREE.Material) => Head>; headAt: [number, number];
  big: { r: number; w: number; z: number[]; lugs: number }; small: { x: number; z: number; r: number; w: number }; rim: string;
}

export class CombineModel implements Machine {
  readonly root = new THREE.Group();
  readonly exhaust = new THREE.Vector3();
  private readonly body = new THREE.Group();
  private readonly carrier = new THREE.Group();
  private readonly heads: Record<Crop, Head>;
  private readonly auger: THREE.Mesh;
  private readonly big: THREE.Object3D[] = [];
  /** Where each hub was last. */
  private readonly hubs: { x: number; z: number }[] = [];
  private readonly small: { pivot: THREE.Group; wheel: THREE.Object3D }[] = [];
  private readonly load: THREE.Mesh;
  readonly skin: MachineSkin;
  private readonly decal = new NameDecal();
  private readonly shape: CombineShape;
  private readonly lamps: Lamps;
  private readonly lens = new THREE.MeshStandardMaterial({ color: "#c3c8c6", metalness: 0.45, emissive: "#ffdf9a", emissiveIntensity: 0, roughness: 0.18 });
  private out = 0;
  private shake = 0;
  private readonly driver = farmer();

  constructor(readonly unit: Tractor, private readonly plan: CombinePlan) {
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, shape = this.shape = plan.build(mat), { name } = shape, top = plan.tank[plan.tank.length - 1]!;
    this.decal.mesh.children.forEach((m, i) => { const s = i ? -1 : 1; m.position.set(name.x, name.y, s * name.out); m.rotation.y = (i ? Math.PI : 0) - s * name.lean; m.scale.setScalar(name.size); });
    this.load = heap(top.x1 - top.x0, top.half * 2, 0, 0, top.cut * 1.7);
    this.driver.scale.setScalar(SCALE); this.driver.position.set(...plan.driver, 0);
    this.body.add(...shape.body, ...shape.turning.map((q) => this.rooted(q.part)), this.decal.mesh, this.load, this.driver);
    this.body.add(new THREE.Mesh(mergeGeometries(shape.lenses), this.lens));
    this.lamps = new Lamps(this.body, this.lens, shape.lamps, true);

    const { y, z, r, rise, boot } = plan.spout;
    this.auger = spout(mat, (plan.auger.side + z) / Math.cos(rise) - r * 0.76, r, boot);
    this.auger.rotation.order = "YXZ"; this.auger.position.set(plan.auger.ahead, y, z);
    this.body.add(this.auger);

    this.heads = { corn: plan.heads.corn(mat), wheat: plan.heads.wheat(mat) };
    this.carrier.add(this.heads.corn.group, this.heads.wheat.group);
    this.carrier.position.set(...plan.headAt, 0);
    this.root.add(this.body, this.carrier);

    for (const s of [1, -1] as const) {
      const { big, small } = plan, last = big.z[big.z.length - 1]!;
      for (const z of big.z) { const w = wheel(mat, s, big.r, big.w, plan.rim, big.lugs, 1.35, z === last ? "heavy" : "inside"); w.position.set(0, big.r, s * z); this.big.push(w); this.root.add(w); }
      const pivot = new THREE.Group(), f = wheel(mat, s, small.r, small.w, plan.rim, 18, 1.2, "gear");
      pivot.position.set(small.x, small.r, s * small.z); pivot.add(f); this.small.push({ pivot, wheel: f }); this.root.add(pivot);
    }
  }

  /** The outermost thing that holds a part. */
  private rooted(o: THREE.Object3D): THREE.Object3D { while (o.parent) o = o.parent; return o; }

  update(dt: number, real: number, time: number, night: number): void {
    const t = this.unit, plan = this.plan, { big, small } = plan, tank = t.tool!, full = tank.grain / tank.room;
    stand(this.root, t.stance, 1, t.spec.wheelbase, 1.2);
    // It steers from the back. Each wheel turns by the ground its own hub has covered.
    const lock = t.rolled?.bend ?? 0;
    this.big.forEach((w, i) => this.spin(i, w, 0, w.position.z, 0, big.r));
    this.small.forEach((f, i) => { f.pivot.rotation.y = lock; this.spin(this.big.length + i, f.wheel, small.x, f.pivot.position.z, -lock, small.r); });
    this.shape.steering.rotation.z = lock * 4;
    this.shake += ((t.engineOn ? 1 : 0) - this.shake) * Math.min(1, dt * 4);
    this.body.position.y = Math.sin(time * 39) * 0.005 * this.shake;
    this.body.rotation.x = Math.sin(t.pose.x * 0.9 - t.pose.z * 1.7) * 0.006 * Math.min(1, Math.abs(t.speed) / 3);
    for (const { part, axis, rate, cutting } of this.shape.turning) if (cutting ? t.cutting : t.engineOn) part.rotation[axis] -= Math.min(dt * rate, 0.7);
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
    // The spout lies back along the left side, and tips up as it swings out.
    this.out += ((t.calling || t.pouring ? 1 : 0) - this.out) * Math.min(1, dt * 1.6);
    this.auger.rotation.set(plan.spout.rise * ease(this.out), (1 - this.out) * (Math.PI / 2), 0);
    this.fill(full, tank.crop);
    this.driver.visible = t.engineOn || t.driving || (t.order !== null && t.manned && !t.resting);
    this.lamps.update(real, t.engineOn && night > DUSK, t.signaling);
    this.decal.set(t.name, t.fade); this.skin.update(t.paint, t.fade);
    this.exhaust.set(...this.shape.smoke).applyMatrix4(this.root.matrixWorld);
  }

  private spin(i: number, w: THREE.Object3D, on: number, side: number, turned: number, r: number): void {
    const p = this.unit.stance, c = Math.cos(p.h), s = Math.sin(p.h), x = p.x + c * on - s * side, z = p.z + s * on + c * side, was = this.hubs[i], h = p.h + turned;
    if (was) { const d = (x - was.x) * Math.cos(h) + (z - was.z) * Math.sin(h); if (Math.abs(d) < 20) w.rotation.z -= d / r; }
    this.hubs[i] = { x, z };
  }

  /** The grain fits the tank: narrow at the bottom, and spreading as it comes up between the flared sides. */
  private fill(full: number, crop: Crop): void {
    const { tank } = this.plan, low = tank[0]!, top = tank[tank.length - 1]!, at = levelAt(tank, lerp(low.y + 0.1, top.y - 0.16, full ** 0.6));
    this.load.visible = full > 0.01; this.load.material = LOOSE[crop];
    this.load.position.set((at.x0 + at.x1) / 2, at.y, 0);
    this.load.scale.set((at.x1 - at.x0 - 0.06) / (top.x1 - top.x0), lerp(0.3, 1, full), (at.half - 0.03) / top.half);
  }
}
