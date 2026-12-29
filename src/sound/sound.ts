/**
 * Plays the farm: engines, the weather and the cattle, from real recordings
 * (see files/README.md). `hear.ts` decides how loud everything is.
 *
 * Browsers allow no sound until the player clicks or presses a key, so nothing
 * is loaded or made before then.
 */
import type { Cow } from "../game/cattle/herd";
import type { Farm } from "../game/farm";
import type { Tractor } from "../game/machines/tractor";
import type { Controls } from "../ui/controls";
import type { Stage } from "../view/stage";
import { YAW } from "../view/plants/corn";
import { FAINT, answers, chime, engine, from, levels, speaker, thunder, untilMoo, voice, weather } from "./hear";
import type { Levels } from "./hear";

const FILES = { engine: new URL("./files/engine.mp3", import.meta.url).href, rain: new URL("./files/rain.mp3", import.meta.url).href, wind: new URL("./files/wind.mp3", import.meta.url).href, thunder: new URL("./files/thunder.mp3", import.meta.url).href, cow: new URL("./files/cow.mp3", import.meta.url).href };
type Clip = keyof typeof FILES;
/** Seconds each loop runs before it repeats. The files carry on a little past both ends, so where a browser starts one doesn't matter. */
const LOOPS = { engine: 107673 / 32000, rain: 8.5, wind: 12 }, LEAD = 0.1;
/** The most engines at once. The rest are drowned out anyway. */
const MOST = 6;
/** Seconds between adjustments. The browser glides from one to the next. */
const STEP = 0.05;
const KEY = "sound", RIGHT = { x: Math.cos(YAW), z: -Math.sin(YAW) };

interface Motor { out: GainNode; mute: BiquadFilterNode; pan: StereoPannerNode; hum: AudioBufferSourceNode; engine: GainNode; hiss: AudioBufferSourceNode; tone: BiquadFilterNode; work: GainNode; quiet: number }
interface Bed { gain: GainNode; tone: BiquadFilterNode }

export class Sound {
  readonly levels: Levels = levels(localStorage.getItem(KEY));
  private ctx: AudioContext | null = null;
  private clips: Record<Clip, AudioBuffer> | null = null;
  private master!: GainNode;
  private readonly groups = {} as Record<Exclude<keyof Levels, "all">, GainNode>;
  private rain!: Bed;
  private wind!: Bed;
  private hissing!: AudioBuffer;
  private readonly motors = new Map<Tractor, Motor>();
  /** Whose engine was running a moment ago, to tell one starting up from one coming into earshot. */
  private running = new Set<Tractor>();
  private due = 0;
  private mooIn = 5;
  private flash = 0;
  private gust = 1;
  private gustIn = 0;
  private failed = false;

  constructor(private readonly farm: Farm, private readonly stage: Stage, private readonly ctl: Controls) {
    const wake = (): void => { this.wake(); if (this.ctx?.state === "running") for (const n of ["pointerup", "keydown"]) window.removeEventListener(n, wake, true); };
    for (const n of ["pointerup", "keydown"]) window.addEventListener(n, wake, true);
    document.addEventListener("visibilitychange", () => this.rest());
  }

  // ---- Volume ---------------------------------------------------------------

  set(k: keyof Levels, v: number): void {
    this.levels[k] = v;
    localStorage.setItem(KEY, JSON.stringify(this.levels));
    this.mix();
    this.rest();
  }
  /** Squared, since that's how ears hear it. */
  private mix(): void {
    if (!this.ctx) return;
    glide(this.master.gain, this.levels.all ** 2, 0.03);
    for (const k of ["machines", "weather", "cattle"] as const) glide(this.groups[k].gain, this.levels[k] ** 2, 0.03);
  }
  /** Stop altogether while nobody could hear it, so it costs nothing. */
  private rest(): void {
    const c = this.ctx;
    if (!c) return;
    if (document.hidden || this.levels.all === 0) void c.suspend(); else void c.resume();
  }

  // ---- Getting ready ----------------------------------------------------------

  private wake(): void {
    if (this.ctx) { this.rest(); return; }
    if (this.failed || !("AudioContext" in window)) return;
    const c = this.ctx = new AudioContext({ latencyHint: "playback" });
    // Several engines and a storm at once mustn't crackle.
    const limit = new DynamicsCompressorNode(c, { threshold: -12, ratio: 8, attack: 0.005, release: 0.25 });
    this.master = new GainNode(c, { gain: 0 }); this.master.connect(limit).connect(c.destination);
    for (const k of ["machines", "weather", "cattle"] as const) { this.groups[k] = new GainNode(c); this.groups[k].connect(this.master); }
    this.mix(); this.rest();
    void this.load(c).catch((e: unknown) => { console.error(e); this.failed = true; void c.close(); this.ctx = null; });
  }
  private async load(c: AudioContext): Promise<void> {
    const got = await Promise.all((Object.keys(FILES) as Clip[]).map(async (k) => { const r = await fetch(FILES[k]); if (!r.ok) throw new Error(`No sound file for ${k}`); return [k, await c.decodeAudioData(await r.arrayBuffer())] as const; }));
    const clips = Object.fromEntries(got) as Record<Clip, AudioBuffer>;
    this.hissing = new AudioBuffer({ length: c.sampleRate * 3, sampleRate: c.sampleRate });
    const d = this.hissing.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const bed = (k: "rain" | "wind"): Bed => { const s = this.loop(c, clips[k], LOOPS[k]), tone = new BiquadFilterNode(c, { type: "lowpass", frequency: 3000 }), gain = new GainNode(c, { gain: 0 }); s.connect(tone).connect(gain).connect(this.groups.weather); return { gain, tone }; };
    this.rain = bed("rain"); this.wind = bed("wind");
    this.clips = clips;
  }
  /** Starts anywhere in the loop, so two of the same never line up. */
  private loop(c: AudioContext, buffer: AudioBuffer, long: number, rate = 1): AudioBufferSourceNode {
    const s = new AudioBufferSourceNode(c, { buffer, loop: true, loopStart: LEAD, loopEnd: LEAD + long, playbackRate: rate });
    s.start(0, LEAD + Math.random() * long * 0.99);
    return s;
  }

  /** A job checked off: a knock on wood, then two soft notes. A chord as well when it's a whole field. */
  chime(count: number, all: boolean): void {
    const c = this.ctx, now = performance.now();
    if (!c || !this.master || c.state !== "running" || now - this.rang < 400) return;
    this.rang = now;
    const note = (hz: number, wait: number, long: number, loud: number, type: OscillatorType = "sine"): void => {
      const o = new OscillatorNode(c, { type, frequency: hz }), g = new GainNode(c, { gain: 0 }), at = c.currentTime + wait;
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud * this.levels.jobs ** 2, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, at + long);
      o.connect(g).connect(this.master); o.onended = () => g.disconnect(); o.start(at); o.stop(at + long);
    }, [low, high] = chime(count);
    note(150, 0, 0.09, 0.8, "triangle"); note(low, 0.09, 0.5, 0.32); note(high, 0.19, 0.8, 0.3);
    if (all) [523, 659, 784, 1047].forEach((hz, i) => note(hz, 0.45 + i * 0.1, 1.4, 0.24));
  }
  private rang = 0;

  // ---- Every frame ------------------------------------------------------------

  /** `real` is wall-clock time. */
  update(real: number): void {
    const c = this.ctx;
    if ((this.due += real) < STEP) return;
    const dt = this.due, { farm, ctl, stage } = this;
    this.due = 0;
    if (!c || !this.clips || c.state !== "running") { this.running = new Set(farm.tractors.filter((t) => t.engineOn)); return; }
    // Everything hushes while the game is paused or days fly by.
    const on = ctl.speed > 0 && !ctl.rushing && !farm.passing;
    this.engines(c, on, dt);
    this.sky(c, on, dt);
    if (on && farm.herd && (this.mooIn -= dt) <= 0) {
      const who = speaker(farm.herd, Math.random), back = who && Math.random() < 0.45 ? answers(farm.herd, who) : null;
      this.mooIn = untilMoo(farm.herd, farm.minutes / 60, Math.random);
      if (who) this.moo(who);
      if (back) this.moo(back, 1.6 + Math.random() * 1.4);
    }
    this.flash = stage.skies.flash;
  }

  private engines(c: AudioContext, on: boolean, dt: number): void {
    const { focus, zoom } = this.stage, now = new Set<Tractor>();
    const heard = this.farm.tractors.map((t) => ({ t, at: from(t.pose, focus, zoom, RIGHT), e: engine(t) })).filter(({ t, at, e }) => { if (t.engineOn) now.add(t); return on && t.engineOn && at.loud * e.loud > FAINT; }).sort((a, b) => b.at.loud * b.e.loud - a.at.loud * a.e.loud).slice(0, MOST);
    for (const { t, at, e } of heard) {
      const m = this.motors.get(t) ?? this.motor(c, t, this.running.has(t) ? e.rate : e.rate * 0.35);
      m.quiet = 0;
      glide(m.hum.playbackRate, e.rate, 0.35);
      glide(m.engine.gain, e.loud * 2, 0.25); glide(m.work.gain, e.work, 0.5); glide(m.tone.frequency, e.tone, 0.2);
      glide(m.out.gain, at.loud, 0.15); glide(m.mute.frequency, at.clear, 0.15); glide(m.pan.pan, at.side, 0.15);
    }
    for (const [t, m] of this.motors) {
      if (heard.some((h) => h.t === t)) continue;
      // Shut off, it winds down. Out of earshot or paused, it only fades.
      if (!m.quiet) { glide(m.out.gain, 0, t.engineOn ? 0.15 : 0.4); if (!t.engineOn) glide(m.hum.playbackRate, 0.25, 0.4); }
      if ((m.quiet += dt) > 2.5) { m.hum.stop(); m.hiss.stop(); m.pan.disconnect(); this.motors.delete(t); }
    }
    this.running = now;
  }
  private motor(c: AudioContext, t: Tractor, rate: number): Motor {
    const hum = this.loop(c, this.clips!.engine, LOOPS.engine, rate), hiss = new AudioBufferSourceNode(c, { buffer: this.hissing, loop: true });
    hiss.start(0, Math.random() * 3);
    const m: Motor = { hum, hiss, quiet: 0, engine: new GainNode(c, { gain: 0 }), work: new GainNode(c, { gain: 0 }), tone: new BiquadFilterNode(c, { type: "bandpass", frequency: 400, Q: 0.6 }), out: new GainNode(c, { gain: 0 }), mute: new BiquadFilterNode(c, { type: "lowpass", frequency: 3000 }), pan: new StereoPannerNode(c) };
    hum.connect(m.engine).connect(m.mute); hiss.connect(m.tone).connect(m.work).connect(m.mute);
    m.mute.connect(m.out).connect(m.pan).connect(this.groups.machines);
    this.motors.set(t, m);
    return m;
  }

  private sky(c: AudioContext, on: boolean, dt: number): void {
    const k = this.stage.skies, w = weather(k);
    // The wind comes and goes.
    if ((this.gustIn -= dt) <= 0) { this.gustIn = 1.5 + 4 * Math.random(); this.gust = 0.55 + 0.75 * Math.random(); }
    glide(this.rain.gain.gain, on ? w.rain : 0, 0.4); glide(this.rain.tone.frequency, w.bright, 0.4);
    glide(this.wind.gain.gain, on ? w.wind * this.gust : 0, on ? 1.4 : 0.4); glide(this.wind.tone.frequency, 500 + 2200 * w.wind * this.gust, 1.4);
    if (!on || k.flash <= this.flash + 0.2) return;
    const t = thunder(Math.random);
    this.once(c, "thunder", t.wait, t.rate, t.loud, t.clear, 0, this.groups.weather);
    // It rolls on, lower, as it comes back off the clouds.
    this.once(c, "thunder", t.wait + 1.3 + Math.random(), t.rate * 0.68, t.loud * 0.6, t.clear * 0.45, (Math.random() - 0.5) * 0.8, this.groups.weather);
  }

  /** Have a cow moo, `wait` seconds from now. */
  private moo(who: Cow, wait = 0): void {
    const at = from(who.pose, this.stage.focus, this.stage.zoom, RIGHT);
    if (at.loud < FAINT || !this.ctx) return;
    const v = voice(who) * (0.95 + 0.1 * Math.random()), s = this.once(this.ctx, "cow", wait, v, at.loud * 0.85, at.clear, at.side, this.groups.cattle);
    // Up into it, then sagging away, never twice the same.
    const up = 1.02 + 0.08 * Math.random(), down = 0.8 + 0.12 * Math.random();
    s.playbackRate.setValueCurveAtTime([v * 0.86, v * up, v * (up - 0.02), v * 0.97, v * down], this.ctx.currentTime + wait, 1.25 / v);
  }
  private once(c: AudioContext, clip: Clip, wait: number, rate: number, loud: number, clear: number, side: number, to: AudioNode): AudioBufferSourceNode {
    const s = new AudioBufferSourceNode(c, { buffer: this.clips![clip], playbackRate: rate }), pan = new StereoPannerNode(c, { pan: side });
    s.connect(new BiquadFilterNode(c, { type: "lowpass", frequency: clear })).connect(new GainNode(c, { gain: loud })).connect(pan).connect(to);
    s.onended = () => pan.disconnect();
    s.start(c.currentTime + wait);
    return s;
  }
}

const aims = new WeakMap<AudioParam, number>();
/** Ease toward a value, unless it's on its way there already. */
function glide(p: AudioParam, to: number, over: number): void {
  const was = aims.get(p);
  if (was !== undefined && Math.abs(was - to) <= Math.abs(to) * 0.004) return;
  aims.set(p, to);
  p.setTargetAtTime(to, 0, over);
}

const SLIDERS: [keyof Levels, string][] = [["all", "Volume"], ["machines", "Engines"], ["weather", "Weather"], ["cattle", "Cattle"], ["jobs", "Jobs done"]];
/** The sliders, in the Menu. */
export function volumeSliders(box: HTMLElement, sound: Sound): void {
  const text = (v: number): string => (v ? `${Math.round(v * 100)}%` : "Off");
  box.innerHTML = SLIDERS.map(([k, name]) => `<label class="slide"><span>${name}<b>${text(sound.levels[k])}</b></span><input type="range" min="0" max="100" step="5" value="${Math.round(sound.levels[k] * 100)}" data-volume="${k}" /></label>`).join("");
  box.addEventListener("input", (e) => { const n = e.target as HTMLInputElement, v = Number(n.value) / 100; sound.set(n.dataset.volume as keyof Levels, v); n.previousElementSibling!.lastElementChild!.textContent = text(v); });
}
