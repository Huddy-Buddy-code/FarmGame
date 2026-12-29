/**
 * The interface. Builds its panels once, then refreshes the numbers. Every
 * button does what a click on the land or a key would, through Controls.
 */
import { FOR_SALE, KINDS, bayAt, bayPose } from "../game/buildings";
import type { Building, BuildKind } from "../game/buildings";
import { BED_TANK, OPS, PART_IDS, PART_INFO, PRICES, RIGS, SPEEDS, TOOLS, WARES, toolFor } from "../game/config";
import type { Op, PartId, ToolKind, Ware } from "../game/config";
import { CROPS, dateText, dayOf, dryDay, price, season, seasonName, timely, weedy } from "../game/crops/crop";
import type { Crop } from "../game/crops/crop";
import { HABITS, MOST_HANDS, SKILLS, SKILL_IDS, howGood } from "../game/crew";
import type { Hand } from "../game/crew";
import { REFUND } from "../game/farm";
import type { Farm, Finished, Tone } from "../game/farm";
import { forecast } from "../game/machines/forecast";
import type { Cow } from "../game/cattle/herd";
import type { SoilGrid } from "../game/land/soil";
import { CATTLE, GROUPS, LOTS, buys, sells } from "../game/cattle/stock";
import type { Count, Group } from "../game/cattle/stock";
import { Tractor, herdText, isFieldwork } from "../game/machines/tractor";
import { groundText, rainIn, skyText, workable } from "../game/crops/weather";
import type { Kind, Sky } from "../game/crops/weather";
import type { Order, Tool, Unit } from "../game/machines/tractor";
import { LOOKS } from "../view/sky/looks";
import type { LookId } from "../view/sky/looks";
import type { Stage, Target } from "../view/stage";
import type { Speed } from "./speed";
import { BONUS, describe, span } from "./controls";
import type { Choice, Command, Controls, Step } from "./controls";
import { Minimap } from "./minimap";
import { doing, waitingOn } from "./waiting";
import { SAVOR, alert, cap, doneList, esc, hit, money, number, ring, stepName, stepNote, tick, toolChoice, toolNow } from "./board";

/** What to do with something you've just bought. */
const HOW: Record<ToolKind | "truck" | "tractor", string> = {
  plow: "Send a big tractor to plow and it'll hitch up by itself.", disc: "Right-click a stubble field with a big tractor to disc it.", planter: "Send a big tractor to plant corn and it'll hitch up by itself.", drill: "Send a big tractor to plant wheat and it'll hitch up by itself.",
  spreader: "Any tractor will hitch it when you send one to fertilize.", sprayer: "Any tractor will hitch it when there are weeds to spray.", wagon: "Whoever hauls next will take it along.", stock: "", head: "", truck: "Right-click a machine to bring it fuel. It also goes by itself when someone runs low.", tractor: "Right-click a field to put it to work.",
};
const PAINTS: [string, string][] = [["#2f6f9f", "Marlow blue"], ["#a8321f", "Barn red"], ["#c8772a", "Harvest orange"], ["#5d6b3c", "Olive"], ["#7a7f82", "Primer grey"], ["#e2ddcb", "Cream"], ["#2b3238", "Coal"], ["#c2410c", "Blaze orange"]];

const num = (v: number): string => Math.floor(v).toLocaleString("en-US");

/** What floats over a machine. */
const badge = (t: Tractor, i: number): string => `<button class="badge" data-pick="${i}"><b>${t.id}</b><span></span><i><u></u></i></button>`;
/** How buttons refer to a machine or a tool. */
const tag = (m: Unit): string => `${m instanceof Tractor ? "t" : "p"}${m.id}`;
/** Handy days for looking at the seasons. */
const SEASONS: [string, number][] = [["Early spring", dayOf(4, 5)], ["Late spring", dayOf(5, 20)], ["Midsummer", dayOf(7, 10)], ["Late summer", dayOf(9, 1)], ["Fall color", dayOf(10, 12)], ["Late fall", dayOf(11, 20)], ["Winter", dayOf(1, 20)]];
const TEST_MONEY = 100_000;
const hourText = (m: number): string => { const h = Math.floor(m / 60); return `${h % 12 || 12}:${String(Math.floor(m) % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };

/** A small front view of each building, for the menu. */
const sketch = (k: BuildKind): string => {
  const bays = KINDS[k].bays, line = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"';
  if (bays) { const w = 14 + bays * 11, x = 32 - w / 2; return `<svg viewBox="0 0 64 36"><path ${line} d="M${x} 32V13H${x + w}V32M${x - 3} 13L${x} 7H${x + w}L${x + w + 3} 13Z${Array.from({ length: bays - 1 }, (_, i) => `M${x + (w * (i + 1)) / bays} 13V32`).join("")}"/></svg>`; }
  if (k === "bin") return `<svg viewBox="0 0 64 36"><path ${line} d="M20 32V14L32 6L44 14V32ZM20 20H44M20 26H44"/></svg>`;
  return k === "fuel" ? `<svg viewBox="0 0 64 36"><path ${line} d="M18 9H46A6 6 0 0 1 46 21H18A6 6 0 0 1 18 9ZM21 21L18 32M43 21L46 32"/></svg>` : `<svg viewBox="0 0 64 36"><path ${line} d="M8 32H56M12 32V15H28V32M10 15H30M34 14Q44 12 50 24M35 18Q42 18 45 27"/></svg>`;
};

/** A small side view of each machine you can buy. */
const rig = (k: Ware): string => {
  const line = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"', wheel = (x: number, r: number): string => `<circle ${line} cx="${x}" cy="${32 - r}" r="${r}"/><circle fill="currentColor" cx="${x}" cy="${32 - r}" r="${r * 0.3}"/>`;
  return `<svg viewBox="0 0 64 36">${k === "duals" ? `${wheel(17, 10)}${wheel(49, 7.5)}<path ${line} d="M19 11L20 3H34L36 12H52L57 21M36 12V3.5"/>` : k === "quad" ? `${wheel(15, 9)}${wheel(46, 9)}<path ${line} d="M7 13H24V22M27 21V4H40V11H56L60 20M40 11V3"/>` : k === "harvester" ? `${wheel(32, 8.5)}${wheel(11, 5)}<path ${line} d="M4 11L9 7H33V16H24L8 21L4 17ZM12 7L10 2H28L26 7M33 5H42L43 16H34M39 21L46 24V31L60 32L48 25"/>` : k === "bigplanter" ? `<path ${line} d="M2 17H62M32 17V32M${[4, 11, 18, 25, 39, 46, 53, 60].map((x) => `${x} 17V23M${x - 2.5} 27A2.5 2.5 0 1 0 ${x + 2.5} 27A2.5 2.5 0 1 0 ${x - 2.5} 27`).join("M")}M19 13V6Q19 4 21 4H29Q31 4 31 6V13ZM33 13V6Q33 4 35 4H43Q45 4 45 6V13Z"/>` : k === "pickup" ? `${wheel(15, 5.5)}${wheel(49, 5.5)}<path ${line} d="M8 27H4V15H26V7H37L45 15H56Q61 16 61 20V27H56M42 27H22M26 15H45M36 7V15M19 15V11H26"/>`
    : k === "disc" ? `<path ${line} d="M4 11H48L62 15M10 11V17M22 11V17M34 11V17M46 11V17${[7, 14, 21, 28, 35, 42, 49].map((x) => `M${x - 4} 24.5A4 6.5 0 1 0 ${x + 4} 24.5A4 6.5 0 1 0 ${x - 4} 24.5`).join("")}"/>`
    : k === "airdrill" ? `${wheel(14, 6.5)}<path ${line} d="M3 18V8Q3 4 7 4H22Q26 4 26 8V18ZM26 16H56L62 19M10 4V2H17V4${[31, 37, 43, 49, 55].map((x) => `M${x} 16L${x - 3} 27M${x - 5.5} 28A2.5 2.5 0 1 0 ${x - 0.5} 28A2.5 2.5 0 1 0 ${x - 5.5} 28`).join("")}"/>`
    : k === "bigspreader" ? `${wheel(26, 7.5)}<path ${line} d="M5 8H46V13L38 20H13L5 13ZM9 8Q25 2 42 8M40 18L62 25M9 20L5 24H14M6 28L1 31M9 29V32M12 28L16 31"/>`
    : k === "bigsprayer" ? `${wheel(29, 8.5)}<path ${line} d="M15 11Q15 4 23 4H37Q45 4 45 11Q45 17 39 17H21Q15 17 15 11ZM27 4V2H33V4M45 15L62 22M15 14H8M8 6V24M3 24H13M4 27V30M8 27V31M12 27V30"/>`
    : k === "cart" ? `${wheel(27, 8.5)}<path ${line} d="M5 5H49V13L40 20H14L5 13ZM40 18L62 25M47 16L58 2L61 4"/>`
    : k === "trailer" ? `${wheel(16, 4.5)}${wheel(27, 4.5)}<path ${line} d="M4 7H50V17H4ZM33 17L37 24H42L46 17M50 12H60V20M48 17V31M15 7V17M27 7V17M38 7V17"/>`
    : `<path ${line} d="M4 12H14L58 14${[0, 1, 2, 3, 4, 5].map((i) => `M${18 + i * 7.4} 13V20Q${18 + i * 7.4} 27 ${12 + i * 7.4} 29`).join("")}"/>`}</svg>`;
};

/** A small picture of the weather. */
const CLOUD = "M7 17.5h10a3.6 3.6 0 0 0 .5-7.2A5.2 5.2 0 0 0 7.6 9.4 4.1 4.1 0 0 0 7 17.5Z", SMALL = "M7.5 14.5h8.6a3.1 3.1 0 0 0 .4-6.2 4.5 4.5 0 0 0-8.5-.8 3.5 3.5 0 0 0-.5 7Z";
const skyIcon = (k: Kind | "partly" | "night"): string => {
  const sun = (x: number, y: number, r: number): string => `<g stroke="#ffc857"><circle cx="${x}" cy="${y}" r="${r}" fill="#ffc857"/>${Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a); return `<path d="M${(x + c * (r + 2)).toFixed(1)} ${(y + s * (r + 2)).toFixed(1)}L${(x + c * (r + 4)).toFixed(1)} ${(y + s * (r + 4)).toFixed(1)}"/>`; }).join("")}</g>`;
  const grey = (d: string): string => `<path d="${d}" fill="#aab8c0" stroke="none"/>`, drops = (...x: number[]): string => x.map((v) => `<path stroke="#62b6dc" d="M${v} 17l-1.4 4"/>`).join("");
  const art = k === "clear" ? sun(12, 12, 4.2) : k === "night" ? '<path d="M15.5 4.5a8 8 0 1 0 4.5 11.2A6.6 6.6 0 0 1 15.5 4.5Z" fill="#d5deea" stroke="none"/>' : k === "partly" ? sun(15.5, 8.5, 3) + grey(CLOUD) : k === "cloudy" ? grey(CLOUD)
    : k === "fog" ? `<g stroke="#aab8c0"><path d="M4 8h13M7 12h13M4 16h14"/></g>` : k === "rain" ? grey(SMALL) + drops(9, 13, 17) : k === "snow" ? grey(SMALL) + '<g fill="#eef4f8" stroke="none"><circle cx="8" cy="18" r="1.2"/><circle cx="12.5" cy="20.4" r="1.2"/><circle cx="16" cy="17.8" r="1.2"/></g>' : grey(SMALL) + drops(8, 17.5) + '<path d="M13 15l-2.6 4h3l-1.8 3.4" stroke="#ffc857" fill="none"/>';
  return `<svg class="wx" viewBox="0 0 24 24" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${art}</svg>`;
};
/** What's for sale, a kind at a time. */
const TABS = ["Buildings", "Machines", "Tools", "Cattle", "Crew"] as const;
/** What the mouse and keys do, for the Menu. */
const HELP: [string, string][] = [["Click", "Pick a machine, field or building. Drag to pick several. With a machine picked, click a field to see its jobs"], ["Right-click", "Send what's picked there. On a field, see its jobs"], ["Shift", "Line a job up after the others instead of starting now. On the job board, send the best machines without asking"], ["Drag right", "Slide the view. W A S D works too"], ["Wheel", "Zoom"], ["1 to 9", "Pick a machine. Again to follow it"], ["Space", "Pause"], [", and .", "Slower and faster"], ["N", "Next day"], ["J, V, B, K, M", "Skip ahead, weather, buy, crew, menu"], ["F", "Take the wheel, or hand it back"], ["Esc", "Close or cancel"]];
/** The Testing button, its menu and its key: on everywhere, the website too, while the game is being made. False takes them all away. */
export const TESTING: boolean = true;
if (TESTING) HELP.push(["Y", "Testing"]);
/** Weather to call up for testing. */
const CALLS: [Kind, string][] = [["clear", "Clear"], ["cloudy", "Overcast"], ["rain", "Rain"], ["storm", "Storm"], ["fog", "Fog"], ["snow", "Snow"]];

export class Hud {
  private readonly el: Record<string, HTMLElement> = {};
  private readonly badges: HTMLElement[] = [];
  private readonly map: Minimap;
  private open: "log" | "paint" | null = null;
  /** The field's history is unfolded. */
  private past = false;
  private building = false;
  private skipping = false;
  private skyOpen = false;
  private testing = false;
  private tab: (typeof TABS)[number] = "Buildings";
  private choosing = false;
  /** Someone about to be let go, waiting for a second click. */
  private leaving = 0;
  /** Start over was clicked once, and wants a second click. */
  private sure = false;
  /** Set by main: save now, and wipe the farm to start another. */
  save: () => void = () => undefined;
  startOver: () => void = () => undefined;
  /** When the farm was last saved. */
  savedAt = 0;
  private tick = 0;
  /** Seconds until the job times are worked out again, and the orders they were for. */
  private jobsIn = 0;
  private jobsFor = "";
  /** A button is being pressed, so leave the panels as they are or the click is lost. */
  private pressed = false;
  /** How many cattle are being picked out to sell, and to buy. */
  private readonly lot = { sell: { cow: 0, yearling: 0, calf: 0 } as Count, buy: { cow: 0, yearling: 0, calf: 0 } as Count };
  private menu: { choices: Choice[]; target: Target; soil: SoilGrid; x: number; y: number } | null = null;
  /** The job board holds still until then, while a finished job is checked off. */
  private savor = 0;
  /** Words floating up off the fields where a job was just finished. */
  private praise: { e: HTMLElement; at: { x: number; z: number } }[] = [];
  /** Set by main: the sound of a job done, the so many-th today. `all` is for a whole field. */
  chime: (count: number, all: boolean) => void = () => undefined;

  constructor(root: HTMLElement, private readonly farm: Farm, private readonly stage: Stage, readonly ctl: Controls) {
    root.classList.toggle("testing", TESTING);
    root.innerHTML = `
      <div class="names" data-r="names">${farm.soils.map((x) => `<span><b>${x.field.name}</b><i></i></span>`).join("")}</div>
      <div class="names" data-r="praise"></div>
      <div class="badges" data-r="badges">${farm.tractors.map(badge).join("")}</div>
      <header class="panel bar">
        <div class="brand">Farm Sim <b>2.0</b></div>
        <button class="when" data-act="skip" data-r="skipBtn" title="Skip ahead to a later day (J)"><span data-r="date"></span><b data-r="clock"></b></button>
        <button class="when" data-act="sky" data-r="skyBtn" title="Weather and forecast (V)"></button>
        <div class="speeds" role="group" aria-label="Game speed">${SPEEDS.map((s) => `<button data-speed="${s}" title="${s ? `${s} times real speed` : "Pause (Space)"}">${s ? `${s}×` : "❚❚"}</button>`).join("")}<button data-act="nextDay" data-r="nextBtn" title="On to tomorrow morning. Everyone works until dark, then starts again at first light (N)">Next day</button></div>
        <div class="cash" data-r="cash"></div>
        <button data-act="build" data-r="buildBtn" title="Buildings, machines, tools, cattle and hired hands (B)">Buy</button>
        <button data-act="menu" data-r="menuBtn" title="Saving, keys, sound and how it looks (M)">Menu</button>
        ${TESTING ? `<button data-act="test" data-r="testBtn" title="Money, time, jobs and weather for trying things out (Y)">Testing</button>` : ""}
      </header>
      <section class="panel build options" data-r="options" hidden>
        <h2>Your farm</h2><p data-r="saved"></p><div class="acts"><button data-act="save">Save now</button><button data-act="fresh" data-r="fresh">Start a new farm</button></div>
        <button class="fold" data-act="keysHelp" data-r="keysFold" aria-expanded="false">Mouse and keys</button><dl class="help" data-r="keysHelp" hidden>${HELP.map(([k, t]) => `<dt>${k}</dt><dd>${t}</dd>`).join("")}</dl>
        <h2>Sound</h2><div data-r="sound"></div>
        <h2>How it looks</h2><div class="pickers"><button data-look="weather" class="wide"><b>Follow the weather</b><span>Changes with the sky, the season and the time of day</span></button>${(Object.keys(LOOKS) as LookId[]).map((k) => `<button data-look="${k}"><b>${LOOKS[k].name}</b><span>${LOOKS[k].blurb}</span></button>`).join("")}</div>
      </section>
      <section class="panel build" data-r="build" hidden><div class="tabs" role="tablist">${TABS.map((t) => `<button role="tab" data-tab="${t}">${t}</button>`).join("")}</div><ul data-list="Buildings">${FOR_SALE.map((k) => `<li><button data-build="${k}">${sketch(k)}<b>${KINDS[k].name}</b><em>${money(KINDS[k].price)}</em><span>${KINDS[k].blurb}</span></button></li>`).join("")}</ul>${(["Machines", "Tools"] as const).map((t) => `<ul data-list="${t}">${(Object.keys(WARES) as Ware[]).filter((k) => (WARES[k].tool ? "Tools" : "Machines") === t).map((k) => `<li><button data-buy="${k}">${rig(k)}<b>${WARES[k].name}</b><em>${money(WARES[k].price)}</em><span>${WARES[k].blurb}</span></button></li>`).join("")}</ul>`).join("")}<div class="any" data-list="Cattle" data-r="cattle"></div><div class="any" data-list="Crew" data-r="crew"></div></section>
      <section class="panel build skip" data-r="skip" hidden></section>
      ${TESTING ? `<section class="panel build skip" data-r="test" hidden></section>` : ""}
      <section class="panel build sky" data-r="sky" hidden></section>
      <div class="passing" data-r="passing" hidden><b></b><span></span></div>
      <div class="passing banner" data-r="banner" role="status"></div>
      <div class="side">
        <div class="fps" data-r="fps" title="Frames a second. It turns red when the game falls behind your screen"></div>
        <section class="panel board" data-r="board"><header><h2>Job board</h2><div class="tally" data-r="tally"></div></header><div data-r="jobs"></div><div data-r="todo"></div><div data-r="done"></div></section>
      </div>
      <section class="panel card" data-r="card">
        <div data-r="solo">
          <div class="head"><input data-r="name" maxlength="14" aria-label="Machine name" title="Click to rename" /><button class="quiet" data-cmd="find" title="Follow it with the camera">Find</button></div>
          <p class="model" data-r="model"></p>
        </div>
        <div class="any" data-r="any"></div>
        <div class="any" data-r="pick"></div><div class="any" data-r="go"></div>
        <button class="fold" data-act="past" data-r="pastFold">History</button><ol class="log" data-r="past" hidden></ol>
        <button class="fold" data-act="paint" data-r="paintFold">Paint</button><div data-r="paint" hidden></div>
        <button class="fold" data-act="log" data-r="logFold">Logbook</button><ol class="log" data-r="log" hidden></ol>
      </section>
      <section class="panel map" data-r="map"></section>
      <section class="dash" data-r="dash" hidden>
        <div class="dial"><svg viewBox="0 0 100 62"><path d="M12 54A40 40 0 0 1 88 54" /><g data-r="ticks"></g><line data-r="needle" x1="50" y1="54" x2="50" y2="20" /><circle cx="50" cy="54" r="5" /></svg><span data-r="mph"></span></div>
        <div class="keys" data-r="keys"></div>
      </section>
      <section class="dash" data-r="placing" hidden></section>
      <p class="credit">Land: Story County, Iowa. Aerial photo USDA / USGS.</p>
      <div class="box" data-r="box" hidden></div>
      <div class="panel menu" data-r="menu" role="menu" hidden></div>
      <div class="tip" data-r="tip" hidden></div>
      <div class="toasts" data-r="toasts" role="status"></div>`;
    for (const n of root.querySelectorAll<HTMLElement>("[data-r]")) this.el[n.dataset.r!] = n;
    this.badges = [...root.querySelectorAll<HTMLElement>(".badge")];
    farm.on((e) => { if (e.type !== "delivered" || !(e.unit instanceof Tractor)) return; this.el.badges!.insertAdjacentHTML("beforeend", badge(e.unit, farm.tractors.indexOf(e.unit))); this.badges.push(this.el.badges!.lastElementChild as HTMLElement); });
    this.el.ticks!.innerHTML = Array.from({ length: 9 }, (_, i) => { const a = Math.PI * (1 - (i / 8) * 0.86 - 0.07); return `<line x1="${50 + Math.cos(a) * 40}" y1="${54 - Math.sin(a) * 40}" x2="${50 + Math.cos(a) * 33}" y2="${54 - Math.sin(a) * 33}" />`; }).join("");
    this.map = new Minimap(farm, stage, (p, later) => ctl.command({ ground: p }, later));
    this.el.map!.append(this.map.canvas);

    ctl.say = (text, tone) => this.toast(text, tone);
    root.addEventListener("click", (e) => this.click(e));
    // Sliders for the day and hour, and lists for who lives in which bay.
    root.addEventListener("input", (e) => {
      const n = e.target as HTMLInputElement, day = n.dataset.jump ? Number(n.value) : farm.day, at = n.dataset.hour ? Number(n.value) : farm.minutes;
      if (!n.dataset.jump && !n.dataset.hour) return;
      farm.jump(day, at);
      n.previousElementSibling!.lastElementChild!.textContent = n.dataset.jump ? dateText(day) : hourText(at);
      this.set("date", `${dateText(farm.day)}, year ${farm.year}`);
    });
    root.addEventListener("change", (e) => {
      const n = e.target as HTMLSelectElement, b = farm.buildings.find((q) => q.id === Number(n.dataset.id));
      if (n.dataset.bay && b) this.assign(b, Number(n.dataset.bay), n.value);
      const rider = farm.crew.hand(Number(n.dataset.rides));
      if (rider) rider.rides = n.value ? Number(n.value) : undefined;
      const key = n.dataset.plan, plan = ctl.plan;
      if (key && plan) {
        if (key === "crop") ctl.feedFor(n.value as Crop);
        else if (key === "who") ctl.assign(farm.tractors.find((q) => q.id === Number(n.value))!);
        else if (key === "by") plan.by = n.value ? Number(n.value) : null;
        else ctl.cart(Number(key.slice(4)), n.value ? Number(n.value) : null);
      }
      const t = n.dataset.park && b ? farm.tractors.find((q) => q.id === Number(n.value)) : undefined;
      if (t) { ctl.pick([t]); ctl.order({ kind: "park", building: b!.id }); }
      n.blur();
      this.refresh();
    });
    root.addEventListener("pointerdown", () => { this.pressed = true; });
    for (const n of ["pointerup", "pointercancel", "blur"]) window.addEventListener(n, () => { this.pressed = false; });
    const name = this.el.name as HTMLInputElement;
    name.addEventListener("input", () => { const t = ctl.picked[0], n = name.value.trim(); if (t && n) t.name = n; });
    name.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter" || e.key === "Escape") name.blur(); });
    name.addEventListener("blur", () => this.refresh());
    farm.on((e) => {
      if (e.type === "notice") this.toast(e.text, e.tone);
      if (e.type === "finished") this.finished(e.job, e.by, e.text);
      if (e.type === "newYear") this.toast(`Year ${farm.year}.`, "good");
    });
    // Only a look you picked is kept. Everyone else's follows the weather.
    const look = localStorage.getItem("look");
    this.setLook(look && look in LOOKS ? look as LookId : null);
    this.refresh();
  }

  /** Change the light and mark the one that's on. Null follows the weather. */
  setLook(id: LookId | null): void {
    this.stage.setLook(id);
    for (const b of this.el.options!.querySelectorAll<HTMLElement>("[data-look]")) b.classList.toggle("on", b.dataset.look === (id ?? "weather"));
  }
  /** The same, remembered for next time. */
  pickLook(id: LookId | null): void { this.setLook(id); if (id) localStorage.setItem("look", id); else localStorage.removeItem("look"); }
  nextLook(): void { const all = [null, ...Object.keys(LOOKS)] as (LookId | null)[], id = all[(all.indexOf(this.stage.held) + 1) % all.length]!; this.pickLook(id); this.toast(id ? LOOKS[id].name : "Following the weather"); }
  toggleSky(on = !this.skyOpen): void { if (on) this.closePanels(); this.skyOpen = on; this.el.sky!.hidden = !on; this.el.skyBtn!.classList.toggle("on", on); }

  toast(text: string, tone: Tone = "info"): void {
    const box = this.el.toasts!;
    if (box.lastElementChild?.textContent === text) return;
    const d = document.createElement("div");
    d.className = `toast ${tone}`;
    d.textContent = text;
    box.append(d);
    while (box.childElementCount > 3) box.firstElementChild!.remove();
    setTimeout(() => d.classList.add("out"), 4200);
    setTimeout(() => d.remove(), 4600);
  }

  /** What's under the pointer, and what the buttons would do to it. */
  hint(t: Target): string | null {
    const c = this.ctl, f = this.farm;
    if (f.driver || c.placing || this.menu) return null;
    if (c.choosing) { const s = t.field && f.soil(t.field.id); return s ? f.whyNot(f.jobFor(s), s) ?? `${OPS[f.jobFor(s)].name} the ${s.field.name.toLowerCase()}` : "Pick a field"; }
    const what = t.tractor ? t.tractor.name : t.tool ? t.tool.name : t.building ? KINDS[t.building.kind].name : t.herd ? cap(herdText(f.herd!.count())) : t.field ? `${t.field.name}, ${this.fieldLabel(f.soil(t.field.id)).toLowerCase()}` : null;
    if (!what) return null;
    if (t.field && c.picked.length) return `${what} · click for jobs`;
    const m = c.meaning(t);
    return m ? `${what} · right-click to ${m.text}` : what;
  }
  tip(text: string | null, x: number, y: number): void {
    const t = this.el.tip!;
    t.hidden = !text;
    if (text) { t.textContent = text; t.style.transform = `translate(${Math.max(8, Math.min(x + 16, window.innerWidth - t.offsetWidth - 8))}px, ${y + 18}px)`; }
  }
  /** The jobs on a field for whoever's picked. False if there's nothing to offer there. */
  openMenu(target: Target, x: number, y: number): boolean {
    const choices = this.ctl.choices(target), soil = this.farm.soils.find((q) => q.field === target.field);
    if (!choices.length || !soil) return false;
    this.menu = { choices, target, soil, x, y };
    this.el.menu!.hidden = false;
    this.showMenu();
    return true;
  }
  /** Draw it as things stand. Jobs light up as they go on the list. */
  private showMenu(): void {
    const c = this.ctl, m = this.el.menu!, open = this.menu, lead = c.picked[0];
    if (!open) return;
    if (!lead) { this.closeMenu(); return; }
    const { soil: s, choices } = open, one = c.picked.length === 1, who = one ? esc(lead.name) : `${c.picked.length} machines`, label = this.fieldLabel(s), pulls = c.picked.some((t) => t.works || t.combine);
    const rows = !pulls ? "" : c.steps(s).map((q) => {
      const n = q.done === null ? c.placeOf(lead, s, q) : -1, no = n < 0 && q.done === null ? c.whyNotPicked(q) : null, also = this.farm.tractors.filter((t) => !c.picked.includes(t) && q.done === null && c.placeOf(t, s, q) >= 0).map((t) => esc(t.name));
      const tool = one && n >= 0 && q.op !== "harvest" ? toolNow(c, lead, s, q) : null, choice = tool && !(n === 0 && lead.field === s) ? toolChoice(c, lead, q, tool) : "";
      const note = n === 0 ? lead.field === s ? `${Math.round(s.progress(q.op) * 100)}% done` : "Starting on it" : `${no ?? stepNote(c, s, q)}${also.length ? `. ${also.join(" and ")} ${also.length > 1 ? "have" : "has"} it too` : ""}${tool && !choice ? `, with the ${tool.name.toLowerCase()}` : ""}`;
      return this.stepRow(q, note, n === 0 ? ring(q.after ? 0 : s.progress(q.op)) : n > 0 ? number(n) : q.done !== null ? tick : ring(), n >= 0, no !== null || q.done !== null, choice);
    }).join(""), rest = choices.map((q, i) => ({ q, i })).filter(({ q }) => !q.step);
    this.set("menu", `<h3>${s.field.name} <span>${s.field.acres.toFixed(0)} acres${label.endsWith("acres") ? "" : `, ${label.toLowerCase()}`}</span></h3><p>${rows ? `Jobs for ${who}. Click one to start it now. <b>Shift+click</b> lines it up after the others.` : `Orders for ${who}`}</p>${rows ? `<div class="steps">${rows}</div>` : ""}<div class="also">${rest.map(({ q, i }) => `<button role="menuitem" data-choice="${i}" title="${esc(q.note)}"${q.off ? " disabled" : ""}><b>${q.label}</b>${q.off ? `<span>${q.note}</span>` : ""}</button>`).join("")}<button data-act="details"><b>About this field</b></button></div>`);
    // Clear of the job board, where there's room, so you can watch it fill up.
    const side = window.innerWidth > 900 ? 320 : 8;
    m.style.left = `${Math.max(8, Math.min(open.x, window.innerWidth - m.offsetWidth - side))}px`;
    m.style.top = `${Math.max(8, Math.min(open.y, window.innerHeight - m.offsetHeight - 8))}px`;
  }
  /** One job on a field's list. */
  private stepRow(q: Step, note: string, mark: string, lit: boolean, off: boolean, tools: string): string {
    return `<div class="step${lit ? " lit" : ""}"><button class="job${q.done !== null ? " past" : ""}" data-step="${q.op}" data-crop="${q.crop}" aria-pressed="${lit}"${off ? " disabled" : ""}>${mark}<b>${stepName(q)}</b><span>${esc(note)}</span></button>${tools}</div>`;
  }

  /** A job's done. Check it off, and let it feel good. */
  private finished(job: Finished, by: Tractor, text: string): void {
    const f = this.farm, st = this.stage, count = f.finished.filter((q) => !f.ago(q)).length, soil = job.field ? f.soil(job.field) : null, busy = this.ctl.rushing;
    if (!busy) {
      const row = this.el.jobs!.querySelector<HTMLElement>(`[data-now="${by.id}"]`);
      if (row) { row.outerHTML = hit(job); this.el.jobs!.dataset.html = ""; this.savor = performance.now() + SAVOR; }
    }
    const all = this.el.tally!; all.classList.remove("bump"); void all.offsetWidth; all.classList.add("bump");
    // A whole field: planted with nothing left to do, or in the bin.
    const whole = soil !== null && (job.op === "harvest" || (job.op === "plant" && !this.ctl.steps(soil).some((q) => q.done === null && !q.no)));
    this.chime(count, whole);
    if (!soil || busy) { this.toast(text, "good"); return; }
    const { center } = soil.field, at = st.groundToScreen(center.x, center.z), seen = at.x > 0 && at.y > 60 && at.x < window.innerWidth - 310 && at.y < window.innerHeight;
    st.overlay.glow(soil.field);
    if (seen) {
      const e = document.createElement("span");
      e.innerHTML = `<b class="rise">${cap(OPS[job.op!].past)}, ${esc(job.note)}</b>`;
      this.el.praise!.append(e); this.praise.push({ e, at: center });
      setTimeout(() => { e.remove(); this.praise = this.praise.filter((q) => q.e !== e); }, 2300);
    } else if (!whole) this.toast(text, "good");
    if (whole) {
      const b = this.el.banner!, { from } = f.sprayDays(soil);
      b.innerHTML = job.op === "harvest" ? `<b>${soil.field.name} is in</b><span>${esc(text.split(": ")[1] ?? job.note)}</span>` : `<b>${soil.field.name} is planted</b><span>Nothing left to do there until the weeds come up, around ${dateText(from)}.</span>`;
      b.classList.remove("show"); void b.offsetWidth; b.classList.add("show");
    }
  }
  /** Returns whether it was open. */
  closeMenu(): boolean { const was = this.menu !== null; this.menu = null; this.el.menu!.hidden = true; return was; }

  /** The selection box being dragged out. */
  drawBox(b: [number, number, number, number] | null): void {
    const e = this.el.box!;
    e.hidden = !b;
    if (b) Object.assign(e.style, { left: `${b[0]}px`, top: `${b[1]}px`, width: `${b[2] - b[0]}px`, height: `${b[3] - b[1]}px` });
  }
  toggleSkip(on = !this.skipping): void { if (on) this.closePanels(); this.skipping = on; this.el.skip!.hidden = !on; this.el.skipBtn!.classList.toggle("on", on); }
  toggleTest(on = !this.testing): void { if (!TESTING) return; if (on) this.closePanels(); this.testing = on; this.el.test!.hidden = !on; this.el.testBtn!.classList.toggle("on", on); }
  toggleMenu(on = !this.choosing): void { if (on) this.closePanels(); this.choosing = on; this.sure = false; this.el.options!.hidden = !on; this.el.menuBtn!.classList.toggle("on", on); this.showSaved(); }
  /** When it was last saved, and what starting over would cost. */
  showSaved(): void {
    const f = this.farm, ago = Math.round((Date.now() - this.savedAt) / 1000);
    if (!this.choosing) return;
    this.el.saved!.textContent = `${!this.savedAt ? "Not saved yet." : ago < 5 ? "Saved just now." : `Saved ${ago < 90 ? `${ago} seconds` : `${Math.round(ago / 60)} minutes`} ago.`} It saves itself every half minute, and when you close the game.`;
    this.el.fresh!.textContent = this.sure ? `Erase ${dateText(f.day)}, year ${f.year}, for good?` : "Start a new farm";
    this.el.fresh!.classList.toggle("danger", this.sure);
  }
  /** Close whichever panel is open under the bar. Returns false if none was. */
  closePanels(): boolean { const was = this.skipping || this.skyOpen || this.choosing || this.building || this.testing; this.toggleSkip(false); this.toggleTest(false); this.toggleSky(false); this.toggleMenu(false); this.toggleBuild(false); return was; }
  toggleBuild(on = !this.building): void { if (on) this.closePanels(); this.building = on; this.el.build!.hidden = !on; this.el.buildBtn!.classList.toggle("on", on); if (!on) this.ctl.cancel(); }

  /** Open the list of who works here, or put it away. */
  toggleCrew(): void { const on = !(this.building && this.tab === "Crew"); this.tab = "Crew"; this.toggleBuild(on); }

  private click(e: MouseEvent): void {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button"), c = this.ctl, f = this.farm, later = e.shiftKey;
    if (!b) return;
    const d = b.dataset, building = f.buildings.find((q) => q.id === Number(d.id));
    if (this.menu && d.choice) c.choose(this.menu.choices[Number(d.choice)]!, later || d.later !== undefined, this.menu.target.ground);
    const m = this.menu;
    if (m && d.step) { const q = c.steps(m.soil).find((o) => o.op === d.step && (o.op !== "plant" || o.crop === d.crop)); if (q) { c.press(m.soil, q, later); if (m.target.ground) this.stage.overlay.ping(m.target.ground.x, m.target.ground.z); } this.showMenu(); this.refresh(); return; }
    if (m && d.tool) { c.retool(c.picked[0]!, m.soil, { op: d.op as Op, crop: d.crop as Crop }, f.tools.find((p) => p.id === Number(d.tool))!); this.refresh(); return; }
    this.closeMenu();
    if (d.act === "details" && m) { c.pick([]); c.field = m.soil; c.show(); }
    if (d.step) c.setUp(d.step as Op, d.crop as Crop);
    if (d.tool) c.planTool(d.op as Op, f.tools.find((p) => p.id === Number(d.tool))!);
    if (d.driver) c.assign(f.tractors.find((q) => q.id === Number(d.driver))!);
    if (d.look) this.pickLook(d.look === "weather" ? null : d.look as LookId);
    if (d.call) f.callUp(d.call as Kind);
    if (d.act !== "fresh") this.sure = false;
    if (d.act !== "letGo") this.leaving = 0;
    if (d.speed) c.setSpeed(Number(d.speed));
    if (d.pick) { const t = f.tractors[Number(d.pick)]!; if (!later && c.picked.length === 1 && c.picked[0] === t) this.stage.watch(t, 34); c.pick([t], later); }
    if (d.cmd) c.run(d.cmd as Command, later);
    if (d.tab) this.tab = d.tab as Hud["tab"];
    if (d.build) c.startPlacing(d.build as BuildKind);
    if (d.buy) this.buy(d.buy as Ware);
    if (d.lot) { const n = this.lot[d.lot as "sell" | "buy"], g = d.group as Group; n[g] = Math.max(0, n[g] + Number(d.by) * (later ? 5 : 1)); }
    if (d.trade) { const n = this.lot[d.trade as "sell" | "buy"]; c.trade(d.trade === "sell", n); n.cow = n.yearling = n.calf = 0; }
    if (d.fix) c.order({ kind: "fix", parts: [d.fix as PartId] }, later);
    if (d.paint) c.order({ kind: "paint", color: d.paint }, later);
    // Shift skips the choosing, and sends whoever's best.
    if (d.field) { const s = f.soil(d.field), op = d.op as Op, crop = d.crop as Crop; if (later && !(op === "plant" && s.next === "plow")) c.start(s, crop, op); else { this.closePanels(); if (!later && c.field === s && c.plan) c.setUp(op, crop); else c.open(s, op, crop); if (later) c.go(); } }
    if (d.day) { f.jump(Number(d.day)); this.toast(`${dateText(f.day)}.`); }
    const who = f.units.find((m) => tag(m) === d.who);
    if (d.skip) this.skipAhead(Number(d.skip));
    const unit = f.tractors.find((t) => t.id === Number(d.unit));
    if (d.forget && unit) unit.forget(Number(d.forget));
    switch (d.act) {
      case "build": if (b.closest(".board")) this.tab = "Buildings"; this.toggleBuild(); break;
      case "crew": this.tab = "Crew"; this.toggleBuild(true); break;
      case "hire": { const h = f.crew.hire(d.from!); if (h) this.toast(`${h.name} works for you now. They'll take whatever needs a driver.`, "good"); break; }
      case "letGo": { const h = f.crew.hand(Number(d.id)); if (h && this.leaving === h.id) { this.leaving = 0; if (f.crew.letGo(h)) this.toast(`${h.name} has moved on.`); } else this.leaving = h?.id ?? 0; break; }
      case "nextDay": this.toggleSkip(false); c.nextDay(); break;
      case "keysHelp": { const list = this.el.keysHelp!; list.hidden = !list.hidden; b.setAttribute("aria-expanded", String(!list.hidden)); break; }
      case "use": if (unit && building) { c.pick([unit]); c.order({ kind: "use", building: building.id }, later); } break;
      case "letOut": c.trade(false, { cow: 0, yearling: 0, calf: 0 }); break;
      case "hay": if (f.buyHay()) this.toast(`${CATTLE.load} bales stacked by the pasture.`, "good"); break;
      case "autoHay": if (f.herd) f.herd.auto = !f.herd.auto; break;
      case "herd": if (f.herd) { c.pick([]); c.herd = true; const { land, gate } = f.herd; this.stage.goTo(land.x1 - 24, gate.z + 6, Math.min(this.stage.zoom, 60)); } break;
      case "sale": { const b = f.buildings.find((q) => q.kind === "salebarn"); if (b) { c.pick([]); c.building = b; c.show(); this.stage.goTo(b.x, b.z, Math.min(this.stage.zoom, 80)); } break; }
      case "menu": this.toggleMenu(); break;
      case "save": this.save(); break;
      case "fresh": if (this.sure) this.startOver(); else { this.sure = true; this.showSaved(); } break;
      case "go": c.go(); break;
      case "past": this.past = !this.past; break;
      case "log": case "paint": this.open = this.open === d.act ? null : d.act; break;
      case "skip": this.toggleSkip(); break;
      case "sky": this.toggleSky(); break;
      case "test": this.toggleTest(); break;
      case "weather": f.setWeather(f.weather.off); this.toast(f.weather.off ? "Weather off. It stays fair and dry." : "Weather on."); break;
      case "money": f.money += TEST_MONEY; this.toast(`${money(TEST_MONEY)} added.`, "good"); break;
      case "rush": c.finishAll(); break;
      case "speed": this.speed?.test(); break;
      case "home": if (who) c.startHoming(who); break;
      case "see": if (who) this.stage.goTo(who.home.x, who.home.z, Math.min(this.stage.zoom, 45)); break;
      case "follow": if (who instanceof Tractor) { c.pick([who]); this.stage.watch(who, 34); } break;
      case "fetch": if (who && !(who instanceof Tractor)) c.fetchHome(who); break;
      case "bays": { const b = f.buildings.find((q) => this.spare(q) > 0); if (b) { c.pick([]); c.building = b; c.show(); this.stage.goTo(b.x, b.z, Math.min(this.stage.zoom, 55)); } break; }
      case "sell": { const job: Order = { kind: "sell", from: Number(d.id) }, t = c.whoFor((q) => q.can(job), job)!; c.pick([t]); if (t.busy) this.toast(`Added to ${t.name}'s list.`); t.give(job, true); c.wake(); break; }
      case "left": c.turn(-1); break;
      case "right": c.turn(1); break;
      case "cancel": c.cancel(); break;
      case "move": if (building) c.startPlacing(building.kind, building); break;
      case "remove": if (building && f.remove(building)) this.toast(`Taken down. ${money(KINDS[building.kind].price * REFUND)} back.`); break;
      case "swap": if (unit) { const head: Crop = unit.tool!.cuts === "corn" ? "wheat" : "corn"; unit.give({ kind: "swap", head }, later || unit.busy); c.wake(); } break;
      case "todoFuel": case "todoWash": case "todoFix": if (unit) { c.pick([unit]); c.run(d.act === "todoFuel" ? "fuel" : d.act === "todoWash" ? "wash" : "repair", later); } break;
    }
    b.blur();
    this.refresh();
  }

  /** Let days go by, looking over the crops if there's any to watch. */
  private skipAhead(days: number): void {
    const f = this.farm, corn = f.soils.filter((s) => s.stand(f.day)).sort((a, b) => b.field.acres - a.field.acres)[0];
    this.toggleSkip(false);
    if (!f.skip(days)) return;
    if (corn && days > 14 && !f.soils.some((s) => s.at(this.stage.focus.x, this.stage.focus.z) === 2)) { const { poly, center } = corn.field, p = poly.reduce((a, b) => b.z - b.x > a.z - a.x ? b : a); this.stage.goTo(p.x + (center.x - p.x) * 0.25, p.z + (center.z - p.z) * 0.25, 48); }
  }

  /** Buy a machine and go and see it. */
  private buy(w: Ware): void {
    const m = this.farm.buy(w);
    if (!m) return;
    if (m instanceof Tractor) this.ctl.pick([m]); else this.ctl.pickTool(m);
    const tool = WARES[w].tool, on = tool ? -5 : 1.5;
    this.toast(`${m.name} is here. ${w === "trailer" ? "The pickup hauls grain to the elevator with it." : HOW[tool ? RIGS[tool].kind : w === "pickup" ? "truck" : "tractor"]}`, "good");
    this.stage.goTo(m.pose.x + Math.cos(m.pose.h) * on, m.pose.z + Math.sin(m.pose.h) * on, 22);
  }

  /** Bays nobody lives in. */
  private spare(b: Building): number { let n = 0; for (let i = 0; i < KINDS[b.kind].bays; i++) if (!this.farm.bayOwner(b, i)) n++; return n; }

  /** Give a bay to a machine. Whoever had it moves to where that machine was. */
  private assign(b: Building, bay: number, key: string): void {
    const f = this.farm, was = f.bayOwner(b, bay), m = f.units.find((q) => tag(q) === key);
    if (was === m) return;
    // Out of the shed: just in front of it if there's room, or the nearest clear ground.
    if (!m) { if (was) this.ctl.startHoming(was); return; }
    const old = { ...m.home }, shed = f.shedAt(old);
    if (was) was.home = shed ? bayPose(shed, bayAt(shed, old), was.deep) : old;
    m.home = bayPose(b, bay, m.deep);
    if (was && f.whyNotHome(was, was.home)) { this.ctl.startHoming(was); this.toast(`Now find ${was.name} a new home.`); return; }
    this.toast(`${m.name} lives in ${KINDS[b.kind].name.toLowerCase()} bay ${bay + 1} now.${was ? ` ${was.name} took its old spot.` : ""}`, "good");
  }

  /** A few words on the state of a field. */
  private fieldLabel(s: SoilGrid): string {
    const f = this.farm, c = s.stand(f.day), pct = (op: Op): string => `${Math.round(s.progress(op) * 100)}%`;
    if (c) return s.share(1) > 0.003 && !s.share(0) ? `${pct("plant")} planted` : s.progress("harvest") > 0.003 ? `${pct("harvest")} picked` : c.progress >= 1 ? `Ripe ${s.crop}, ${c.moisture.toFixed(0)}% water` : c.height < 0.05 ? "Planted" : f.jobFor(s) === "spray" ? "Weeds are up" : c.height < (s.crop === "corn" ? 0.6 : 9) ? `${cap(s.crop)}, ${Math.round(c.height * 39.4)} inches` : `${cap(s.crop)}, ${(c.height * 3.28).toFixed(0)} feet`;
    return !s.share(0) ? "Ready to plant" : s.share(1) > 0.003 ? `${pct("plow")} worked up` : `${s.field.acres.toFixed(0)} acres`;
  }

  update(real: number): void {
    const f = this.farm, st = this.stage, up = st.zoom > 70;
    this.ctl.tidy();
    f.tractors.forEach((t, i) => {
      const e = this.badges[i]!, p = st.toScreen(st.scratch.set(t.pose.x + Math.cos(t.pose.h), 3.6, t.pose.z + Math.sin(t.pose.h))), text = t.work ? t.work.label : t.unmanned ? "Needs a driver" : t.resting ? t.waiting?.split(". ")[0] ?? "Stopped" : t.rained ? "Waiting to dry out" : waitingOn(f, t)?.text ?? (up ? t.name : "");
      e.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
      e.hidden = !text || t.driving;
      e.classList.toggle("on", this.ctl.picked.includes(t)); e.classList.toggle("working", t.work !== null); e.classList.toggle("bad", t.stalled);
      if (e.children[1]!.textContent !== text) e.children[1]!.textContent = text;
      if (t.work) (e.children[2]!.firstElementChild as HTMLElement).style.width = `${(t.work.done * 100).toFixed(1)}%`;
    });
    // From up high, name the fields.
    const names = this.el.names!, far = st.zoom > 190;
    names.hidden = !far;
    if (far) f.soils.forEach((x, i) => {
      const e = names.children[i] as HTMLElement, p = st.groundToScreen(x.field.center.x, x.field.center.z), text = this.fieldLabel(x);
      e.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
      if (e.lastElementChild!.textContent !== text) e.lastElementChild!.textContent = text;
    });
    const go = this.el.passing!, now = f.passing;
    go.hidden = !now && !this.ctl.rushing;
    if (this.ctl.rushing) { go.children[0]!.textContent = hourText(f.minutes); go.children[1]!.textContent = this.ctl.toMorning ? `${dateText(f.day)}. Playing the day out. Press Esc to stop.` : "Finishing every job. Press Esc to stop."; }
    if (now) { go.children[0]!.textContent = dateText(f.day); go.children[1]!.textContent = `${seasonName(f.day)}, year ${f.year}`; }
    if (f.driver) {
      const v = Math.abs(f.driver.speed), a = -78 + (v / f.driver.spec.roadSpeed) * 140;
      this.el.needle!.setAttribute("transform", `rotate(${Math.min(80, a)} 50 54)`);
      this.el.mph!.textContent = `${(v * 2.237).toFixed(0)} mph`;
    }
    for (const { e, at } of this.praise) { const p = st.groundToScreen(at.x, at.z); e.style.transform = `translate(${p.x}px, ${p.y - 34}px) translate(-50%, -50%)`; }
    this.map.update(this.ctl.picked, real);
    const rate = this.speed?.fps ?? 0, count = rate ? `${Math.round(rate)} fps` : "";
    if (this.el.fps!.textContent !== count) this.el.fps!.textContent = count;
    this.el.fps!.classList.toggle("slow", rate > 0 && rate < st.pace.hz * 0.95);
    this.tick += real;
    if (this.tick > 0.12) this.refresh();
  }

  private set(key: string, html: string): void { const e = this.el[key]!; if (this.pressed || (document.activeElement instanceof HTMLSelectElement && e.contains(document.activeElement))) return; if (e.dataset.html !== html) { e.dataset.html = html; e.innerHTML = html; } }

  refresh(): void {
    this.tick = 0;
    this.showSaved();
    const f = this.farm, c = this.ctl, m = Math.floor(f.minutes), h = Math.floor(m / 60), one = c.picked.length === 1 ? c.picked[0]! : null;
    this.set("date", `${dateText(f.day)}, year ${f.year}`);
    if (this.skipping) this.set("skip", this.skipPanel());
    if (this.testing) this.set("test", this.testPanel());
    this.set("skyBtn", `${skyIcon(this.skyKind(f.sky))}<b>${Math.round(f.sky.temp)}°</b><span>${skyText(f.sky)}</span>`);
    if (this.skyOpen) this.set("sky", this.skyPanel());
    this.set("clock", `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`);
    this.set("cash", money(f.money));
    for (const b of document.querySelectorAll<HTMLElement>("[data-speed]")) b.classList.toggle("on", Number(b.dataset.speed) === c.speed);
    for (const b of this.el.build!.querySelectorAll<HTMLButtonElement>("[data-build]")) { b.classList.toggle("on", c.placing?.kind === b.dataset.build); b.classList.toggle("dear", f.money < KINDS[b.dataset.build as BuildKind].price); }
    for (const b of this.el.build!.querySelectorAll<HTMLButtonElement>("[data-buy]")) { const w = b.dataset.buy as Ware, no = f.whyNotBuy(w), all = f.owned(w) >= WARES[w].most; b.classList.toggle("dear", no !== null && !all); b.classList.toggle("owned", all); b.title = no ?? ""; b.querySelector("em")!.textContent = all ? `You own ${WARES[w].most}` : money(WARES[w].price); }
    for (const e of this.el.build!.querySelectorAll<HTMLElement>("[data-list]")) e.hidden = e.dataset.list !== this.tab;
    for (const e of this.el.build!.querySelectorAll<HTMLElement>("[data-tab]")) { e.classList.toggle("on", e.dataset.tab === this.tab); e.setAttribute("aria-selected", String(e.dataset.tab === this.tab)); }
    if (this.building && this.tab === "Cattle") this.set("cattle", this.saleCard());
    if (this.building && this.tab === "Crew") this.set("crew", this.crewPanel());
    this.el.nextBtn!.classList.toggle("on", c.toMorning);

    this.el.card!.hidden = !c.picked.length && !c.building && !c.field && !c.tool && !c.herd;
    this.el.solo!.hidden = !one;
    for (const k of ["log", "paint"] as const) { const shown = one !== null && this.open === k; this.el[`${k}Fold`]!.hidden = !one; this.el[`${k}Fold`]!.setAttribute("aria-expanded", String(shown)); this.el[k]!.hidden = !shown; }
    if (one) {
      const name = this.el.name as HTMLInputElement;
      if (document.activeElement !== name && name.value !== one.name) name.value = one.name;
      this.set("model", `${one.model} · ${num(one.hours)} hours`);
      if (this.open === "log") this.set("log", [...one.log].reverse().map((l) => `<li><b>${l.year < 0 ? `${-l.year} years back` : l.year === 0 ? "Last spring" : `Year ${l.year}, ${dateText(l.day)}`}</b> ${esc(l.text)} <i>${num(l.hours)} h</i></li>`).join(""));
      if (this.open === "paint") this.set("paint", `<div class="paints">${PAINTS.map(([p, n]) => `<button data-paint="${p}" style="--c:${p}" title="${n}" aria-label="${n}"${f.money < PRICES.paint ? " disabled" : ""}${one.paint === p ? ' class="on"' : ""}></button>`).join("")}</div><p class="model">${money(PRICES.paint)}, done in the shop. Takes the rust off too.</p>`);
    }
    this.set("any", one ? this.unitCard(one) : c.picked.length ? this.groupCard() : c.tool ? this.toolCard(c.tool) : c.building ? this.buildingCard() : c.field ? this.fieldCard() : c.herd && f.herd ? this.herdCard() : "");
    const field = !c.picked.length && !c.tool && !c.building ? c.field : null, showPast = field !== null && this.past;
    this.set("pick", field ? this.planPick() : ""); this.set("go", field ? this.planGo() + this.facts : "");
    this.el.pastFold!.hidden = !field; this.el.pastFold!.setAttribute("aria-expanded", String(showPast)); this.el.past!.hidden = !showPast;
    if (showPast) this.set("past", this.fieldPast(field!));
    // The board holds still while a job is being checked off, and what's to do holds still while the mouse is on it.
    if (performance.now() > this.savor) {
      const over = this.el.todo!.matches(":hover"), now = `${c.speed} ${f.finished.length} ${f.tractors.map((t) => `${t.version}${t.name}${t.driving}`).join()}`;
      // Twice a second is plenty for the times, unless the orders or speed just changed.
      if ((this.jobsIn -= 0.12) <= 0 || now !== this.jobsFor) { if (!over || now !== this.jobsFor) this.set("jobs", this.jobs()); this.jobsIn = 0.5; this.jobsFor = now; }
      this.set("todo", this.todo());
      this.set("done", doneList(f.finished, (q) => f.ago(q)));
      const today = f.finished.filter((q) => !f.ago(q)).length;
      this.set("tally", today ? `${tick}${today} today` : "");
    }
    if (this.menu) this.showMenu();

    this.el.dash!.hidden = !f.driver;
    if (f.driver) this.set("keys", this.keys(f.driver));
    const p = c.placing;
    this.el.placing!.hidden = !p;
    if (p) this.set("placing", `<div class="keys"><span><b>${p.who ? `A home for ${esc(p.who.name)}` : KINDS[p.kind].name}</b>${p.who || p.moving ? "" : money(KINDS[p.kind].price)}</span><span class="${p.why ? "no" : ""}">${p.why ?? (p.who ? (f.shedAt(p.at) ? "Click to give it this bay." : "Click a bay or open ground. The arrow is the front.") : "Click to place it. The arrow is the front.")}</span></div><div class="acts"><button data-act="left" title="Turn left (Shift R)">⟲</button><button data-act="right" title="Turn right (R)">⟳</button><button data-act="cancel">Cancel</button></div>`);
  }

  // ---- Who works here ----------------------------------------------------------

  private skills(h: Hand): string { return SKILL_IDS.map((k) => `<div title="${SKILLS[k].note}">${this.gauge(SKILLS[k].name, h.skills[k] / 5, howGood(h.skills[k]), 0)}</div>`).join(""); }
  /** Everyone who works for you, then who's looking for work. */
  private crewPanel(): string {
    const f = this.farm, { crew } = f, wage = (h: Hand): string => `$${h.wage.toFixed(2)} an hour`, habit = (h: Hand): string => h.habit ? `<p class="model"><b>${HABITS[h.habit].name}.</b> ${HABITS[h.habit].note}.</p>` : "";
    const doing = (h: Hand): string => { const t = crew.seat(h); return !t ? "Nothing to do" : t.driving ? `Driving ${t.name}` : `${t.name}: ${this.status(t)}`; };
    const mine = crew.hands.map((h) => `<li class="hand"><header><b>${esc(h.name)}</b><em>${crew.isYou(h) ? "Works for nothing" : wage(h)}</em></header><p class="model">${esc(doing(h))}</p>${this.skills(h)}${habit(h)}
      <label class="bay"><b>Drives</b><select data-rides="${h.id}" aria-label="What ${esc(h.name)} drives"><option value="">whatever needs it</option>${f.tractors.map((t) => `<option value="${t.id}"${h.rides === t.id ? " selected" : ""}>${esc(t.name)} first</option>`).join("")}</select></label>
      ${crew.isYou(h) ? "" : `<div class="acts"><span class="model">${h.hours >= 0.1 ? `${h.hours.toFixed(1)} hours so far, ${money(h.paid)}` : "Hasn't started yet"}</span><button data-act="letGo" data-id="${h.id}"${this.leaving === h.id ? ' class="danger"' : ""}>${this.leaving === h.id ? "Sure?" : "Let go"}</button></div>`}</li>`);
    const others = crew.looking.map((h) => { const no = crew.whyNotHire(h); return `<li class="hand"><header><b>${esc(h.name)}</b><em>${wage(h)}</em></header>${this.skills(h)}${habit(h)}<button class="main" data-act="hire" data-from="${h.from}"${no ? " disabled" : ""}>${no ?? `Hire for ${money(crew.fee(h))}`}</button></li>`; });
    return `<p class="model">Every machine needs a driver. People are paid for the hours they work, stop at dark, and get better with practice.</p><h2>Your crew</h2><ul>${mine.join("")}</ul><h2>Looking for work</h2><p class="model">New people come by every month. Bringing one on costs 20 hours of their pay, once.</p><ul>${others.join("") || "<li>Nobody else this month.</li>"}</ul>`;
  }

  // ---- Cards ------------------------------------------------------------------

  private status(t: Tractor): string {
    return waitingOn(this.farm, t)?.text ?? doing(this.farm, t);
  }

  private gauge(label: string, v: number, note: string, low = 0.25, extra = ""): string {
    return `<div class="gauge"><label>${label}</label><i><b style="width:${Math.round(v * 100)}%"${v < low ? ' class="low"' : ""}></b></i>${extra || `<span>${note}</span>`}</div>`;
  }

  private commands(all: Tractor[]): string {
    const b = (cmd: Command, text: string, key: string, on = false): string => `<button data-cmd="${cmd}" title="${text} (${key}). Hold Shift to add it to the list."${on ? ' class="on"' : ""}><kbd>${key}</kbd>${text}</button>`;
    // One machine on its own has its parking in the lines below instead.
    const one = all[0]!, many = all.length > 1, load = all.some((t) => (t.tool?.grain ?? 0) > 0.5), out = [all.some((t) => !t.truck) ? b("field", all.some((t) => t.combine) ? "Harvest" : "Field work", "P", this.ctl.choosing) : "", b("fuel", "Refuel", "R"), b("wash", "Wash", "C"), b("repair", "Repair", "T"), many ? b("home", "Go home", "G") : "", load || one.combine ? b("unload", "Unload", "U") : !one.towing ? b("hitch", "Hitch", "H") : many ? b("stow", "Put away", "H") : "", b("drive", one.driving ? "Hand back" : "Drive", "F"), b("stop", "Stop", "X")];
    return `<div class="cmds">${out.join("")}</div>`;
  }

  private unitCard(t: Tractor): string {
    const clean = Math.max(0, 1 - t.dirt.level / 0.75), out: string[] = [];
    const wait = waitingOn(this.farm, t), { on = null, why = null } = wait ?? {};
    out.push(`<p class="status">${esc(this.status(t))}</p>`);
    if (why || (wait && t.idled > 120 && !t.rainedOff)) out.push(`<p class="model">${esc(why ?? "")}${wait && t.idled > 120 && !t.rainedOff ? ` Waiting ${span(t.idled)} so far.` : ""}</p>`);
    if (on) out.push(`<button class="quiet" data-act="follow" data-who="${tag(on)}" title="Pick ${esc(on.name)} and go to it">Show me ${esc(on.name)}</button>`);
    if (t.hand) out.push(`<p class="model">${this.farm.crew.isYou(t.hand) ? "You're in the seat" : `${esc(t.hand.name)} is driving`}${t.hand.habit ? `. ${HABITS[t.hand.habit].name}` : ""}.</p>`);
    if (t.stalled) out.push(`<button class="main" data-cmd="rescue">Carry out a can of fuel · ${money(PRICES.fuelCan)}</button>`);
    out.push(this.gauge("Fuel", t.fuel / t.spec.tankGal, `${t.fuel.toFixed(0)} gal`, 0.15), ...(t.truck ? [this.gauge("Bed tank", t.bed / BED_TANK, `${t.bed.toFixed(0)} gal`, 0)] : []), this.gauge("Clean", clean, clean > 0.95 ? "Spotless" : clean > 0.6 ? "Dusty" : clean > 0.3 ? "Muddy" : "Caked"));
    if (t.tool?.room) out.push(this.gauge(t.combine ? "Tank" : cap(t.tool.rig.name.split(" ").pop()!), t.tool.grain / t.tool.room, `${num(t.tool.grain)} bu${t.tool.grain > 0.5 ? ` ${t.tool.crop}` : ""}`, 0));
    out.push(`<div class="parts">${PART_IDS.map((p) => { const v = t.condition(p), i = PART_INFO[p]; return v === null ? "" : `<div title="${i.effect}">${this.gauge(i.name, v, `${Math.round(v * 100)}%`, 0.25, v < 0.5 ? `<button class="fix" data-fix="${p}" title="${i.job}">Fix ${money(i.price)}</button>` : "")}</div>`; }).join("")}</div>`);
    if (t.tool?.kind === "stock") out.push(this.gauge("Aboard", t.tool.stock.length / CATTLE.aboard, `${t.tool.stock.length} of ${CATTLE.aboard}`, 0));
    if (t.combine) { const other = CROPS[t.tool!.cuts === "corn" ? "wheat" : "corn"], due = t.has((o) => o.kind === "swap"); out.push(`<div class="live"><button class="quiet" data-act="swap" data-unit="${t.id}"${due ? " disabled" : ""} title="Done in the shop. It also swaps by itself when it's sent to cut ${other.name}."><b>${due ? "Going to swap headers" : `Swap to the ${other.head}`}</b><span>${cap(CROPS[t.tool!.cuts].head)} on now</span></button></div>`); }
    out.push(this.commands([t]), `<div class="homes">${this.homeRow(t)}${t.towing ? this.homeRow(t.towing) : ""}</div>`);
    return out.join("");
  }

  /** One line for a machine: what it is and where it lives, a look at its home, and parking it there. */
  private homeRow(m: Unit): string {
    const who = tag(m), f = this.farm, t = m instanceof Tractor ? m : null, by = m instanceof Tractor ? null : m.by, there = f.atHome(m) && !t?.busy && !t?.towing;
    const send = t ? 'data-cmd="home"' : by ? 'data-cmd="stow"' : `data-act="fetch" data-who="${who}"`, key = t ? " (G)" : by ? " (H)" : "";
    const what = t?.towing ? `Put the ${t.towing.name.toLowerCase()} away, then park at home` : t ? "Park at home" : "Park it at its home";
    return `<div class="home"><button data-act="home" data-who="${who}" title="Pick a new home for it"><b>${esc(m.name)}</b><em>Change</em><span>${f.homeName(m)}</span></button><button data-act="see" data-who="${who}" title="Look at its home">Show home</button><button ${send}${there ? " disabled" : ""} title="${there ? "It's home already" : `${what}${key}`}">${there ? "Parked" : "Park"}</button></div>`;
  }

  /** A tool standing on its own. */
  private toolCard(p: Tool): string {
    const f = this.farm, home = f.atHome(p), out = [`<h1>${esc(p.name)}</h1><p class="status">${home ? "In its place" : "Not in its place"}${f.shedAt(p.pose) ? ", under cover" : ""}</p>`];
    if (p.room) out.push(this.gauge(cap(p.grain > 0.5 ? p.crop : "Grain"), p.grain / p.room, `${num(p.grain)} bu`, 0));
    if (p.kind === "plow") out.push(this.gauge("Shares", p.shares, `${Math.round(p.shares * 100)}%`));
    out.push(this.homeRow(p), `<p class="model">It gets hitched by itself when a job needs it, and comes back here when it's put away. ${this.ctl.farm.shedAt(p.home) ? "" : "Paint fades out in the weather."}</p>`);
    return out.join("");
  }

  private groupCard(): string {
    const all = this.ctl.picked;
    return `<h1>${all.length} machines</h1><ul class="rows">${all.map((t) => `<li><button data-pick="${this.farm.tractors.indexOf(t)}"><b>${esc(t.name)}</b><span>${esc(this.status(t))}</span></button></li>`).join("")}</ul>${this.commands(all)}`;
  }

  private buildingCard(): string {
    const f = this.farm, b = this.ctl.building!, k = KINDS[b.kind], out = [`<h1>${k.name}</h1>`];
    if (k.bays) {
      out.push(`<ul class="rows">${Array.from({ length: k.bays }, (_, i) => { const { tractor, tool } = f.inBay(b, i), who = [tractor && esc(tractor.name), tool?.name].filter(Boolean).join(" and "), owner = f.bayOwner(b, i);
        return `<li class="bay${who ? "" : " empty"}"><b>Bay ${i + 1}</b><span>${who ? `${who} inside` : "Empty now"}</span><label>Home of <select data-bay="${i}" data-id="${b.id}"><option value="">nobody</option>${f.units.filter((m) => m.fits).map((m) => `<option value="${tag(m)}"${m === owner ? " selected" : ""}>${esc(m.name)}</option>`).join("")}</select></label></li>`;
      }).join("")}</ul>`);
      const free = f.tractors.filter((t) => f.shedAt(t.pose) !== b && f.freeBay(b, t) !== null);
      if (free.length) out.push(`<label class="bay"><b>Park one inside now</b><select data-park="1" data-id="${b.id}" aria-label="Park one inside now"><option value="">Choose</option>${free.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</select></label>`);
      out.push('<p class="model">Pick who lives in each bay. They come back to it when they go home. Paint doesn\'t fade under a roof.</p>');
    } else if (b.kind === "salebarn") out.push(this.saleCard());
    else if (k.service === "grain") {
      const crop = b.crop ?? "corn", now = price(f.day, crop), have = b.grain ?? 0, best = (c: Crop): string => `It usually peaks in ${c === "corn" ? "early July" : "February"}, near $${price(CROPS[c].peakDay, c).toFixed(2)}.`;
      if (b.kind === "elevator") out.push(`${(["corn", "wheat"] as const).map((c) => `<p class="status">${cap(c)}: $${price(f.day, c).toFixed(2)} a bushel</p><p class="model">${best(c)}</p>`).join("")}<p class="model">Pays when you dump.</p>${f.sold > 50 ? `<p class="model">You've sold ${num(f.sold)} bushels here.</p>` : ""}<p class="model">Pick a loaded wagon or combine and right-click here to sell.</p>`);
      else out.push(this.gauge(have > 1 ? cap(crop) : "Empty", have / k.room!, `${num(have)} bu`, 0), `<p class="model">Holds ${num(k.room!)} bushels of one crop at a time.${have > 1 ? ` What's in it is worth ${money(have * now)} now. ${cap(crop)} is $${now.toFixed(2)} a bushel today. ${best(crop)}` : ""}</p>${have > 1 ? `<button class="main" data-act="sell" data-id="${b.id}">Haul it to the elevator</button>` : ""}`);
    } else out.push(`<p class="model">${k.service === "fuel" ? `Diesel at $${PRICES.fuelPerGal.toFixed(2)} a gallon.` : k.service === "wash" ? "Washing is free." : "Repairs and paint happen here."}</p>${this.sendList(b)}`);
    if (!b.fixed) out.push(`<div class="acts"><button data-act="move" data-id="${b.id}">Move or turn</button><button data-act="remove" data-id="${b.id}">Take down · ${money(k.price * REFUND)} back</button></div>`);
    return out.join("");
  }

  /** Who could do with a visit to a tank, wash pad or shop, neediest first. */
  private sendList(b: Building): string {
    const s = KINDS[b.kind].service, f = this.farm, dirt = (t: Tractor): number => Math.min(1, t.dirt.level / 0.75);
    const all = f.tractors.map((t) => { const worn = this.ctl.worn(t); return s === "fuel" ? { t, need: 1 - t.fuel / t.spec.tankGal, note: `${t.fuel.toFixed(0)} of ${t.spec.tankGal} gallons` } : s === "wash" ? { t, need: dirt(t), note: dirt(t) > 0.7 ? "Caked" : dirt(t) > 0.4 ? "Muddy" : "Dusty" } : { t, need: worn.length, note: `${worn.map((p) => PART_INFO[p].name).join(", ")}, ${money(worn.reduce((n, p) => n + PART_INFO[p].price, 0))}` }; }).filter((q) => q.need > 0.05).sort((p, q) => q.need - p.need);
    if (!all.length) return `<p class="status">${s === "fuel" ? "Everyone's full" : s === "wash" ? "Everyone's clean" : "Everyone's in good shape"}</p>`;
    return `<ul class="rows">${all.map(({ t, note }) => `<li><button data-act="${s === "fuel" || s === "wash" ? "use" : "todoFix"}" data-id="${b.id}" data-unit="${t.id}"><b>${s === "fuel" ? "Refuel" : s === "wash" ? "Wash" : "Repair"} ${esc(t.name)}</b><span>${note}</span></button></li>`).join("")}</ul>`;
  }

  /** One line for picking how many of a kind: fewer, how many, more. */
  private lotRow(deal: "sell" | "buy", g: Group, most: number, note: string): string {
    const n = this.lot[deal][g] = Math.min(this.lot[deal][g], Math.max(0, most)), b = (by: number, mark: string, off: boolean): string => `<button data-lot="${deal}" data-group="${g}" data-by="${by}"${off ? " disabled" : ""} aria-label="${by > 0 ? "One more" : "One fewer"}">${mark}</button>`;
    return `<li class="lot"><b>${cap(GROUPS[g].many)}</b><span>${note}</span>${b(-1, "−", n <= 0)}<i>${n}</i>${b(1, "+", n >= most)}</li>`;
  }

  /** The cattle: how they are, their hay, and picking some to sell. */
  private herdCard(): string {
    const f = this.farm, h = f.herd!, n = h.count(), green = season(f.day).green, need = h.needs(green), winter = h.needs(0), days = need ? (h.hay * CATTLE.bale) / need : 0, all = Object.values(n).reduce((a, b) => a + b, 0), lot = this.lot.sell, picked: Cow[] = [];
    const out = [`<h1>Cattle</h1><p class="status">${cap(herdText(n))}</p>`, this.gauge("Hay", h.hay / CATTLE.room, `${h.hay < 1 && h.hay > 0 ? "Under 1" : Math.floor(h.hay)} bales`, need ? 0.12 : 0)];
    out.push(`<p class="model">${!all ? "Buy some at the sale barn, down the road to the west." : need < CATTLE.bale * 0.05 ? `There's grass enough for them all now. In winter they'd eat ${(winter / CATTLE.bale).toFixed(1)} bales a day` + "." : `They're eating ${(need / CATTLE.bale).toFixed(1)} bales a day. That's ${days < 1 ? "less than a day's" : `about ${Math.round(days)} days'`} worth.${green > 0.8 ? ` There are too many for the grass to feed.` : ""}`}</p>`);
    const no = f.whyNotHay();
    out.push(`<div class="acts"><button data-act="hay"${no ? ` disabled title="${no}"` : ""}>Buy ${CATTLE.load} bales · ${money(CATTLE.loadPrice)}</button><button data-act="autoHay" class="${h.auto ? "on" : ""}" title="Has a load brought whenever it runs low">Reorder by itself: ${h.auto ? "on" : "off"}</button></div>`);
    if (all) {
      const rows = (["cow", "yearling", "calf"] as const).filter((g) => n[g]).map((g) => { const lb = h.cows.filter((c) => c.group === g).reduce((s, c) => s + c.weight, 0) / n[g]; return this.lotRow("sell", g, n[g], `${num(lb)} lb, ${money(sells(g, lb, f.year, f.day))} each`); });
      for (const g of ["cow", "yearling", "calf"] as const) picked.push(...h.choose(g, lot[g]));
      out.push(`<h2>Sell some</h2><ul class="lots">${rows.join("")}</ul>`);
      if (picked.length) out.push(`<button class="main" data-trade="sell">Haul to the sale · about ${money(picked.reduce((s, c) => s + sells(c.group, c.weight, f.year, f.day), 0))}</button>`);
      out.push(`<p class="model">Calves are worth more the longer they grow. At ${num(CATTLE.grown)} pounds they join the cows, who each have a calf every spring.</p>`);
    }
    out.push('<div class="acts"><button data-act="sale">Go to the sale barn</button></div>');
    return out.join("");
  }

  private saleCard(): string {
    const f = this.farm, h = f.herd;
    if (!h) return '<p class="model">You have no open ground for a pasture.</p>';
    const space = CATTLE.most - h.cows.length - f.coming, lot = this.lot.buy, cost = lot.cow * buys("cow", f.year, f.day) + lot.calf * buys("calf", f.year, f.day);
    const rows = [this.lotRow("buy", "cow", space - lot.calf, `Due in spring, ${money(buys("cow", f.year, f.day))}`), this.lotRow("buy", "calf", space - lot.cow, `${LOTS.calf} lb, ${money(buys("calf", f.year, f.day))}`)];
    return `<p class="status">Room for ${space} more in the pasture</p><h2>Buy some</h2><ul class="lots">${rows.join("")}</ul>${cost ? `<button class="main" data-trade="buy"${cost > f.money ? ' disabled title="Not enough money"' : ""}>Bring them home · ${money(cost)}</button>` : ""}<p class="model">A tractor or pickup fetches them with the stock trailer, ${CATTLE.aboard} at a time. Prices move every week. Calves are cheapest in fall and bring the most in spring.</p><div class="acts"><button data-act="herd">Your cattle</button></div>`;
  }

  /** A field: how it's doing, what the numbers are, and the jobs it's ready for. */
  private fieldCard(): string {
    const f = this.farm, s = this.ctl.field!, on = f.tractors.filter((t) => t.field === s).map((t) => esc(t.name)), c = s.stand(f.day), crop = f.cropFor(s), rules = CROPS[crop], { acres } = s.field;
    const out = [`<h1>${s.field.name}</h1><p class="model">${acres.toFixed(1)} acres${c ? ` of ${s.crop}` : ""}${on.length ? `. ${on.join(" and ")} on it now` : ""}</p>`], facts: [string, string][] = [], date = (d: number): string => dateText(Math.round(d));
    out.push(`<p class="status">${esc(c ? f.outlook(s)! : !s.share(0) ? "Worked up and ready to plant" : s.share(1) > 0.003 ? `${Math.round(s.progress("plow") * 100)}% worked up` : `Bare ${s.crop} stubble`)}</p>`);
    if (c && c.progress < 1) out.push(this.gauge("Growth", c.progress, `${Math.round(c.progress * 100)}%`, 0));
    out.push(this.gauge("Nitrogen", Math.min(1, s.nitrogen / rules.feed), `${Math.round(s.nitrogen)} lb`, 0.6));
    const gain = Math.round(s.gain(crop) * 100), last = s.past.at(-1), other: Crop = s.grew === "corn" ? "wheat" : "corn";
    facts.push(["Fertilizer", gain > 0 && c && f.whyNot("feed", s, crop) ? `Too late to add any. Going short cost it ${Math.round((1 - s.feeds()) * 100)}%` : gain > 0 ? `${cap(crop)} wants ${rules.feed} pounds an acre. Fertilizing would add ${gain}%.` : `All the nitrogen ${crop} wants`]);
    if (c) {
      const weeds = weedy(c.progress, s.crop) * (1 - s.progress("spray")), lost = Math.round(s.weeds(f.day) * 100), { from, to } = f.sprayDays(s), clean = s.done("spray"), late = Math.round((1 - timely(s.planted, s.crop)) * 100);
      if (c.progress < 1 && weeds > 0.02) out.push(this.gauge("Weeds", weeds, weeds < 0.4 ? "Coming" : weeds < 0.8 ? "Thick" : "Choking", weeds < 0.4 ? 0 : 2));
      facts.push(["Weeds", `${clean ? `Sprayed${s.when.spray ? ` ${date(s.when.spray)}` : ""}` : f.day < from ? `None yet. They'll be up ${dateText(from)}` : f.day <= to ? `Spray by ${dateText(to)}, or they'll take up to ${Math.round(rules.spray.worst * (1 + 0.6 * s.rough) * 100)}%` : "Too late to spray"}${lost ? `. They've cost it ${lost}%` : ""}`]);
      facts.push(["Planted", `${date(s.planted)}${late > 0 ? `, which cost it ${late}%` : ", right on time"}. After ${s.after}${s.rotates(s.crop) ? `, so it yields ${BONUS}` : ""}`]);
      const all = (c.progress < 1 ? f.onCourse(s) : f.yield(s)) * acres * s.share(2), worth = money(all * price(f.day, s.crop));
      if (c.progress < 1) { if (s.ripe) facts.push(["On course", `${num(all)} bushels, worth ${worth} today`]); }
      else facts.push(["Standing", `${num(all)} bushels, worth ${worth} today`], ["Timing", f.day >= rules.fallsFrom ? `${s.crop === "corn" ? "Stalks are going down" : "The heads are shattering"}, so it loses a little every day` : c.moisture > rules.dry ? `Too wet to sell at full weight. Best at ${rules.dry}% water, ${date(dryDay(s.planted, s.crop)!)}` : `Dry. Get it in before ${s.crop === "corn" ? "the stalks go down in November" : "the heads shatter in September"}`]);
    } else {
      facts.push(["Last grew", `${cap(s.grew)}${last ? `, ${Math.round(last.each)} bushels an acre` : ""}. ${cap(other)} would yield ${BONUS}`]);
      if (f.day <= rules.plantTo) facts.push(["Planting", (["wheat", "corn"] as const).filter((q) => f.day <= CROPS[q].plantTo).map((q) => `${cap(q)} ${dateText(CROPS[q].bestFrom)} to ${dateText(CROPS[q].bestTo)}`).join(", ")]);
    }
    const jobs = this.ctl.steps(s), next = jobs.find((j) => !j.no && j.done === null), wet = next && f.tooWet(next.op);
    if (next) facts.push(["Ground", wet ? `${wet}. Fit ${f.dryBy(next.op, true)}` : "Dry enough to work"]);
    this.facts = `<dl class="facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>`;
    const { plan } = this.ctl, lined = plan ? [{ op: plan.op, crop: plan.crop, tool: plan.tool }, ...plan.then] : [];
    if (jobs.length) out.push(`<h2>Jobs</h2><div class="steps">${jobs.map((j) => {
      const n = lined.findIndex((q) => q.op === j.op && (q.op !== "plant" || q.crop === j.crop)), q = lined[n], who = f.tractors.filter((t) => j.done === null && this.ctl.placeOf(t, s, j) >= 0);
      const note = `${stepNote(this.ctl, s, j)}${who.length ? `. ${who.map((t) => t.name).join(" and ")} ${who.length > 1 ? "have" : "has"} it` : ""}`;
      return this.stepRow(j, note, n >= 0 ? number(n + 1) : j.done !== null ? tick : who.length ? ring(j.after ? 0 : s.progress(j.op)) : ring(), n >= 0, j.no !== null || j.done !== null, q && plan?.who ? toolChoice(this.ctl, plan.who, q, q.tool ?? this.ctl.toolsFor(plan.who, toolFor(q.op, q.crop))[0] ?? null) : "");
    }).join("")}</div>`);
    return out.join("");
  }

  /** The numbers behind a field, which go under its jobs. */
  private facts = "";

  /** Picking who does a job, and with what. */
  private planPick(): string {
    const f = this.farm, c = this.ctl, p = c.plan, s = c.field;
    if (!p || !s) return "";
    const kind = toolFor(p.op, p.crop), reap = p.op === "harvest", list = (label: string, key: string, options: string): string => `<label class="bay"><b>${label}</b><select data-plan="${key}">${options}</select></label>`;
    const option = (v: number | string, text: string, on: boolean, off = false): string => `<option value="${v}"${on ? " selected" : ""}${off ? " disabled" : ""}>${esc(text)}</option>`;
    const state = (t: Tractor): string => t.stalled ? "out of fuel" : t.driving ? "you're driving it" : t.busy ? "busy" : "free", onIt = (t: Tractor): boolean => t.has((o) => o.kind === p.op && "field" in o && o.field === s.field.id);
    const who = f.tractors.filter((t) => reap ? t.combine : t.works), out: string[] = [];
    if (p.op === "feed" && !p.then.length && !s.share(2)) out.push(list("For", "crop", (["corn", "wheat"] as const).map((q) => option(q, `${cap(q)}, ${CROPS[q].feed} lb an acre`, q === p.crop, f.whyNot("feed", s, q) !== null)).join("")));
    if (p.who && !reap) out.push(`<h2>Who does it</h2><div class="picks">${who.map((t) => { const can = [p, ...p.then].every((q) => c.toolsFor(t, toolFor(q.op, q.crop)).length > 0); return `<button data-driver="${t.id}" class="${t === p.who ? "on" : ""}" aria-pressed="${t === p.who}"${can && !(onIt(t) && t !== p.who) ? "" : " disabled"}><i>${t.id}</i><b>${esc(t.name)}</b><span>${can ? onIt(t) ? "on it already" : state(t) : "can't pull that"}</span></button>`; }).join("")}</div>`);
    if (!p.who) return `${out.join("")}<p class="model">${who.some((t) => c.toolsFor(t, kind).length) ? "Everyone who could is already on it." : `None of your tractors can pull a ${TOOLS[kind].name}.`}</p>`;
    if (reap) out.push(list("Combine", "who", who.map((t) => option(t.id, `${t.name}, ${state(t)}`, t === p.who)).join("")));
    if (!f.crew.free) out.push(list("Driver", "by", option("", "Whoever's best", p.by === null) + f.crew.hands.map((h) => option(h.id, `${h.name}, ${howGood(h.skills[reap ? "harvest" : "field"]).toLowerCase()}${f.crew.seat(h) ? ", busy" : ""}`, h.id === p.by)).join("")));
    if (reap) for (const w of f.tools.filter((q) => q.kind === "wagon" && !q.rig.truck)) {
      const by = p.carts.get(w.id), pull = f.tractors.filter((t) => t.works && t.pulls(w));
      out.push(list(esc(w.name), `cart${w.id}`, option("", "stays home", by === undefined) + pull.map((t) => option(t.id, `${t.name}, ${state(t)}`, t.id === by)).join("")));
    }
    return out.join("");
  }

  /** What a job being set up will take, and the button to send them. */
  private planGo(): string {
    const f = this.farm, c = this.ctl, p = c.plan, s = c.field, all = c.orders, first = all[0];
    if (!p || !s || !first) return "";
    const { t, o } = first, reap = p.op === "harvest", going = reap ? forecast(t, [o], 1, all.length - 1) : forecast(t, all.map((q) => q.o)), wait = t.busy ? forecast(t).seconds : 0, dollars = reap ? 0 : [p, ...p.then].reduce((n, q) => n + (q.op === "feed" ? s.unfed(q.crop) : q.op === "plant" && s.next === "plow" ? 1 : s.left(q.op)) * s.field.acres * s.costOf(q.op, q.crop), 0), wet = f.tooWet(p.op), note: string[] = [];
    const mates = f.tractors.filter((q) => q !== t && q.field === s && q.op === p.op);
    note.push(`About ${span(going.seconds)}${wait > 30 ? `, after ${span(wait)} of other jobs` : ""}${mates.length ? `, sharing with ${mates.map((q) => esc(q.name)).join(" and ")}` : ""}.`);
    if (dollars > 1) note.push(`${p.then.length ? "What it takes" : p.op === "feed" ? "Fertilizer" : p.op === "spray" ? "Spray" : "Seed"} comes to ${money(dollars)}${dollars > f.money ? ", more than you have" : ""}.`);
    if (going.wages >= 1) note.push(`Wages come to ${money(going.wages)}.`);
    if (going.legs.some((l) => l.dark > 3600 * 3)) note.push("It won't be done by dark, so it'll carry on in the morning.");
    if (reap && t.tool!.cuts !== s.crop) note.push(`That includes putting on the ${CROPS[s.crop].head}.`);
    if (reap && all.length === 1) note.push("With nobody hauling, it drives each tankful in itself.");
    if (wet) note.push(`${wet}, so it'll wait until ${f.dryBy(p.op, true)}.`);
    return `<p class="model">${note.join(" ")}</p><button class="main" data-act="go">${t.busy ? `Add to ${esc(t.name)}'s list` : p.then.length ? `Start ${p.then.length + 1} jobs with ${esc(t.name)}` : `Send ${esc(t.name)}`}</button>`;
  }

  /** What's been done to a field this season, and how the ones before went. */
  private fieldPast(s: SoilGrid): string {
    const done = (Object.entries(s.when) as [Op, number][]).map(([op, day]) => `${OPS[op].past} ${dateText(day)}`), out: string[] = [];
    if (done.length) out.push(`<li><b>This season</b> ${cap(done.join(", "))}.${s.spent > 1 ? ` ${money(s.spent / s.field.acres)} an acre put into it.` : ""}</li>`);
    for (const y of [...s.past].reverse()) {
      const net = (y.worth - y.spent) / s.field.acres, why = [y.rotated ? "Followed a different crop." : "", y.fed < 0.97 ? `Had ${Math.round(y.fed * 100)}% of the nitrogen it wanted.` : "", y.weeds > 0.005 ? `Weeds took ${Math.round(y.weeds * 100)}%.` : ""].filter(Boolean).join(" ");
      out.push(`<li><b>Year ${y.year}, ${y.crop}</b> ${y.lost ? "Lost to winter." : `${Math.round(y.each)} bushels an acre, ${net < 0 ? `a loss of ${money(-net)}` : money(net)} an acre after seed, fertilizer and spray.`} <i>In ${dateText(y.planted)}${y.lost ? "" : `, off ${dateText(y.cut)}`}. ${why}</i></li>`);
    }
    return out.join("") || "<li>Nothing yet. Each harvest gets written down here.</li>";
  }

  private skyKind(s: Sky): Kind | "partly" | "night" {
    if (s.storm > 0.15 && s.rain > 0.02) return "storm";
    if (s.rain > 0.005) return "rain";
    if (s.flakes > 0.03) return "snow";
    const hour = this.farm.minutes / 60;
    return s.fog > 0.35 ? "fog" : s.cloud > 0.6 ? "cloudy" : hour < 5.8 || hour > 19.2 ? "night" : s.cloud > 0.2 ? "partly" : "clear";
  }

  /** The weather now, what it means for the fields, and the days ahead. */
  private skyPanel(): string {
    const f = this.farm, s = f.sky, w = f.weather, op = f.soils.some((q) => q.isRipe(f.day)) ? "harvest" : f.soils.some((q) => q.next === "plant") ? "plant" : f.soils.some((q) => f.jobFor(q) === "spray") ? "spray" : "plow";
    const now = `<h2>${skyText(s)}, ${Math.round(s.temp)}°</h2>`;
    if (w.off) return `${now}<p class="model">The weather is switched off, so it stays fair and dry.</p><div class="acts"><button data-act="weather" title="Rain, snow and storms come and go, and fields can be too wet to work">Turn the weather on</button></div>`;
    const why = f.tooWet(op), note = why ? `${why}. Fit again ${f.dryBy(op, true)}.` : `Dry enough to ${OPS[op].name.toLowerCase()}.`;
    const days = Array.from({ length: 5 }, (_, i) => {
      const d = w.daily(f.year, f.day + i), ok = workable(w, op, f.year, f.day + i), fell = d.snow > 0.4 ? `${d.snow.toFixed(0)}" snow` : d.rain > 0.02 ? `${d.rain.toFixed(1)}" rain` : d.windy ? "Windy" : "Dry";
      return `<li title="Fields fit to work ${Math.round(ok * 24)} hours of the day"><b>${i ? dateText(d.day) : "Today"}</b>${skyIcon(d.kind)}<span>${Math.round(d.high)}° <i>${Math.round(d.low)}°</i></span><em>${fell}</em><u><s style="width:${Math.round(ok * 100)}%"></s></u></li>`;
    }).join("");
    return `${now}<p class="status">${esc(note)}</p>${this.gauge("Soil water", s.wet, groundText(s), 0)}<ol class="ahead">${days}</ol><p class="model">The green bar is how much of the day the ground is dry enough to work.${f.soils.some((q) => (q.stand(f.day)?.progress ?? 0) > 0.85) ? " Storms lay some of a ripe crop flat, so get it in ahead of one." : f.day > 151 && f.day < 244 && f.soils.some((q) => q.crop === "corn" && q.stand(f.day)) ? ` The corn has had ${w.summer(f.year, f.day) < 11 ? "too little rain" : w.summer(f.year, f.day) > 18 ? "too much rain" : "about the right rain"} so far.` : ""}</p><div class="acts"><button data-act="weather" title="Always fair and dry, and fields can always be worked">Turn the weather off</button></div>`;
  }

  /** Dates to skip to. */
  private skipPanel(): string {
    const f = this.farm, busy = f.tractors.some((t) => t.busy);
    return `<h2>Skip ahead</h2><p class="model">${busy ? "Everyone works through the next day. On longer skips they hold still, then carry on." : "Let the days go by and watch the farm change."}</p><ul><li><button data-act="nextDay"><b>Next day</b><em>1 day</em><span>${dateText(f.day < 365 ? f.day + 1 : 1)}</span></button></li>${f.dates.filter((d) => d.days > 1).map((d) => `<li><button data-skip="${d.days}"><b>${d.label}</b><em>${d.days} day${d.days > 1 ? "s" : ""}</em><span${d.warn ? ' class="warn"' : ""}>${d.note}</span></button></li>`).join("")}</ul>`;
  }

  speed: Speed | null = null;
  /** The running count, or what the last test found: the slowest view at each height. */
  private speedText(): string {
    const all = this.speed?.results; if (!all) return this.speed?.text || "Counting";
    return [...new Set(all.map((r) => r.zoom))].map((z) => { const r = all.filter((q) => q.zoom === z).sort((a, b) => a.fps - b.fps)[0]!; return `Zoom ${z}: ${Math.round(r.fps)} a second, ${Math.round(r.low)} at worst, by the ${r.name.toLowerCase()}. Card ${r.card ? `${r.card.toFixed(1)} ms` : "not timed"}, code ${r.code.toFixed(1)} ms`; }).join("<br>");
  }

  /** For trying things out: money, jobs, any day or hour, any weather. */
  private testPanel(): string {
    if (!TESTING) return "";
    const f = this.farm, busy = f.tractors.some((t) => t.busy), slide = (name: string, now: string, attr: string, max: number, v: number, min = 0): string => `<label class="slide"><span>${name}<b>${now}</b></span><input type="range" min="${min}" max="${max}" value="${Math.round(v)}" ${attr} aria-label="${name}" /></label>`;
    return `<h2>Testing</h2><div class="acts"><button data-act="money">Add ${money(TEST_MONEY)}</button><button data-act="rush"${busy ? "" : ' disabled title="Nobody has a job"'}>${this.ctl.rushing ? "Stop" : "Finish every job now"}</button></div>
      <h2>Time</h2><p class="model">Jump to any day or hour. Nothing wears out, and crops look as they would that day.</p>${slide("Day", dateText(f.day), 'data-jump="1"', 365, f.day, 1)}${slide("Hour", hourText(f.minutes), 'data-hour="1"', 1439, f.minutes)}<div class="days">${SEASONS.map(([n, d]) => `<button data-day="${d}">${n}</button>`).join("")}</div>
      <h2>Weather</h2>${f.weather.off ? '<p class="model">The weather is switched off. Turn it on in the forecast panel (V).</p>' : `<div class="days">${CALLS.map(([k, n]) => `<button data-call="${k}">${n}</button>`).join("")}</div>`}
      <h2>Speed</h2><p class="model">${this.speedText()}</p><div class="acts"><button data-act="speed"${this.speed?.testing ? " disabled" : ""}>Run speed test</button></div>`;
  }

  /** Work nobody has been given yet. Once it's ordered, it moves up to the machine that has it. */
  private todo(): string {
    const f = this.farm, out: string[] = [];
    let jobs = 0;
    // `slim` ones have to wait for the job above.
    const row = (text: string, note: string, attr: string, tone = "", mark = ring(), slim = false): void => { if (mark !== alert) jobs++; out.push(`<button class="job ${tone}${slim ? " slim" : ""}" ${attr} title="${text}: ${note}">${mark}<b>${text}</b><span>${note}</span></button>`); };
    for (const t of f.tractors) if (t.fuel / t.spec.tankGal < 0.15 && !t.work && t.bound?.kind !== "fuel" && !t.has((o) => o.kind === "use" && f.buildings.some((b) => b.id === o.building && b.kind === "fuel"))) row(`Refuel ${esc(t.name)}`, `${t.fuel.toFixed(0)} gallons left`, `data-act="todoFuel" data-unit="${t.id}"`, "hot");
    // More machines with work than people to drive them.
    const wants = f.tractors.filter((t) => t.unmanned && !t.stalled);
    if (wants.length) row(`${wants.length > 1 ? `${wants.length} machines need` : `${esc(wants[0]!.name)} needs`} a driver`, f.crew.hands.length > MOST_HANDS ? "Everyone's busy" : "Hire a hand", 'data-act="crew"', "hot", alert);
    const due = f.passing || f.weather.off ? null : rainIn(f.weather, f.year, f.hour, 20);
    if (due && due.hours > 0) { const h = Math.floor((f.minutes / 60 + due.hours) % 24); row(`${due.storm ? "Storm" : due.snow ? "Snow" : "Rain"} coming`, `Around ${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`, 'data-act="sky"', due.storm ? "hot" : "", alert); }
    // Ripe crops come first.
    for (const s of [...f.soils].sort((a, b) => Number(f.jobFor(b) === "harvest") - Number(f.jobFor(a) === "harvest"))) {
      const op = f.jobFor(s), a = s.field.acres, name = s.field.name.toLowerCase(), c = s.stand(f.day), { bestTo, fallsFrom, dry } = CROPS[f.cropFor(s)], lined = this.ctl.field === s ? this.ctl.plan : null, all = lined ? [lined, ...lined.then] : [];
      // Once it's too late to get a crop in, plowing can wait for fall.
      const late = op === "plow" && f.day > CROPS.corn.plantTo && f.day < dayOf(9, 1) && s.crop === "corn";
      for (const q of this.ctl.steps(s)) {
        if (q.done !== null || q.no || q.op === "disc" || late || (q.op === "plant" && q.crop !== f.cropFor(s))) continue;
        if (q.op === "feed" && (s.gain(q.crop) <= 0.05 || op === "harvest" || (s.next === "plow" && f.whyNot("plow", s) === null && this.ctl.blocked("plant", s, q.crop)))) continue;
        if (f.tractors.some((t) => this.ctl.placeOf(t, s, q) >= 0)) continue;
        const n = all.findIndex((o) => o.op === q.op), part = s.progress(q.op), some = part > 0.003 && part < 0.985 && !q.after ? `, ${Math.round(part * 100)}% done` : "", slim = q.op !== "plow" && this.ctl.unworked(s);
        const note = q.op === "plow" ? `${a.toFixed(0)} acres${some}` : q.op === "harvest" ? `${c!.moisture.toFixed(0)}% water, about ${num(f.yield(s) * a * s.share(2))} bushels${some}` : slim ? "after plowing" : stepNote(this.ctl, s, q);
        const tone = q.op === "plant" ? !slim && f.day > bestTo ? "hot" : "" : q.op === "spray" ? f.sprayDays(s).to - f.day < 6 ? "hot" : "" : q.op === "harvest" ? f.day >= fallsFrom - 10 ? "hot" : c!.moisture <= dry + 1 ? "good" : "" : "";
        row(q.op === "plant" ? `Plant ${q.crop}, ${name}` : `${OPS[q.op].name} the ${name}`, note, `data-field="${s.field.id}" data-op="${q.op}" data-crop="${q.crop}"`, `${tone}${n >= 0 ? " lit" : ""}`, n >= 0 ? number(n + 1) : ring(), slim);
      }
    }
    for (const b of f.buildings) { const crop = b.crop ?? "corn", now = price(f.day, crop); if ((b.grain ?? 0) > 200 && !f.tractors.some((t) => t.has((o) => o.kind === "sell" && o.from === b.id))) row(`Sell the ${crop} in the ${KINDS[b.kind].name.toLowerCase()}`, `${num(b.grain!)} bushels at $${now.toFixed(2)}, ${money(b.grain! * now)}`, `data-act="sell" data-id="${b.id}"`, now > CROPS[crop].price * 1.09 ? "good" : ""); }
    if (f.herd) {
      const h = f.herd, need = h.needs(season(f.day).green), days = need ? (h.hay * CATTLE.bale) / need : 99, big = h.cows.filter((c) => c.group === "yearling" && c.weight > 1000);
      if (days < 6 && !(h.auto && f.money >= CATTLE.loadPrice)) row("Buy hay for the cattle", days < 1 ? "They're out" : `${Math.round(days)} days left`, 'data-act="herd"', days < 2 ? "hot" : "");
      if (big.length && !f.tractors.some((t) => t.has((o) => o.kind === "cattle" && o.sell))) row(`Sell ${herdText({ cow: 0, yearling: big.length, calf: 0 })}`, `About ${money(big.reduce((s, c) => s + sells(c.group, c.weight, f.year, f.day), 0))}, or keep them as cows`, 'data-act="herd"');
      const loose = f.tools.find((p) => p.stock.length && !(p.by && p.by.has((o) => o.kind === "cattle")));
      if (loose) row("Unload the stock trailer", `${loose.stock.length} aboard`, 'data-act="letOut"', "hot");
    }
    for (const t of f.tractors) { const worn = this.ctl.worn(t).filter((p) => t.condition(p)! < 0.4 && !t.has((o) => o.kind === "fix" && o.parts.includes(p))); if (worn.length) row(`Repair ${esc(t.name)}`, worn.map((p) => PART_INFO[p].name).join(", "), `data-act="todoFix" data-unit="${t.id}"`, worn.some((p) => t.condition(p)! < 0.15) ? "hot" : ""); }
    if (f.units.some((m) => !f.shedAt(m.home) && m.fits)) {
      const b = f.buildings.find((q) => this.spare(q) > 0), n = b ? this.spare(b) : 0;
      if (b) row("Move in under a roof", `${KINDS[b.kind].name}, ${n} bay${n > 1 ? "s" : ""} free`, 'data-act="bays"');
      else if (f.tractors.some((t) => !f.shedAt(t.home))) row("Build a shed", "Paint fades out in the weather", 'data-act="build"');
    }
    if (!f.passing && !f.tractors.some((t) => t.busy) && !this.skipping && !out.some((r) => r.includes("data-field"))) { const next = f.dates.find((d) => d.days > 7); row("Skip ahead", next ? `${next.label}: ${next.note}` : "Pick a date", 'data-act="skip"', "good", alert); }
    return `<h3>Needs doing${jobs ? `<em>${jobs}</em>` : ""}</h3>${out.join("") || "<p>All caught up. Enjoy the view.</p>"}`;
  }

  /** What every tractor is doing, in full, then what comes after, a line each. */
  private jobs(): string {
    const f = this.farm, speed = this.ctl.speed, real = (s: number): string => span(s / speed);
    const clock = (s: number): string => { const m = f.minutes + s / 60, h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(Math.floor(m) % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}${m >= 1440 ? (m < 2880 ? " tomorrow" : `, ${dateText(f.day + Math.floor(m / 1440))}`) : ""}`; };
    const out: string[] = [], idle: Tractor[] = [];
    for (const t of f.tractors) {
      if (!t.order) { idle.push(t); continue; }
      const p = forecast(t), who = `<button class="who" data-pick="${f.tractors.indexOf(t)}" title="Pick ${esc(t.name)}"><b>${t.id}</b>${esc(t.name)}${t.hand ? `<span>${esc(t.hand.name)}</span>` : ""}</button>`;
      out.push(`<div class="crew">${who}<em>${t.stalled ? "Out of fuel" : t.unmanned ? "No driver" : `done ${clock(p.seconds)}`}</em></div>`);
      const needs = [p.gallons >= 1 ? `${p.gallons.toFixed(0)} gallons of fuel` : "", p.cost >= 1 ? `${money(p.cost)} to spend` : ""].filter(Boolean);
      p.legs.forEach((l, i) => {
        const o = l.order;
        if (i) { out.push(`<div class="job slim due" title="${describe(f, o)}, ${span(l.seconds)}${l.wet > 900 ? `, ${span(l.wet)} of it waiting for dry ground` : ""}${l.dark > 900 ? `, ${span(l.dark)} of it stopped for the night` : ""}">${number(i)}<b>${describe(f, o)}</b><span>${span(l.seconds)}</span><button data-forget="${i - 1}" data-unit="${t.id}" title="Take it off the list" aria-label="Take it off the list">×</button></div>`); return; }
        const soil = isFieldwork(o) ? f.soil(o.field) : null, tool = soil && isFieldwork(o) ? toolFor(o.kind, soil.share(2) > 0 ? soil.crop : o.crop) : null, notes: string[] = [];
        const wait = waitingOn(f, t);
        // The reason gets a line of its own.
        let held = "";
        if (wait) held = `<small>${esc(`${wait.text}. ${wait.why ?? ""}`)}</small>`;
        else if (t.work) notes.push(t.work.label);
        else if (soil && t.bound?.kind === "fuel") notes.push("Going for fuel");
        else if (soil && !t.field && l.acres < 0.05) notes.push("Pulling off the field");
        else if (soil && !t.field) notes.push(t.tool?.kind === tool ? "On the way" : `Getting a ${TOOLS[tool!].name}`);
        if (soil && l.acres >= 0.05) notes.push(`${l.acres.toFixed(1)} acres left${f.tractors.some((q) => q !== t && q.order?.kind === o.kind && "field" in q.order && q.order.field === soil.field.id) ? " for its share" : ""}`);
        if (l.bushels >= 1) notes.push(`about ${num(l.bushels)} bushels`);
        if (l.wet > 900 && !t.rained) notes.push(`${span(l.wet)} waiting for dry ground`);
        if (l.dark > 3 * 3600 && !t.resting) notes.push("stops for the night");
        if (l.stops) notes.push(`${l.stops} fuel stop${l.stops > 1 ? "s" : ""}`);
        if (p.legs.length === 1) notes.push(...needs);
        const done = soil ? o.kind === "plant" && soil.next === "plow" ? 0 : soil.progress((o as { kind: "plow" }).kind) : t.work ? t.work.done : t.path ? t.along / t.path[t.path.length - 1]!.s : 0;
        const gone = soil !== null && t.through && !t.field && soil.done((o as { kind: Op }).kind);
        out.push(`<div class="job now" data-now="${t.id}">${gone ? tick : ring(done)}<b>${describe(f, o)}</b>${gone ? "" : `<em title="Farm time">${span(l.seconds)}${speed > 1 ? `<small title="Your time at this speed">${real(l.seconds)} at ${speed}×</small>` : ""}</em>`}${held}${notes.length ? `<span>${notes.join(" · ")}</span>` : ""}</div>`);
      });
      if (p.legs.length > 1 && needs.length) out.push(`<p>All ${p.legs.length} jobs: ${needs.join(", ")}</p>`);
      const spent = PART_IDS.filter((q) => (t.condition(q) ?? 1) <= 0.03 && (q !== "shares" || t.field?.next === "plow") && !t.has((o) => o.kind === "fix" && o.parts.includes(q)));
      if (spent.length) out.push(`<p class="warn">Slow going. ${esc(t.name)} needs repairs: ${spent.map((q) => PART_INFO[q].name.toLowerCase()).join(", ")}.</p>`);
      else if (p.wearsOut) out.push(`<p class="warn">${PART_INFO[p.wearsOut].name} will wear out before this is done.</p>`);
    }
    const rest = idle.length ? `<div class="idle"><em>Idle</em>${idle.map((t) => `<button class="who" data-pick="${f.tractors.indexOf(t)}" title="Pick ${esc(t.name)}"><b>${t.id}</b>${esc(t.name)}</button>${t.driving ? "<em>You're driving</em>" : t.busy ? "<em>Moving aside</em>" : ""}`).join("")}</div>` : "";
    return out.join("") + rest;
  }

  private keys(t: Tractor): string {
    const k = (key: string, text: string): string => `<span><kbd>${key}</kbd>${text}</span>`, out = [k("W A S D", "Drive")];
    if (t.tool && !t.tool.trails) out.push(k("Space", `${t.tool.wantDown ? "Raise" : "Lower"} the ${t.tool.called}`));
    if (t.toolHere) out.push(k("H", `Hitch the ${t.toolHere.rig.name}`));
    if (t.beside) out.push(k("E", `Use the ${KINDS[t.beside.kind].name.toLowerCase()}`));
    out.push(k("F", "Hand it back"));
    return out.join("");
  }
}
