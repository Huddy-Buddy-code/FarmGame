/**
 * What the mouse and keyboard mean. Holds what's picked, turns clicks into
 * orders, and runs the placing of buildings.
 */
import { KINDS } from "../game/buildings";
import type { Building, BuildKind } from "../game/buildings";
import { OPS, PART_IDS, PART_INFO, SPEEDS, TOOLS } from "../game/config";
import type { PartId, Pose } from "../game/config";
import type { Farm } from "../game/farm";
import { forecast } from "../game/forecast";
import { CORN } from "../game/crop";
import type { Pt } from "../game/land";
import type { SoilGrid } from "../game/soil";
import { isFieldwork } from "../game/tractor";
import type { Order, Tractor } from "../game/tractor";
import type { Stage, Target } from "../view/stage";

export type Command = "field" | "unload" | "fuel" | "wash" | "repair" | "park" | "stop" | "drive" | "hitch" | "drop" | "find" | "rescue";
export interface Placing { kind: BuildKind; at: Pose; moving: Building | null; why: string | null }

/** One line of the right-click menu. More than one order means one after the other. */
export interface Choice { label: string; note: string; orders: Order[]; off?: boolean }

const TURN = Math.PI / 12;

export class Controls {
  picked: Tractor[];
  building: Building | null = null;
  field: SoilGrid | null = null;
  /** Waiting for a click on the field to work. */
  choosing = false;
  placing: Placing | null = null;
  speed = 1;
  private before = 1;
  /** Which way the last building faced, so a row of them lines up. */
  private facing = Math.PI / 2;
  private pointer = { x: 0, y: 0 };
  say: (text: string, tone?: "good" | "info" | "warn") => void = () => undefined;

  constructor(readonly farm: Farm, readonly stage: Stage) { this.picked = [farm.tractors[0]!]; this.show(); }

  // ---- Picking --------------------------------------------------------------

  private show(): void { this.stage.picked = this.picked; this.stage.pickedField = this.field?.field ?? null; this.stage.structures.peek = this.building; }

  pick(t: Tractor[], add = false): void {
    this.picked = add ? (t.length === 1 && this.picked.includes(t[0]!) ? this.picked.filter((p) => p !== t[0]) : [...new Set([...this.picked, ...t])]) : t;
    this.building = this.field = null;
    this.show();
  }

  /** Left click. */
  click(target: Target, add: boolean): void {
    if (this.placing) { this.place(add); return; }
    if (this.choosing) {
      this.choosing = false;
      if (target.field) this.workField(this.farm.soil(target.field.id), add, target.ground); else this.say("Click a field to work it.");
      return;
    }
    if (target.tractor) { this.pick([target.tractor], add); return; }
    if (target.tool?.by) return;
    this.picked = add ? this.picked : [];
    this.building = target.building ?? null;
    this.field = target.field ? this.farm.soils.find((s) => s.field === target.field) ?? null : null;
    this.show();
  }

  /** Double click: go and look. */
  visit(target: Target): void {
    if (target.tractor) this.stage.watch(target.tractor, 30);
    else if (target.ground && !this.placing) this.stage.goTo(target.ground.x, target.ground.z, Math.min(this.stage.zoom, 60));
  }

  // ---- Orders ---------------------------------------------------------------

  /** What a right click here would tell the picked tractors to do. */
  meaning(t: Target): { order: Order; text: string } | null {
    if (!this.picked.length || t.tractor) return null;
    const who = this.picked.length > 1 ? `all ${this.picked.length}` : this.picked[0]!.name;
    if (t.tool) { const q = this.picked.find((p) => !p.combine); return q ? { order: { kind: "hitch", tool: t.tool.id }, text: `hitch it to ${q.name}` } : null; }
    if (t.building) {
      const k = KINDS[t.building.kind];
      if (k.bays) return { order: { kind: "park", building: t.building.id }, text: `park ${who} inside` };
      if (k.service === "grain") {
        const full = this.picked.some((q) => (q.tool?.grain ?? 0) > 0.5), sells = t.building.kind === "elevator";
        if (!full && (t.building.grain ?? 0) > 0.5 && this.picked.some((q) => !q.combine)) return { order: { kind: "sell", from: t.building.id }, text: `haul it to the elevator with ${who}` };
        return { order: { kind: "use", building: t.building.id }, text: full ? (sells ? `sell what ${who} is carrying` : `unload ${who}`) : `drive ${who} there` };
      }
      return { order: { kind: "use", building: t.building.id }, text: k.service === "fuel" ? `refuel ${who}` : k.service === "wash" ? `wash ${who}` : `take ${who} to the shop` };
    }
    return t.ground ? { order: { kind: "move", ...t.ground }, text: `drive ${who} here` } : null;
  }

  /** What the picked tractors could do on a field. Empty if a right click there has nothing to offer. */
  choices(t: Target): Choice[] {
    const f = this.farm, all = this.picked, soil = f.soils.find((s) => s.field === t.field);
    if (!soil || !t.ground || !all.length || f.driver || this.placing || this.choosing) return [];
    const here: Order = { kind: "move", ...t.ground }, id = soil.field.id, out: Choice[] = [], name = soil.field.name.toLowerCase(), pullers = all.filter((q) => !q.combine), cutters = all.filter((q) => q.combine);
    const takes = (orders: Order[], who = all): string => `about ${span(Math.max(...who.map((q) => forecast(q, orders.filter((o) => q.can(o)), who.length).seconds)))}`;
    const spare = (kind: "plow" | "planter" | "wagon"): boolean => f.tools.filter((p) => p.kind === kind).length >= pullers.length;
    const add = (label: string, no: string | null, orders: Order[], note = ""): void => { out.push(no ? { label, note: small(no), orders: [], off: true } : { label, note, orders }); };
    out.push({ label: "Move here", note: takes([here]), orders: [here] });
    const corn = soil.corn(f.day), plow: Order = { kind: "plow", field: id }, plant: Order = { kind: "plant", field: id }, harvest: Order = { kind: "harvest", field: id };
    if (corn && f.jobFor(soil) === "harvest") {
      const no = f.whyNot("harvest", soil), reaping = f.combineOn(id, true) !== null;
      if (cutters.length) {
        add(`Harvest the ${name}`, no, [harvest], no ? "" : takes([harvest], cutters));
        if (pullers.length) add("Harvest it, tractors hauling", no ?? (spare("wagon") ? null : "Not enough wagons"), [harvest, { kind: "haul", field: id, to: f.store(pullers[0]!).id }]);
      } else for (const b of f.buildings) if (KINDS[b.kind].service === "grain") add(`Haul the corn to the ${KINDS[b.kind].name.toLowerCase()}`, no ?? (reaping ? f.roomIn(b) < 1 ? "Full" : spare("wagon") ? null : "Not enough wagons" : "Send the combine first"), [{ kind: "haul", field: id, to: b.id }], b.grain === undefined ? "sells it" : `room for ${Math.floor(f.roomIn(b)).toLocaleString("en-US")}`);
    } else if (pullers.length) {
      if (soil.share(0) > 0) {
        const no = f.whyNot("plow", soil) ?? (spare("plow") ? null : "Not enough plows"), late = f.day < CORN.plantFrom || f.day > CORN.plantTo;
        add(`Plow the ${name}`, no, [plow], no ? "" : takes([plow], pullers));
        if (!no && !late && pullers.length === 1) add("Plow it, then plant it", null, [plow, plant], takes([plow, plant], pullers));
        const shed = f.nearestBay(pullers[0]!);
        if (!no && shed) add("Plow it, then park in the shed", null, [plow, { kind: "park", building: shed.id }]);
      } else if (f.jobFor(soil) === "plant") { const no = f.whyNot("plant", soil) ?? (pullers.length > 1 ? "There's one planter, so pick one tractor" : null); add(`Plant the ${name}`, no, [plant], no ? "" : takes([plant], pullers)); }
      else add(`Work the ${name}`, "Corn is growing", []);
    }
    const tool = pullers.find((q) => q.tool)?.tool;
    if (tool) out.push({ label: `Leave the ${TOOLS[tool.kind].name} here`, note: "", orders: [here, { kind: "drop" }] });
    return out;
  }
  choose(c: Choice, later: boolean, at: Pt | null): void {
    const [first, ...rest] = c.orders;
    if (first?.kind === "move") { if (this.order(first, later, at)) for (const o of rest) this.order(o, true); return; }
    // Everyone takes the parts they're built for, the combine first so there's something to haul from.
    for (const t of [...this.picked].sort((a, b) => Number(b.combine) - Number(a.combine))) c.orders.filter((o) => t.can(o)).forEach((o, i) => t.give({ ...o }, later || i > 0));
    if (at) this.stage.overlay.ping(at.x, at.z);
    this.wake();
  }

  /** Put whoever's picked on whatever a field needs next. */
  workField(s: SoilGrid, later = false, at: Pt | null = null): void {
    const f = this.farm, op = f.jobFor(s), no = f.whyNot(op, s), haul = (t: Tractor): Order => ({ kind: "haul", field: s.field.id, to: f.store(t).id });
    if (no) { this.say(`${s.field.name}: ${small(no)}.`, "warn"); return; }
    for (const t of [...this.picked].sort((a, b) => Number(b.combine) - Number(a.combine))) {
      const o: Order = op === "harvest" && !t.combine ? haul(t) : { kind: op, field: s.field.id };
      if (!t.can(o)) this.say(`${t.name} only picks corn.`, "warn"); else if (o.kind === "haul" && !f.combineOn(s.field.id, true)) this.say("Send the combine first, then haul from it.", "warn"); else t.give(o, later);
    }
    if (at) this.stage.overlay.ping(at.x, at.z);
    this.wake();
  }

  /** Who a new job should go to: whoever would have it done first. Whoever's picked, if there's little in it. */
  whoFor(able: (t: Tractor) => boolean, job: Order): Tractor | undefined {
    const all = this.farm.tractors.filter(able), free = all.filter((t) => !t.busy && !t.driving && !t.stalled), up = all.filter((t) => !t.stalled && !t.driving);
    const cost = (t: Tractor): number => (forecast(t).seconds + forecast(t, [job]).seconds) * (this.picked.includes(t) ? 0.85 : 1);
    return (free.length ? free : up.length ? up : all).map((t) => ({ t, s: cost(t) })).sort((a, b) => a.s - b.s)[0]?.t;
  }

  /** The machines for a field's next job. */
  crewFor(s: SoilGrid): Tractor[] {
    const f = this.farm, op = f.jobFor(s), pulls = (t: Tractor): boolean => !t.combine, mine = this.picked.filter(pulls), wagons = f.tools.filter((p) => p.kind === "wagon").length;
    if (op === "harvest") return [...f.tractors.filter((t) => t.combine), ...f.tractors.filter((t) => pulls(t) && !t.driving && !t.stalled && (!t.busy || t.has((o) => o.kind === "haul"))).slice(0, wagons)];
    if (op === "plow" && mine.length > 1) return mine;
    // One planter, so one tractor does all the planting. Any number can plow.
    const planting = op === "plant" ? f.tractors.find((t) => t.has((o) => o.kind === "plant")) : undefined;
    const one = planting ?? this.whoFor((t) => pulls(t) && !t.has((o) => o.kind === op && "field" in o && o.field === s.field.id), { kind: op, field: s.field.id });
    return one ? [one] : [];
  }

  /** Put a field's next job on the right machines' lists. */
  start(s: SoilGrid): void {
    const crew = this.crewFor(s), one = crew[0], busy = one?.busy;
    if (!one) { this.say(`Everyone's already on the ${s.field.name.toLowerCase()}.`); return; }
    this.pick(crew);
    this.workField(s, true);
    if (busy) this.say(`Added to ${one.name}'s list.`);
  }

  /** Fuel, a wash or repairs: do that now, then get back to work. */
  private errand(t: Tractor, o: Order, later: boolean): void {
    if (!later && t.has((q) => isFieldwork(q) || q.kind === "haul" || q.kind === "sell")) t.detour(o); else t.give(o, later);
  }

  /** Right click. */
  command(t: Target, later: boolean): void {
    if (this.placing || this.choosing) { this.cancel(); return; }
    const m = this.meaning(t);
    if (m) this.order(m.order, later, t.ground);
  }

  /** False if it couldn't be done. */
  order(o: Order, later = false, at: Pt | null = null): boolean {
    const able = this.picked.filter((t) => t.can(o)), who = o.kind === "hitch" ? able.slice(0, 1) : able;
    if (!who.length) { this.say("The combine can't do that.", "warn"); return false; }
    if (o.kind === "move") {
      const ok = who.map((_, i) => this.farm.roads.standable(...this.spread(o, i, who.length)));
      if (!ok[0]) { this.say("Can't drive there.", "warn"); if (at) this.stage.overlay.ping(at.x, at.z, false); return false; }
      who.forEach((t, i) => { const p = ok[i]; if (p) t.give({ kind: "move", ...p }, later); });
    } else {
      const b = o.kind === "use" ? this.farm.buildings.find((q) => q.id === o.building) : undefined, s = b && KINDS[b.kind].service, errand = o.kind === "fix" || o.kind === "paint" || s === "fuel" || s === "wash";
      for (const t of who) if (errand) this.errand(t, { ...o }, later); else t.give({ ...o }, later);
    }
    if (at) this.stage.overlay.ping(at.x, at.z);
    this.wake();
    return true;
  }

  /** Side by side at the far end, rather than all in one spot. */
  private spread(p: Pt, i: number, n: number): [number, number] {
    if (n === 1) return [p.x, p.z];
    const cx = this.picked.reduce((s, t) => s + t.pose.x, 0) / n, cz = this.picked.reduce((s, t) => s + t.pose.z, 0) / n, h = Math.atan2(p.z - cz, p.x - cx), off = (i - (n - 1) / 2) * 6;
    return [p.x - Math.sin(h) * off, p.z + Math.cos(h) * off];
  }

  wake(): void { if (this.speed === 0) this.speed = this.before; }
  pause(): void { if (this.speed) { this.before = this.speed; this.speed = 0; } else this.speed = this.before; }
  setSpeed(s: number): void { if (s) this.before = s; this.speed = s; }

  /** The parts worth replacing on a tractor. */
  worn(t: Tractor): PartId[] { return PART_IDS.filter((p) => (t.condition(p) ?? 1) < 0.5); }

  run(c: Command, later = false): void {
    const f = this.farm, all = this.picked, one = all[0];
    if (!one) return;
    switch (c) {
      case "field": this.choosing = !this.choosing; return;
      case "unload": for (const t of all) if ((t.tool?.grain ?? 0) > 0.5) t.give({ kind: "use", building: f.store(t).id }, later); break;
      case "fuel": case "wash": for (const t of all) { const b = f.nearest(t, c); if (b) this.errand(t, { kind: "use", building: b.id }, later); else this.say(`You don't have a ${c === "fuel" ? "fuel tank" : "wash pad"}. Build one.`, "warn"); } break;
      case "repair": for (const t of all) { const parts = this.worn(t); if (parts.length) this.errand(t, { kind: "fix", parts }, later); else this.say(`${t.name} doesn't need anything yet.`); } break;
      case "park": for (const t of all) { const b = f.nearestBay(t); if (b) t.give({ kind: "park", building: b.id }, later); else { this.say("No empty bay. Build a shed first.", "warn"); break; } } break;
      case "stop": for (const t of all) t.stop(); break;
      case "hitch": { const p = f.tools.filter((q) => !q.by).sort((a, b) => Math.hypot(a.pose.x - one.pose.x, a.pose.z - one.pose.z) - Math.hypot(b.pose.x - one.pose.x, b.pose.z - one.pose.z))[0]; if (p) one.give({ kind: "hitch", tool: p.id }, later); else this.say("There's nothing free to hitch.", "warn"); break; }
      case "drop": for (const t of all) if (t.towing) t.give({ kind: "drop" }, later); break;
      case "find": this.stage.watch(one, 34); return;
      case "rescue": for (const t of all) t.rescue(); break;
      case "drive": this.wheel(); return;
    }
    if (c !== "stop") this.wake();
  }

  wheel(): void {
    const f = this.farm, t = f.driver ?? this.picked[0];
    if (!t) return;
    if (f.driver) { t.letGo(); return; }
    this.cancel();
    this.pick([t]);
    t.takeWheel();
    this.stage.watch(t, 32);
    this.speed = 1;
  }

  // ---- Building ---------------------------------------------------------------

  startPlacing(kind: BuildKind, moving: Building | null = null): void {
    const no = moving && this.farm.whyNotMove(moving);
    if (no) { this.say(`${no}.`, "warn"); return; }
    this.choosing = false;
    this.placing = { kind, at: moving ? { x: moving.x, z: moving.z, h: moving.h } : { x: 0, z: 0, h: this.facing }, moving, why: null };
    this.aim(this.pointer.x, this.pointer.y);
  }

  /** Follow the pointer with whatever's being placed. */
  aim(px: number, py: number): void {
    this.pointer = { x: px, y: py };
    const p = this.placing;
    if (!p) return;
    const g = this.stage.groundAt(px, py), k = KINDS[p.kind], mid = (k.area[0] + k.area[2]) / 2;
    // Hold it by the middle of its ground, in half-meter steps.
    if (g) { p.at.x = Math.round((g.x - Math.cos(p.at.h) * mid) * 2) / 2; p.at.z = Math.round((g.z - Math.sin(p.at.h) * mid) * 2) / 2; }
    this.check();
  }

  private check(): void {
    const p = this.placing!;
    p.why = !p.moving && this.farm.money < KINDS[p.kind].price ? "Not enough money" : this.farm.whyNotBuild({ kind: p.kind, ...p.at }, p.moving ?? undefined);
    this.stage.ghost.show({ kind: p.kind, ...p.at }, p.why === null);
  }

  turn(way: 1 | -1): void {
    if (!this.placing) return;
    this.placing.at.h += TURN * way;
    this.aim(this.pointer.x, this.pointer.y);
  }

  private place(again: boolean): void {
    const p = this.placing!, f = this.farm;
    this.check();
    if (p.why) { this.say(`${p.why}.`, "warn"); return; }
    this.facing = p.at.h;
    const b = p.moving ? (f.move(p.moving, p.at) ? p.moving : null) : f.build(p.kind, p.at);
    if (!b) return;
    if (again && !p.moving) { this.check(); return; }
    this.cancel();
    this.picked = []; this.field = null; this.building = b;
    this.show();
  }

  /** Back out of whatever's half done. Returns false if there was nothing to back out of. */
  cancel(): boolean {
    const was = this.placing !== null || this.choosing;
    this.placing = null; this.choosing = false;
    this.stage.ghost.show(null, false);
    return was;
  }

  /** A sold building or a used-up pick shouldn't linger. */
  tidy(): void { if (this.building && !this.farm.buildings.includes(this.building)) { this.building = null; this.show(); } }

  key(code: string, shift: boolean): boolean {
    const f = this.farm, d = f.driver;
    if (code === "Escape") { if (!this.cancel()) this.pick([]); return true; }
    if (code === "Space") { if (d) d.toggleTool(); else this.pause(); return true; }
    if (code === "KeyF") { this.wheel(); return true; }
    if (d) {
      if (code === "KeyH" && d.toolHere) d.attach(d.toolHere);
      const b = d.beside;
      if (code === "KeyE" && b) { this.pick([d]); this.order({ kind: "use", building: b.id }); }
      return true;
    }
    if (code === "KeyR" && this.placing) { this.turn(shift ? -1 : 1); return true; }
    const n = /^Digit([1-9])$/.exec(code);
    if (n) { const t = f.tractors[Number(n[1]) - 1]; if (t) { if (!shift && this.picked.length === 1 && this.picked[0] === t) this.stage.watch(t, 34); this.pick([t], shift); } return true; }
    const c = ({ KeyP: "field", KeyU: "unload", KeyR: "fuel", KeyC: "wash", KeyT: "repair", KeyG: "park", KeyX: "stop", KeyH: this.picked[0]?.towing ? "drop" : "hitch" } as Record<string, Command>)[code];
    if (c) { this.run(c, shift); return true; }
    if (code === "Period" || code === "Comma") { const i = SPEEDS.indexOf(this.speed) + (code === "Period" ? 1 : -1); if (SPEEDS[i] !== undefined) this.setSpeed(SPEEDS[i]!); return true; }
    return false;
  }
}

/** To follow on mid-sentence: only the first letter changes, so dates keep their capitals. */
const small = (s: string): string => s[0]!.toLowerCase() + s.slice(1);

/** A length of time in a few characters. */
export function span(seconds: number): string {
  const s = Math.max(0, Math.round(seconds)), m = Math.round(s / 60);
  if (s < 60) return `${s}s`;
  if (s < 600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/** An order in a few words. */
export function describe(f: Farm, o: Order): string {
  if (o.kind === "move") return "Drive to a spot";
  if (isFieldwork(o)) return `${OPS[o.kind].name} the ${f.soil(o.field).field.name.toLowerCase()}`;
  if (o.kind === "haul") return `Haul from the ${f.soil(o.field).field.name.toLowerCase()}`;
  if (o.kind === "sell") return "Haul corn to the elevator";
  if (o.kind === "hitch") { const p = f.tools.find((q) => q.id === o.tool); return `Hitch the ${p ? p.name.toLowerCase() : "tool"}`; }
  if (o.kind === "drop") return "Unhitch";
  if (o.kind === "fix") return o.parts.length === 1 ? PART_INFO[o.parts[0]!].job : `${o.parts.length} repairs`;
  if (o.kind === "paint") return "Repaint";
  const b = f.buildings.find((q) => q.id === o.building), s = b && KINDS[b.kind].service;
  if (o.kind === "park") return o.drop ? "Store it in the shed" : "Park inside";
  return s === "fuel" ? "Refuel" : s === "wash" ? "Wash" : s === "grain" ? (b!.kind === "elevator" ? "Sell the load" : "Unload at the bins") : "Go to the shop";
}
