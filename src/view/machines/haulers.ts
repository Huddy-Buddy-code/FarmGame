/** What moves grain and fuel about: the grain cart, the gooseneck trailer, and the pickup that pulls it. */
import * as THREE from "three";
import { stand } from "../land/relief";
import { RIGS } from "../../game/config";
import type { Tool } from "../../game/machines/tractor";
import { LOOSE, funnel, heap } from "./harvest";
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

/** The thousand-bushel cart: one big hopper on two huge tires, and an auger that folds across its nose. */
export class CartModel {
  readonly root = new THREE.Group();
  readonly skin: MachineSkin;
  private readonly wheels: THREE.Object3D[] = []; private readonly auger = new THREE.Group(); private readonly roll = new Rolling();
  private readonly load = heap(5.5, 3.1, 0, 0);
  private out = 0;

  constructor(readonly unit: Tool) {
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, k = new Kit(151), L0 = -2.85, L1 = 2.75, W = 1.72, DECK = 1.78, LIP = 3.0, R = 0.98;
    // Upright walls over a floor that slopes in from all round.
    k.add(funnel([L0, -W, L1, W], DECK, [0.3, -0.35, 1.7, 0.35], 0.82), "#f0f0f0", {}, PAINT);
    for (const s of [1, -1]) {
      k.box(L1 - L0, LIP - DECK, 0.05, "#ffffff", { at: [(L0 + L1) / 2, (LIP + DECK) / 2, s * W] }, PAINT, 0.02).box(0.05, LIP - DECK, W * 2, "#ffffff", { at: [s > 0 ? L1 : L0, (LIP + DECK) / 2, 0] }, PAINT, 0.02);
      k.round(L1 - L0 + 0.18, 0.12, 0.15, 0.03, DARK, { at: [(L0 + L1) / 2, LIP, s * W] }, PAINT).round(0.15, 0.12, W * 2 + 0.16, 0.03, DARK, { at: [s > 0 ? L1 : L0, LIP, 0] }, PAINT);
      for (let i = 0; i <= 6; i++) k.add(slab((q) => { q.moveTo(-0.05, DECK - 0.05); q.lineTo(0.05, DECK - 0.05); q.lineTo(0.05, LIP); q.lineTo(-0.05, LIP); }, 0.06, 0.01), "#ececec", { at: [L0 + 0.06 + (i * (L1 - L0 - 0.12)) / 6, 0, s * (W + 0.045)] }, PAINT);
      k.box(0.06, LIP - DECK, 0.09, "#ececec", { at: [L0 - 0.045, (LIP + DECK) / 2, s * 0.85] }, PAINT).box(0.06, LIP - DECK, 0.09, "#ececec", { at: [L1 + 0.045, (LIP + DECK) / 2, s * 0.85] }, PAINT);
      // A slash of orange, a window to see the grain by, and marker lights.
      k.add(slab((q) => { q.moveTo(-2.5, 1.92); q.lineTo(-0.9, 2.06); q.lineTo(2.3, 2.64); q.lineTo(2.3, 2.82); q.lineTo(-1.0, 2.22); q.lineTo(-2.5, 2.08); }, 0.03, 0.005), ORANGE, { at: [0, 0, s * (W + 0.078)] }, GLOSS).box(0.03, 0.14, 0.3, "#b3261a", { at: [L0 - 0.08, 1.9, s * 1.45] }, { rough: 0.2 });
      // Frame, down past the hopper to the axle.
      k.box(4.6, 0.26, 0.16, CAST, { at: [0.35, 1.08, s * 0.55] }, IRON).bar([L0 + 0.3, DECK, s * 1.3], [-1.6, 1.12, s * 0.55], 0.06, DARK, IRON).bar([L1 - 0.25, DECK, s * 1.3], [2.3, 1.12, s * 0.55], 0.06, DARK, IRON).bar([2.4, 1.05, s * 0.55], [TONGUE - 0.35, 0.7, s * 0.06], 0.1, CAST, IRON);
      k.bar([L1 + 0.1, 0.95, 0.72 + s * 0.17], [L1 + 0.1, LIP, 0.72 + s * 0.17], 0.02, DARK, IRON);
      const w = radial(mat, s as 1 | -1, R, 0.92, ORANGE, 22, 1.2); w.position.set(0, R, s * 1.3); this.wheels.push(w); this.root.add(w);
    }
    k.tube(0.14, 0.14, 2.2, CAST, { at: [0, R, 0], rot: [Math.PI / 2, 0, 0] }, IRON).box(0.6, 0.14, 0.2, CAST, { at: [TONGUE - 0.25, 0.68, 0] }, IRON).tube(0.08, 0.08, 0.1, CAST, { at: [TONGUE, 0.68, 0] }, IRON).bar([TONGUE - 0.2, 0.8, 0.05], [2.6, 1.2, 0.3], 0.022, BLACK, RUBBER).bar([3.9, 0.8, 0.42], [3.9, 0.28, 0.42], 0.05, CAST, IRON).box(0.25, 0.04, 0.2, CAST, { at: [3.9, 0.28, 0.42] }, IRON);
    for (let i = 0; i < 6; i++) k.bar([L1 + 0.1, 1.15 + i * 0.32, 0.55], [L1 + 0.1, 1.15 + i * 0.32, 0.89], 0.018, DARK, IRON);
    k.box(0.02, 0.62, 0.34, "#23343a", { at: [L1 + 0.04, 2.45, 0.1] }, { rough: 0.1 });
    // The lower auger, from the sump up to the front left corner.
    k.bar([1.0, 0.72, 0], ELBOW, 0.24, "#ffffff", PAINT, 18).tube(0.3, 0.3, 0.16, DARK, { at: ELBOW, rot: [0, 0, Math.PI / 2] }, IRON, 22);
    rear(k, L0 - 0.1, 2.4, 0.95);
    // The upper one hinges at that corner, and has a rubber spout at its tip.
    const u = new Kit(152), len = Math.hypot(SPOUT.side - 0.15 + ELBOW[2], 4.25 - ELBOW[1]);
    u.tube(0.23, 0.23, len, "#ffffff", { at: [0.2, len / 2, 0] }, PAINT, 18).tube(0.27, 0.27, 0.1, ORANGE, { at: [0.2, len * 0.62, 0] }, GLOSS, 18).tube(0.28, 0.28, 0.18, DARK, { at: [0.16, 0.05, 0], rot: [0, 0, Math.PI / 2] }, IRON, 22).add(new THREE.CylinderGeometry(0.24, 0.17, 0.7, 18).rotateX(-OUT).translate(0, 0, 0), BLACK, { at: [0.2, len - 0.22, -0.2] }, RUBBER).box(0.12, 0.1, 0.16, LED, { at: [0.2, len - 0.7, -0.26] }, { rough: 0.15 });
    this.auger.position.set(...ELBOW); this.auger.add(u.build(mat));
    this.root.add(k.build(mat), this.auger, this.load);
  }

  update(dt: number): void {
    const t = this.unit, p = t.pose, full = t.grain / t.room, d = this.roll.by(p), pouring = t.by?.pouring === true && t.by.work?.label !== "Loading";
    for (const w of this.wheels) w.rotation.z -= d / 0.98;
    stand(this.root, p, 1.6, 3, 1.3);
    this.out = Math.max(0, Math.min(1, this.out + (pouring ? dt : -dt) / 4));
    this.auger.rotation.x = lerp(1.36, OUT, ease(this.out));
    this.load.visible = full > 0.004; this.load.material = LOOSE[t.crop];
    const low = Math.min(1, full / 0.34) ** 0.45;
    this.load.position.set(lerp(1.0, -0.05, low), full < 0.34 ? lerp(0.95, 1.85, low) : lerp(1.85, 2.72, (full - 0.34) / 0.66), 0);
    this.load.scale.set(lerp(0.25, 1, low), lerp(0.35, 1.1, low), lerp(0.25, 1.05, low));
    this.skin.update("#3a3f43", t.fade);
  }
}
const TONGUE = RIGS.cart.tongue!, SPOUT = { x: RIGS.cart.spout!.ahead + RIGS.cart.pin! + TONGUE, side: RIGS.cart.spout!.side };
const ELBOW: V3 = [SPOUT.x - 0.2 + 0.05, 2.0, -1.5];
/** The auger's lean when it's swung out over the left. */
const OUT = -Math.atan2(SPOUT.side - 0.15 + ELBOW[2], 4.25 - ELBOW[1]);

/** A gooseneck hopper trailer, in bare ribbed aluminum. */
export class TrailerModel {
  readonly root = new THREE.Group();
  readonly skin: MachineSkin;
  private readonly wheels: THREE.Object3D[] = []; private readonly roll = new Rolling();
  private readonly load = heap(7.6, 2.0, 0, 0);

  constructor(readonly unit: Tool) {
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, k = new Kit(161), X0 = -3.1, X1 = 4.9, W = 1.12, DECK = 1.72, LIP = 2.75, NECK = RIGS.trailer.tongue!, R = 0.44, SKIN = { metal: 0.6, rough: 0.2 }, CHUTE = RIGS.trailer.spout!.ahead + RIGS.trailer.pin! + NECK;
    // Two hoppers, one either side of the wheels.
    k.add(funnel([1.0, -W, X1, W], DECK, [CHUTE + 0.6, -0.4, CHUTE + 1.5, 0.3], 0.72), "#b9bdbf", {}, SKIN).add(funnel([X0, -W, 1.0, W], DECK, [-2.3, -0.35, -1.5, 0.35], 1.0), "#c9cccd", {}, SKIN);
    for (const s of [1, -1]) {
      k.box(X1 - X0, LIP - DECK, 0.045, "#d6d9da", { at: [(X0 + X1) / 2, (LIP + DECK) / 2, s * W] }, SKIN).box(0.045, LIP - DECK, W * 2, "#d6d9da", { at: [s > 0 ? X1 : X0, (LIP + DECK) / 2, 0] }, SKIN);
      for (let x = X0 + 0.2; x < X1; x += 0.4) k.box(0.07, LIP - DECK, 0.04, "#c3c7c8", { at: [x, (LIP + DECK) / 2, s * (W + 0.035)] }, SKIN);
      k.round(X1 - X0 + 0.1, 0.1, 0.1, 0.02, "#e1e3e3", { at: [(X0 + X1) / 2, LIP, s * W] }, SKIN).box(X1 - X0, 0.12, 0.08, "#ffffff", { at: [(X0 + X1) / 2, DECK - 0.02, s * (W + 0.02)] }, PAINT);
      // Frame rails, the neck up over the truck's bed, and landing legs.
      k.box(7.6, 0.2, 0.12, DARK, { at: [0.9, 1.2, s * 0.62] }, IRON).box(0.16, 0.9, 0.12, DARK, { at: [X1 + 0.1, 1.5, s * 0.62] }, IRON).box(0.13, 1.46, 0.13, CAST, { at: [X1 - 0.15, 1.0, s * 0.86] }, IRON).box(0.3, 0.04, 0.26, CAST, { at: [X1 - 0.15, 0.26, s * 0.86] }, IRON);
      k.bar([X1 + 0.1, 1.86, s * 0.62], [NECK - 0.1, 1.86, s * 0.12], 0.1, DARK, IRON);
      for (const x of [X0 + 0.5, 0.9, X1 - 0.5]) k.box(0.1, 0.05, 0.02, "#e58a1c", { at: [x, DECK - 0.02, s * (W + 0.07)] }, { rough: 0.2 });
      for (const x of [-0.72, 0.34]) for (const z of [0.72, 1.04]) { const w = new Kit(162).add(tireGeo(R, 0.27, 0.23), "#1f2021", {}, RUBBER).add(dishGeo(0.24, 0.12), SILVER, {}, STEEL).add(dishGeo(0.24, 0.12), SILVER, { rot: [0, Math.PI, 0] }, STEEL).build(mat); w.position.set(x, R, s * z); this.wheels.push(w); this.root.add(w); }
      k.add(arch(0.5, 0.62, 0.35, 2.8, 0.025), DARK, { at: [-0.72, R, s * 0.9] }, PLASTIC).add(arch(0.5, 0.62, 0.35, 2.8, 0.025), DARK, { at: [0.34, R, s * 0.9] }, PLASTIC).box(0.02, 0.5, 0.55, BLACK, { at: [-1.4, 0.55, s * 0.9] }, RUBBER);
    }
    for (const x of [-0.72, 0.34]) k.tube(0.07, 0.07, 2.0, CAST, { at: [x, R, 0], rot: [Math.PI / 2, 0, 0] }, IRON);
    k.box(0.5, 0.2, 0.3, DARK, { at: [NECK - 0.1, 1.84, 0] }, IRON).tube(0.075, 0.075, 0.55, CAST, { at: [NECK, 1.55, 0] }, IRON).tube(0.1, 0.1, 0.14, CAST, { at: [NECK, 1.3, 0] }, IRON);
    // The chute on the left, with its crank, and a ladder on the front.
    k.box(0.7, 0.05, 1.1, "#c9cccd", { at: [CHUTE + 0.35, 0.82, -1.1], rot: [-0.32, 0, 0] }, SKIN); for (const s of [1, -1]) k.box(0.04, 0.2, 1.1, "#c9cccd", { at: [CHUTE + 0.35 + s * 0.35, 0.9, -1.1], rot: [-0.32, 0, 0] }, SKIN).bar([X1 + 0.08, 1.2, 0.3 + s * 0.17], [X1 + 0.08, LIP, 0.3 + s * 0.17], 0.018, DARK, IRON);
    for (let i = 0; i < 5; i++) k.bar([X1 + 0.08, 1.35 + i * 0.3, 0.13], [X1 + 0.08, 1.35 + i * 0.3, 0.47], 0.016, DARK, IRON); k.add(new THREE.TorusGeometry(0.16, 0.014, 6, 20), BLACK, { at: [CHUTE + 1.05, 1.32, -W - 0.12] }, IRON);
    // The tarp, rolled up along the right, over its bows.
    k.tube(0.1, 0.1, X1 - X0, "#23506b", { at: [(X0 + X1) / 2, LIP + 0.1, W], rot: [0, 0, Math.PI / 2] }, PLASTIC); for (let x = X0 + 1; x < X1; x += 1.5) k.bar([x, LIP + 0.03, -W], [x, LIP + 0.12, 0], 0.018, SILVER, STEEL).bar([x, LIP + 0.12, 0], [x, LIP + 0.03, W], 0.018, SILVER, STEEL);
    k.box(0.08, 0.14, 2.1, DARK, { at: [X0 - 0.06, 0.62, 0] }, IRON).bar([X0, DECK, 0.62], [X0 - 0.06, 0.62, 0.62], 0.04, DARK, IRON).bar([X0, DECK, -0.62], [X0 - 0.06, 0.62, -0.62], 0.04, DARK, IRON);
    rear(k, X0 - 0.06, 1.95, 0.72);
    this.root.add(k.build(mat), this.load); this.load.position.x = (X0 + X1) / 2;
  }

  update(): void {
    const t = this.unit, p = t.pose, full = t.grain / t.room, d = this.roll.by(p);
    for (const w of this.wheels) w.rotation.z -= d / 0.44;
    stand(this.root, p, 1.2, 5, 1);
    this.load.visible = full > 0.004; this.load.material = LOOSE[t.crop];
    const low = Math.min(1, full / 0.3) ** 0.5;
    this.load.position.y = lerp(1.1, 2.5, full < 0.3 ? low * 0.45 : 0.45 + (0.55 * (full - 0.3)) / 0.7);
    this.load.scale.set(lerp(0.3, 1, low), lerp(0.3, 0.7, low), lerp(0.35, 1, low));
    this.skin.update("#2b5f7d", t.fade);
  }
}

/** The stock trailer: solid below, slatted above so there's air, with a gate for a back door. */
export class StockModel {
  readonly root = new THREE.Group();
  readonly skin: MachineSkin;
  private readonly wheels: THREE.Object3D[] = []; private readonly roll = new Rolling(); private readonly door = new THREE.Group();
  private open = 0;

  constructor(readonly unit: Tool) {
    this.skin = new MachineSkin(this.root, unit.dirt);
    const mat = this.skin.material, k = new Kit(181), X0 = -2.9, X1 = 2.75, NOSE = 3.2, W = 0.98, FLOOR = STOCK_FLOOR, LIP = 1.32, TOP = 2.36, R = 0.37, HITCH = RIGS.stock.tongue!, WHITE = "#ffffff";
    const skin = (y0: number, y1: number, hex = WHITE): void => {
      for (const s of [1, -1]) k.box(X1 - X0, y1 - y0, 0.04, hex, { at: [(X0 + X1) / 2, (y0 + y1) / 2, s * W] }, PAINT, 0.02);
      // The front comes to a blunt nose.
      const n = Math.hypot(NOSE - X1, 0.42), a = Math.atan2(NOSE - X1, 0.42);
      for (const s of [1, -1]) k.box(0.04, y1 - y0, n + 0.03, hex, { at: [(X1 + NOSE) / 2, (y0 + y1) / 2, s * (W - 0.21)], rot: [0, -s * a, 0] }, PAINT);
      k.box(0.04, y1 - y0, 2 * (W - 0.42) + 0.02, hex, { at: [NOSE, (y0 + y1) / 2, 0] }, PAINT);
    };
    skin(FLOOR, LIP); for (const y of [1.52, 1.78, 2.04]) skin(y, y + 0.13); skin(TOP - 0.1, TOP);
    k.box(X1 - X0, 0.07, W * 2, "#5e4c38", { at: [(X0 + X1) / 2, FLOOR, 0] }, { rough: 0.95 }).box(NOSE - X1, 0.07, 1.3, "#5e4c38", { at: [(X1 + NOSE) / 2, FLOOR, 0] }, { rough: 0.95 });
    // A roof, crowned a little.
    for (const s of [1, -1]) k.box(X1 - X0 + 0.06, 0.035, W + 0.05, "#dfe2e2", { at: [(X0 + X1) / 2, TOP + 0.045, s * W * 0.5], rot: [s * 0.07, 0, 0] }, { metal: 0.3, rough: 0.35 });
    k.box(NOSE - X1, 0.035, 1.5, "#dfe2e2", { at: [(X1 + NOSE) / 2, TOP + 0.03, 0], rot: [0, 0, -0.08] }, { metal: 0.3, rough: 0.35 });
    for (const s of [1, -1]) {
      for (let x = X0; x <= X1 + 0.01; x += (X1 - X0) / 6) k.box(0.07, TOP - FLOOR, 0.06, "#ececec", { at: [x, (TOP + FLOOR) / 2, s * (W + 0.025)] }, PAINT);
      k.box(X1 - X0, 0.12, 0.07, DARK, { at: [(X0 + X1) / 2, FLOOR - 0.06, s * W] }, IRON).box(X1 - X0, 0.09, 0.03, ORANGE, { at: [(X0 + X1) / 2, LIP - 0.09, s * (W + 0.035)] }, GLOSS);
      for (const x of [-0.46, 0.46]) { const w = new Kit(182).add(tireGeo(R, 0.22, 0.2), "#1f2021", {}, RUBBER).add(dishGeo(0.2, 0.1), SILVER, {}, STEEL).add(dishGeo(0.2, 0.1), SILVER, { rot: [0, Math.PI, 0] }, STEEL).build(mat); w.position.set(x, R, s * 1.1); this.wheels.push(w); this.root.add(w); }
      // One long fender over both, stepped at each end.
      k.box(1.35, 0.03, 0.3, DARK, { at: [0, 0.83, s * 1.13] }, IRON).box(0.36, 0.03, 0.3, DARK, { at: [0.8, 0.7, s * 1.13], rot: [0, 0, -0.85] }, IRON).box(0.36, 0.03, 0.3, DARK, { at: [-0.8, 0.7, s * 1.13], rot: [0, 0, 0.85] }, IRON).box(1.5, 0.05, 0.025, DARK, { at: [0, 0.81, s * 1.275] }, IRON);
      k.bar([X1 - 0.1, FLOOR - 0.08, s * 0.72], [HITCH - 0.25, 0.5, s * 0.06], 0.055, DARK, IRON).box(0.06, 0.09, 0.05, "#e58a1c", { at: [X1 - 0.2, FLOOR + 0.12, s * (W + 0.05)] }, { rough: 0.2 }).round(0.05, 0.16, 0.12, 0.015, "#a11d16", { at: [X0 - 0.04, 0.62, s * 0.9] }, { rough: 0.2 });
    }
    for (const x of [-0.46, 0.46]) k.tube(0.05, 0.05, 2.1, CAST, { at: [x, R, 0], rot: [Math.PI / 2, 0, 0] }, IRON);
    k.box(0.5, 0.12, 0.16, DARK, { at: [HITCH - 0.2, 0.5, 0] }, IRON).tube(0.07, 0.07, 0.12, CAST, { at: [HITCH, 0.5, 0] }, IRON).tube(0.035, 0.035, 0.75, SILVER, { at: [HITCH - 0.42, 0.52, 0] }, STEEL).tube(0.07, 0.07, 0.04, CAST, { at: [HITCH - 0.42, 0.14, 0] }, IRON).bar([HITCH - 0.42, 0.9, 0], [HITCH - 0.42, 0.9, 0.2], 0.012, CAST, IRON);
    k.box(0.05, 0.1, 2 * W + 0.1, "#ececec", { at: [X0, TOP - 0.03, 0] }, PAINT).box(0.1, 0.12, 2 * W, DARK, { at: [X0 - 0.03, FLOOR - 0.06, 0] }, IRON).box(0.02, 0.1, 0.22, "#e9e6da", { at: [X0 - 0.07, FLOOR + 0.02, -0.7] }, { rough: 0.4 });
    // The door swings on the right.
    const d = new Kit(183), w = 2 * W - 0.1, bar = (y: number, h: number): void => { d.box(0.045, h, w, WHITE, { at: [0, y, -w / 2] }, PAINT, 0.02); };
    bar(0.93, 0.7); for (const y of [1.45, 1.7, 1.95, 2.18]) bar(y, 0.11);
    for (const z of [-0.03, -w + 0.03, -w / 2]) d.box(0.06, TOP - FLOOR - 0.16, 0.06, "#ececec", { at: [0, (TOP + FLOOR) / 2, z] }, PAINT); d.box(0.08, 0.06, 0.3, DARK, { at: [-0.04, 1.4, -w + 0.12] }, IRON);
    this.door.position.set(X0 - 0.03, 0, W - 0.05); this.door.add(d.build(mat));
    this.root.add(k.build(mat), this.door);
  }

  update(dt: number): void {
    const t = this.unit, p = t.pose, d = this.roll.by(p);
    for (const w of this.wheels) w.rotation.z -= d / 0.37;
    stand(this.root, p, 1.2, 3.2, 1);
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
