/**
 * The tractor and the plow. Built at real size with x forward, y up, z right
 * and the rear axle's ground point at the origin, then shown at SCALE so they
 * read well from above.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { stand } from "../land/relief";
import { DUSK, Lamps } from "./lights";
import type { LampPlan } from "./lights";
import type { Tool, Tractor } from "../../game/machines/tractor";
import { Kit, MachineSkin, propMaterial } from "../kit";
import type { Finish } from "../kit";
import { ribbed } from "./parts";

export const SCALE = 1.3;
/** How far the front wheels are drawn turned. The driving turns them further, which would put the tires through the hood. */
const SHOWN_LOCK = 0.5;
export const REAR_R = 0.84, BASE = 2.3;

export const PAINT: Finish = { paint: true, metal: 0.15, rough: 0.32 };
export const IRON: Finish = { metal: 0.55, rough: 0.55 };
export const STEEL: Finish = { metal: 0.9, rough: 0.28 };
export const RUBBER: Finish = { rough: 0.94 };
export const CREAM = "#e9dfc4", BLACK = "#1b1b1c", CAST = "#3a3d3f";
const SILVER_ = "#b4b7b9";
type V3 = [number, number, number];

/** What the stage needs from anything with a driver. */
export interface Machine {
  readonly unit: Tractor;
  readonly root: THREE.Group;
  readonly skin: MachineSkin;
  /** Exhaust tip, in world space. */
  readonly exhaust: THREE.Vector3;
  update(dt: number, real: number, time: number, night: number): void;
}

/** A tire's cross-section spun into a ring lying along z. */
export function tireGeo(r: number, w: number, inner: number, sides = 40): THREE.BufferGeometry {
  const h = w / 2, sh = r * 0.93;
  const p = [[inner, -h * 0.62], [inner + 0.03, -h * 0.86], [(inner + sh) / 2, -h * 1.02], [sh, -h * 0.88], [r * 0.985, -h * 0.5], [r, 0], [r * 0.985, h * 0.5], [sh, h * 0.88], [(inner + sh) / 2, h * 1.02], [inner + 0.03, h * 0.86], [inner, h * 0.62]];
  return new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), sides).rotateX(Math.PI / 2);
}
export function dishGeo(r: number, depth: number, sides = 36): THREE.BufferGeometry {
  const p = [[0.001, depth * 0.2], [r * 0.32, depth * 0.2], [r * 0.42, -depth * 0.25], [r * 0.8, -depth * 0.35], [r * 0.9, depth * 0.55], [r * 1.02, depth * 0.62], [r * 1.02, depth * 0.45]];
  return new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), sides).rotateX(Math.PI / 2);
}

/** The tractor's name, painted on the side of the hood. */
export class NameDecal {
  readonly mesh: THREE.Group = new THREE.Group();
  private readonly canvas = document.createElement("canvas");
  private readonly tex: THREE.CanvasTexture;
  private shown = "";
  constructor() {
    this.canvas.width = 512; this.canvas.height = 96;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 8;
    const mat = new THREE.MeshStandardMaterial({ map: this.tex, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const s of [1, -1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.21), mat);
      m.position.set(1.62, 1.275, s * 0.317);
      if (s < 0) m.rotation.y = Math.PI;
      this.mesh.add(m);
    }
  }
  set(name: string, wear: number): void {
    const key = `${name}|${wear.toFixed(1)}`;
    if (key === this.shown) return;
    this.shown = key;
    const c = this.canvas.getContext("2d")!;
    c.clearRect(0, 0, 512, 96);
    c.font = "italic 700 78px 'Barlow Condensed', 'Arial Narrow', sans-serif";
    c.textAlign = "center"; c.textBaseline = "middle";
    c.globalAlpha = 1 - wear * 0.45;
    c.fillStyle = "#f3ead0";
    c.fillText(name, 256, 50, 500);
    this.tex.needsUpdate = true;
  }
}

export function farmer(): THREE.Group {
  const g = new THREE.Group(), mat = propMaterial(), k = new Kit(9);
  const denim = "#2f3a46", shirt = "#5a4a35", skin = "#a87556";
  k.round(0.24, 0.34, 0.36, 0.09, shirt, { at: [0, 0.2, 0], rot: [0, 0, 0.1] });
  k.round(0.25, 0.2, 0.33, 0.08, denim, { at: [0.02, 0.02, 0] });
  for (const s of [1, -1]) {
    k.box(0.03, 0.3, 0.05, denim, { at: [0.12, 0.2, s * 0.1], rot: [0, 0, 0.1] });
    k.bar([0.05, 0, s * 0.1], [0.42, 0.04, s * 0.15], 0.075, denim);
    k.bar([0.42, 0.04, s * 0.15], [0.52, -0.34, s * 0.17], 0.065, denim);
    k.round(0.2, 0.09, 0.1, 0.04, "#4a3423", { at: [0.57, -0.38, s * 0.17] });
    k.bar([0, 0.32, s * 0.2], [0.2, 0.17, s * 0.25], 0.055, shirt);
    k.bar([0.2, 0.17, s * 0.25], [0.45, 0.24, s * 0.12], 0.042, skin);
  }
  k.add(new THREE.SphereGeometry(0.125, 18, 14), skin, { at: [0.02, 0.53, 0], scale: [1, 1.1, 0.95] });
  // Seed cap and a collar turned up.
  k.add(new THREE.SphereGeometry(0.135, 16, 10, 0, 6.3, 0, 1.6), "#3d4a3a", { at: [0.02, 0.565, 0], scale: [1, 0.95, 0.97] });
  k.round(0.15, 0.018, 0.17, 0.008, "#333f31", { at: [0.17, 0.575, 0], rot: [0, 0, -0.12] }); k.tube(0.1, 0.12, 0.08, "#463925", { at: [0, 0.39, 0] });
  g.add(k.build(mat));
  return g;
}

/** The parts of a tractor that TractorModel moves about. */
export interface TractorShape {
  /** Leans and shakes, and doesn't. */
  body: THREE.Object3D[]; still: THREE.Object3D[];
  wheels: { rear: THREE.Object3D; pivot: THREE.Group; front: THREE.Object3D }[];
  rearR: number; frontR: number;
  steering: THREE.Object3D;
  lenses: THREE.BufferGeometry[]; lamps: LampPlan; exhaust: V3;
  /** Where the driver sits. */
  seat: { x: number; y: number };
  /** How far ahead of the back axle it bends to steer, if it does. The body and the front wheels are on the front half. */
  hinge?: number;
  /** Rams and hoses across that joint, from a spot on the back half to one on the front half. */
  links?: { group: THREE.Object3D; aim(wing: THREE.Object3D): void }[];
  /** Where the name goes on the hood: x, y, out to the side, and how the hood tapers. */
  name: { x: number; y: number; out: number; taper: number; size: number };
}

export class TractorModel implements Machine {
  readonly root = new THREE.Group();
  /** Everything but the wheels: this part leans and shakes. */
  private readonly body = new THREE.Group();
  /** The half ahead of the joint, on a tractor that bends to steer. On any other it never moves. */
  private readonly front = new THREE.Group();
  readonly skin: MachineSkin;
  private readonly shape: TractorShape;
  private readonly arms = new THREE.Group();
  private readonly driver = farmer();
  private readonly decal = new NameDecal();
  private readonly lamps: Lamps;
  private readonly lens = new THREE.MeshStandardMaterial({ color: "#c3c8c6", metalness: 0.45, emissive: "#ffdf9a", emissiveIntensity: 0, roughness: 0.18 });
  private shake = 0;
  private lean = 0;
  private lastSpeed = 0;
  /** Where each hub was last, and how far out to the side each side's back and front wheels are. */
  private readonly hubs: { x: number; z: number }[] = [];
  private readonly across: [number, number][];
  /** Exhaust tip, in world space, refreshed every frame. */
  readonly exhaust = new THREE.Vector3();

  constructor(readonly unit: Tractor, build: (mat: THREE.Material) => TractorShape) {
    this.root.scale.setScalar(SCALE);
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, q = this.shape = build(mat);
    this.body.add(...q.body, this.decal.mesh);
    this.body.add(new THREE.Mesh(mergeGeometries(q.lenses), this.lens)); // one piece, so a tractor with more lights costs no more to draw
    this.lamps = new Lamps(this.body, this.lens, q.lamps, false, q.hinge ? this.root : this.body);
    const { x, y, out, taper, size } = q.name;
    this.decal.mesh.children.forEach((m, i) => { const s = i ? -1 : 1; m.position.set(x, y, s * out); m.rotation.y = (i ? Math.PI : 0) + s * taper; m.scale.setScalar(size); });
    this.driver.position.set(q.seat.x, q.seat.y, 0); this.body.add(this.driver);
    this.across = q.wheels.map((w) => { w.pivot.updateMatrixWorld(); return [w.rear, w.front].map((g) => new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3()).z) as [number, number]; });
    const joint = q.hinge ?? 0, ahead = new THREE.Group();
    this.front.position.x = joint; ahead.position.x = -joint; this.front.add(ahead);
    ahead.add(this.body, ...q.wheels.map((w) => w.pivot));
    this.root.add(this.front, ...q.still, ...q.wheels.map((w) => w.rear), ...(q.links ?? []).map((l) => l.group));

    // Rear lift arms, which rise with whatever is on them.
    const a = new Kit();
    for (const s of [1, -1]) a.bar([0, 0, s * 0.16], [-0.75, 0, s * 0.36], 0.035, CAST, IRON).add(new THREE.SphereGeometry(0.055, 12, 8), "#9a9c9c", { at: [-0.75, 0, s * 0.36], scale: [1, 1, 0.6] }, STEEL);
    this.arms.add(a.build(mat));
    this.arms.position.set(-0.32, 0.56, 0);
    this.root.add(this.arms); this.arms.visible = !unit.truck;
  }

  /** Turn each wheel by the ground its own hub has covered. In a bend the outside ones go farther than the inside ones. */
  private spin(): void {
    const { stance: at, rolled, half, steer } = this.unit, q = this.shape, bend = rolled?.bend ?? 0;
    q.wheels.forEach((w, i) => {
      [w.rear, w.front].forEach((g, n) => {
        const front = n === 1, lock = THREE.MathUtils.clamp(steer, -SHOWN_LOCK, SHOWN_LOCK), h = at.h + (front ? bend || (half ? 0 : lock) : 0), side = this.across[i]![n]! * SCALE;
        // The front half hangs from the joint.
        const on = front ? (half || w.pivot.position.x * SCALE) : 0, out = front && half ? half : 0, turned = front && half ? h : at.h;
        const x = at.x + Math.cos(at.h) * on + Math.cos(turned) * out - Math.sin(turned) * side, z = at.z + Math.sin(at.h) * on + Math.sin(turned) * out + Math.cos(turned) * side;
        const k = i * 2 + n, was = this.hubs[k];
        if (was) { const d = (x - was.x) * Math.cos(h) + (z - was.z) * Math.sin(h); if (Math.abs(d) < 20) g.rotation.z -= d / SCALE / (front ? q.frontR : q.rearR); }
        this.hubs[k] = { x, z };
      });
      if (!half) w.pivot.rotation.y = -THREE.MathUtils.clamp(steer, -SHOWN_LOCK, SHOWN_LOCK);
    });
    if (!half) return;
    this.front.rotation.y = -bend;
    for (const l of q.links ?? []) l.aim(this.front);
  }

  update(dt: number, real: number, time: number, night: number): void {
    const t = this.unit;
    const q = this.shape;
    stand(this.root, t.stance, 2.2, 0.6, 0.9);
    this.spin();
    q.steering.rotation.z = t.steer * 4;

    // The body leans under power and braking, rocks over ground, and idles rough.
    const accel = dt > 0 ? (t.speed - this.lastSpeed) / dt : 0;
    this.lastSpeed = t.speed;
    this.lean += (THREE.MathUtils.clamp(accel * 0.006 + (t.cutting ? 0.018 : 0), -0.03, 0.035) - this.lean) * Math.min(1, dt * 5);
    this.shake += ((t.engineOn ? 1 : 0) - this.shake) * Math.min(1, dt * 4);
    // At fast-forward the bumps would come too quick to see and just read as rattling, so they smooth out.
    const pace = dt > 0 && real > 0 ? dt / real : 1;
    const bump = (Math.min(1, Math.abs(t.speed) / 5) * (t.onPlowed ? 1.6 : 0.7)) / Math.max(1, pace * pace * 0.6);
    this.body.rotation.z = this.lean + Math.sin(t.pose.x * 1.7 + t.pose.z * 1.3) * 0.008 * bump;
    this.body.rotation.x = Math.sin(t.pose.x * 1.1 - t.pose.z * 2.1) * 0.012 * bump;
    this.body.position.y = Math.sin(time * 44) * 0.0035 * this.shake;
    this.arms.rotation.z = t.tool && t.tool.kind !== "wagon" ? -THREE.MathUtils.lerp(-0.1, 0.42, t.tool.lift) : 0.1;

    this.driver.visible = t.engineOn || t.driving || (t.order !== null && t.manned && !t.resting);
    const lit = t.engineOn && night > DUSK;
    this.lamps.update(real, lit, lit && !t.field && Math.abs(t.speed) > 2); // the beacon is for the road
    this.decal.set(t.name, t.fade);
    this.skin.update(t.paint, t.fade);
    this.exhaust.set(...q.exhaust).applyMatrix4(this.body.matrixWorld);
  }
}

/** A moldboard: a plate that twists from the point up and over to throw the furrow. Its front edge rakes back, and the tail runs long, rounded at the top. */
export function moldboard(): THREE.BufferGeometry {
  const N = 12, M = 8, v: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
    const u = i / N, h = j / M, front = 0.24 - 0.17 * h, back = -0.42 - 0.22 * h + 0.16 * h ** 6;
    // Twists from flat-forward at the point to leaning over at the tail.
    const twist = u * 1.05;
    v.push(front + (back - front) * u, h * (0.4 + 0.09 * u) * Math.cos(twist * h) + 0.02, -0.17 + u * 0.36 + Math.sin(twist * h * 1.3) * 0.26 * h);
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The share under it: a flat pointed blade that leads in along the furrow wall and cuts back across. */
export function plowShare(): THREE.BufferGeometry {
  const o = new THREE.Shape();
  // Seen from above: along x, then across.
  o.moveTo(0.46, -0.215); o.lineTo(-0.2, 0.1); o.lineTo(-0.27, 0.02); o.lineTo(0.14, -0.215); o.closePath();
  return new THREE.ExtrudeGeometry(o, { depth: 0.032, bevelEnabled: false }).rotateX(Math.PI / 2);
}

export class PlowModel {
  readonly root = new THREE.Group();
  private readonly lifter = new THREE.Group();
  private readonly roller = new THREE.Group();
  readonly skin: MachineSkin;
  private roll = 0;

  constructor(readonly unit: Tool) {
    this.root.scale.setScalar(SCALE);
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, AXIS_Y = 0.72;

    // Headstock: two tall plates on a cross shaft, the turntable, and the ram that rolls it over.
    const head = new Kit(5), plate = (o: [number, number][], t: number): THREE.BufferGeometry => { const q = new THREE.Shape(); o.forEach(([a, b], i) => (i ? q.lineTo(a, b) : q.moveTo(a, b))); return new THREE.ExtrudeGeometry(q, { depth: t, bevelEnabled: false }).translate(0, 0, -t / 2); };
    head.round(0.13, 0.15, 0.84, 0.03, "#ffffff", { at: [-1.05, 0.5, 0] }, PAINT);
    for (const s of [1, -1]) {
      head.add(plate([[-0.98, 0.44], [-1.16, 0.44], [-1.3, 0.72], [-1.24, 1.1], [-1.13, 1.3], [-1.04, 1.3], [-1.03, 0.9]], 0.035), "#ffffff", { at: [0, 0, s * 0.13] }, PAINT);
      head.add(plate([[-0.86, 0.36], [-1.1, 0.4], [-1.12, 0.62], [-0.98, 0.62]], 0.05), "#ffffff", { at: [0, 0, s * 0.38] }, PAINT).tube(0.028, 0.028, 0.2, SILVER_, { at: [-0.91, 0.44, s * 0.42], rot: [Math.PI / 2, 0, 0] }, STEEL);
      head.bar([-1.05, 0.55, s * 0.38], [-1.13, 1.06, s * 0.15], 0.032, "#ffffff", PAINT);
      head.bar([-0.5, 1.0, s * 0.05], [-0.86, 1.18, s * 0.06], 0.014, BLACK, RUBBER).bar([-0.86, 1.18, s * 0.06], [-1.28, 0.96, s * 0.1], 0.014, BLACK, RUBBER);
    }
    head.tube(0.032, 0.032, 0.34, SILVER_, { at: [-1.08, 1.24, 0], rot: [Math.PI / 2, 0, 0] }, STEEL).bar([-0.45, 1.06, 0], [-1.08, 1.24, 0], 0.03, "#77797a", STEEL).bar([-0.62, 1.09, 0], [-0.92, 1.19, 0], 0.045, "#55585a", IRON);
    head.tube(0.15, 0.15, 0.3, CAST, { at: [-1.2, AXIS_Y, 0], rot: [0, 0, Math.PI / 2] }, IRON, 22).tube(0.205, 0.205, 0.05, "#55585a", { at: [-1.36, AXIS_Y, 0], rot: [0, 0, Math.PI / 2] }, STEEL, 26);
    head.bar([-1.2, 1.14, 0.12], [-1.24, 0.96, -0.1], 0.045, "#2b2e30", IRON).bar([-1.24, 0.96, -0.1], [-1.26, 0.84, -0.2], 0.024, SILVER_, STEEL);
    this.lifter.add(head.build(mat));

    const k = new Kit(6), n = 4;
    const at = (i: number): V3 => [-1.62 - i * 0.5, 0, 0.785 - i * 0.615];
    const a = at(0), b = at(n - 1), slant = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]) + 0.5;
    // Turntable, the arm that sets the width, and one heavy square beam with a slim rod beside it.
    k.tube(0.2, 0.2, 0.06, "#ffffff", { at: [-1.42, 0, 0], rot: [0, 0, Math.PI / 2] }, PAINT, 26).tube(0.11, 0.11, 0.34, CAST, { at: [-1.46, 0, 0], rot: [0, 0, Math.PI / 2] }, IRON);
    for (let i = 0; i < 8; i++) { const c = (i / 8) * Math.PI * 2; k.tube(0.016, 0.016, 0.08, SILVER_, { at: [-1.42, Math.cos(c) * 0.16, Math.sin(c) * 0.16], rot: [0, 0, Math.PI / 2] }, STEEL, 6); }
    k.round(len, 0.17, 0.17, 0.02, "#ffffff", { at: [(a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2], rot: [0, slant, 0] }, PAINT).box(0.02, 0.14, 0.14, BLACK, { at: [a[0] + 0.16, 0, a[2] + 0.2], rot: [0, slant, 0] });
    k.bar([-1.5, 0, 0.02], [a[0] - 0.12, 0, a[2] - 0.16], 0.075, "#ffffff", PAINT).bar([-1.5, 0, -0.02], [at(1)[0] - 0.28, 0, at(1)[2] - 0.3], 0.07, "#ffffff", PAINT);
    k.bar([-1.62, 0, -0.1], [-1.98, 0, -0.1], 0.045, "#2b2e30", IRON).bar([-1.98, 0, -0.1], [-2.3, 0, -0.05], 0.024, SILVER_, STEEL);
    k.bar([a[0] - 0.3, 0, a[2] - 0.06], [b[0] - 0.2, 0, b[2] + 0.09], 0.022, SILVER_, STEEL);
    const blade = moldboard();
    for (let i = 0; i < n; i++) for (const s of [1, -1] as const) {
      const [x, , z] = at(i);
      // The upper set is the lower set turned half over about the frame.
      const flip = (g: THREE.BufferGeometry): THREE.BufferGeometry => (s > 0 ? g : g.rotateX(Math.PI));
      const put = (g: THREE.BufferGeometry, hex: string, f: Finish): void => {
        const [bx, , bz] = s > 0 ? [x, 0, z] : [x, 0, -z];
        k.add(flip(g.translate(bx, 0, bz)), hex, {}, f, 0.05);
      };
      // Clamp on the beam, and a curved leg down to the frog behind the board.
      put(new THREE.BoxGeometry(0.24, 0.1, 0.24).rotateY(slant).translate(-0.03, -0.09, 0), "#2b2e30", IRON);
      put(plate([[0.09, -0.06], [-0.13, -0.06], [-0.2, -0.3], [-0.2, -0.62], [-0.1, -0.76], [0.08, -0.76], [0, -0.6], [-0.02, -0.34]], 0.055).translate(0, 0, -0.05), "#ffffff", PAINT);
      put(blade.clone().translate(0, -0.79, 0.05), "#b9bbbd", { metal: 0.95, rough: 0.2 });
      put(new THREE.BoxGeometry(0.28, 0.13, 0.03).rotateY(0.46).translate(-0.135, -0.67, 0.025), CAST, IRON);
      put(plowShare().translate(0, -0.775, 0.045), "#8f9294", STEEL);
      // The wear strip down the front of the board, a stay to its tail, and the shear bolt in the leg.
      put(new THREE.BoxGeometry(0.05, 0.43, 0.03).rotateZ(0.4).translate(0.155, -0.57, -0.12), "#8f9294", STEEL);
      put(new THREE.BoxGeometry(0.34, 0.035, 0.03).rotateY(0.48).translate(-0.27, -0.52, 0.13), "#2b2e30", IRON);
      put(new THREE.CylinderGeometry(0.03, 0.03, 0.11, 8).rotateX(Math.PI / 2).translate(-0.06, -0.17, 0), "#b4b7b9", STEEL);
      put(new THREE.BoxGeometry(0.2, 0.05, 0.07).rotateZ(-0.12).translate(0.33, -0.81, -0.145), "#6d7072", STEEL);
      put(new THREE.BoxGeometry(0.44, 0.08, 0.03).translate(-0.17, -0.755, -0.14), "#6d7072", STEEL);
      // Skimmer: a small board running ahead that turns the trash under first.
      put(blade.clone().scale(0.52, 0.52, 0.52).translate(0.42, -0.63, 0.0), "#a7aaac", { metal: 0.95, rough: 0.25 });
      put(plowShare().scale(0.52, 1, 0.52).translate(0.42, -0.62, 0), "#8f9294", STEEL);
      put(new THREE.BoxGeometry(0.055, 0.52, 0.04).rotateZ(-0.25).translate(0.32, -0.3, 0.02), "#ffffff", PAINT);
      put(new THREE.BoxGeometry(0.1, 0.15, 0.2).translate(0.25, -0.05, 0.03), "#2b2e30", IRON);
    }
    // One coulter, cutting the last furrow's wall clean, and the depth wheel.
    for (const s of [1, -1]) {
      const cx = b[0] + 0.36, cy = s * -0.56, cz = b[2] - 0.2;
      k.tube(0.22, 0.22, 0.012, "#a7aaac", { at: [cx, cy, cz], rot: [Math.PI / 2, 0, 0] }, STEEL, 30).tube(0.055, 0.055, 0.09, CAST, { at: [cx, cy, cz], rot: [Math.PI / 2, 0, 0] }, IRON);
      // A fork over the disc, on a stalk down from the beam.
      for (const f of [-0.055, 0.055]) k.bar([cx, cy, cz + f], [cx - 0.04, s * -0.28, cz + f], 0.018, "#2b2e30", IRON);
      k.box(0.09, 0.05, 0.16, "#2b2e30", { at: [cx - 0.04, s * -0.28, cz] }, IRON).bar([cx - 0.04, s * -0.28, cz], [b[0] + 0.1, s * -0.08, b[2] - 0.08], 0.03, "#ffffff", PAINT);
    }
    const wx = b[0] - 0.56, wz = b[2] + 0.04;
    ribbed(k, -1, 0.3, 0.19, CREAM, [wx, -0.42, wz]);
    k.bar([b[0] - 0.14, 0, b[2] + 0.2], [wx, -0.42, wz + 0.16], 0.036, "#ffffff", PAINT).bar([wx, -0.42, wz + 0.16], [wx, -0.42, wz], 0.03, CAST, IRON).bar([b[0] - 0.1, 0.12, b[2] + 0.2], [wx + 0.14, -0.26, wz + 0.17], 0.02, SILVER_, STEEL);
    k.box(0.03, 0.09, 0.3, "#b3261a", { at: [b[0] - 0.26, 0.02, b[2] + 0.1] }, { rough: 0.25 });
    this.roller.add(k.build(mat));
    this.roller.position.y = AXIS_Y;
    this.lifter.add(this.roller);
    this.root.add(this.lifter);
  }

  update(dt: number): void {
    const p = this.unit, hitched = p.by !== null, pose = p.by?.stance ?? p.pose;
    stand(this.root, pose, 0.4, 4.6, 0.8);
    const up = p.lift * p.lift * (3 - 2 * p.lift);
    this.lifter.position.y = hitched ? THREE.MathUtils.lerp(-0.12, 0.62, up) : 0.09;
    this.lifter.rotation.z = hitched ? THREE.MathUtils.lerp(0, -0.05, up) : 0;
    // Only roll over while it's clear of the ground.
    const target = p.side * Math.PI;
    if (p.lift > 0.6) this.roll += THREE.MathUtils.clamp(target - this.roll, -dt * 2.6, dt * 2.6);
    else this.roll += (target - this.roll) * Math.min(1, dt * 10);
    this.roller.rotation.x = this.roll;
    this.skin.update("#b8472a", p.fade);
  }
}
