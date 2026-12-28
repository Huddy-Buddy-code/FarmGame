/** The referee: every machine's outline against everything solid, all through a run. */
import type { Farm } from "../../src/game/farm";
import { outline } from "../../src/game/farm";
import { TRUNKS, hits } from "../../src/game/driving/solid";
import type { Solid } from "../../src/game/driving/solid";
import { Tractor } from "../../src/game/machines/tractor";
import { DT } from "./help";

/** Brushing something with the last few inches doesn't count. */
const SLACK = 0.12;
const trim = (s: Solid): Solid => ({ ...s, pts: s.pts.map((p) => { const dx = p.x - s.at.x, dz = p.z - s.at.z, f = dx * s.cos + dz * s.sin, l = dz * s.cos - dx * s.sin, a = f - Math.sign(f - (s.box[0] + s.box[2]) / 2) * SLACK, b = l - Math.sign(l) * Math.min(SLACK, Math.abs(l)); return { x: s.at.x + a * s.cos - b * s.sin, z: s.at.z + a * s.sin + b * s.cos }; }) });

/** Run a farm forward until `done`, noting seconds spent inside anything. */
export function watch(f: Farm, done: () => boolean, limit: number, log = new Map<string, number>()): { log: Map<string, number>; seconds: number; total: number } {
  const still = [...f.standing, ...TRUNKS()], add = (a: string, b: string, at: Solid): void => { const k = `${a} x ${b} @${Math.round(at.at.x / 5) * 5},${Math.round(at.at.z / 5) * 5}`; log.set(k, (log.get(k) ?? 0) + 0.25); };
  let t = 0, n = 0
  while (!done() && t < limit) {
    f.update(DT); t += DT;
    if (n++ % 5) continue;
    const all = f.units.filter((m) => m instanceof Tractor || !m.by).map((m) => ({ m, on: outline(m).map(trim) }));
    for (const { m, on } of all) {
      if (!(m instanceof Tractor) || Math.abs(m.speed) < 0.05) continue;
      for (const s of on) for (const o of still) if (hits(s, o)) add(s.what, o.what, s);
      for (const q of all) if (q.m !== m && q.m !== m.fetching && q.m !== m.hitching) for (const s of on) for (const o of q.on) if (hits(s, o)) { add(s.what, o.what, s); }
    }
  }
  return { log, seconds: t, total: [...log.values()].reduce((a, b) => a + b, 0) };
}
export const report = (r: ReturnType<typeof watch>): string => `${r.total.toFixed(1)}s in things over ${Math.round(r.seconds)}s: ${[...r.log].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(" | ")}`;
