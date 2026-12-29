/**
 * What a machine is waiting on, in plain words. If that's another machine,
 * then what that one's up to as well, since it may be held up by a third.
 */
import { KINDS } from "../game/buildings";
import { OPS } from "../game/config";
import type { Farm } from "../game/farm";
import type { Tractor } from "../game/machines/tractor";
import { describe } from "./controls";

export interface Wait {
  /** What it's waiting for, short enough to float over it. */
  text: string;
  /** What's behind that, if there's more to say. */
  why: string | null;
  /** The machine to go and look at. */
  on: Tractor | null;
}

/** What it's waiting for, or null if it isn't. */
function held(t: Tractor): { text: string; on: Tractor | null } | null {
  if (t.driving || t.work) return null;
  if (t.stalled) return { text: "Out of fuel", on: t.farm.tractors.find((q) => q.order?.kind === "refill" && q.order.who === t.id) ?? null };
  if (t.waiting) return { text: t.waiting, on: t.waitsOn };
  const o = t.stoppedFor;
  return o && { text: Math.abs(o.speed) > 0.3 ? `Letting ${o.name} by` : `Waiting for ${o.name} to move`, on: o };
}

/** What a machine is doing, when it isn't waiting. */
export function doing(f: Farm, t: Tractor): string {
  if (t.stalled) return "Out of fuel";
  if (t.driving) return t.cutting ? `You're ${OPS[t.cutting].doing.toLowerCase()}` : "You're driving";
  if (t.work) return `${t.work.label} · ${Math.round(t.work.done * 100)}%`;
  if (t.field) return `${t.at || t.bound ? (t.bound?.kind === "fuel" || t.at?.kind === "fuel" ? "Going for fuel" : `Taking ${t.tool?.crop} in`) : `${OPS[t.op].doing} the ${t.field.field.name.toLowerCase()}`} · ${Math.round(t.field.progress(t.op) * 100)}% done`;
  if (t.order) return describe(f, t.order);
  return f.shedAt(t.pose) ? "Parked under cover" : t.at ? `At the ${KINDS[t.at.kind].name.toLowerCase()}` : "Parked outside";
}

export function waitingOn(f: Farm, t: Tractor): Wait | null {
  const h = held(t);
  if (!h) return null;
  if (t.unmanned) return { ...h, why: f.crew.whyNobody(t, t.order!) };
  // Follow it along, until someone isn't waiting or it comes back round.
  const seen = [t], out: string[] = [];
  for (let o = h.on; o && out.length < 3; ) {
    if (seen.includes(o)) { out.push(seen.every((q) => q.stoppedFor) ? "They're in each other's way. One will squeeze past in a minute or so" : "They're each waiting on the other"); break; }
    seen.push(o);
    const next = held(o);
    out.push(`${o.name}: ${next?.text ?? doing(f, o)}`);
    if (o.unmanned) { out.push(f.crew.whyNobody(o, o.order!).replace(/\.$/, "")); break; }
    o = next?.on ?? null;
  }
  if (h.text === "Looking for a way through") out.push("Something's parked across the way. Moving it would help");
  return { ...h, why: out.length ? `${out.join(". ")}.` : null };
}
