/**
 * How long a machine's list of jobs will take, and what it will use. Worked
 * out from distances, rows and wear rather than played ahead, so it's quick
 * enough to keep on screen. The tests hold it to what really happens.
 */
import { BAY_EXIT, KINDS, spotOf } from "../buildings";
import type { Building } from "../buildings";
import { BOTTOMS, JOBS, PART_IDS, PART_INFO, PRICES, RIGS, SERVICE, TRACTOR, WEAR_PER_HOUR, toolFor, workOf } from "../config";
import type { Op, PartId, Rig, ToolKind } from "../config";
import type { Crop } from "../crops/crop";
import type { Pt } from "../land/land";
import { CATTLE, buys } from "../cattle/stock";
import { byDay, offFor } from "../crew";
import type { Hand } from "../crew";
import { AFTER, BEFORE } from "../land/soil";
import type { SoilGrid } from "../land/soil";
import { LOW, isFieldwork, passExtra } from "./tractor";
import type { Order, Parts, Tool, Tractor } from "./tractor";

export interface Leg {
  order: Order;
  /** Seconds of farm time left on it. */
  seconds: number;
  /** Ground it will cover, grain it will move, and trips to the tank along the way. */
  acres: number; bushels: number; stops: number;
  /** Seconds of it spent waiting for the ground to dry. */
  wet: number;
  /** And waiting for morning, or for lunch to be over. */
  dark: number;
}
interface Forecast {
  legs: Leg[]; seconds: number;
  /** Fuel burned, and what it'll cost to buy along the way. */
  gallons: number; cost: number;
  /** What the driver's time comes to. It's in the cost, too. */
  wages: number;
  /** The first part that will be worn out before it's all done. */
  wearsOut: PartId | null;
}

/** Turning round between rows, and getting going or stopping on a drive. */
const TURN: Record<Op, number> = { plow: 9.5, disc: 9.5, plant: 9.5, feed: 9.5, spray: 9.5, harvest: 13 }, START_STOP = 6;
/** Each time the combine stops for a wagon: backing up, the wagon pulling in, and getting clear again. */
const MEET = 60;
/** With wagons on hand it stops for the edges and the last load. The rest comes off while it's moving. */
const standing = (soil: SoilGrid, left: number, aboard: number, per: number, c: Tractor): number => {
  const edge = Math.max(0, left - (1 - soil.edge)) * soil.field.acres * per + aboard, last = left > 0 ? 110 : 0;
  return (edge + last) / c.pours + (Math.round(edge / (c.tool!.room * 0.83)) + 1) * MEET;
};
/** Roads and gates make a drive longer than the crow flies. */
const WINDING = 1.2;
/** Backing up to something, there and lined up. */
const BACK_IN = BAY_EXIT / TRACTOR.reverseSpeed + 2;

/** `plan` asks "what if it did this instead?", with `crew` tractors sharing any field work, and so many `carts` hauling. */
export function forecast(t: Tractor, plan?: Order[], crew = 1, carts = 0): Forecast {
  const farm = t.farm, out: Forecast = { legs: [], seconds: 0, gallons: 0, cost: 0, wages: 0, wearsOut: null };
  const live = !plan && t.order !== null, orders = plan ?? [...(t.order ? [t.order] : []), ...t.queue];
  let at: Pt = t.pose, fuel = t.fuel, tool: ToolKind | null = t.towing?.kind ?? null, held: Tool | null = t.towing, washed = false, cuts: Crop | null = t.combine ? t.tool!.cuts : null;
  const tank = t.spec.tankGal, road = t.road;
  /** Who'll be driving, as far as anyone can tell. */
  let by: Hand | null = t.hand;
  /** Share of each field in each state, as the jobs ahead of this one will leave it. */
  const ground = new Map<SoilGrid, number[]>(), shares = (s: SoilGrid): number[] => { let g = ground.get(s); if (!g) ground.set(s, g = [0, 1, 2].map((n) => s.share(n))); return g; };
  /** Fields sprayed by then, and fertilized. */
  const clean = new Set<SoilGrid>(), fed = new Set<SoilGrid>();
  // Parts wear as it goes, which slows it down and burns more fuel.
  const parts: Parts = { ...t.parts, shares: t.plow?.shares ?? 1 }, fixed = new Set<PartId>();
  const wear = (seconds: number, strain: number, plowing = 0): void => {
    for (const id of PART_IDS) {
      const was = parts[id];
      parts[id] = Math.max(0, was - (WEAR_PER_HOUR[id] * (id === "shares" ? plowing : strain) * seconds) / 3600);
      if (was > 0.03 && parts[id] <= 0.03) out.wearsOut ??= id;
    }
  };

  const burn = (gal: number): void => { out.gallons += gal; fuel -= gal; };
  const fill = (): number => { const room = Math.max(0, tank - fuel); fuel += room; out.cost += room * PRICES.fuelPerGal; return room / SERVICE.gallonsPerSecond; };
  const moving = (s: number): number => { wear(s, 0.2); burn((t.burn(t.spec.fuelRoad, parts.oil) * s) / 3600); return s; };
  const drive = (to: Pt): number => { const d = Math.hypot(to.x - at.x, to.z - at.z) * WINDING; at = to; return d < 1 ? 0 : moving(d / (road * t.pull(null, parts)) + START_STOP); };
  /** The rest of the leg it's on right now. */
  const rest = (): number => { const p = t.path; return p ? moving((p[p.length - 1]!.s - t.along) / Math.max(1.5, Math.min(road * t.pull(null), Math.abs(t.speed) + 3))) : t.thinking ? moving((Math.hypot(t.thinking.x - t.pose.x, t.thinking.z - t.pose.z) * WINDING) / (road * t.pull(null, parts)) + START_STOP) : 0; };
  const nearest = (service: "fuel" | "shop"): Building | null => farm.nearest(t, service);
  /** Whoever is at a station now has to finish first. */
  const line = (b: Building): number => t.waiting ? farm.tractors.reduce((s, o) => s + (o !== t && (o.at === b || o.bound === b) ? o.work?.left ?? 20 : 0), 0) : 0;

  /** The one asked for, whoever has it now, or whatever's free. */
  const named = (kind: ToolKind, want?: number): Tool | undefined => want === undefined ? undefined : farm.tools.find((p) => p.id === want && p.kind === kind && t.pulls(p));
  const would = (kind: ToolKind, want?: number): Tool | null => named(kind, want) ?? (t.fetching?.kind === kind ? t.fetching : farm.freeTool(t, kind));
  /** What it carts grain in, or would. */
  const cart = (m: Tractor, want?: number): Rig => (named("wagon", want) ?? ((m === t ? held : m.tool)?.kind === "wagon" ? (m === t ? held : m.tool)! : farm.freeTool(m, "wagon")))?.rig ?? RIGS.wagon;
  /** Pick up a tool, putting away whatever's on. */
  const fetch = (kind: ToolKind, want?: number): number => {
    if (tool === kind && (!named(kind, want) || held?.id === want)) return 0;
    const p = would(kind, want);
    if (!p) return 0;
    const away = held ? drive(held.home) + 12 : 0;
    tool = kind; held = p;
    if (kind === "plow") parts.shares = p.shares;
    return away + drive(p.hitch) + 10;
  };
  /** Seconds longer a harvest takes with too few wagons to keep up: `busy` seconds of picking, `bushels` to cart. */
  const behind = (soil: SoilGrid, bushels: number, busy: number, wagons: number, c: Tractor): number => {
    const m = farm.haulers(soil.field.id)[0] ?? farm.tractors.find((q) => !q.combine)!, to = spotOf(farm.store(m, soil.crop)), { center } = soil.field, { room = 1, dump = 1 } = cart(m), loads = bushels / room;
    const round = (2 * WINDING * Math.hypot(to.x - center.x, to.z - center.z)) / (m.spec.roadSpeed * 0.8) + room * (1 / dump + 1 / c.pours) + 2.5 * MEET;
    // One wagon on its own is often away when the tank fills.
    return Math.max(0, (loads * round) / wagons - busy, wagons > 1 ? 0 : loads * round * 0.3);
  };
  const elevator = farm.buildings.find((q) => q.kind === "elevator")!;
  /** Trips to a bin and back to `home`, for so many bushels in loads of `size`. */
  const trips = (bushels: number, size: number, to: Building, home: Pt, rate: number): number => {
    const n = Math.ceil(bushels / size - 0.02);
    let s = bushels / rate;
    for (let k = 0; k < n; k++) s += drive(spotOf(to, t.spout)) + drive(home);
    return s;
  };
  /** What a machine would do a job with: the tool it has or would fetch. */
  const gear = (m: Tractor, op: Op): Rig => {
    const has = m.combine || m !== t ? m.tool : held, soil = orders.find((o): o is Extract<Order, { kind: Op }> => o.kind === op), kind = toolFor(op, crops(soil));
    const ask = m === t ? named(kind, soil?.tool) : undefined;
    return (ask ?? (has && JOBS[has.kind] === op && (op !== "plant" || has.kind === kind) ? has : farm.freeTool(m, kind)))?.rig ?? RIGS[kind as "plow"];
  };
  const crops = (o?: { field: string; crop?: Crop }): Crop | undefined => o && (farm.soil(o.field).share(2) > 0 ? farm.soil(o.field).crop : o.crop);
  /** Seconds of field work, by one machine, for a share of a field. */
  const work = (op: Op, soil: SoilGrid, left: number, m: Tractor): [number, number] => {
    const rig = gear(m, op), n = rig.does, passes = (soil.passes * BOTTOMS) / n;
    return [left * ((soil.length * BOTTOMS) / n + passes * passExtra(op, rig)) / (m.pace(op, rig, m === t ? by : m.hand) * m.pull(op, m === t ? parts : undefined)), left * passes * TURN[op] * (n > BOTTOMS ? 1.6 : 1) / m.pull(null, m === t ? parts : undefined)];
  };

  orders.forEach((o, i) => {
    const now = live && i === 0, leg: Leg = { order: o, seconds: 0, acres: 0, bushels: 0, stops: 0, wet: 0, dark: 0 }, b = "building" in o ? farm.buildings.find((q) => q.id === o.building) ?? null : null;
    /** Get to a station: carry on if it's already on the way, there, or being served. */
    const reach = (s: Building): number => { const spot = spotOf(s, t.spout); if (now && t.at === s) { at = spot; return 0; } if (now && t.bound === s) { at = spot; return rest(); } return (now ? line(s) : 0) + drive(spot); };
    by = now && t.hand ? t.hand : farm.crew.likely(t, o);
    switch (o.kind) {
      case "move": if (now) { leg.seconds = rest(); at = o; } else leg.seconds = drive(o); break;
      case "use": {
        if (!b) break;
        if (now && !t.work && !t.bound && !t.waiting && t.at !== b) { leg.seconds = rest(); break; } // served, and pulling clear
        leg.seconds = reach(b);
        const s = KINDS[b.kind].service;
        if (s === "fuel") leg.seconds += fill();
        if (s === "grain") leg.seconds += now && t.work ? t.work.left : (t.tool?.grain ?? 0) / (t.combine ? t.pours : t.tool?.rig.dump ?? SERVICE.dump);
        if (s === "wash") { leg.seconds += now && t.work ? t.work.left : washed ? 0 : SERVICE.washBase + SERVICE.washPerDirt * Math.max(t.dirt.level, tool ? t.towing?.dirt.level ?? 0 : 0); washed = true; }
        break;
      }
      case "fix": case "paint": {
        const shop = t.at?.kind === "shop" ? t.at : nearest("shop");
        if (!shop) break;
        leg.seconds = reach(shop);
        if (o.kind === "paint") { leg.seconds += now && t.work ? t.work.left : SERVICE.paint; out.cost += now && t.work ? 0 : PRICES.paint; break; }
        for (const p of o.parts) if (!fixed.has(p) && t.whyNotFix(p) === null) { leg.seconds += PART_INFO[p].seconds; out.cost += PART_INFO[p].price; fixed.add(p); parts[p] = 1; }
        // Some of the part on the bench is already done, and paid for.
        if (now && t.work && t.work.done < 1) leg.seconds = Math.max(t.work.left, leg.seconds - (t.work.left * t.work.done) / (1 - t.work.done));
        break;
      }
      case "swap": { const shop = t.at?.kind === "shop" ? t.at : nearest("shop"); if (shop && cuts !== o.head) leg.seconds = reach(shop) + (now && t.work ? t.work.left : SERVICE.swap); cuts = o.head; break; }
      case "park": if (b) { leg.seconds = now && t.speed < -0.1 ? rest() : drive(spotFor(b)) + BACK_IN; } break;
      case "hitch": { const p = farm.tools.find((q) => q.id === o.tool); if (p) { leg.seconds = p.by === t ? 0 : drive(p.hitch) + BACK_IN; tool = p.kind; held = p; if (p.kind === "plow") parts.shares = p.shares; } break; }
      case "refill": {
        const to = farm.tractors.find((q) => q.id === o.who);
        if (to) leg.seconds = (now && t.work ? t.work.left : drive(to.pose) + (to.spec.tankGal - to.fuel) / SERVICE.gallonsPerSecond) + (i === orders.length - 1 ? drive(t.home) : 0);
        break;
      }
      case "drop": tool = held = null; break;
      case "stow": case "home": {
        // Any corn aboard goes in first, then the tool goes to its place, then the tractor to its own.
        const load = t.tool?.grain ?? 0, last = o.kind === "home" && !tool;
        if (load > 0.5) leg.seconds += trips(load, load, farm.store(t), spotOf(farm.store(t), t.spout), t.combine ? t.pours : t.tool?.rig.dump ?? SERVICE.dump);
        if (now && last) { leg.seconds += rest(); break; }
        if (held) { leg.seconds += (now && t.path && load < 0.5 ? rest() : drive(held.home) + BACK_IN + 8) + 1; at = held.home; }
        tool = held = null;
        if (o.kind === "home") leg.seconds += drive(t.home) + (farm.shedAt(t.home) ? BACK_IN : 0);
        break;
      }
      case "sell": {
        const from = farm.buildings.find((q) => q.id === o.from), aboard = t.tool?.kind === "wagon" ? t.tool.grain : 0;
        if (!from) break;
        leg.bushels = (from.grain ?? 0) + (now ? aboard : 0);
        leg.seconds = fetch("wagon") + (from.grain ?? 0) / SERVICE.dump + drive(spotOf(from));
        leg.seconds += trips(leg.bushels, cart(t).room!, elevator, spotOf(from), cart(t).dump!);
        break;
      }
      case "cattle": {
        const home = farm.gateFor(false), sale = farm.gateFor(true), n = o.want.cow + o.want.yearling + o.want.calf, aboard = t.tool?.stock.length ?? 0, loads = Math.ceil(n / CATTLE.aboard);
        if (!home || !sale) break;
        if (!o.sell) out.cost += o.want.cow * buys("cow", farm.year, farm.day) + o.want.calf * buys("calf", farm.year, farm.day);
        // Lining up at a gate takes a while, and then they have to be walked on or off.
        const gates = loads * 2 + (aboard ? 1 : 0);
        leg.seconds = fetch("stock") + gates * (28 + 7.5) + (n * 2 + aboard) * 3 + 10;
        const [there, back] = o.sell ? [home, sale] : [sale, home];
        if (aboard) leg.seconds += now && t.path ? rest() : drive(back);
        for (let k = 0; k < loads; k++) leg.seconds += drive(there) + drive(back);
        break;
      }
      case "haul": {
        const soil = farm.soil(o.field), c = farm.combineOn(o.field, true), dest = farm.buildings.find((q) => q.id === o.to) ?? elevator, aboard = t.tool?.kind === "wagon" ? t.tool.grain : 0;
        const crewed = Math.max(1, farm.haulers(o.field).length + (now ? 0 : crew - 1));
        leg.bushels = ((c ? soil.share(2) * soil.field.acres * farm.yield(soil) + c.tool!.grain : 0)) / crewed + (now ? aboard : 0);
        leg.seconds = fetch("wagon", o.tool);
        // It lasts as long as the picking does, then there's the last load to put away.
        const all = farm.combinesOn(o.field, true).length, [cut, turn] = c ? work("harvest", soil, soil.share(2) / all, c) : [0, 0], { room = 1, dump = 1 } = cart(t, o.tool), loads = leg.bushels / room, stops = c ? standing(soil, soil.share(2), c.tool!.grain, farm.yield(soil), c) / all : 0;
        const late = c?.large ? behind(soil, leg.bushels * crewed, cut + turn + stops, crewed, c) : 0;
        leg.seconds = Math.max(leg.seconds, cut + turn + stops + late) + trips(Math.min(room, leg.bushels), room, dest, spotOf(dest), dump);
        burn((t.burn(t.spec.fuelIdle, parts.oil) * leg.seconds) / 3600);
        for (let k = 1; k < loads; k++) { drive(spotOf(dest)); drive(soil.field.center); }
        break;
      }
      case "plow": case "disc": case "feed": case "plant": case "spray": case "harvest": {
        const op = o.kind, soil = farm.soil(o.field), state = shares(soil), started = now && t.field === soil, grain = crops(o) ?? farm.cropFor(soil), todo = op === "spray" ? (clean.has(soil) ? 0 : soil.left(op)) : op === "feed" ? (fed.has(soil) ? 0 : soil.unfed(grain)) : state[BEFORE[op]]!;
        if (todo <= 0) break;
        if (!started) { if (!t.combine) leg.seconds += fetch(toolFor(op, crops(o)), o.tool); else if (cuts !== soil.crop) { const shop = nearest("shop"); if (shop) leg.seconds += now && t.work?.kind === "shop" ? t.work.left : drive(spotOf(shop)) + SERVICE.swap; cuts = soil.crop; } leg.seconds += drive(soil.field.center); }
        at = soil.field.center;
        // Shared out by how fast each of them covers ground.
        const mates = farm.tractors.filter((q) => q === t || (isFieldwork(q.order) && q.order.kind === op && q.order.field === o.field)), all = Math.max(crew, mates.length);
        const rate = (q: Tractor): number => { const g = gear(q, op); return g.does * q.pace(op, g, q === t ? by : q.hand); }, mine = rate(t), left = (todo * mine) / (mates.reduce((s, q) => s + rate(q), 0) + (all - mates.length) * mine);
        if (op === "spray") clean.add(soil); else if (op === "feed") fed.add(soil); else { state[AFTER[op]]! += todo; state[BEFORE[op]] = 0; if (op === "plant") clean.delete(soil); }
        leg.acres = left * soil.field.acres;
        out.cost += leg.acres * soil.costOf(op, grain);
        for (let n = 0; n < 4; n++) {
          const [cut, turn] = work(op, soil, left / 4, t);
          burn((t.burn(workOf(op, gear(t, op)).fuel * t.tug(op, gear(t, op)), parts.oil) * cut + t.burn(t.spec.fuelRoad, parts.oil) * turn) / 3600);
          wear(cut, 1, op === "plow" ? 1 : 0); wear(turn, 0.2);
          leg.seconds += cut + turn;
        }
        if (op === "harvest") {
          leg.bushels = leg.acres * farm.yield(soil);
          const load = leg.bushels + (now ? t.tool!.grain : 0), hauled = farm.haulers(o.field).length > 0 || crew > 1 || carts > 0;
          if (hauled) { const s = standing(soil, left * all, now ? t.tool!.grain : 0, farm.yield(soil), t) / all, wagons = Math.max(farm.haulers(o.field).length, crew - 1, carts, 1), late = t.large ? behind(soil, load * all, leg.seconds + s, wagons, t) : 0; leg.seconds += s + late; burn((t.burn(t.spec.fuelIdle, parts.oil) * s) / 3600); }
          else leg.seconds += trips(load, t.tool!.room * 0.875, farm.store(t, soil.crop), soil.field.center, t.pours);
        }
        // Off to the tank whenever it runs low.
        const pump = nearest("fuel"), low = tank * LOW, buy = (tank - t.fuel) * PRICES.fuelPerGal;
        if (now && t.bound?.kind === "fuel") { leg.stops++; const s = rest(); leg.seconds += s + (tank - t.fuel) / SERVICE.gallonsPerSecond; fuel += tank - t.fuel; out.cost += buy; }
        else if (now && t.work?.kind === "fuel") { leg.stops++; leg.seconds += t.work.left; fuel += tank - t.fuel; out.cost += buy; }
        while (pump && fuel < low && leg.stops < 9) {
          const bought = tank - low;
          leg.stops++; fuel += bought; out.cost += bought * PRICES.fuelPerGal;
          leg.seconds += drive(spotOf(pump)) + drive(soil.field.center) + bought / SERVICE.gallonsPerSecond;
        }
        break;
      }
    }
    // Rain on the way holds it up. The forecast already knows about it.
    const job = o.kind === "haul" ? "harvest" : isFieldwork(o) ? o.kind : null;
    const pay = (leg.seconds / 3600) * (by?.wage ?? 0);
    out.wages += pay; out.cost += pay;
    if (byDay(o.kind) && leg.seconds > 0) { const { wet, dark } = farm.weather.held(job, farm.year, farm.hour + out.seconds / 3600, leg.seconds / 3600, (h) => farm.crew.free ? 0 : offFor(by, h), now && t.rainedOff && !t.unmanned); leg.wet = wet * 3600; leg.dark = dark * 3600; leg.seconds += leg.wet + leg.dark; }
    out.legs.push(leg);
    out.seconds += leg.seconds;
  });

  return out;
}

const spotFor = (b: Building): Pt => ({ x: b.x + Math.cos(b.h) * BAY_EXIT, z: b.z + Math.sin(b.h) * BAY_EXIT });
