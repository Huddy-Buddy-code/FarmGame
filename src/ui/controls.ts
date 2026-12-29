/**
 * What the mouse and keyboard mean. Holds what's picked, turns clicks into
 * orders, and runs the placing of buildings.
 */
import { KINDS } from "../game/buildings";
import type { Building, BuildKind } from "../game/buildings";
import { DAY_START_MIN, OPS, PART_IDS, PART_INFO, SPEEDS, TOOLS, toolFor } from "../game/config";
import type { Op, PartId, Pose, ToolKind } from "../game/config";
import type { Farm } from "../game/farm";
import { forecast } from "../game/machines/forecast";
import { CROPS, ROTATION, dateText } from "../game/crops/crop";
import type { Crop } from "../game/crops/crop";
import type { Pt } from "../game/land/land";
import type { SoilGrid } from "../game/land/soil";
import { Tractor, herdText, isFieldwork } from "../game/machines/tractor";
import type { FieldOrder, Order, Tool, Unit } from "../game/machines/tractor";
import type { Count } from "../game/cattle/stock";
import type { Stage, Target } from "../view/stage";

/** What a crop gets for following a different one. */
export const BONUS = `${Math.round((ROTATION - 1) * 100)}% more`;

export type Command = "field" | "unload" | "fuel" | "wash" | "repair" | "home" | "stop" | "drive" | "hitch" | "stow" | "find" | "rescue";
/** A building looking for a site, or a machine for a home. `face` is which way it's been turned. */
type Placing = { at: Pose; face: number; why: string | null } & ({ kind: BuildKind; moving: Building | null; who: null } | { kind: null; moving: null; who: Unit });

/** One line of the right-click menu. More than one order means one after the other. */
export interface Choice { label: string; note: string; orders: Order[]; off?: boolean;
  /** One of the field's own jobs, which its list shows already. */
  step?: boolean }

/** One job on a field's list. `no` says why it can't be picked, `after` that the ground has to be worked up first, and `done` is the day it was finished. */
export interface Step { op: Op; crop: Crop; no: string | null; after: boolean; done: number | null }
/** The same job, or one or the other: a field gets plowed or disced, and planted to one crop. */
const same = (a: { op: Op; crop: Crop }, b: { op: Op; crop: Crop }): boolean => a.op === b.op && (a.op !== "plant" || a.crop === b.crop);
const tills = (op: Op): boolean => op === "plow" || op === "disc";
const instead = (a: { op: Op; crop: Crop }, b: { op: Op; crop: Crop }): boolean => !same(a, b) && ((tills(a.op) && tills(b.op)) || (a.op === "plant" && b.op === "plant") || a.op === "harvest" || b.op === "harvest");

/** A field job being set up: what to do, which machine and tool, and the number of whoever should drive, or null for whoever's best. For a harvest, what pulls each wagon too, by number. */
export interface Plan { op: Op; crop: Crop; who: Tractor | null; tool: Tool | null; carts: Map<number, number>; by: number | null;
  /** What the same machine does there afterwards, in order. Its tool is the one that was asked for, or null for the best one free by then. */
  then: { op: Op; crop: Crop; tool: Tool | null }[] }

const TURN = Math.PI / 12;

export class Controls {
  picked: Tractor[];
  building: Building | null = null;
  field: SoilGrid | null = null;
  /** The job being set up on that field. */
  plan: Plan | null = null;
  /** A parked tool. */
  tool: Tool | null = null;
  /** Looking at the cattle. */
  herd = false;
  /** Everyone's playing out their jobs as fast as the computer can go. */
  rushing = false;
  /** Rushing to the next morning, from this day, rather than to the end of the jobs. */
  private from: number | null = null;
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

  show(): void { this.stage.picked = this.picked; this.stage.pickedField = this.field?.field ?? null; this.stage.structures.peek = this.building; }

  pick(t: Tractor[], add = false): void {
    this.picked = add ? (t.length === 1 && this.picked.includes(t[0]!) ? this.picked.filter((p) => p !== t[0]) : [...new Set([...this.picked, ...t])]) : t;
    this.building = this.field = this.tool = this.plan = null; this.herd = false;
    this.show();
  }
  pickTool(t: Tool): void { if (t.by) { this.pick([t.by]); return; } this.pick([]); this.tool = t; }

  /** Machines whose homes are worth showing: what's picked, or all of them while finding a spot for one. */
  get homes(): Unit[] { return this.placing?.who ? this.farm.units : [...this.picked.flatMap((t) => t.towing ? [t, t.towing] : [t]), ...(this.tool ? [this.tool] : [])]; }

  /** Left click. */
  click(target: Target, add: boolean): void {
    if (this.placing) { this.place(add); return; }
    if (this.choosing) {
      this.choosing = false;
      if (target.field) this.workField(this.farm.soil(target.field.id), add, target.ground); else this.say("Click a field to work it.");
      return;
    }
    if (target.tractor) { this.pick([target.tractor], add); return; }
    if (target.tool) { this.pickTool(target.tool); return; }
    this.tool = null;
    this.picked = add ? this.picked : [];
    this.building = target.building ?? null; this.herd = target.herd ?? false;
    const field = target.field ? this.farm.soils.find((s) => s.field === target.field) ?? null : null;
    if (field !== this.field) this.plan = null;
    this.field = field;
    this.show();
  }
  /** Look at a field, ready to set up a job on it. */
  open(s: SoilGrid, op: Op, crop?: Crop): void { this.pick([]); this.field = s; this.show(); this.setUp(op, crop); }

  // ---- Setting up a field job -------------------------------------------------

  /** Tools a tractor could do a job with, the one to use first: what's on its back, then the biggest nobody has. */
  toolsFor(t: Tractor, kind: ToolKind): Tool[] {
    const rank = (p: Tool): number => p.by === t ? 0 : p.by ? 2 : 1;
    return this.farm.tools.filter((p) => p.kind === kind && t.pulls(p) && !(kind === "wagon" && p.rig.truck)).sort((a, b) => rank(a) - rank(b) || b.bottoms - a.bottoms || (b.room - a.room));
  }
  /** Begin setting up a job on the field that's open, with the best machines for it picked out. The same one again puts it away. */
  setUp(op: Op, crop: Crop = this.farm.cropFor(this.field!)): void {
    const s = this.field!, job = { op, crop };
    if (this.plan) {
      if (same(this.plan, job) || this.plan.then.some((q) => same(q, job))) { this.unplan(job); return; }
      if (instead(this.plan, job)) { const rest = op === "harvest" || this.plan.op === "harvest" ? [] : this.plan.then; this.plan = null; this.begin(op, crop); for (const q of rest) this.addOn(q); return; }
    }
    // Planting needs the ground worked up, so that goes on the list ahead of it.
    if (op === "plant" && this.unworked(s) && ![this.plan, ...(this.plan?.then ?? [])].some((q) => q && tills(q.op))) { const add = this.plan ? this.addOn({ op: "plow", crop }) : (this.begin("plow", crop), true); if (!add) return; }
    if (this.plan) this.addOn(job); else this.begin(op, crop);
  }
  /** Bare ground that nobody has been told to work up yet. */
  unworked(s: SoilGrid): boolean { return this.raw(s) && !this.farm.tractors.some((t) => t.has((o) => isFieldwork(o) && tills(o.kind) && o.field === s.field.id)); }
  private raw(s: SoilGrid): boolean { return s.next === "plow" && s.share(2) === 0; }
  /** Another job for whoever has the first one, or for someone who can do both. False if nobody can. */
  private addOn(job: { op: Op; crop: Crop; tool?: Tool | null }): boolean {
    const p = this.plan!, s = this.field!, all = [p, ...p.then.filter((q) => !instead(q, job)), job], able = (t: Tractor): boolean => t.works && all.every((q) => this.toolsFor(t, toolFor(q.op, q.crop)).length > 0);
    if (!p.who || !able(p.who)) {
      const who = this.whoFor(able, { kind: job.op, field: s.field.id, crop: job.crop });
      if (!who) { this.say("No one tractor can do all of that. Give this one to another tractor.", "warn"); return false; }
      this.assign(who);
    }
    p.then = [...p.then.filter((q) => !instead(q, job)), { ...job, tool: job.tool ?? null }];
    return true;
  }
  /** Take a job back out of the plan, and any planting that needed it. */
  private unplan(job: { op: Op; crop: Crop }): void {
    const p = this.plan!, left = [{ op: p.op, crop: p.crop, tool: p.tool }, ...p.then].filter((q) => !same(q, job) && !(tills(job.op) && q.op === "plant" && this.unworked(this.field!))), [first, ...rest] = left;
    if (!first) { this.plan = null; return; }
    if (!same(first, p)) { p.op = first.op; p.crop = first.crop; p.tool = first.tool ?? (p.who ? this.toolsFor(p.who, toolFor(first.op, first.crop))[0] ?? null : null); }
    p.then = rest;
  }
  /** Fertilize for this crop. */
  feedFor(crop: Crop): void { const p = this.plan; if (!p) return; if (p.op === "feed") p.crop = crop; for (const q of p.then) if (q.op === "feed") q.crop = crop; }
  /** Do one of the planned jobs with this tool. */
  planTool(op: Op, tool: Tool): void { const p = this.plan; if (!p) return; if (p.op === op) p.tool = tool; else { const q = p.then.find((o) => o.op === op); if (q) q.tool = tool; } }

  /** Everything a field could use now, in the order it's best done, with what's been done already this season. */
  steps(s: SoilGrid): Step[] {
    const f = this.farm, crop = f.cropFor(s), up = s.share(2) > 0, raw = this.raw(s), out: Step[] = [];
    const add = (op: Op, c = crop, after = false): void => { out.push({ op, crop: c, after, done: null, no: this.blocked(op, s, c) }); }, done = (op: Op): void => { if (s.when[op] !== undefined) out.push({ op, crop, after: false, done: s.when[op]!, no: null }); };
    if (s.share(0) > 0 && !up) { add("plow"); if (f.tools.some((p) => p.kind === "disc")) add("disc"); } else for (const op of ["plow", "disc"] as const) done(op);
    if (s.unfed(crop) > 0.015 && !s.isRipe(f.day) && !(up && f.day > f.sprayDays(s).to)) add("feed"); else done("feed");
    if (raw || s.next === "plant") { for (const c of ["corn", "wheat"] as const) if ((!up || c === s.crop) && (!raw || f.day <= CROPS[c].plantTo)) add("plant", c, raw); } else done("plant");
    if (s.next === "harvest") { if (s.done("spray")) done("spray"); else if (f.day <= f.sprayDays(s).to) add("spray"); add("harvest"); }
    return out;
  }
  /** Why a job can't go on anyone's list, or null. Ground that still has to be worked up is no reason: that goes on the list first. */
  blocked(op: Op, s: SoilGrid, crop: Crop): string | null { return op === "plant" && this.raw(s) ? this.farm.whyNot("plow", s) ?? this.farm.outOfSeason(op, crop) : this.farm.whyNot(op, s, crop); }

  // ---- The same jobs, straight onto the picked machines' lists ----------------------

  /** Who of those picked a job would go to. */
  private takers(op: Op, crop: Crop): Tractor[] { return this.picked.filter((t) => op === "harvest" ? t.combine : t.works && this.toolsFor(t, toolFor(op, crop)).length > 0); }
  /** Why the picked machines can't take a job, or null. */
  whyNotPicked(step: Step): string | null {
    const { op, crop } = step, kind = toolFor(op, crop);
    if (step.no) return step.no;
    if (this.takers(op, crop).length) return null;
    if (op === "harvest") return "Takes a combine";
    if (!this.picked.some((t) => t.works)) return "Takes a tractor";
    return `${this.picked.length > 1 ? "None of them can" : `${this.picked[0]!.name} can't`} pull a ${TOOLS[kind].name}`;
  }
  /** A job on a machine's list, and its place there: 0 is what it's doing now, and -1 is not there. */
  placeOf(t: Tractor, s: SoilGrid, step: { op: Op; crop: Crop }): number {
    const is = (o: Order | null): boolean => isFieldwork(o) && o.field === s.field.id && same({ op: o.kind, crop: o.crop ?? s.crop }, step);
    return is(t.order) ? 0 : t.queue.findIndex(is) + 1 || -1;
  }
  /** Click a job for the picked machines: start on it, or with `later` line it up. One that's lined up already comes off again. */
  press(s: SoilGrid, step: Step, later: boolean): void {
    const { op, crop } = step, lead = this.picked[0], place = lead ? this.placeOf(lead, s, step) : -1, id = s.field.id;
    if (!lead || place === 0) return;
    if (place > 0) {
      const off = (t: Tractor, q: { op: Op; crop: Crop }): void => { const n = this.placeOf(t, s, q); if (n > 0) t.forget(n - 1); };
      for (const t of this.picked) { off(t, step); if (tills(op) && this.unworked(s)) for (const c of ["corn", "wheat"] as const) off(t, { op: "plant", crop: c }); }
      return;
    }
    const no = this.whyNotPicked(step);
    if (no) { this.say(`${s.field.name}: ${small(no)}.`, "warn"); return; }
    const first = op === "plant" && this.unworked(s) ? this.takers("plow", crop) : [];
    if (op === "plant" && this.unworked(s) && !first.length) { this.say("It needs plowing first.", "warn"); return; }
    for (const t of this.takers(op, crop)) {
      // One crop or the other, and plowed or disced, not both.
      for (let i = t.queue.length - 1; i >= 0; i--) { const o = t.queue[i]!; if (isFieldwork(o) && o.field === id && instead({ op: o.kind, crop: o.crop ?? s.crop }, step)) t.forget(i); }
      if (first.includes(t)) t.give({ kind: "plow", field: id }, later);
      t.give({ kind: op, field: id, ...(op === "plant" || op === "feed" ? { crop } : {}) }, later || first.includes(t));
    }
    this.wake();
  }
  /** Have a machine use another tool for a job on its list. Once it has started on the field, it keeps the one it has. */
  retool(t: Tractor, s: SoilGrid, step: { op: Op; crop: Crop }, tool: Tool): void {
    const n = this.placeOf(t, s, step);
    if (n < 0 || !t.pulls(tool) || (n === 0 && t.field === s)) return;
    if (n > 0) { (t.queue[n - 1] as FieldOrder).tool = tool.id; t.version++; return; }
    const o = { ...(t.order as FieldOrder), tool: tool.id }, rest = [...t.queue];
    t.give(o);
    for (const q of rest) t.give(q, true);
  }

  private begin(op: Op, crop: Crop): void {
    const s = this.field!, crew = this.crewFor(s, crop, op), who = crew.find((t) => op !== "harvest" || t.combine) ?? null, carts = new Map<number, number>();
    if (op === "harvest") for (const t of crew) if (!t.combine) { const p = this.toolsFor(t, "wagon").find((q) => !carts.has(q.id)); if (p) carts.set(p.id, t.id); }
    this.plan = { op, crop, who, tool: who && op !== "harvest" ? this.toolsFor(who, toolFor(op, crop))[0] ?? null : null, carts, by: null, then: [] };
  }
  /** Give the job to a different tractor, keeping the tool if it can pull it. */
  assign(t: Tractor): void { const p = this.plan!; p.who = t; if (p.op !== "harvest" && !(p.tool && t.pulls(p.tool))) p.tool = this.toolsFor(t, toolFor(p.op, p.crop))[0] ?? null; for (const q of p.then) if (q.tool && !t.pulls(q.tool)) q.tool = null; }
  /** Have someone pull a wagon, or nobody. Each tractor can only pull one. */
  cart(wagon: number, t: number | null): void { const { carts } = this.plan!; for (const [w, by] of carts) if (w === wagon || by === t) carts.delete(w); if (t !== null) carts.set(wagon, t); }
  /** The orders a plan comes to, by who gets them. */
  get orders(): { t: Tractor; o: Order }[] {
    const f = this.farm, p = this.plan, s = this.field;
    if (!p?.who || !s) return [];
    const by = p.by === null ? {} : { by: p.by };
    if (p.op === "harvest") return [{ t: p.who, o: { kind: "harvest", field: s.field.id, ...by } }, ...[...p.carts].flatMap(([tool, by]) => { const t = f.tractors.find((q) => q.id === by); return t ? [{ t, o: { kind: "haul", field: s.field.id, to: f.store(t, s.crop).id, tool } as Order }] : []; })];
    const job = (q: { op: Op; crop: Crop; tool: Tool | null }): { t: Tractor; o: Order } => ({ t: p.who!, o: { kind: q.op, field: s.field.id, ...(q.tool ? { tool: q.tool.id } : {}), ...by, ...(q.op === "plant" || q.op === "feed" ? { crop: q.crop } : {}) } });
    return p.tool ? [job(p), ...p.then.map(job)] : [];
  }
  /** Send them. Anyone busy does it after the rest of their list. */
  go(): void {
    const all = this.orders, p = this.plan, s = this.field;
    if (!all.length || !p || !s) return;
    const no = this.blocked(p.op, s, p.crop);
    if (no) { this.say(`${s.field.name}: ${small(no)}.`, "warn"); return; }
    const busy = all[0]!.t.busy;
    for (const { t, o } of all) if (!t.has((q) => q.kind === o.kind && "field" in q && q.field === s.field.id)) t.give(o, true);
    // Say so if it will only stand there.
    const crew = [...new Set(all.map(({ t }) => t))], short = crew.filter((t) => t.unmanned).map((t) => t.name);
    if (short.length) this.say(`${short.join(" and ")} ${short.length > 1 ? "need drivers" : "needs a driver"}. Everyone's busy.`, "warn");
    else this.say(busy ? `Added to ${all[0]!.t.name}'s list.` : `${crew.map((t) => t.name).join(" and ")} ${crew.length > 1 ? "are" : "is"} on the way.`, "good");
    this.plan = null;
    this.wake();
  }

  /** Double click: go and look. */
  visit(target: Target): void {
    if (target.tractor) this.stage.watch(target.tractor, 30);
    else if (target.ground && !this.placing) this.stage.goTo(target.ground.x, target.ground.z, Math.min(this.stage.zoom, 60));
  }

  // ---- Orders ---------------------------------------------------------------

  /** Send whoever can do it soonest to buy or sell cattle. */
  trade(sell: boolean, want: Count): void {
    const o: Order = { kind: "cattle", sell, want: { ...want } };
    // There's one trailer, so whoever has it does it all.
    const has = this.farm.tractors.find((q) => q.has((p) => p.kind === "cattle")) ?? this.farm.tractors.find((q) => q.tool?.kind === "stock"), t = has ?? this.whoFor((q) => q.can(o), o);
    if (!t) return;
    this.pick([t]);
    if (t.busy) this.say(`Added to ${t.name}'s list.`);
    t.give(o, true);
    this.wake();
  }

  /** What a right click here would tell the picked tractors to do. */
  meaning(t: Target): { order: Order; text: string } | null {
    const truck = this.picked.find((q) => q.truck && q !== t.tractor);
    if (t.tractor && truck) return { order: { kind: "refill", who: t.tractor.id }, text: `take ${t.tractor.name} fuel with ${truck.name}` };
    if (!this.picked.length || t.tractor) return null;
    const who = this.picked.length > 1 ? `all ${this.picked.length}` : this.picked[0]!.name;
    if (t.tool) { const q = this.picked.find((p) => p.pulls(t.tool!)) ?? this.picked.find((p) => !p.combine); return q ? { order: { kind: "hitch", tool: t.tool.id }, text: `hitch it to ${q.name}` } : null; }
    if (t.herd || t.building?.kind === "salebarn") {
      const full = this.picked.find((q) => q.tool?.stock.length), sell = !t.herd;
      return full ? { order: { kind: "cattle", sell, want: { cow: 0, yearling: 0, calf: 0 } }, text: `${sell ? "sell" : "let out"} the cattle ${full.name} is hauling` } : null;
    }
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
    if (!soil || !t.ground || !all.length || (t.tractor && all.some((q) => q.truck)) || f.driver || this.placing || this.choosing) return [];
    const here: Order = { kind: "move", ...t.ground }, id = soil.field.id, out: Choice[] = [], name = soil.field.name.toLowerCase(), pullers = all.filter((q) => q.works), cutters = all.filter((q) => q.combine);
    const takes = (orders: Order[], who = all): string => `about ${span(Math.max(...who.map((q) => forecast(q, orders.filter((o) => q.can(o)), who.length).seconds)))}`;
    // The little tractors can't use the big tools.
    const spare = (kind: ToolKind): boolean => { const fits = f.tools.filter((p) => p.kind === kind && !p.rig.truck), small = pullers.filter((q) => !q.large); return fits.length >= pullers.length && fits.filter((p) => !p.big).length >= small.length; };
    const add = (label: string, no: string | null, orders: Order[], note = "", step = true): void => { out.push(no ? { label, note: small(no), orders: [], off: true, step } : { label, note, orders, step }); };
    out.push({ label: "Move here", note: takes([here]), orders: [here] });
    const crop = soil.crop, plow: Order = { kind: "plow", field: id }, disc: Order = { kind: "disc", field: id }, feed: Order = { kind: "feed", field: id, crop: f.cropFor(soil) }, spray: Order = { kind: "spray", field: id }, harvest: Order = { kind: "harvest", field: id };
    if (soil.stand(f.day) && f.jobFor(soil) === "harvest") {
      const no = f.whyNot("harvest", soil), reaping = f.combineOn(id, true) !== null;
      if (cutters.length) {
        add(`Harvest the ${name}`, no, [harvest], no ? "" : takes([harvest], cutters));
        if (pullers.length) add("Harvest it, tractors hauling", no ?? (spare("wagon") ? null : "Not enough wagons"), [harvest, { kind: "haul", field: id, to: f.store(pullers[0]!, crop).id }], "", false);
      } else for (const b of f.buildings) if (KINDS[b.kind].service === "grain") add(`Haul the ${crop} to the ${KINDS[b.kind].name.toLowerCase()}`, no ?? (reaping ? f.roomIn(b, crop) < 1 ? f.roomIn(b) < 1 ? "Full" : `Has ${b.crop ?? "corn"} in it` : spare("wagon") ? null : "Not enough wagons" : "Send the combine first"), [{ kind: "haul", field: id, to: b.id }], b.grain === undefined ? "sells it" : `room for ${Math.floor(f.roomIn(b)).toLocaleString("en-US")}`, false);
    } else if (pullers.length) {
      const started = soil.share(2) > 0, could = (["corn", "wheat"] as const).filter((c) => !started || c === crop), seeds = could.filter((c) => !f.outOfSeason("plant", c)), plant = (c: Crop): Order => ({ kind: "plant", field: id, crop: c }), more = (c: Crop): string => (soil.rotates(c) ? `, yields ${BONUS}` : "");
      if (soil.share(0) > 0) {
        const no = f.whyNot("plow", soil) ?? (spare("plow") ? null : "Not enough plows");
        add(`Plow the ${name}`, no, [plow], no ? "" : takes([plow], pullers));
        if (!no && pullers.length === 1) for (const c of seeds) if (spare(toolFor("plant", c))) add(`Plow it, then plant ${c}`, null, [plow, plant(c)], takes([plow, plant(c)], pullers) + more(c));
        if (!no) add("Plow it, then go home", null, [plow, { kind: "home" }]);
        if (f.tools.some((p) => p.kind === "disc")) { const not = f.whyNot("disc", soil) ?? (spare("disc") ? null : pullers.some((q) => !q.large) ? "Needs a big tractor" : "Not enough discs"); add(`Disc the ${name} instead`, not, [disc], not ? "" : `${takes([disc], pullers)}, more weeds`); }
      } else if (f.jobFor(soil) === "plant") for (const c of seeds.length ? seeds : could) { const no = f.whyNot("plant", soil, c) ?? (spare(toolFor("plant", c)) ? null : `Not enough ${TOOLS[toolFor("plant", c)].name}s`); add(`Plant ${c}${started ? " on the rest" : ""}`, no, [plant(c)], no ? "" : takes([plant(c)], pullers) + more(c)); }
      else { const no = f.whyNot("spray", soil) ?? (spare("sprayer") ? null : "Not enough sprayers"); add(`Spray the ${name}`, no, [spray], no ? "" : takes([spray], pullers)); }
    }
    if (pullers.length && !f.whyNot("feed", soil)) add(`Fertilize the ${name}`, spare("spreader") ? null : "Not enough spreaders", [feed], takes([feed], pullers));
    const tool = pullers.find((q) => q.tool)?.tool;
    if (tool) out.push({ label: `Put the ${TOOLS[tool.kind].name} away`, note: "", orders: [{ kind: "stow" }] }, { label: `Leave the ${TOOLS[tool.kind].name} here`, note: "", orders: [here, { kind: "drop" }] });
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
  workField(s: SoilGrid, later = false, at: Pt | null = null, crop: Crop = this.farm.cropFor(s), op = this.farm.jobFor(s)): void {
    const f = this.farm, no = f.whyNot(op, s, crop), haul = (t: Tractor): Order => ({ kind: "haul", field: s.field.id, to: f.store(t, s.crop).id });
    if (no) { this.say(`${s.field.name}: ${small(no)}.`, "warn"); return; }
    for (const t of [...this.picked].sort((a, b) => Number(b.combine) - Number(a.combine))) {
      const o: Order = op === "harvest" && !t.combine ? haul(t) : { kind: op, field: s.field.id, ...(op === "plant" || op === "feed" ? { crop } : {}) };
      if (!t.can(o)) this.say(`${t.name} ${t.truck ? "can't do field work" : "is only for harvest"}.`, "warn"); else if (o.kind === "haul" && !f.combineOn(s.field.id, true)) this.say("Send the combine first, then haul from it.", "warn"); else t.give(o, later);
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

  /** Tractors worth sending to haul: as many as there are wagons, and people left over to drive them. */
  private get haulers(): number { const f = this.farm; return Math.min(f.crew.free ? Infinity : f.crew.hands.length - 1, f.tools.filter((p) => p.kind === "wagon" && !p.rig.truck).length); }
  /** The machines for a job on a field: whatever it needs next, unless told otherwise. */
  crewFor(s: SoilGrid, crop: Crop = this.farm.cropFor(s), op = this.farm.jobFor(s)): Tractor[] {
    const f = this.farm, kind = toolFor(op, crop), job: FieldOrder = { kind: op, field: s.field.id, crop }, pulls = (t: Tractor): boolean => t.works && (op === "harvest" || f.tools.some((p) => p.kind === kind && t.pulls(p))), mine = this.picked.filter(pulls);
    if (op === "harvest") return [...f.tractors.filter((t) => t === (f.combineOn(s.field.id, true) ?? this.whoFor((q) => q.combine, { kind: op, field: s.field.id }))), ...f.tractors.filter((t) => pulls(t) && !t.driving && !t.stalled && (!t.busy || t.has((o) => o.kind === "haul"))).slice(0, this.haulers)];
    if (op === "plow" && mine.length > 1) return mine;
    // With every planter taken, say, someone who has one does this field next. Any number can plow.
    const using = f.tractors.filter((t) => t.has((o) => isFieldwork(o) && o.kind === op && toolFor(op, o.crop ?? f.soil(o.field).crop) === kind)), taken = op !== "plow" && using.length >= f.tools.filter((p) => p.kind === kind).length ? using[0] : undefined;
    const one = taken ?? this.whoFor((t) => pulls(t) && !t.has((o) => o.kind === op && "field" in o && o.field === s.field.id), job);
    return one ? [one] : [];
  }

  /** Put a field's next job, or this one, on the right machines' lists. */
  start(s: SoilGrid, crop?: Crop, op?: Op): void {
    const crew = this.crewFor(s, crop, op), one = crew[0], busy = one?.busy;
    if (!one) { this.say(`Everyone's already on the ${s.field.name.toLowerCase()}.`); return; }
    this.pick(crew);
    this.workField(s, true, null, crop, op);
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
    if (!who.length) { const p = o.kind === "hitch" ? this.farm.tools.find((q) => q.id === o.tool) : undefined; this.say(p && this.picked.some((t) => !t.combine) ? needs(p) : `${this.picked[0]!.name} can't do that.`, "warn"); return false; }
    if (o.kind === "move") {
      const ok = who.map((t, i) => this.farm.openSpot(t, ...this.spread(o, i, who.length)));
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
      case "field": if (!all.some((t) => !t.truck)) this.say(`${one.name} can't do field work.`, "warn"); else this.choosing = !this.choosing; return;
      case "unload": if (!all.some((t) => (t.tool?.grain ?? 0) > 0.5)) this.say(`${one.name} has nothing aboard.`); for (const t of all) if ((t.tool?.grain ?? 0) > 0.5) t.give({ kind: "use", building: f.store(t).id }, later); break;
      case "fuel": case "wash": for (const t of all) { const b = f.nearest(t, c); if (b) this.errand(t, { kind: "use", building: b.id }, later); else this.say(`You don't have a ${c === "fuel" ? "fuel tank" : "wash pad"}. Build one.`, "warn"); } break;
      case "repair": for (const t of all) { const parts = this.worn(t); if (parts.length) this.errand(t, { kind: "fix", parts }, later); else this.say(`${t.name} doesn't need anything yet.`); } break;
      case "home": for (const t of all) if (!later && !t.busy && !t.towing && f.atHome(t)) this.say(`${t.name} is home already.`); else t.give({ kind: "home" }, later); break;
      case "stop": for (const t of all) t.stop(); break;
      case "hitch": { const p = f.tools.filter((q) => !q.by && one.pulls(q)).sort((a, b) => Math.hypot(a.pose.x - one.pose.x, a.pose.z - one.pose.z) - Math.hypot(b.pose.x - one.pose.x, b.pose.z - one.pose.z))[0]; if (p) one.give({ kind: "hitch", tool: p.id }, later); else this.say("There's nothing free to hitch.", "warn"); break; }
      case "stow": for (const t of all) if (t.towing) t.give({ kind: "stow" }, later); break;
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
    const at = moving ? { x: moving.x, z: moving.z, h: moving.h } : { x: 0, z: 0, h: this.facing };
    this.placing = { kind, at, face: at.h, moving, who: null, why: null };
    this.aim(this.pointer.x, this.pointer.y);
  }

  /** Find a machine a new home. It snaps into any shed or barn bay under the pointer. */
  startHoming(who: Unit): void {
    this.choosing = false;
    this.placing = { kind: null, at: { ...who.home }, face: who.home.h, moving: null, who, why: null };
    this.aim(this.pointer.x, this.pointer.y);
  }
  /** Bring a parked tool home, with whoever could do it first. */
  fetchHome(tool: Tool): void {
    const t = this.whoFor((q) => q.pulls(tool), { kind: "hitch", tool: tool.id });
    if (!t) { this.say(needs(tool), "warn"); return; }
    if (t.busy) this.say(`Added to ${t.name}'s list.`);
    t.give({ kind: "hitch", tool: tool.id }, true); t.give({ kind: "stow" }, true);
    this.wake();
  }

  /** Follow the pointer with whatever's being placed. */
  aim(px: number, py: number): void {
    this.pointer = { x: px, y: py };
    const p = this.placing;
    if (!p) return;
    const g = this.stage.groundAt(px, py);
    if (p.who) { if (g) p.at = this.farm.bayFor(p.who, g) ?? { x: Math.round(g.x * 2) / 2, z: Math.round(g.z * 2) / 2, h: p.face }; this.check(); return; }
    const k = KINDS[p.kind], mid = (k.area[0] + k.area[2]) / 2;
    // Hold it by the middle of its ground, in half-meter steps.
    if (g) { p.at.x = Math.round((g.x - Math.cos(p.at.h) * mid) * 2) / 2; p.at.z = Math.round((g.z - Math.sin(p.at.h) * mid) * 2) / 2; }
    this.check();
  }

  private check(): void {
    const p = this.placing!;
    if (p.who) { p.why = this.farm.whyNotHome(p.who, p.at); this.stage.ghostUnit(p.who, p.at, p.why === null); return; }
    p.why = !p.moving && this.farm.money < KINDS[p.kind].price ? "Not enough money" : this.farm.whyNotBuild({ kind: p.kind, ...p.at }, p.moving ?? undefined);
    this.stage.ghost.show({ kind: p.kind, ...p.at }, p.why === null);
  }

  turn(way: 1 | -1): void {
    if (!this.placing) return;
    this.placing.at.h = this.placing.face += TURN * way;
    this.aim(this.pointer.x, this.pointer.y);
  }

  private place(again: boolean): void {
    const p = this.placing!, f = this.farm;
    this.check();
    if (p.why) { this.say(`${p.why}.`, "warn"); return; }
    if (p.who) {
      if (!f.setHome(p.who, p.at)) return;
      this.say(`${p.who instanceof Tractor ? p.who.name : `The ${p.who.name.toLowerCase()}`} has a new home: ${small(f.homeName(p.who))}.`, "good");
      this.cancel();
      return;
    }
    this.facing = p.at.h;
    const b = p.moving ? (f.move(p.moving, p.at) ? p.moving : null) : f.build(p.kind, p.at);
    if (!b) return;
    if (again && !p.moving) { this.check(); return; }
    this.cancel();
    this.picked = []; this.field = this.tool = this.plan = null; this.building = b;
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
  tidy(): void {
    if (this.building && !this.farm.buildings.includes(this.building)) { this.building = null; this.show(); }
    if (this.tool?.by) this.tool = null;
    if (this.plan && this.field && this.blocked(this.plan.op, this.field, this.plan.crop)) this.plan = null;
  }

  /** Rushing through a day, rather than through every job. */
  get toMorning(): boolean { return this.rushing && this.from !== null; }
  finishAll(): void { this.from = null; this.rushing = !this.rushing; }
  /** On to tomorrow morning. Anyone with a job works until dark, and starts again at first light. Again to stop. */
  nextDay(): void {
    const f = this.farm;
    if (this.rushing) { this.rushing = false; return; }
    if (f.passing) return;
    if (f.driver) { this.say("Hand the wheel back first (F)."); return; }
    this.cancel();
    if (!f.tractors.some((t) => t.busy && !t.stalled)) { f.skip(1); return; }
    this.from = f.day; this.rushing = true;
  }

  /** Play time out, as much of it as fits in a frame. Stops when everyone's done or stuck, or in the morning. */
  rush(): void {
    const f = this.farm, until = performance.now() + 26, going = (): boolean => f.tractors.some((t) => t.busy && !t.stalled && !t.unmanned);
    if (f.driver || f.passing) this.rushing = false;
    while (this.rushing && performance.now() < until) {
      f.update(f.tractors.some((t) => t.busy && !t.stalled && !t.rainedOff) ? 0.5 : 60);
      if (this.from === null ? going() : f.day === this.from || f.minutes < DAY_START_MIN) continue;
      this.rushing = false;
      if (this.from === null) this.say("All done.", "good");
      else { const n = f.tractors.filter((t) => t.busy && !t.stalled).length; this.say(`${dateText(f.day)}. ${n ? `${n} still ${n > 1 ? "have" : "has"} work to do.` : "Nobody has a job left."}`, "good"); }
    }
  }

  key(code: string, shift: boolean): boolean {
    const f = this.farm, d = f.driver;
    if (code === "Escape") { if (this.rushing) this.rushing = false; else if (!this.cancel()) this.pick([]); return true; }
    if (code === "Space") { if (d) d.toggleTool(); else this.pause(); return true; }
    if (code === "KeyF") { this.wheel(); return true; }
    if (code === "KeyN") { this.nextDay(); return true; }
    if (d) {
      if (code === "KeyH" && d.toolHere) d.attach(d.toolHere);
      const b = d.beside;
      if (code === "KeyE" && b) { this.pick([d]); this.order({ kind: "use", building: b.id }); }
      return true;
    }
    if (code === "KeyR" && this.placing) { this.turn(shift ? -1 : 1); return true; }
    const n = /^Digit([1-9])$/.exec(code);
    if (n) { const t = f.tractors[Number(n[1]) - 1]; if (t) { if (!shift && this.picked.length === 1 && this.picked[0] === t) this.stage.watch(t, 34); this.pick([t], shift); } return true; }
    const c = ({ KeyP: "field", KeyU: "unload", KeyR: "fuel", KeyC: "wash", KeyT: "repair", KeyG: "home", KeyX: "stop", KeyH: this.picked[0]?.towing ? "stow" : "hitch" } as Record<string, Command>)[code];
    if (c) { this.run(c, shift); return true; }
    if (code === "Period" || code === "Comma") { const i = SPEEDS.indexOf(this.speed) + (code === "Period" ? 1 : -1); if (SPEEDS[i] !== undefined) this.setSpeed(SPEEDS[i]!); return true; }
    return false;
  }
}

/** Why nothing here can pull a tool. */
const needs = (p: Tool): string => p.rig.truck ? "Only a pickup can pull that. Buy one from the Buy menu." : p.big ? "Only a big tractor can pull that. Buy one from the Buy menu." : "Only a tractor can pull that.";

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
  if (isFieldwork(o)) { const s = f.soil(o.field), name = s.field.name.toLowerCase(); return o.kind === "plant" ? `Plant ${s.share(2) > 0 ? s.crop : o.crop ?? "corn"}, ${name}` : `${OPS[o.kind].name} the ${name}`; }
  if (o.kind === "swap") return `Put on the ${CROPS[o.head].head}`;
  if (o.kind === "haul") return `Haul from the ${f.soil(o.field).field.name.toLowerCase()}`;
  if (o.kind === "sell") return `Haul ${f.buildings.find((q) => q.id === o.from)?.crop ?? "corn"} to the elevator`;
  if (o.kind === "hitch") { const p = f.tools.find((q) => q.id === o.tool); return `Hitch the ${p ? p.name.toLowerCase() : "tool"}`; }
  if (o.kind === "refill") return `Take ${f.tractors.find((q) => q.id === o.who)?.name ?? "someone"} fuel`;
  if (o.kind === "drop") return "Unhitch";
  if (o.kind === "stow") return "Put the tool away";
  if (o.kind === "home") return "Go home";
  if (o.kind === "fix") return o.parts.length === 1 ? PART_INFO[o.parts[0]!].job : `${o.parts.length} repairs`;
  if (o.kind === "paint") return "Repaint";
  if (o.kind === "cattle") { const { cow, yearling, calf } = o.want; return cow + yearling + calf ? `${o.sell ? "Sell" : "Buy"} ${herdText(o.want)}` : o.sell ? "Sell the cattle aboard" : "Bring the cattle home"; }
  const b = f.buildings.find((q) => q.id === o.building), s = b && KINDS[b.kind].service;
  if (o.kind === "park") return "Park inside";
  return s === "fuel" ? "Refuel" : s === "wash" ? "Wash" : s === "grain" ? (b!.kind === "elevator" ? "Sell the load" : "Unload at the bins") : "Go to the shop";
}
