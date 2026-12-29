/**
 * Earth boiling up where the disc's blades meet the ground: clods thrown off both
 * ranks, straw flipped up with them, and loose dirt lying between, so the ground
 * is seen being broken up rather than just changing. Like the spreader's granules,
 * it rides with the implement and moves in real time, the same at any game speed.
 */
import * as THREE from "three";
import { clodGeometry } from "../land/soilart";

/** Meters a second squared, and the fastest the loose dirt is swept back by the ground going past. */
const G = 9.8, SWEPT = 4;
/** Where the front and back ranks of blades stand, along the disc. */
const FRONT = 1.15, BACK = -0.95;
const colors = (...hex: string[]): THREE.Color[] => hex.map((c) => new THREE.Color(c));
/** Soil in the air catches the light; what lies there matches the ground the disc leaves. */
const LIFTED = colors("#4a3123", "#6b4a32", "#8a6849"), DARK = colors("#2b1c12", "#3a271a", "#4c3322"), STRAW = colors("#b59a63", "#cdb57c");
const shape = clodGeometry(9, 0), earth = new THREE.MeshStandardMaterial({ roughness: 0.95 });

/** `rank` is 1 front, -1 back, 0 loose dirt. `z` is across; the rest are dice. */
interface Clod { rank: number; z: number; x: number; a: number; b: number; c: number; size: number; straw: boolean; at: number }

export class Churn {
  readonly mesh: THREE.InstancedMesh;
  private readonly clods: Clod[] = [];
  private clock = 0;
  private rolled = 0;

  /** Covers the stretch from `z0` to `z1` across. `out` is which way, +1 or -1 across, the front rank throws at `z`. */
  constructor(parent: THREE.Object3D, z0: number, z1: number, private readonly out: (z: number) => number, seed: number) {
    const long = z1 - z0, rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const each: [number, number][] = [[1, 70], [-1, 60], [0, 200]];
    this.mesh = new THREE.InstancedMesh(shape, earth, each.reduce((n, [, per]) => n + Math.round(per * long), 0));
    let i = 0;
    for (const [rank, per] of each) for (let j = 0, n = Math.round(per * long); j < n; j++, i++) {
      const straw = rnd() < (rank ? 0.16 : 0.1), size = straw ? 0.04 + 0.025 * rnd() : rank ? 0.05 + 0.1 * rnd() ** 2 : 0.06 + 0.07 * rnd();
      this.clods.push({ rank, z: z0 + ((j + rnd()) / n) * long, x: rnd(), a: rnd(), b: rnd(), c: rnd(), size, straw, at: rnd() });
      this.mesh.setColorAt(i, (straw ? STRAW : rank ? LIFTED : DARK)[Math.floor(rnd() * (straw ? 2 : 3))]!);
    }
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.receiveShadow = true;
    this.mesh.raycast = () => {};
    parent.add(this.mesh);
  }

  /** `ground` is the ground's height under the parent; `speed` how fast it's going; `dt` game time, `real` real time. */
  update(working: boolean, ground: number, speed: number, dt: number, real: number): void {
    this.mesh.visible = working;
    if (!working) return;
    const step = Math.min(dt, real), swept = Math.min(Math.abs(speed), SWEPT); // frozen while the game is
    this.clock += step; this.rolled += step * swept;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    this.clods.forEach((c, i) => {
      let x: number, y = 0, z = c.z, size = c.size, turn = c.a * 7;
      if (c.rank) { // thrown up off a blade, then carried back with the ground until the next one gets it
        const vy = 1 + 1.9 * c.a * c.a, flight = (2 * vy) / G, life = flight + 0.16, phase = this.clock / life + c.at, t = (phase - Math.floor(phase)) * life, air = Math.min(t, flight);
        x = (c.rank > 0 ? FRONT : BACK) + (c.x - 0.5) * 0.3 - (0.25 + 0.9 * c.b) * air - swept * Math.max(0, t - flight);
        z += this.out(c.z) * c.rank * (0.3 + 1.3 * c.c) * air;
        y = vy * air - (G / 2) * air * air;
        turn += air * 14;
        size *= Math.min(1, t * 20) * Math.min(1, (life - t) * 12);
      } else { // loose dirt lying from the front rank to behind the back one, still in the world as the disc goes over
        const along = (this.rolled + c.at * 2.2) % 2.2;
        x = FRONT - along + (c.x - 0.5) * 0.12;
        size *= Math.min(1, along * 4) * Math.min(1, (2.2 - along) * 2.5);
      }
      p.set(x, ground + y + size * 0.3, z);
      q.setFromEuler(e.set(turn, c.b * 6.28, c.c * 3 + (c.rank ? turn * 0.5 : 0)));
      this.mesh.setMatrixAt(i, m.compose(p, q, c.straw ? s.set(size * 3, size * 0.35, size * 0.45) : s.set(size, c.rank ? size : size * 0.7, size)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
