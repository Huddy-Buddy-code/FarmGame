/**
 * How fast the game is running: the counter in the top right corner, a fuller line
 * for the Testing menu, and a test that flies over the farm at every height and says where it's slow.
 */
import { FIELDS } from "../game/land/land";
import type { Farm } from "../game/farm";
import type { Stage } from "../view/stage";

/** Seconds at each stop, after a moment to settle in. */
const STAY = 1.1, SETTLE = 0.5;
const HEIGHTS = [15, 30, 60, 150, 420, 900];
interface Stop { name: string; x: number; z: number; zoom: number }
export interface Result { name: string; zoom: number; fps: number; low: number; card: number; code: number }

/** Frames a second on the whole, and in the slowest hundredth of them, from the milliseconds each took. */
export function rate(ms: number[]): { fps: number; low: number } {
  if (!ms.length) return { fps: 0, low: 0 };
  const slow = [...ms].sort((a, b) => b - a).slice(0, Math.max(1, Math.floor(ms.length / 100)));
  return { fps: (1000 * ms.length) / ms.reduce((a, b) => a + b, 0), low: (1000 * slow.length) / slow.reduce((a, b) => a + b, 0) };
}

export class Speed {
  /** What the last test found, or null. */
  results: Result[] | null = null;
  text = "";
  /** Frames a second over the last half second, for the counter. It keeps going through a test. */
  fps = 0;
  private shown = 0; private since = 0;
  private frames: number[] = []; private code = 0;
  private stops: Stop[] = []; private at = 0; private found: Result[] = [];
  private back = { x: 0, z: 0, zoom: 60 };
  constructor(private readonly farm: Farm, private readonly stage: Stage) {}

  get testing(): boolean { return this.stops.length > 0; }

  test(): void {
    if (this.testing) return;
    const { farm, stage } = this, cow = farm.herd?.cows[0]?.pose, yard = farm.tractors[0]!.home, field = FIELDS[0]!.center;
    this.back = { x: stage.focus.x, z: stage.focus.z, zoom: stage.zoom };
    const places = [...(cow ? [{ name: "Cattle", x: cow.x, z: cow.z }] : []), { name: "Yard", x: yard.x, z: yard.z }, { name: "Field", x: field.x, z: field.z }];
    this.stops = places.flatMap((p) => HEIGHTS.map((zoom) => ({ ...p, zoom })));
    this.at = 0; this.found = []; this.results = null; this.frames = []; this.code = 0; stage.pace.hold = true;
    this.go();
  }

  private go(): void { const s = this.stops[this.at]!; this.stage.goTo(s.x, s.z, s.zoom); this.time = 0; this.frames = []; this.code = 0; }
  private time = 0;

  /** Once a frame: how long since the last one, and how much of that was the game's own work, in milliseconds. */
  update(gap: number, work: number): void {
    const { stage } = this;
    this.shown++; this.since += gap;
    if (this.since >= 500) { this.fps = (1000 * this.shown) / this.since; this.shown = this.since = 0; }
    this.time += gap / 1000;
    if (!this.testing) {
      this.frames.push(gap); this.code += work;
      if (this.time < 0.5) return;
      const { fps } = rate(this.frames), n = this.frames.length;
      this.text = `${Math.round(fps)} frames a second of ${Math.round(stage.pace.hz)}. Card ${stage.pace.card ? `${stage.pace.card.toFixed(1)} ms` : "not timed"}, code ${(this.code / n).toFixed(1)} ms, sharpness ${Math.round(stage.pace.sharp * 100)}%.`;
      this.time = 0; this.frames = []; this.code = 0;
      return;
    }
    // Keep moving: a still view hides problems.
    stage.pan(gap * 0.25, 0);
    if (this.time < SETTLE) return;
    this.frames.push(gap); this.code += work;
    if (this.time < SETTLE + STAY) return;
    const s = this.stops[this.at]!;
    this.found.push({ name: s.name, zoom: s.zoom, ...rate(this.frames), card: stage.pace.card, code: this.code / this.frames.length });
    this.text = `Testing: ${this.at + 1} of ${this.stops.length}`;
    if (++this.at < this.stops.length) { this.go(); return; }
    this.stops = []; this.results = this.found; stage.pace.hold = false; this.time = 0; this.frames = []; this.code = 0;
    stage.goTo(this.back.x, this.back.z, this.back.zoom);
    console.table(this.results);
  }
}
