/**
 * Dirt on a machine, stored as a coarse 3D grid around it. Mud lands low and
 * at the back, and washing takes it off from the nose to the tail.
 * Coordinates are the machine's own: x forward, y up, z right.
 */
export interface Box3 { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }

export class Dirt {
  static readonly NX = 20;
  static readonly NY = 10;
  static readonly NZ = 10;
  readonly cells = new Float32Array(Dirt.NX * Dirt.NY * Dirt.NZ);
  /** Goes up whenever the dirt changes, so the view knows to redraw. */
  version = 0;
  readonly box: Box3;

  constructor(box: Box3, start = 0) {
    this.box = box;
    this.each((i, _x, y) => { this.cells[i] = Math.min(1, start * (1.25 - 0.7 * y)); });
  }

  private each(fn: (index: number, x: number, y: number, z: number) => void): void {
    const { NX, NY, NZ } = Dirt;
    for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      fn(k * NX * NY + j * NX + i, (i + 0.5) / NX, (j + 0.5) / NY, (k + 0.5) / NZ);
    }
  }

  get level(): number {
    let sum = 0;
    for (const c of this.cells) sum += c;
    return sum / this.cells.length;
  }

  /** Kick up dirt. `amount` is roughly how much a low, rear spot gains. */
  add(amount: number): void {
    this.each((i, x, y) => {
      const reach = (1.1 - y) * (1.15 - 0.5 * x);
      this.cells[i] = Math.min(1, this.cells[i]! + amount * reach * (1 - this.cells[i]! * 0.6));
    });
    this.version++;
  }

  /** Hose off everything ahead of `x`, where 1 is the nose and 0 the tail. */
  rinse(x: number): void {
    this.each((i, u) => { if (u > x) this.cells[i] = Math.max(0, this.cells[i]! * 0.6 - 0.02); });
    this.version++;
  }

  load(cells: Float32Array): void { this.cells.set(cells); this.version++; }
  clear(): void { this.cells.fill(0); this.version++; }
}
