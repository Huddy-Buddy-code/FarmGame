/**
 * How the weather looks: which light goes with which sky, blended so nothing
 * ever snaps from one to the next, and how wet, snowy and gloomy the land is.
 */
import * as THREE from "three";
import type { Farm } from "../../game/farm";
import { LOOKS } from "./looks";
import type { Look, LookId } from "./looks";

/** Skies nobody picks by hand. They only come with the weather. */
const over = (base: Look, change: Partial<Look>): Look => ({ ...base, ...change });
const GREY = over(LOOKS.clear, { sun: 1.4, sunColor: "#f3f2ee", sunHeight: 0.95, softness: 8, sky: 2.05, skyColor: "#c3ced8", bounce: "#605a4c", env: 0.42, haze: "#a9b6c0", hazeFar: 900, exposure: 0.97, saturation: 0.86, contrast: 1.55, tint: "#f7faff", clouds: 0.12 });
const RAIN = over(GREY, { sun: 0.6, sky: 1.75, skyColor: "#aebac6", haze: "#909da8", hazeFar: 420, exposure: 0.86, saturation: 0.76, contrast: 1.5, tint: "#eef5ff", clouds: 0 });
const STORM = over(RAIN, { sun: 0.32, sky: 1.4, skyColor: "#8d9eae", haze: "#6f7f8a", hazeFar: 330, exposure: 0.74, saturation: 0.7, contrast: 1.6, tint: "#eaf6f2" });
const FOG = over(GREY, { sun: 0.8, sky: 2.0, haze: "#bcc6cc", hazeFar: 210, saturation: 0.72, contrast: 1.35, tint: "#f8fbff" });
const SNOW = over(GREY, { sun: 1.0, sky: 1.85, skyColor: "#cfdae6", bounce: "#9aa3ad", haze: "#b9c5d0", hazeFar: 380, exposure: 0.92, saturation: 0.72, contrast: 1.42 });

const NUMBERS = ["sun", "sunHeight", "softness", "sky", "env", "dust", "hazeFar", "exposure", "saturation", "contrast", "clouds"] as const, COLORS = ["sunColor", "skyColor", "bounce", "haze", "tint"] as const;
/** A look with its colors ready to use. */
export type Light = Record<(typeof NUMBERS)[number], number> & Record<(typeof COLORS)[number], THREE.Color> & { leafSize: number; faded: number };

const ready = new Map<Look, Light>();
const lightOf = (l: Look): Light => { let r = ready.get(l); if (!r) ready.set(l, r = { ...l, faded: l.faded ?? 0, ...Object.fromEntries(COLORS.map((k) => [k, new THREE.Color(l[k])])) } as unknown as Light); return r; };
const copy = (l: Light): Light => ({ ...l, ...Object.fromEntries(COLORS.map((k) => [k, l[k].clone()])) }) as Light;
const toward = (a: Light, b: Light, t: number): void => { if (t <= 0) return; for (const k of NUMBERS) a[k] += (b[k] - a[k]) * t; for (const k of COLORS) a[k].lerp(b[k], t); a.faded += (b.faded - a.faded) * t; };
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Skies {
  /** The light right now. */
  readonly now = copy(lightOf(LOOKS.clear));
  /** A look picked by hand, which holds whatever the weather does. Null follows it. */
  held: LookId | null = null;
  /** All from 0 to 1, and eased so that skipping days doesn't flicker. */
  wet = 0; rain = 0; flakes = 0; fog = 0; storm = 0; snow = 0; wind = 0.3;
  /** Inches lying. */
  deep = 0;
  /** How far a lightning flash has lit things up. */
  flash = 0;
  /** Dark enough out for lamps, even by day. */
  gloom = 0;
  private bolt = 6;
  private fresh = true;

  /** `calm` leaves out lightning, for a paused game or days flying by. */
  update(farm: Farm, real: number, calm: boolean): void {
    const s = farm.sky, k = this.fresh ? 1 : 1 - Math.exp(-real * 1.7), hour = farm.minutes / 60, ease = (was: number, to: number): number => was + (to - was) * k;
    this.fresh = false;
    this.rain = ease(this.rain, smooth(0.004, 0.32, s.rain) ** 0.6);
    this.flakes = ease(this.flakes, smooth(0.02, 1.1, s.flakes) ** 0.6);
    this.fog = ease(this.fog, s.fog); this.storm = ease(this.storm, s.storm); this.wind = ease(this.wind, s.wind);
    this.deep = ease(this.deep, s.snow);
    this.snow = ease(this.snow, smooth(0, 2.4, s.snow) ** 0.62);
    this.wet = ease(this.wet, Math.max(this.held ? LOOKS[this.held].wet : 0, smooth(0.16, 0.72, s.wet), 0.45 * smooth(0, 0.08, s.rain)));

    // Build up the light from a clear day, a layer at a time.
    const want = copy(lightOf(LOOKS[this.held ?? "clear"]));
    if (!this.held) {
      const open = 1 - smooth(0.35, 0.8, s.cloud), evening = smooth(16.6, 18.4, hour) * (1 - smooth(19.6, 20.6, hour)) + 0.45 * smooth(5.4, 6.2, hour) * (1 - smooth(6.8, 8.4, hour));
      toward(want, lightOf(LOOKS.dust), 0.45 * open * (1 - smooth(0.06, 0.2, s.wet)) * (1 - this.snow));
      toward(want, lightOf(LOOKS.evening), 0.8 * open * evening);
      want.clouds += 0.4 * smooth(0.12, 0.4, s.cloud) * (1 - smooth(0.6, 0.85, s.cloud));
      toward(want, lightOf(GREY), smooth(0.42, 0.95, s.cloud));
      toward(want, lightOf(RAIN), smooth(0.003, 0.1, s.rain));
      toward(want, lightOf(STORM), smooth(0.1, 0.8, s.storm));
      toward(want, lightOf(SNOW), smooth(0.02, 0.5, s.flakes));
      toward(want, lightOf(FOG), 0.85 * s.fog);
      // Bright snow would burn out under a full sun.
      want.exposure *= 1 - 0.2 * this.snow; want.saturation *= 1 - 0.1 * this.snow;
    }
    want.dust *= (1 - smooth(0.12, 0.4, s.wet)) * (1 - this.snow);
    toward(this.now, want, k);
    this.now.leafSize = want.leafSize;
    this.gloom = this.held ? 0 : Math.max(0.75 * this.storm, 0.6 * smooth(0.5, 0.9, this.fog), 0.5 * smooth(0.6, 1, this.rain));

    // A strike now and then: a soft double flash, never close together.
    this.flash = Math.max(0, this.flash - real * 2.4);
    if (calm || this.storm < 0.35) { this.flash = 0; this.bolt = Math.max(this.bolt, 2); return; }
    this.bolt -= real * this.storm;
    if (this.bolt <= 0) { this.flash = 0.55 + 0.45 * Math.random(); this.bolt = 5 + 11 * Math.random(); }
  }
}
