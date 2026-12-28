/** Shared by the tests: ways to run a farm forward and look at it. */
import { TRACTOR } from "../../src/game/config";
import type { Pose } from "../../src/game/config";
import { Farm } from "../../src/game/farm";
import { CUT, STRIDE } from "../../src/game/land/marks";
import type { Marks } from "../../src/game/land/marks";
import type { Tractor } from "../../src/game/machines/tractor";

export const DT = 1 / 20;
export const run = (f: Farm, seconds: number, each?: () => void): void => { for (let t = 0; t < seconds; t += DT) { f.update(DT); each?.(); } };
export const runUntil = (f: Farm, done: () => boolean, limit: number): number => { let t = 0; while (!done() && t < limit) { f.update(DT); t += DT; } return t; };
export const idle = (t: Tractor) => (): boolean => !t.busy;
export const plowed = (f: Farm, id: string): number => f.soils.find((s) => s.field.id === id)!.share(1);
export const gap = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);
/** Every furrow on record, as one string. */
export const furrows = (m: Marks): string => { const out: number[] = []; for (let i = 0; i < m.count; i++) if (m.data[i * STRIDE + 12] === CUT) out.push(...m.data.slice(i * STRIDE, (i + 1) * STRIDE)); return out.join(); };
export const rolled = (m: Marks): number => { let d = 0; for (let i = 0; i < m.count; i++) { const o = i * STRIDE; if (m.data[o + 12] !== CUT) d += m.data[o + 9]! - m.data[o + 8]!; } return d; };
/** A farm with plenty of everything, always fair weather, machines that need no drivers, and both tractors handed over. */
export const farm = (): { f: Farm; a: Tractor; b: Tractor } => { const f = new Farm(), [a, b] = f.tractors as [Tractor, Tractor]; f.setWeather(false); f.crew.free = true; f.money = 1e5; a.fuel = b.fuel = TRACTOR.tankGal; return { f, a, b }; };
/** Put a field straight to corn, sown on `day`, with no weeds in it and all the nitrogen it wants. */
export const plantNow = (f: Farm, id: string, day: number): void => { const s = f.soil(id); s.begin("plow"); s.finish("plow"); s.begin("plant"); s.finish("plant"); s.finish("spray"); s.feedFor("corn"); s.finish("feed"); s.planted = day; };
/** Somewhere open to build, facing the viewer. */
export const OPEN: Pose = { x: -25, z: 24, h: Math.PI / 2 };
/** Let real seconds go by, for skipping days. */
export const runReal = (f: Farm, seconds: number): void => { for (let t = 0; t < seconds; t += DT) f.pass(DT); };
