/** What moves grain and fuel about: the grain cart, the gooseneck trailer, and the pickup that pulls it. */
import { trailed } from "./shown";
import * as THREE from "three";
import { stand } from "../land/relief";
import { RIGS } from "../../game/config";
import type { Tool } from "../../game/machines/tractor";
import { LOOSE, heap } from "./harvest";
import { band, casing, hull, inset, ribbed, within } from "./parts";
import type { Ring } from "./parts";
import { Kit, MachineSkin } from "../kit";
import { BLACK, CAST, IRON, PAINT, RUBBER, STEEL, dishGeo, tireGeo } from "./machines";
import type { TractorShape } from "./machines";
import { DARK, LED, PLASTIC, SILVER, arch, loft, posts, radial, slab } from "./shapes";
import type { Rows } from "./shapes";
import { GLOSS, ORANGE, rear } from "./tillage";

const lerp = THREE.MathUtils.lerp, ease = (t: number): number => t * t * (3 - 2 * t);
type V3 = [number, number, number];

/** Rolls the wheels by how far it's really gone. */
class Rolling {
  private last: { x: number; z: number } | null = null;
  by(p: { x: number; z: number; h: number }): number {
    const d = this.last ? (p.x - this.last.x) * Math.cos(p.h) + (p.z - this.last.z) * Math.sin(p.h) : 0;
    this.last = { x: p.x, z: p.z };
    return Math.abs(d) < 20 ? d : 0;
  }
}

/** The cart's hopper, bottom first: a sump between the wheels, narrow sides between the tires that flare out above them, and upright boards on top. */
const HOPPER: Ring[] = [
  { y: 0.82, x0: 0.3, x1: 1.7, z0: -0.35, z1: 0.35, r: 0.12 },
  { y: 1.5, x0: -1.6, x1: 2.45, z0: -0.82, z1: 0.82, r: 0.22 },
  { y: 1.98, x0: -2.3, x1: 2.6, z0: -0.93, z1: 0.93, r: 0.26 },
  { y: 2.35, x0: -2.85, x1: 2.75, z0: -1.72, z1: 1.72, r: 0.36 },
  { y: 3.0, x0: -2.85, x1: 2.75, z0: -1.72, z1: 1.72, r: 0.36 },
];
/** Where the auger's ram is fixed to the front of the hopper. */
const RAM: V3 = [HOPPER[4]!.x1 + 0.1, 2.78, -0.98], UP = new THREE.Vector3(0, 1, 0);

/** The thousand-bushel cart: one big hopper on two huge tires, and an auger that folds across its nose. */
export class CartModel {
  readonly root = new THREE.Group();
  readonly skin: MachineSkin;
  private readonly wheels: THREE.Object3D[] = []; private readonly auger = new THREE.Group(); private readonly roll = new Rolling();
  /** The jack under the tongue, and the ram that swings the auger out. */
  private readonly jack = new THREE.Group(); private readonly ram: THREE.Mesh;
  private readonly load = heap(5.5, 3.1, 0, 0, 0.45);
  private out = 0; private stowed: number;

  constructor(readonly unit: Tool) {
    this.skin = new MachineSkin(this.root, unit.dirt);
    this.stowed = unit.by ? 1 : 0;
    const mat = this.skin.material, k = new Kit(151), L0 = -2.85, L1 = 2.75, W = 1.72, FOLD = HOPPER[3]!.y, LIP = HOPPER[4]!.y, R = 0.98;
    // The hopper, lined in graphite, with a heavy rim and a fold where the sides flare out.
    k.add(hull(HOPPER), "#ffffff", {}, PAINT).add(hull(HOPPER.map((g, i) => inset(g, 0.04, i ? g.y - 0.02 : g.y + 0.04))), "#5b5f62", {}, { metal: 0.25, rough: 0.55 })
      .add(band(HOPPER[4]!, 0.075, 0.09, 0.035), DARK, {}, PAINT).add(band(HOPPER[3]!, 0.035, 0.04, 0.035), "#d0d0d0", {}, PAINT);
    for (const s of [1, -1]) {
      // Stiffeners in the boards, a slash of orange, and marker lights.
      for (const x of [-2.25, -1.13, -0.01, 1.11, 2.2]) k.box(0.09, LIP - FOLD - 0.14, 0.04, "#ececec", { at: [x, (LIP + FOLD) / 2 - 0.02, s * (W + 0.016)] }, PAINT);
      k.add(slab((q) => { q.moveTo(-2.45, 2.44); q.lineTo(-1.0, 2.52); q.lineTo(2.3, 2.8); q.lineTo(2.3, 2.9); q.lineTo(-1.1, 2.62); q.lineTo(-2.45, 2.53); }, 0.02, 0.005), ORANGE, { at: [0, 0, s * (W + 0.046)] }, GLOSS);
      k.add(slab((q) => { q.moveTo(-0.7, 2.39); q.lineTo(2.45, 2.39); q.lineTo(2.45, 2.74); q.lineTo(2.25, 2.745); q.lineTo(-0.7, 2.5); }, 0.02, 0.004), "#c4c8ca", { at: [0, 0, s * (W + 0.03)] }, { metal: 0.35, rough: 0.3 });
      for (const [x, y] of [[-1.85, 2.76], [-0.85, 2.8]] as const) k.box(0.5, 0.22, 0.02, "#0f1112", { at: [x, y, s * (W + 0.012)] }, PLASTIC).box(0.42, 0.15, 0.02, "#31505c", { at: [x, y, s * (W + 0.018)] }, { metal: 0.4, rough: 0.08 });
      for (const [x, y] of [[-2.35, 2.74], [2.3, 2.46]] as const) k.box(0.1, 0.06, 0.02, "#e58a1c", { at: [x, y, s * (W + 0.045)] }, { rough: 0.2 });
      // Frame rails past the sump, struts up under the flare, and the A of the tongue.
      k.box(4.6, 0.24, 0.16, CAST, { at: [0.35, 1.08, s * 0.72] }, IRON).bar([-2.2, 2.1, s * 1.02], [-1.55, 1.15, s * 0.72], 0.065, DARK, IRON).bar([2.52, 2.1, s * 1.02], [2.3, 1.15, s * 0.72], 0.065, DARK, IRON).bar([2.4, 1.05, s * 0.72], [TONGUE - 0.35, 0.72, s * 0.07], 0.1, CAST, IRON);
      k.bar([TONGUE - 0.6, 0.66, s * 0.09], [TONGUE - 0.28, 0.46, s * 0.17], 0.012, DARK, IRON).bar([TONGUE - 0.28, 0.46, s * 0.17], [TONGUE + 0.02, 0.66, s * 0.1], 0.012, DARK, IRON);
      const w = radial(mat, s as 1 | -1, R, 0.86, ORANGE, 22, 1.2); w.position.set(0, R, s * 1.36); this.wheels.push(w); this.root.add(w);
      // Ribs under the flare, gussets where the axle meets the frame, and an amber flasher on each back corner.
      for (const x of [-2.2, -1.35, 1.3, 2.2]) k.bar([x, 1.97, s * 0.95], [x, 2.31, s * 1.68], 0.035, "#ffffff", PAINT, 6);
      k.box(0.6, 0.3, 0.05, CAST, { at: [0, 1.0, s * 0.82] }, IRON);
      k.bar([L0 + 0.12, LIP, s * (W - 0.16)], [L0 - 0.02, LIP + 0.2, s * (W - 0.16)], 0.016, DARK, IRON).tube(0.05, 0.06, 0.09, "#e58a1c", { at: [L0 - 0.02, LIP + 0.25, s * (W - 0.16)] }, { rough: 0.15 }, 10);
    }
    // Axle, cross-member and hitch.
    k.tube(0.14, 0.14, 2.2, CAST, { at: [0, R, 0], rot: [Math.PI / 2, 0, 0] }, IRON).box(0.16, 0.14, 1.5, CAST, { at: [2.45, 1.05, 0] }, IRON)
      .box(0.55, 0.14, 0.2, CAST, { at: [TONGUE - 0.33, 0.68, 0] }, IRON).add(new THREE.TorusGeometry(0.1, 0.035, 8, 18).rotateX(Math.PI / 2), CAST, { at: [TONGUE, 0.68, 0] }, IRON);
    // The driveshaft from the tractor under its yellow guard, and the hydraulic hoses.
    k.bar([TONGUE - 0.1, 0.86, 0], [2.0, 0.9, 0], 0.035, "#9a9d9f", STEEL).bar([TONGUE - 0.5, 0.866, 0], [TONGUE - 1.9, 0.88, 0], 0.078, "#e0ab2a", PLASTIC, 12).bar([TONGUE - 2.1, 0.882, 0], [2.3, 0.896, 0], 0.078, "#e0ab2a", PLASTIC, 12);
    for (const d of [0, 0.07]) k.bar([TONGUE - 0.2, 0.8, 0.12 + d], [4.2, 1.02, 0.38 + d], 0.022, BLACK, RUBBER).bar([4.2, 1.02, 0.38 + d], [2.6, 1.2, 0.68 + d], 0.022, BLACK, RUBBER);
    // A ladder up the front, windows to see the grain by at both ends, and the scale's readout where the driver can see it.
    for (const z of [0.55, 0.89]) k.bar([L1 + 0.1, 1.45, z], [L1 + 0.1, LIP + 0.1, z], 0.022, DARK, IRON).bar([L1 + 0.1, LIP + 0.1, z], [L1 - 0.04, LIP + 0.11, z], 0.022, DARK, IRON).bar([L1 + 0.1, 1.6, z], [2.46, 1.7, z], 0.016, DARK, IRON);
    for (let y = 1.58; y < LIP; y += 0.29) k.bar([L1 + 0.1, y, 0.55], [L1 + 0.1, y, 0.89], 0.018, DARK, IRON);
    for (const [x, z] of [[L1, -0.35], [L0, 0.62]] as const) { const f = x > 0 ? 1 : -1; k.box(0.03, 0.46, 0.44, "#a4a9ac", { at: [x + f * 0.006, 2.66, z] }, STEEL).box(0.03, 0.38, 0.36, "#31505c", { at: [x + f * 0.016, 2.66, z] }, { metal: 0.4, rough: 0.08 }); }
    k.box(0.1, 0.26, 0.38, DARK, { at: [2.75, 2.1, -0.55] }, PLASTIC).box(0.012, 0.13, 0.28, "#3ce071", { at: [2.806, 2.11, -0.55] }, { rough: 0.15 });
    // The lower auger, from the sump up to the front left corner, and the lug its ram pushes on.
    k.bar([1.0, 0.72, 0], ELBOW, 0.24, "#ffffff", PAINT, 18).tube(0.3, 0.3, 0.16, DARK, { at: ELBOW, rot: [0, 0, Math.PI / 2] }, IRON, 22).box(0.16, 0.12, 0.08, CAST, { at: [L1 + 0.05, RAM[1], RAM[2]] }, IRON);
    // The cover, rolled along the right with its crank at the front, and the bows it rides on.
    k.tube(0.12, 0.12, L1 - L0 - 0.1, "#23282c", { at: [(L0 + L1) / 2, LIP + 0.11, W - 0.05], rot: [0, 0, Math.PI / 2] }, PLASTIC);
    for (const x of [L0 + 0.02, L1 - 0.02]) k.tube(0.14, 0.14, 0.06, CAST, { at: [x, LIP + 0.11, W - 0.05], rot: [0, 0, Math.PI / 2] }, IRON);
    k.bar([L1 + 0.04, LIP + 0.11, W - 0.05], [L1 + 0.2, 2.35, W - 0.08], 0.022, "#b4b7b9", STEEL).bar([L1 + 0.2, 2.35, W - 0.08], [L1 + 0.2, 2.35, W - 0.3], 0.028, BLACK, RUBBER);
    for (const x of [-1.8, -0.6, 0.6, 1.8]) k.bar([x, LIP + 0.03, 0.03 - W], [x, LIP + 0.21, 0], 0.022, SILVER, STEEL).bar([x, LIP + 0.21, 0], [x, LIP + 0.05, W - 0.14], 0.022, SILVER, STEEL);
    rear(k, L0 - 0.03, 2.56, 0.95);
    // A ladder up the back too, a bumper under the tail, and a work lamp that looks back along the auger.
    for (const z of [-1.0, -0.66]) k.bar([L0 - 0.1, 1.55, z], [L0 - 0.1, LIP + 0.1, z], 0.022, DARK, IRON).bar([L0 - 0.1, LIP + 0.1, z], [L0 + 0.04, LIP + 0.11, z], 0.022, DARK, IRON).bar([L0 - 0.1, 1.7, z], [-2.45, 1.75, z], 0.016, DARK, IRON);
    for (let y = 1.68; y < LIP; y += 0.29) k.bar([L0 - 0.1, y, -1.0], [L0 - 0.1, y, -0.66], 0.018, DARK, IRON);
    k.box(0.12, 0.16, 1.9, CAST, { at: [-2.0, 1.08, 0] }, IRON);
    for (const s of [1, -1]) k.box(0.02, 0.09, 0.22, "#b3261a", { at: [-2.07, 1.08, s * 0.8] }, { rough: 0.2 });
    k.bar([L1 - 0.1, LIP, -W + 0.12], [L1 + 0.02, LIP + 0.22, -W + 0.12], 0.016, DARK, IRON).box(0.1, 0.11, 0.18, DARK, { at: [L1 + 0.02, LIP + 0.25, -W + 0.12] }, PLASTIC).box(0.012, 0.075, 0.14, LED, { at: [L1 - 0.035, LIP + 0.25, -W + 0.12] }, { rough: 0.15 });
    // The upper auger hinges at that corner, and has a rubber spout and a lamp at its tip.
    const u = new Kit(152), len = Math.hypot(SPOUT.side - 0.15 + ELBOW[2], 4.25 - ELBOW[1]);
    u.tube(0.23, 0.23, len, "#ffffff", { at: [0.2, len / 2, 0] }, PAINT, 18).tube(0.27, 0.27, 0.1, ORANGE, { at: [0.2, len * 0.62, 0] }, GLOSS, 18).tube(0.28, 0.28, 0.18, DARK, { at: [0.16, 0.05, 0], rot: [0, 0, Math.PI / 2] }, IRON, 22).add(new THREE.CylinderGeometry(0.24, 0.17, 0.7, 18).rotateX(-OUT).translate(0, 0, 0), BLACK, { at: [0.2, len - 0.22, -0.2] }, RUBBER).box(0.12, 0.1, 0.16, LED, { at: [0.2, len - 0.7, -0.26] }, { rough: 0.15 });
    for (const at of [0.32, 0.86]) u.tube(0.255, 0.255, 0.05, DARK, { at: [0.2, len * at, 0] }, IRON, 18);
    // The flap that aims the stream, worked by its own little ram.
    u.box(0.34, 0.035, 0.34, DARK, { at: [0.2, len - 0.52, -0.46], rot: [0.55 - OUT, 0, 0] }, IRON).bar([0.2, len - 1.05, -0.24], [0.2, len - 0.78, -0.37], 0.03, CAST, IRON).bar([0.2, len - 0.78, -0.37], [0.2, len - 0.56, -0.47], 0.017, SILVER, STEEL);
    this.auger.position.set(...ELBOW); this.auger.add(u.build(mat));
    this.ram = new Kit(153).tube(0.045, 0.045, 1, "#c3c7c9", {}, STEEL, 10).build(mat);
    // The jack swings up out of the way once it's hitched.
    const j = new Kit(154).bar([0, 0, 0], [0, -0.62, 0], 0.055, CAST, IRON).box(0.24, 0.04, 0.2, CAST, { at: [0, -0.64, 0] }, IRON).box(0.16, 0.14, 0.16, DARK, { at: [0, 0.02, 0] }, IRON).bar([0, 0.09, 0], [0, 0.09, 0.2], 0.014, CAST, IRON);
    this.jack.position.set(3.9, 0.92, 0.5); this.jack.add(j.build(mat));
    this.root.add(k.build(mat), this.auger, this.ram, this.jack, this.load);
    this.pose();
  }

  /** Puts the auger, its ram and the jack where they've got to. */
  private pose(): void {
    this.auger.rotation.x = lerp(1.36, OUT, ease(this.out));
    this.jack.rotation.z = ease(this.stowed) * (Math.PI / 2);
    const a = new THREE.Vector3(...RAM), b = new THREE.Vector3(0.2, 0.9, 0).applyEuler(this.auger.rotation).add(this.auger.position), d = b.clone().sub(a);
    this.ram.position.copy(a).add(b).multiplyScalar(0.5);
    this.ram.scale.y = d.length();
    this.ram.quaternion.setFromUnitVectors(UP, d.normalize());
  }

  update(dt: number): void {
    const t = this.unit, p = trailed(t), full = t.grain / t.room, d = this.roll.by(p), pouring = t.by?.pouring === true && t.by.work?.label !== "Loading";
    for (const w of this.wheels) w.rotation.z -= d / 0.98;
    stand(this.root, p, 1.6, 3, 1.3);
    const out = Math.max(0, Math.min(1, this.out + (pouring ? dt : -dt) / 4)), stowed = Math.max(0, Math.min(1, this.stowed + (t.by ? dt : -dt) / 1.2));
    if (out !== this.out || stowed !== this.stowed) { this.out = out; this.stowed = stowed; this.pose(); }
    this.load.visible = full > 0.004; this.load.material = LOOSE[t.crop];
    const low = Math.min(1, full / 0.5) ** 0.5, y = full < 0.5 ? lerp(0.98, HOPPER[3]!.y, low) : lerp(HOPPER[3]!.y, 2.75, (full - 0.5) / 0.5);
    const [x0, x1, z0, z1] = within(HOPPER, y);
    this.load.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    this.load.scale.set((x1 - x0 - 0.12) / 5.5, lerp(0.35, 1, low), (z1 - z0 - 0.12) / 3.1);
    this.skin.update("#3a3f43", t.fade);
  }
}
const TONGUE = RIGS.cart.tongue!, SPOUT = { x: RIGS.cart.spout!.ahead + RIGS.cart.pin! + TONGUE, side: RIGS.cart.spout!.side };
const ELBOW: V3 = [SPOUT.x - 0.2 + 0.05, 2.0, -1.5];
/** The auger's lean when it's swung out over the left. */
const OUT = -Math.atan2(SPOUT.side - 0.15 + ELBOW[2], 4.25 - ELBOW[1]);

/** The grain trailer's two hoppers, bottom first, and the walls above them. */
const DECK = 1.72, TOP = 2.75, HOPPERS: Ring[][] = [
  [{ y: 0.8, x0: 1.05, x1: 1.95, z0: -0.35, z1: 0.35, r: 0.04 }, { y: DECK, x0: 1.0, x1: 4.9, z0: -1.12, z1: 1.12, r: 0.05 }],
  [{ y: 1.0, x0: -2.4, x1: -1.5, z0: -0.35, z1: 0.35, r: 0.04 }, { y: DECK, x0: -3.1, x1: 1.0, z0: -1.12, z1: 1.12, r: 0.05 }],
];
const WALLS: Ring[] = [{ y: DECK, x0: -3.1, x1: 4.9, z0: -1.12, z1: 1.12, r: 0.1 }, { y: TOP, x0: -3.1, x1: 4.9, z0: -1.12, z1: 1.12, r: 0.1 }];

/** A gooseneck hopper trailer, in bare aluminum. */
export class TrailerModel {
  readonly root = new THREE.Group();
  readonly skin: MachineSkin;
  private readonly wheels: THREE.Object3D[] = []; private readonly roll = new Rolling();
  /** A pile over each hopper. */
  private readonly loads = [0, 1].map(() => heap(4, 2.18, 0, 0, 0.1));
  /** The landing legs, which crank up once it's on the truck. */
  private readonly legs = new THREE.Group(); private up: number;

  constructor(readonly unit: Tool) {
    this.skin = new MachineSkin(this.root, unit.dirt);
    this.up = unit.by ? 1 : 0;
    const mat = this.skin.material, k = new Kit(161), X0 = -3.1, X1 = 4.9, W = 1.12, NECK = RIGS.trailer.tongue!, R = 0.44, SKIN = { metal: 0.6, rough: 0.2 }, CHUTE = RIGS.trailer.spout!.ahead + RIGS.trailer.pin! + NECK;
    // Walls over two hoppers, one either side of the wheels, each with a sliding gate under it and a crank out to the left.
    k.add(hull(WALLS, false), "#d6d9da", {}, SKIN).add(band(WALLS[1]!, 0.05, 0.07, 0.04), "#e4e6e6", {}, SKIN);
    HOPPERS.forEach((h, i) => {
      const g = h[0]!, x = (g.x0 + g.x1) / 2;
      k.add(hull(h), i ? "#c9cccd" : "#bfc3c5", {}, SKIN).add(band(g, 0.04, 0.02, 0.05), "#8f9496", {}, SKIN).box(g.x1 - g.x0 - 0.06, 0.035, 0.74, "#5d6265", { at: [x, g.y - 0.025, 0] }, IRON);
      // The gate's runners, and ribs up each side of the hopper.
      for (const e of [g.x0, g.x1]) k.box(0.06, 0.08, 0.86, "#4a4f52", { at: [e, g.y - 0.02, 0] }, IRON);
      for (const s of [1, -1]) for (const f of [0.22, 0.5, 0.78]) { const at = (y: number): V3 => { const [x0, x1, z0, z1] = within(h, y); return [lerp(x0, x1, f), y, s > 0 ? z1 + 0.01 : z0 - 0.01]; }; k.bar(at(g.y + 0.16), at(DECK - 0.1), 0.022, "#a9adaf", SKIN, 6); }
      k.bar([x, g.y - 0.04, 0], [x, g.y - 0.04, -1.2], 0.022, "#8b9092", STEEL).add(new THREE.TorusGeometry(0.13, 0.016, 6, 18), BLACK, { at: [x, g.y - 0.04, -1.22] }, IRON).bar([x - 0.13, g.y - 0.04, -1.22], [x + 0.13, g.y - 0.04, -1.22], 0.01, BLACK, IRON).bar([x, g.y - 0.17, -1.22], [x, g.y + 0.09, -1.22], 0.01, BLACK, IRON);
    });
    for (const s of [1, -1]) {
      // Corrugated sides under a round top rail, the painted bottom rail with its red and white tape, and marker lamps.
      for (let x = X0 + 0.22; x < X1 - 0.15; x += 0.27) k.tube(0.05, 0.05, TOP - DECK - 0.12, "#dde0e1", { at: [x, (TOP + DECK) / 2, s * (W - 0.006)], scale: [1.35, 1, 0.9] }, SKIN, 10);
      k.tube(0.05, 0.05, X1 - X0 - 0.1, "#eceeee", { at: [(X0 + X1) / 2, TOP + 0.01, s * (W + 0.015)], rot: [0, 0, Math.PI / 2] }, SKIN, 10);
      k.box(X1 - X0, 0.13, 0.08, "#ffffff", { at: [(X0 + X1) / 2, DECK - 0.02, s * (W + 0.02)] }, PAINT);
      for (let i = 0, x = X0 + 0.2; x < X1 - 0.35; i++, x += 0.3) k.box(0.3, 0.06, 0.006, i % 2 ? "#eef0f0" : "#c0241c", { at: [x + 0.15, DECK - 0.02, s * (W + 0.062)] }, { rough: 0.18 });
      for (const [x, hex] of [[X0 + 0.15, "#b3261a"], [0.9, "#e58a1c"], [X1 - 0.15, "#e58a1c"]] as const) k.box(0.12, 0.045, 0.02, hex, { at: [x, TOP + 0.005, s * (W + 0.07)] }, { rough: 0.15 });
      // Frame rails, the neck up over the truck's bed, and the sleeves the legs slide in.
      k.box(7.6, 0.2, 0.12, DARK, { at: [0.9, 1.12, s * 0.8] }, IRON).box(0.16, 0.92, 0.12, DARK, { at: [X1 + 0.1, 1.48, s * 0.8] }, IRON).box(0.17, 0.66, 0.17, DARK, { at: [X1 - 0.15, 1.3, s * 0.91] }, IRON);
      k.bar([X1 + 0.1, 1.86, s * 0.8], [NECK - 0.1, 1.86, s * 0.12], 0.1, DARK, IRON);
      for (const x of [-0.72, 0.34]) k.add(arch(0.5, 0.62, 0.35, 2.8, 0.025), DARK, { at: [x, R, s * 0.9] }, PLASTIC);
      k.box(0.02, 0.56, 0.56, BLACK, { at: [-1.38, 0.56, s * 0.9] }, RUBBER).box(0.05, 0.05, 0.58, DARK, { at: [-1.38, 0.86, s * 0.9] }, IRON);
      // Duals: two tires to a side on each axle, turning together.
      for (const x of [-0.72, 0.34]) {
        const wheel = new Kit(162);
        ribbed(wheel, s as 1 | -1, R, 0.27, SILVER, [0, 0, s * 1.04], 24);
        casing(wheel, R, 0.27, [0, 0, s * 0.72], 24);
        const w = wheel.build(mat); w.position.set(x, R, 0); this.wheels.push(w); this.root.add(w);
      }
    }
    for (const x of [-0.72, 0.34]) k.tube(0.07, 0.07, 2.0, CAST, { at: [x, R, 0], rot: [Math.PI / 2, 0, 0] }, IRON);
    // The same corrugations and rail across both ends.
    for (const [x, out] of [[X0, -1], [X1, 1]] as const) {
      for (let z = -W + 0.22; z < W - 0.15; z += 0.27) k.tube(0.05, 0.05, TOP - DECK - 0.12, "#dde0e1", { at: [x - out * 0.006, (TOP + DECK) / 2, z], scale: [0.9, 1, 1.35] }, SKIN, 10);
      k.tube(0.05, 0.05, W * 2 - 0.1, "#eceeee", { at: [x + out * 0.012, TOP + 0.01, 0], rot: [Math.PI / 2, 0, 0] }, SKIN, 10);
    }
    // The coupler that drops onto the ball in the truck's bed, and a toolbox under the neck.
    k.box(0.5, 0.2, 0.3, DARK, { at: [NECK - 0.1, 1.84, 0] }, IRON).tube(0.075, 0.075, 0.55, CAST, { at: [NECK, 1.55, 0] }, IRON).tube(0.1, 0.1, 0.14, CAST, { at: [NECK, 1.3, 0] }, IRON)
      .round(0.5, 0.3, 0.9, 0.03, "#2b2e30", { at: [X1 + 0.55, 1.56, 0] }, PLASTIC).box(0.02, 0.05, 0.16, SILVER, { at: [X1 + 0.81, 1.6, 0] }, STEEL);
    // The chute on the left, from the front gate out past the wheels.
    const tip: [number, number, number] = [-0.18, 0, 0];
    k.box(0.6, 0.035, 1.3, "#c9cccd", { at: [CHUTE + 0.22, 0.79, -1.03], rot: tip }, SKIN);
    for (const s of [1, -1]) k.box(0.035, 0.16, 1.3, "#c9cccd", { at: [CHUTE + 0.22 + s * 0.3, 0.86, -1.03], rot: tip }, SKIN);
    // A ladder up the front, the bumper and lamps behind.
    for (const z of [0.13, 0.47]) k.bar([X1 + 0.09, 1.25, z], [X1 + 0.09, TOP + 0.1, z], 0.018, DARK, IRON).bar([X1 + 0.09, TOP + 0.1, z], [X1 - 0.04, TOP + 0.11, z], 0.018, DARK, IRON);
    for (let y = 1.38; y < TOP; y += 0.29) k.bar([X1 + 0.09, y, 0.13], [X1 + 0.09, y, 0.47], 0.016, DARK, IRON);
    k.box(0.08, 0.14, 2.1, DARK, { at: [X0 - 0.06, 0.62, 0] }, IRON).bar([X0, DECK, 0.62], [X0 - 0.06, 0.62, 0.62], 0.04, DARK, IRON).bar([X0, DECK, -0.62], [X0 - 0.06, 0.62, -0.62], 0.04, DARK, IRON);
    rear(k, X0 - 0.055, 1.96, 0.78);
    // Red and white tape across the bumper, a ladder up the back, and a slatted walk across the front.
    for (let i = 0; i < 10; i++) k.box(0.006, 0.1, 0.205, i % 2 ? "#eef0f0" : "#c0241c", { at: [X0 - 0.104, 0.62, -0.92 + i * 0.205] }, { rough: 0.18 });
    for (const z of [-0.62, -0.3]) k.bar([X0 - 0.09, 1.0, z], [X0 - 0.09, TOP + 0.1, z], 0.018, DARK, IRON).bar([X0 - 0.09, TOP + 0.1, z], [X0 + 0.04, TOP + 0.11, z], 0.018, DARK, IRON).bar([X0 - 0.09, DECK, z], [X0, DECK, z], 0.014, DARK, IRON);
    for (let y = 1.1; y < TOP; y += 0.29) k.bar([X0 - 0.09, y, -0.62], [X0 - 0.09, y, -0.3], 0.016, DARK, IRON);
    for (const x of [0.12, 0.2, 0.28]) k.box(0.05, 0.025, 2.2, "#8f9496", { at: [X1 + x, 1.99, 0] }, STEEL);
    for (const s of [1, -1]) k.bar([X1, 1.96, s * 1.06], [X1 + 0.31, 1.97, s * 1.06], 0.02, DARK, IRON).bar([X1 + 0.3, 1.97, s * 1.06], [X1 + 0.02, 1.7, s * 0.9], 0.018, DARK, IRON);
    // Safety chains at the coupler, and the cord that runs the lamps off the truck.
    for (const s of [1, -1]) k.bar([NECK - 0.3, 1.76, s * 0.12], [NECK - 0.16, 1.42, s * 0.22], 0.013, "#77797a", STEEL, 5).bar([NECK - 0.16, 1.42, s * 0.22], [NECK - 0.02, 1.34, s * 0.09], 0.013, "#77797a", STEEL, 5);
    k.bar([X1 + 0.75, 1.66, 0.36], [NECK - 0.6, 1.5, 0.28], 0.016, BLACK, RUBBER, 5).bar([NECK - 0.6, 1.5, 0.28], [NECK - 0.1, 1.42, 0.1], 0.016, BLACK, RUBBER, 5);
    // The tarp, rolled up along the right with its crank at the front, over its bows.
    k.tube(0.11, 0.11, X1 - X0 - 0.04, "#23506b", { at: [(X0 + X1) / 2, TOP + 0.14, W - 0.02], rot: [0, 0, Math.PI / 2] }, PLASTIC);
    for (const x of [X0 + 0.02, X1 - 0.02]) k.tube(0.14, 0.14, 0.05, CAST, { at: [x, TOP + 0.14, W - 0.02], rot: [0, 0, Math.PI / 2] }, IRON);
    k.bar([X1 + 0.03, TOP + 0.14, W - 0.02], [X1 + 0.2, 1.95, W], 0.02, SILVER, STEEL).bar([X1 + 0.2, 1.95, W], [X1 + 0.2, 1.95, W - 0.22], 0.025, BLACK, RUBBER);
    for (let x = X0 + 0.8; x < X1; x += 1.28) k.bar([x, TOP + 0.02, 0.02 - W], [x, TOP + 0.2, 0], 0.02, SILVER, STEEL).bar([x, TOP + 0.2, 0], [x, TOP + 0.06, W - 0.12], 0.02, SILVER, STEEL);
    // The legs themselves, with their feet and the crank that winds them.
    const l = new Kit(163);
    for (const s of [1, -1]) l.box(0.11, 0.82, 0.11, "#b9bdbf", { at: [X1 - 0.15, 0.7, s * 0.91] }, STEEL).box(0.34, 0.05, 0.3, CAST, { at: [X1 - 0.15, 0.27, s * 0.91] }, IRON);
    l.bar([X1 - 0.15, 0.5, -0.91], [X1 - 0.15, 0.5, 0.91], 0.03, CAST, IRON);
    this.legs.add(l.build(mat));
    k.bar([X1 - 0.15, 1.5, -0.99], [X1 - 0.15, 1.5, -1.16], 0.018, CAST, IRON).bar([X1 - 0.15, 1.5, -1.16], [X1 - 0.15, 1.32, -1.16], 0.018, CAST, IRON).bar([X1 - 0.15, 1.32, -1.16], [X1 - 0.15, 1.32, -1.27], 0.022, BLACK, RUBBER);
    this.legs.position.y = this.up * LIFT;
    this.root.add(k.build(mat), this.legs, ...this.loads);
  }

  update(dt: number): void {
    const t = this.unit, p = trailed(t), full = t.grain / t.room, d = this.roll.by(p);
    for (const w of this.wheels) w.rotation.z -= d / 0.44;
    stand(this.root, p, 1.2, 5, 1);
    this.up = Math.max(0, Math.min(1, this.up + (t.by ? dt : -dt) / 2.5));
    this.legs.position.y = ease(this.up) * LIFT;
    const low = Math.min(1, full / 0.3) ** 0.5, y = lerp(1.12, 2.5, full < 0.3 ? low * 0.45 : 0.45 + (0.55 * (full - 0.3)) / 0.7);
    this.loads.forEach((load, i) => {
      const [x0, x1, z0, z1] = within(HOPPERS[i]!, y);
      load.visible = full > 0.004; load.material = LOOSE[t.crop];
      load.position.set((x0 + x1) / 2, y, 0);
      load.scale.set((x1 - x0) / 4, lerp(0.35, 0.8, low), (z1 - z0 - 0.06) / 2.18);
    });
    this.skin.update("#2b5f7d", t.fade);
  }
}
/** How far the landing legs wind up. */
const LIFT = 0.5;

/** The stock trailer: solid below, slatted above so there's air, with a gate for a back door. */
export class StockModel {
  readonly root = new THREE.Group();
  readonly skin: MachineSkin;
  private readonly wheels: THREE.Object3D[] = []; private readonly roll = new Rolling(); private readonly door = new THREE.Group();
  /** The jack's foot, which winds up once it's on the hitch. */
  private readonly foot: THREE.Mesh; private up: number;
  private open = 0;

  constructor(readonly unit: Tool) {
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, k = new Kit(181), X0 = -2.9, X1 = 2.75, NOSE = 3.2, W = 0.98, FLOOR = STOCK_FLOOR, LIP = 1.32, TOP = 2.36, R = 0.37, HITCH = RIGS.stock.tongue!, WHITE = "#ffffff";
    // The front is rounded: a quarter turn each side, `BEND` across, and a flat piece between.
    const BEND = NOSE - X1, corner = (r: number, h: number, s: number, open: boolean): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, h, 10, 1, open, s > 0 ? 0 : Math.PI / 2, Math.PI / 2);
    const skin = (y0: number, y1: number, hex = WHITE): void => {
      for (const s of [1, -1]) k.box(X1 - X0, y1 - y0, 0.04, hex, { at: [(X0 + X1) / 2, (y0 + y1) / 2, s * W] }, PAINT, 0.02).add(corner(BEND + 0.02, y1 - y0, s, true), hex, { at: [X1, (y0 + y1) / 2, s * (W - BEND)] }, PAINT);
      k.box(0.04, y1 - y0, 2 * (W - BEND) + 0.02, hex, { at: [NOSE, (y0 + y1) / 2, 0] }, PAINT);
    };
    skin(FLOOR, LIP); for (const y of [1.52, 1.78, 2.04]) skin(y, y + 0.13); skin(TOP - 0.1, TOP);
    k.box(X1 - X0, 0.07, W * 2, "#5e4c38", { at: [(X0 + X1) / 2, FLOOR, 0] }, { rough: 0.95 }).box(BEND, 0.07, 2 * (W - BEND), "#5e4c38", { at: [(X1 + NOSE) / 2, FLOOR, 0] }, { rough: 0.95 });
    for (const s of [1, -1]) k.add(corner(BEND, 0.07, s, false), "#5e4c38", { at: [X1, FLOOR, s * (W - BEND)] }, { rough: 0.95 });
    // A roof, crowned a little, that follows the nose round.
    const ROOF = { metal: 0.3, rough: 0.35 }, high = (z: number): number => TOP + 0.045 + (W / 2 - z) * 0.07;
    for (const s of [1, -1]) k.box(X1 - X0 + 0.06, 0.035, W + 0.05, "#dfe2e2", { at: [(X0 + X1) / 2, high(W / 2), s * W * 0.5], rot: [s * 0.07, 0, 0] }, ROOF)
      .box(BEND + 0.02, 0.035, W - BEND, "#dfe2e2", { at: [X1 + BEND / 2 + 0.02, high((W - BEND) / 2), (s * (W - BEND)) / 2], rot: [s * 0.07, 0, 0] }, ROOF)
      .add(corner(BEND + 0.04, 0.035, s, false), "#dfe2e2", { at: [X1 + 0.01, high(W - BEND), s * (W - BEND)], rot: [s * 0.07, 0, 0] }, ROOF);
    for (const s of [1, -1]) {
      for (let x = X0; x <= X1 + 0.01; x += (X1 - X0) / 6) k.box(0.07, TOP - FLOOR, 0.06, "#ececec", { at: [x, (TOP + FLOOR) / 2, s * (W + 0.025)] }, PAINT);
      k.box(X1 - X0, 0.12, 0.07, DARK, { at: [(X0 + X1) / 2, FLOOR - 0.06, s * W] }, IRON).box(X1 - X0, 0.09, 0.03, ORANGE, { at: [(X0 + X1) / 2, LIP - 0.09, s * (W + 0.035)] }, GLOSS).add(corner(BEND + 0.05, 0.09, s, true), ORANGE, { at: [X1, LIP - 0.09, s * (W - BEND)] }, GLOSS);
      // One long fender over both wheels, rounded off at each end, with a mud flap behind.
      k.box(1.36, 0.035, 0.32, DARK, { at: [0, 0.83, s * 1.14] }, IRON).box(1.36, 0.05, 0.025, DARK, { at: [0, 0.81, s * 1.29] }, IRON);
      for (const e of [1, -1]) k.add(new THREE.CylinderGeometry(0.17, 0.17, 0.32, 10, 1, true, e > 0 ? Math.PI / 2 : Math.PI, Math.PI / 2).rotateX(Math.PI / 2), DARK, { at: [e * 0.68, 0.66, s * 1.14] }, IRON);
      k.box(0.02, 0.3, 0.26, "#1d1e1f", { at: [-0.87, 0.52, s * 1.13] }, RUBBER);
      k.bar([X1 - 0.1, FLOOR - 0.08, s * 0.72], [HITCH - 0.25, 0.5, s * 0.06], 0.055, DARK, IRON).box(0.06, 0.09, 0.05, "#e58a1c", { at: [X1 - 0.2, FLOOR + 0.12, s * (W + 0.05)] }, { rough: 0.2 }).round(0.05, 0.16, 0.12, 0.015, "#a11d16", { at: [X0 - 0.04, 0.62, s * 0.9] }, { rough: 0.2 });
      // Safety chains, and clearance lamps up on the corners.
      k.bar([HITCH - 0.3, 0.45, s * 0.07], [HITCH - 0.08, 0.3, s * 0.15], 0.012, DARK, IRON).bar([HITCH - 0.08, 0.3, s * 0.15], [HITCH + 0.12, 0.43, s * 0.08], 0.012, DARK, IRON);
      k.round(0.08, 0.045, 0.05, 0.015, "#e58a1c", { at: [X1 - 0.05, TOP - 0.05, s * (W + 0.06)] }, { rough: 0.15 }).round(0.05, 0.045, 0.09, 0.015, "#a11d16", { at: [X0 - 0.04, TOP - 0.03, s * (W - 0.06)] }, { rough: 0.15 });
    }
    // The spare on the left up front, and the side door on the right.
    ribbed(k, -1, 0.33, 0.2, SILVER, [2.28, 0.94, -(W + 0.14)], 24);
    k.box(0.16, 0.1, 0.1, DARK, { at: [2.28, 0.94, -(W + 0.04)] }, IRON);
    for (const x of [1.9, 2.66]) k.box(0.035, 1.72, 0.02, DARK, { at: [x, FLOOR + 0.9, W + 0.062] }, IRON);
    for (const y of [0.55, 1.4, 2.26]) k.box(0.8, 0.035, 0.02, DARK, { at: [2.28, y, W + 0.062] }, IRON);
    k.box(0.14, 0.04, 0.035, SILVER, { at: [2.02, 1.32, W + 0.075] }, STEEL);
    for (const x of [-0.46, 0.46]) {
      k.tube(0.05, 0.05, 2.1, CAST, { at: [x, R, 0], rot: [Math.PI / 2, 0, 0] }, IRON);
      const tires = new Kit(182);
      for (const s of [1, -1] as const) ribbed(tires, s, R, 0.22, SILVER, [0, 0, s * 1.1], 24);
      const w = tires.build(mat); w.position.set(x, R, 0); this.wheels.push(w); this.root.add(w);
    }
    // The coupler and its latch, and the jack's post with the crank on top.
    k.box(0.5, 0.12, 0.16, DARK, { at: [HITCH - 0.2, 0.5, 0] }, IRON).tube(0.07, 0.07, 0.12, CAST, { at: [HITCH, 0.5, 0] }, IRON).bar([HITCH - 0.1, 0.57, 0], [HITCH + 0.05, 0.63, 0], 0.012, SILVER, STEEL).tube(0.048, 0.048, 0.46, SILVER, { at: [HITCH - 0.42, 0.66, 0] }, STEEL).bar([HITCH - 0.42, 0.9, 0], [HITCH - 0.42, 0.9, 0.2], 0.012, CAST, IRON);
    this.foot = new Kit(184).tube(0.032, 0.032, 0.42, SILVER, { at: [0, 0.23, 0] }, STEEL).tube(0.09, 0.09, 0.035, CAST, { at: [0, 0.02, 0] }, IRON).build(mat);
    this.up = unit.by ? 1 : 0; this.foot.position.set(HITCH - 0.42, this.up * 0.24, 0);
    k.box(0.05, 0.1, 2 * W + 0.1, "#ececec", { at: [X0, TOP - 0.03, 0] }, PAINT).box(0.1, 0.12, 2 * W, DARK, { at: [X0 - 0.03, FLOOR - 0.06, 0] }, IRON).box(0.02, 0.1, 0.22, "#e9e6da", { at: [X0 - 0.07, FLOOR + 0.02, -0.7] }, { rough: 0.4 });
    for (const s of [1, -1]) k.box(0.09, 0.14, 0.12, "#17181a", { at: [X0 - 0.11, FLOOR - 0.06, s * 0.66] }, RUBBER);
    // The door swings on the right.
    const d = new Kit(183), w = 2 * W - 0.1, bar = (y: number, h: number): void => { d.box(0.045, h, w, WHITE, { at: [0, y, -w / 2] }, PAINT, 0.02); };
    bar(0.93, 0.7); for (const y of [1.45, 1.7, 1.95, 2.18]) bar(y, 0.11);
    for (const z of [-0.03, -w + 0.03, -w / 2]) d.box(0.06, TOP - FLOOR - 0.16, 0.06, "#ececec", { at: [0, (TOP + FLOOR) / 2, z] }, PAINT); d.box(0.08, 0.06, 0.3, DARK, { at: [-0.04, 1.4, -w + 0.12] }, IRON);
    // Its latch rod and handle, hinges, and a slider in the middle.
    d.tube(0.014, 0.014, TOP - FLOOR - 0.2, SILVER, { at: [-0.055, (TOP + FLOOR) / 2, -w + 0.11] }, STEEL).bar([-0.07, 1.22, -w + 0.11], [-0.09, 1.22, -w + 0.38], 0.014, DARK, IRON).box(0.035, 1.1, 0.035, DARK, { at: [-0.04, 1.02, -w * 0.62] }, IRON).box(0.035, 1.1, 0.035, DARK, { at: [-0.04, 1.02, -w * 0.34] }, IRON).box(0.035, 0.035, w * 0.28, DARK, { at: [-0.04, 1.57, -w * 0.48] }, IRON);
    for (const y of [0.72, 1.55, 2.12]) d.tube(0.028, 0.028, 0.12, CAST, { at: [-0.03, y, 0] }, IRON);
    this.door.position.set(X0 - 0.03, 0, W - 0.05); this.door.add(d.build(mat));
    this.root.add(k.build(mat), this.foot, this.door);
  }

  update(dt: number): void {
    const t = this.unit, p = trailed(t), d = this.roll.by(p);
    for (const w of this.wheels) w.rotation.z -= d / 0.37;
    stand(this.root, p, 1.2, 3.2, 1);
    this.up = Math.max(0, Math.min(1, this.up + (t.by ? dt : -dt) / 1.5));
    this.foot.position.y = ease(this.up) * 0.24;
    this.open = Math.max(0, Math.min(1, this.open + (t.door ? dt : -dt) / 1.6));
    this.door.rotation.y = -ease(this.open) * 1.75;
    this.skin.update("#7d8487", t.fade);
  }
}
/** How high its floor is. */
export const STOCK_FLOOR = 0.5;

/** A one-ton pickup on dual rear wheels, with a fuel tank in the bed. Real size, back axle at the origin, shown at SCALE like the tractors. */
export function pickupShape(mat: THREE.Material): TractorShape {
  const k = new Kit(171), BASE = 4.8 / 1.3, R = 0.41, W = 0.98, CHROME = { metal: 1, rough: 0.14 }, TRIM = DARK;
  // Frame and underside.
  for (const s of [1, -1]) k.box(5.4, 0.16, 0.09, "#26292b", { at: [1.65, 0.6, s * 0.42] }, IRON);
  k.round(1.3, 0.42, 0.7, 0.05, "#1d1f20", { at: [3.4, 0.72, 0] }, IRON).tube(0.1, 0.1, 1.7, CAST, { at: [0, R, 0], rot: [Math.PI / 2, 0, 0] }, IRON).add(new THREE.SphereGeometry(0.19, 18, 12), CAST, { at: [0, R, 0] }, IRON).tube(0.035, 0.035, 2.6, CAST, { at: [1.4, 0.52, 0], rot: [0, 0, Math.PI / 2 - 0.06] }, IRON);
  // Doors, front wings and nose in one, cut out over the front wheel, drawn in toward the front and the roof.
  const nose = (p: THREE.Vector3): void => { const f = Math.max(0, (p.x - 3.6) / 1); p.z *= (1 - 0.07 * f * f) * (1 - 0.035 * Math.max(0, (p.y - 1.05) / 0.3)); };
  k.add(slab((q) => {
    q.moveTo(1.3, 0.6); q.lineTo(BASE - 0.5, 0.6); q.absarc(BASE, 0.44, 0.52, Math.PI - 0.32, 0.36, true); q.lineTo(4.52, 0.66); q.lineTo(4.56, 1.08);
    q.quadraticCurveTo(4.56, 1.27, 4.36, 1.29); q.lineTo(2.88, 1.36); q.lineTo(1.3, 1.36);
  }, W * 2, 0.045, nose), "#ffffff", {}, PAINT);
  // A hood with a raised, vented middle and square shoulders.
  k.add(slab((q) => { q.moveTo(2.82, 1.3); q.lineTo(2.82, 1.42); q.lineTo(3.9, 1.4); q.quadraticCurveTo(4.38, 1.37, 4.44, 1.24); }, 1.16, 0.035, nose), "#ffffff", {}, PAINT); for (const s of [1, -1]) k.box(0.42, 0.02, 0.16, TRIM, { at: [3.55, 1.425, s * 0.26] }, PLASTIC);
  // Bluff front: a big dark grille in a bright surround, stacked lamps, and a steel bumper with hooks.
  k.round(0.08, 0.52, 1.34, 0.03, SILVER, { at: [4.56, 0.98, 0] }, CHROME).round(0.09, 0.42, 1.2, 0.02, "#101112", { at: [4.575, 0.98, 0] }, PLASTIC); for (const y of [-0.1, 0.03, 0.16]) k.round(0.05, 0.05, 1.18, 0.015, SILVER, { at: [4.61, 0.95 + y, 0] }, CHROME);
  k.round(0.24, 0.24, 1.98, 0.05, SILVER, { at: [4.62, 0.6, 0] }, CHROME).box(0.05, 0.1, 1.0, "#101112", { at: [4.73, 0.6, 0] }, PLASTIC);
  for (const s of [1, -1]) {
    k.round(0.12, 0.36, 0.25, 0.03, "#0f1011", { at: [4.51, 1.04, s * 0.8] }, GLOSS).round(0.09, 0.13, 0.19, 0.02, LED, { at: [4.55, 1.12, s * 0.79] }, { rough: 0.1 }).round(0.09, 0.09, 0.19, 0.02, "#e58a1c", { at: [4.545, 0.95, s * 0.79] }, { rough: 0.2 }).round(0.12, 0.06, 0.05, 0.02, "#b3261a", { at: [4.76, 0.55, s * 0.62] }, IRON);
    // Door seam, handle, sill step, badge strip, and tow mirrors on arms.
    k.box(0.012, 0.66, 0.012, "#17191a", { at: [2.82, 0.98, s * 0.985] }).box(0.012, 0.7, 0.012, "#17191a", { at: [1.42, 0.98, s * 0.985] }).round(0.18, 0.045, 0.03, 0.012, TRIM, { at: [1.62, 1.2, s * 0.995] }, PLASTIC).tube(0.05, 0.05, 1.6, "#1c1e1f", { at: [2.18, 0.5, s * 1.04], rot: [0, 0, Math.PI / 2] }, IRON);
    k.bar([2.72, 1.42, s * 0.92], [2.72, 1.5, s * 1.2], 0.022, TRIM, PLASTIC).round(0.12, 0.36, 0.2, 0.03, TRIM, { at: [2.74, 1.56, s * 1.24] }, PLASTIC).box(0.01, 0.28, 0.16, "#a9bac2", { at: [2.677, 1.56, s * 1.24] }, CHROME);
    k.add(arch(0.5, 0.06, 0.36, Math.PI - 0.3, 0.05), TRIM, { at: [BASE, 0.44, s * 0.975] }, PLASTIC);
    // Bed side, with the wide hip over the duals.
    k.add(slab((q) => { q.moveTo(-1.24, 0.68); q.lineTo(-0.5, 0.64); q.absarc(0, R, 0.52, Math.PI - 0.42, 0.44, true); q.lineTo(1.24, 0.62); q.lineTo(1.24, 1.36); q.lineTo(-1.24, 1.36); }, 0.09, 0.03), "#ffffff", { at: [0, 0, s * 0.93] }, PAINT).round(2.52, 0.05, 0.14, 0.02, TRIM, { at: [0, 1.375, s * 0.92] }, PLASTIC);
    k.add(slab((q) => { q.moveTo(-0.78, 0.6); q.lineTo(-0.52, 0.6); q.absarc(0, R, 0.51, Math.PI - 0.4, 0.4, true); q.lineTo(0.82, 0.6); q.quadraticCurveTo(0.66, 1.08, 0.36, 1.12); q.lineTo(-0.36, 1.12); q.quadraticCurveTo(-0.64, 1.08, -0.78, 0.6); }, 0.26, 0.06), "#ffffff", { at: [0, 0, s * 1.07] }, PAINT).round(0.9, 0.36, 0.3, 0.05, "#1b1d1e", { at: [0, 0.98, s * 0.76] }, IRON);
    k.round(0.05, 0.42, 0.13, 0.02, "#a11d16", { at: [-1.27, 1.12, s * 0.9] }, { rough: 0.18 }).box(0.03, 0.09, 0.11, "#e9e9e2", { at: [-1.285, 1.0, s * 0.9] }, { rough: 0.2 }).box(0.02, 0.36, 0.42, BLACK, { at: [-0.66, 0.42, s * 1.02] }, RUBBER);
  }
  // Bed floor, ribbed, with a gooseneck ball in it, the bulkhead, tailgate and back bumper.
  k.box(2.46, 0.05, 1.8, "#232627", { at: [0, 0.8, 0] }, { rough: 0.8 }); for (let i = 0; i < 9; i++) k.box(2.4, 0.02, 0.07, "#2c3031", { at: [0, 0.83, (i - 4) * 0.19] }, { rough: 0.8 });
  k.box(0.05, 0.56, 1.8, "#ffffff", { at: [1.22, 1.08, 0] }, PAINT).tube(0.12, 0.12, 0.03, CAST, { at: [0.08, 0.85, 0] }, IRON).add(new THREE.SphereGeometry(0.06, 14, 10), SILVER, { at: [0.08, 0.92, 0] }, CHROME);
  k.round(0.07, 0.6, 1.72, 0.03, "#ffffff", { at: [-1.24, 1.06, 0] }, PAINT).round(0.02, 0.2, 1.3, 0.01, "#e6e6e6", { at: [-1.28, 1.02, 0] }, PAINT).round(0.03, 0.05, 0.22, 0.01, TRIM, { at: [-1.285, 1.24, 0] }, PLASTIC).round(0.18, 0.18, 1.9, 0.04, SILVER, { at: [-1.35, 0.62, 0] }, CHROME).box(0.24, 0.1, 0.14, CAST, { at: [-1.36, 0.46, 0] }, IRON).box(0.02, 0.1, 0.24, "#e9e6da", { at: [-1.45, 0.64, 0] }, { rough: 0.4 });
  // Fuel: a steel tank against the cab, with its pump, meter and hose, and a toolbox lid beside.
  k.round(0.62, 0.52, 1.5, 0.05, "#d5d8d9", { at: [0.86, 1.1, 0] }, { metal: 0.75, rough: 0.3 }); for (const s of [1, -1]) k.box(0.64, 0.03, 0.05, "#a5a9aa", { at: [0.86, 1.37, s * 0.5] }, STEEL);
  k.round(0.17, 0.26, 0.2, 0.04, "#b3261a", { at: [0.72, 1.5, 0.3] }, { rough: 0.3 }).round(0.12, 0.15, 0.14, 0.03, "#e7e4d8", { at: [0.72, 1.5, 0.12] }, { rough: 0.4 }).tube(0.05, 0.05, 0.07, "#4a4e51", { at: [1.0, 1.39, -0.3] }, STEEL).add(new THREE.TorusGeometry(0.17, 0.028, 8, 26), BLACK, { at: [0.5, 1.16, 0.32], rot: [0, Math.PI / 2, 0] }, RUBBER).add(new THREE.TorusGeometry(0.15, 0.028, 8, 26), BLACK, { at: [0.45, 1.16, 0.32], rot: [0, Math.PI / 2, 0] }, RUBBER).bar([0.6, 1.48, 0.36], [0.5, 1.33, 0.34], 0.024, BLACK, RUBBER).box(0.02, 0.2, 0.2, "#e2580f", { at: [0.542, 1.12, -0.35], rot: [Math.PI / 4, 0, 0] }, { rough: 0.5 });
  // A few things rolling around in the back.
  k.tube(0.14, 0.14, 0.33, "#3d6b4a", { at: [-0.8, 1.0, -0.62] }, { rough: 0.5 }).round(0.4, 0.2, 0.24, 0.03, "#8a2c22", { at: [-0.35, 0.94, 0.62] }, { rough: 0.45 }).bar([-1.0, 0.88, 0.1], [0.3, 0.88, 0.28], 0.018, "#8a6a42");
  // Cab: raked windshield, square back, bright roof markers and a rack behind it with an amber bar.
  const rows: Rows = [[1.36, 1.36, 3.02, 0.9], [1.42, 1.36, 2.98, 0.89], [1.96, 1.5, 2.36, 0.74]];
  posts(k, rows, 0.034, 0.12); k.round(1.02, 0.09, 1.54, 0.04, "#ffffff", { at: [1.92, 1.99, 0] }, PAINT).box(1.6, 0.03, 1.7, "#1a1c1d", { at: [2.1, 0.78, 0] }, PLASTIC);
  for (const z of [-0.5, -0.16, 0, 0.16, 0.5]) k.round(0.09, 0.035, 0.08, 0.012, "#e58a1c", { at: [2.36, 2.04, z] }, { rough: 0.15 });
  for (const s of [1, -1]) k.bar([1.2, 1.38, s * 0.8], [1.24, 2.1, s * 0.72], 0.028, TRIM, IRON); k.bar([1.24, 2.1, -0.72], [1.24, 2.1, 0.72], 0.028, TRIM, IRON).bar([1.22, 1.74, -0.76], [1.22, 1.74, 0.76], 0.02, TRIM, IRON).bar([1.21, 1.56, -0.78], [1.21, 1.56, 0.78], 0.02, TRIM, IRON);
  // Bench seat, dash and wheel.
  k.round(0.5, 0.16, 1.4, 0.05, "#5b4b3a", { at: [1.92, 1.0, 0] }, { rough: 0.85 }).round(0.14, 0.62, 1.4, 0.05, "#5b4b3a", { at: [1.6, 1.28, 0], rot: [0, 0, 0.14] }, { rough: 0.85 }).round(0.4, 0.26, 1.6, 0.06, "#26292b", { at: [2.76, 1.26, 0] }, PLASTIC);
  const steering = new Kit().add(new THREE.TorusGeometry(0.17, 0.017, 8, 26), BLACK, {}, { rough: 0.5 }).box(0.32, 0.02, 0.014, BLACK).build(mat), col = new THREE.Group(), tilt = new THREE.Group();
  col.position.set(2.42, 1.34, 0); col.rotation.y = -Math.PI / 2; tilt.rotation.x = -0.5; tilt.add(steering); col.add(tilt);

  const tire = (s: 1 | -1): THREE.Mesh => {
    const w = new Kit(172).add(tireGeo(R, 0.25, 0.23), "#1e1f20", {}, RUBBER);
    for (let i = 0; i < 26; i++) for (const e of [1, -1]) w.add(new THREE.BoxGeometry(0.04, 0.03, 0.1).rotateY(e * 0.4).translate(0, R - 0.008, e * 0.06).rotateZ(((i + (e > 0 ? 0 : 0.5)) / 26) * Math.PI * 2), "#232425", {}, RUBBER, 0.1);
    w.add(dishGeo(0.235, 0.12), SILVER, { rot: [s > 0 ? 0 : Math.PI, 0, 0] }, CHROME).add(dishGeo(0.235, 0.12), "#6a6d6f", { rot: [s > 0 ? Math.PI : 0, 0, 0] }, STEEL).tube(0.06, 0.07, 0.1, SILVER, { at: [0, 0, s * 0.05], rot: [s * Math.PI / 2, 0, 0] }, CHROME);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; w.tube(0.022, 0.022, 0.02, "#111213", { at: [Math.cos(a) * 0.165, Math.sin(a) * 0.165, -s * 0.032], rot: [Math.PI / 2, 0, 0] }, {}, 10); }
    return w.build(mat);
  };
  const wheels: TractorShape["wheels"] = [];
  for (const s of [1, -1] as const) {
    const pair = new THREE.Group(), a = tire(s), b = tire(s), front = tire(s), pivot = new THREE.Group();
    a.position.z = s * 0.74; b.position.z = s * 1.02; pair.add(a, b); pair.position.y = R; pivot.position.set(BASE, R, s * 0.84); pivot.add(front);
    wheels.push({ rear: pair, pivot, front });
  }
  const axle = new Kit().tube(0.07, 0.07, 1.5, CAST, { at: [BASE, R, 0], rot: [Math.PI / 2, 0, 0] }, IRON).build(mat);
  const lenses = [1, -1].flatMap((s) => [new THREE.BoxGeometry(0.02, 0.1, 0.16).translate(4.6, 1.12, s * 0.79), new THREE.BoxGeometry(0.02, 0.05, 0.16).translate(1.2, 2.04, s * 0.5)]);
  return { body: [k.build(mat), col, loft(rows)], still: [axle], wheels, rearR: R, frontR: R, steering, lenses,
    lamps: { ahead: [[4.63, 1.12, 0.79], [4.63, 1.12, -0.79]], far: [[4.6, 1.15, 0], [18, 0, 0]], near: [[4.6, 1.1, 0], [9, 0, 0]], back: [[1.16, 2.04, 0.5], [-4.5, 0, 1.4]], tail: [-1.32, 1.12, 0.9], beacons: [[1.24, 2.2, 0.3], [1.24, 2.2, -0.3]] },
    exhaust: [-1.2, 0.5, -0.86], seat: { x: 1.86, y: 1.08 }, name: { x: 2.14, y: 0.92, out: 0.987, taper: 0, size: 0.82 } };
}
