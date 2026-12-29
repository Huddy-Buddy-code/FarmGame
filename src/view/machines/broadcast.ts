/**
 * Fertilizer flying off a spreader's two discs: solid granules in a wide, flat fan
 * that lands right across the width it works. They ride with the spreader and fly
 * in real time, whatever the game speed, so fast forward leaves no long trail.
 */
import * as THREE from "three";

/** Meters a second squared, and the fastest the fan is swept back by the ground going past. */
const G = 9.8, SWEPT = 4.5;
const COLORS = ["#d5cfc0", "#d5cfc0", "#b3a996", "#a86f5c"].map((c) => new THREE.Color(c));
const shape = new THREE.OctahedronGeometry(0.5), grain = new THREE.MeshStandardMaterial({ roughness: 0.75 });

/** Where one granule goes: how far across (-1 to 1), how its throw varies, and how far through its flight it starts. */
interface Prill { u: number; reach: number; up: number; size: number; at: number }

export class Broadcast {
  readonly mesh: THREE.InstancedMesh;
  private readonly prills: Prill[] = [];
  private clock = 0;
  /** When the gate last opened and shut. */
  private opened = 0;
  private shut = 0;
  private open = false;

  /**
   * `discX` and `discZ` place the two discs and `discY` their height, all in the parent's units, `scale` meters each.
   * `wide` is the width the spreader works, in meters.
   */
  constructor(private readonly parent: THREE.Object3D, private readonly discX: number, private readonly discY: number, private readonly discZ: number, private readonly scale: number, private readonly wide: number) {
    const n = Math.round(wide * 90);
    let seed = 7919;
    const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    this.mesh = new THREE.InstancedMesh(shape, grain, n);
    for (let i = 0; i < n; i++) {
      this.prills.push({ u: ((i + rnd()) / n) * 2 - 1, reach: rnd(), up: rnd(), size: 0.75 + 0.5 * rnd(), at: rnd() });
      this.mesh.setColorAt(i, COLORS[Math.floor(rnd() * COLORS.length)]!);
    }
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.raycast = () => {};
    parent.add(this.mesh);
  }

  /** `dt` is game time and `real` real time; `speed` is how fast it's going over the ground. */
  update(spreading: boolean, speed: number, dt: number, real: number): void {
    this.clock += Math.min(dt, real); // frozen while the game is
    if (spreading !== this.open) { this.open = spreading; if (spreading) this.opened = this.clock; else this.shut = this.clock; }
    // Once the gate shuts, what's in the air still has to come down.
    this.mesh.visible = this.open || this.clock - this.shut < 1;
    if (!this.mesh.visible) return;
    const k = 1 / this.scale, half = this.wide / 2, high = (this.discY + this.parent.position.y) * this.scale, swept = Math.min(Math.abs(speed), SWEPT);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), v = new THREE.Vector3(), s = new THREE.Vector3(), along = new THREE.Vector3(1, 0, 0);
    this.prills.forEach((g, i) => {
      const vy = 0.6 + 1.3 * g.up, flight = (vy + Math.sqrt(vy * vy + 2 * G * high)) / G;
      const phase = this.clock / flight + g.at, t = (phase - Math.floor(phase)) * flight, born = this.clock - t;
      if (born < this.opened || (!this.open && born > this.shut)) { this.mesh.setMatrixAt(i, m.makeScale(0, 0, 0)); return; }
      // Lands in a crescent behind: farthest back in the middle, level with the discs at the two ends.
      const disc = (g.u < 0 ? -1 : 1) * this.discZ * this.scale, across = g.u * half, back = (0.4 + 0.45 * half * Math.sqrt(1 - 0.85 * g.u * g.u)) * (0.6 + 0.8 * g.reach), f = t / flight;
      p.set(this.discX - (back * f + swept * t) * k, this.discY + (vy * t - (G / 2) * t * t) * k, (disc + (across - disc) * f) * k);
      v.set(-(back / flight + swept), vy - G * t, (across - disc) / flight);
      // Drawn out along its path, so it reads as something thrown rather than drifting.
      const thick = 0.06 * g.size, long = THREE.MathUtils.clamp(v.length() * 0.022, thick, 0.24);
      this.mesh.setMatrixAt(i, m.compose(p, q.setFromUnitVectors(along, v.normalize()), s.set(long * k, thick * k, thick * k)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
