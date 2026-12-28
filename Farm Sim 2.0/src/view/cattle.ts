/** The pasture and everyone in it: fence, gate, water tank, hay ring, and the cows themselves. */
import * as THREE from "three";
import { season } from "../game/crop";
import type { Farm } from "../game/farm";
import type { Herd } from "../game/herd";
import { bank, bankMesh, banks } from "./banks";
import { CowModel } from "./cow";
import { Kit, propMaterial, seeded } from "./kit";
import { GALV, HAY, STEEL, WOOD } from "./scenery";
import { weedLine, weedMesh, weedRing } from "./yard";
import type { Weed } from "./yard";

/** Farther out than this, a cow is too small to need every curl. */
const CLOSE = 42;
/** Barbed wire is too thin to see from very high up, and would only shimmer. */
const WIRES_GONE = 105;
/** Old wire gone dull, so it doesn't glitter in a low sun. */
const WIRE = { rough: 0.95, metal: 0 };
/** Meters between posts, and how high each wire runs. */
const APART = 4, WIRES = [0.36, 0.58, 0.8, 1.02, 1.22];

export class Cattle {
  readonly group = new THREE.Group();
  private readonly cows: CowModel[];
  private readonly wires: THREE.Mesh;

  constructor(private readonly herd: Herd) {
    const { x0, z0, x1, z1 } = herd.land, { gate } = herd, k = new Kit(71), w = new Kit(72), rnd = seeded(73), mat = propMaterial(0.55), weeds: Weed[] = [], drifts = banks();
    const wood = (x: number, z: number, tall = 1.45, r = 0.085): void => { k.tube(r * 0.94, r, tall, rnd() < 0.3 ? "#6d6153" : "#7f705d", { at: [x, tall / 2 - 0.05, z], rot: [(rnd() - 0.5) * 0.07, rnd() * 3, (rnd() - 0.5) * 0.07] }, WOOD, 9); };
    const steel = (x: number, z: number): void => { const lean = (rnd() - 0.5) * 0.06; k.box(0.045, 1.2, 0.012, "#3f5a41", { at: [x, 0.58, z], rot: [lean, 0, lean] }, { rough: 0.6, metal: 0.3 }); k.box(0.012, 1.2, 0.045, "#3f5a41", { at: [x, 0.58, z], rot: [lean, 0, lean] }, { rough: 0.6, metal: 0.3 }); k.box(0.05, 0.15, 0.05, "#c9c6ba", { at: [x + lean * -0.6, 1.24, z + lean * 0.6] }, { rough: 0.6 }); };
    const run = (ax: number, az: number, bx: number, bz: number): void => {
      const n = Math.round(Math.hypot(bx - ax, bz - az) / APART), at = (i: number): [number, number] => [ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n];
      for (let i = 1; i < n; i++) { const [x, z] = at(i); if (i % 5 === 0) wood(x, z); else steel(x, z); }
      for (const y of WIRES) for (let i = 0; i < n; i++) {
        const [px, pz] = at(i), [qx, qz] = at(i + 1), sag = 0.015 + rnd() * 0.03, mx = (px + qx) / 2, mz = (pz + qz) / 2;
        w.bar([px, y, pz], [mx, y - sag, mz], 0.006, "#6b6660", WIRE, 3); w.bar([mx, y - sag, mz], [qx, y, qz], 0.006, "#6b6660", WIRE, 3);
        for (let b = 0.25; b < APART; b += 0.5) { const t = b / APART; w.box(0.05, 0.006, 0.05, "#6b6660", { at: [px + (qx - px) * t, y - sag * (1 - Math.abs(t * 2 - 1)), pz + (qz - pz) * t], rot: [0.6, 0.8, 0.6] }, WIRE); }
      }
      const nx = az === bz ? 0 : 1, nz = az === bz ? 1 : 0;
      for (const s of [1, -1]) { weedLine(weeds, ax, az, bx, bz, nx * s, nz * s, rnd, 0.55); bank(drifts, ax, az, bx, bz, nx * s, nz * s, rnd, 0.4); }
    };
    // Corners are braced, since the wire pulls on them.
    const brace = (x: number, z: number, dx: number, dz: number): void => { wood(x + dx * 2.2, z + dz * 2.2, 1.5, 0.1); k.bar([x, 1.12, z], [x + dx * 2.2, 1.12, z + dz * 2.2], 0.055, "#7a6b58", WOOD, 7); w.bar([x, 0.12, z], [x + dx * 2.2, 1.1, z + dz * 2.2], 0.009, "#6b6660", WIRE, 3); };
    for (const [x, z, sx, sz] of [[x0, z0, 1, 1], [x1, z0, -1, 1], [x1, z1, -1, -1], [x0, z1, 1, -1]] as const) { wood(x, z, 1.7, 0.12); brace(x, z, sx, 0); brace(x, z, 0, sz); }
    run(x0, z0, x1, z0); run(x0, z1, x1, z1); run(x0, z0, x0, z1);
    const half = gate.wide / 2;
    run(x1, z0, x1, gate.z - half); run(x1, gate.z + half, x1, z1);
    for (const s of [1, -1]) { wood(x1, gate.z + s * half, 1.8, 0.13); brace(x1, gate.z + s * half, 0, s); }
    // Tube gate.
    const pipe = "#a9b0ae", a = gate.z - half + 0.16, b = gate.z + half - 0.16, gx = x1 + 0.1;
    for (const y of [0.3, 0.46, 0.64, 0.84, 1.05, 1.28]) k.bar([gx, y, a], [gx, y, b], 0.022, pipe, GALV, 7);
    for (const z of [a, a + (b - a) / 3, b - (b - a) / 3, b]) k.bar([gx, 0.3, z], [gx, 1.28, z], 0.022, pipe, GALV, 7);
    k.box(0.05, 0.12, 0.1, "#55524c", { at: [gx, 0.4, a] }, STEEL).box(0.05, 0.12, 0.1, "#55524c", { at: [gx, 1.18, a] }, STEEL).bar([gx + 0.03, 0.98, b - 0.1], [gx + 0.03, 1.02, b + 0.2], 0.012, "#7d7a74", STEEL, 5);
    weedRing(weeds, x1, a - 0.2, 0.15, rnd, 4); weedRing(weeds, x1, b + 0.2, 0.15, rnd, 4);

    const water = new THREE.Mesh(new THREE.CircleGeometry(1.2, 36).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#1b2622", roughness: 0.06, metalness: 0.1 }));
    for (const t of herd.troughs) {
      const { x, z, r } = t;
      if (t.kind === "drink") {
        k.add(new THREE.CylinderGeometry(r, r, 0.62, 44, 1, true), "#a7aeae", { at: [x, 0.31, z] }, GALV); k.add(new THREE.CylinderGeometry(r - 0.02, r - 0.02, 0.62, 44, 1, true).scale(-1, 1, 1), "#858d8c", { at: [x, 0.31, z] }, GALV);
        for (const y of [0.62, 0.42, 0.2]) k.add(new THREE.TorusGeometry(r, y > 0.6 ? 0.024 : 0.014, 6, 44).rotateX(Math.PI / 2), "#b4baba", { at: [x, y, z] }, GALV);
        water.position.set(x, 0.52, z);
        // The float that keeps it full, under a guard, and the pipe that feeds it.
        k.box(0.34, 0.09, 0.26, "#b5412c", { at: [x + r - 0.12, 0.62, z] }, { rough: 0.5, metal: 0.2 }).bar([x + r + 0.12, 0, z], [x + r + 0.12, 0.62, z], 0.025, "#8a8f8d", STEEL, 6).bar([x + r + 0.12, 0.62, z], [x + r - 0.1, 0.62, z], 0.025, "#8a8f8d", STEEL, 6);
      } else if (t.kind === "salt") k.tube(0.3, 0.26, 0.12, "#2f3436", { at: [x, 0.06, z] }, { rough: 0.8 }, 16).box(0.24, 0.26, 0.22, "#a8604c", { at: [x, 0.22, z], rot: [0, 0.4, 0.05] }, { rough: 0.75 });
      else {
        // A ring feeder round what's left of a round bale.
        const red = "#8f3222";
        for (const y of [0.06, 0.52, 1.16]) k.add(new THREE.TorusGeometry(r, 0.026, 7, 44).rotateX(Math.PI / 2), red, { at: [x, y, z] }, { rough: 0.55, metal: 0.35 });
        k.add(new THREE.CylinderGeometry(r - 0.012, r - 0.012, 0.44, 44, 1, true), red, { at: [x, 0.29, z] }, { rough: 0.55, metal: 0.35 }); k.add(new THREE.CylinderGeometry(r - 0.02, r - 0.02, 0.44, 44, 1, true).scale(-1, 1, 1), red, { at: [x, 0.29, z] }, { rough: 0.55, metal: 0.35 });
        for (let i = 0; i < 16; i++) { const q = (i / 16) * Math.PI * 2; k.bar([x + Math.cos(q) * r, 0.52, z + Math.sin(q) * r], [x + Math.cos(q + 0.12) * r, 1.16, z + Math.sin(q + 0.12) * r], 0.02, red, { rough: 0.55, metal: 0.35 }, 6); }
        const bale = new THREE.SphereGeometry(0.98, 30, 18), p = bale.attributes.position!;
        for (let i = 0; i < p.count; i++) { const q = 1 + 0.05 * Math.sin(p.getX(i) * 9 + p.getY(i) * 6) + 0.05 * Math.sin(p.getZ(i) * 11 + p.getX(i) * 5); p.setXYZ(i, p.getX(i) * q, Math.max(-0.4, Math.sign(p.getY(i)) * Math.abs(p.getY(i)) ** 0.8) * q, p.getZ(i) * q); }
        bale.computeVertexNormals(); k.add(bale, "#a88f59", { at: [x, 0.36, z], scale: [1, 0.86, 1] }, HAY);
        for (let i = 0; i < 260; i++) { const q = rnd() * 6.283, d = 0.8 + rnd() ** 1.7 * 2; k.box(0.12 + rnd() * 0.3, 0.008, 0.008 + rnd() * 0.012, "#a48b54", { at: [x + Math.cos(q) * d, 0.02 + (d < r ? 0.25 * rnd() : 0.03 * rnd()), z + Math.sin(q) * d], rot: [(rnd() - 0.5) * 0.4, rnd() * 3, (rnd() - 0.5) * 0.4] }, HAY, 0.2); }
      }
    }

    this.wires = w.build(mat); this.wires.castShadow = false;
    water.receiveShadow = true;
    this.cows = herd.cows.map((c) => new CowModel(c));
    this.group.add(k.build(mat), this.wires, water, weedMesh(weeds, rnd), bankMesh(drifts), ...this.cows.map((c) => c.root));
  }

  /** `dt` is game time and `real` the player's. They amble along at much their own pace, however fast the farm's clock runs. */
  update(farm: Farm, dt: number, real: number, zoom: number, at: { x: number; z: number }): void {
    const own = Math.min(dt, real * 1.6);
    this.herd.update(own, farm.minutes / 60, season(farm.moment).green);
    this.wires.visible = zoom < WIRES_GONE;
    // Nobody poses for a camera that's looking somewhere else.
    for (const c of this.cows) { const { x, z } = c.cow.pose, was = c.root.visible; c.root.visible = Math.hypot(x - at.x, z - at.z) < 25 + zoom * 1.5; if (!c.root.visible) continue; if (!was) c.plant(); c.update(own, zoom < CLOSE); }
  }
}
