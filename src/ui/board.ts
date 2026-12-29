/**
 * The job board, and a field's list of jobs: how each line is drawn. A job is
 * a ring that fills as the work gets done, a number while it's lined up, and a
 * tick once it's finished. `Controls` has the rules for lining jobs up.
 */
import { JOBS, OPS, TOOLS, toolFor } from "../game/config";
import type { Op } from "../game/config";
import { dateText } from "../game/crops/crop";
import type { Finished } from "../game/farm";
import type { SoilGrid } from "../game/land/soil";
import type { Tool, Tractor } from "../game/machines/tractor";
import type { Controls, Step } from "./controls";
import { BONUS } from "./controls";

export const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
export const money = (v: number): string => `$${Math.floor(v).toLocaleString("en-US")}`;
export const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** How long a finished job stays on the board before it moves down to the ones that are done, in milliseconds. */
export const SAVOR = 1250;

const AROUND = 69.1;
const svg = (inside: string): string => `<svg class="mark" viewBox="0 0 28 28" aria-hidden="true">${inside}</svg>`;
/** A job nobody has yet, or one that's `part` done. */
export const ring = (part: number | null = null): string => svg(`<circle class="ring" cx="14" cy="14" r="11"/>${part === null ? "" : `<circle class="arc" cx="14" cy="14" r="11" stroke-dasharray="${(Math.max(0, Math.min(1, part)) * AROUND).toFixed(1)} 70"/>`}`);
export const number = (n: number): string => svg(`<circle class="due" cx="14" cy="14" r="12"/><text x="14" y="19.2">${n}</text>`);
export const tick = svg('<circle class="disc" cx="14" cy="14" r="12"/><path class="tick" d="M8.5 14.5l4 4 7.5-8.5"/>');
/** Something to know about, rather than a job. */
export const alert = svg('<path class="bang" d="M14 6v10M14 21v.5"/>');

/** One that's just been finished, on its way off the board. */
export const hit = (job: Finished): string => `<div class="job hit">${tick}<b>${esc(job.label)}</b><span>${esc(job.note)}</span></div>`;
/** What's been finished today, or yesterday if today has only begun. */
export function doneList(jobs: Finished[], ago: (q: Finished) => number): string {
  const today = jobs.filter((q) => !ago(q)), all = today.length ? today : jobs.filter((q) => ago(q) === 1);
  return all.length ? `<h3>${today.length ? "Done today" : "Done yesterday"}<em>${all.length}</em></h3>${all.slice(-4).reverse().map((q) => `<div class="job slim past" title="${esc(q.note)}">${tick}<b>${esc(q.label)}</b><span>${esc(q.note)}</span></div>`).join("")}${all.length > 4 ? `<p>and ${all.length - 4} more</p>` : ""}` : "";
}

/** What a job is called on its field's list. */
export const stepName = (q: { op: Op; crop: string }): string => q.op === "plant" ? `Plant ${q.crop}` : OPS[q.op].name;
/** What there is to know about a job before picking it. */
export function stepNote(c: Controls, s: SoilGrid, q: Step): string {
  const f = c.farm, { acres } = s.field, cost = (left: number): string => money(left * acres * s.costOf(q.op, q.crop)), more = s.rotates(q.crop) ? `, ${BONUS}` : "";
  if (q.done !== null) return `Done ${dateText(Math.round(q.done))}`;
  if (q.no) return q.no;
  const part = s.progress(q.op), some = !q.after && part > 0.005 && part < 0.985 ? `${Math.round(part * 100)}% done. ` : "";
  return some + (q.op === "plow" ? `${acres.toFixed(0)} acres, buries the weeds` : q.op === "disc" ? "Quicker than plowing, more weeds" : q.op === "feed" ? `${Math.round(s.gain(q.crop) * 100)}% more ${q.crop} for ${cost(s.unfed(q.crop))}` : q.op === "plant" ? `${cost(q.after ? 1 : s.share(1))} of seed${more}` : q.op === "spray" ? `By ${dateText(f.sprayDays(s).to)}, ${cost(s.left("spray"))}` : `${s.stand(f.day)?.moisture.toFixed(0) ?? 0}% water`);
}

/** How wide a tool is, the way people say it. */
const wide = (p: Tool): string => p.kind === "plow" ? `${p.bottoms} bottoms` : `${Math.round(p.bottoms * 0.8 * 3.28)} ft`;
/** The choice of tools for a job. Nothing if there's no choice to make. */
export function toolChoice(c: Controls, t: Tractor, q: { op: Op; crop: "corn" | "wheat" }, now: Tool | null): string {
  if (q.op === "harvest") return "";
  const kind = toolFor(q.op, q.crop), all = c.farm.tools.filter((p) => p.kind === kind && !p.rig.truck);
  if (all.length < 2) return "";
  return `<div class="tools" role="group" aria-label="Which ${TOOLS[kind].name}">${all.map((p) => { const can = t.pulls(p), who = p.by && p.by !== t ? `${p.by.name} has it` : ""; return `<button data-tool="${p.id}" data-op="${q.op}" data-crop="${q.crop}"${can ? "" : " disabled"} class="${p === now ? "on" : ""}" aria-pressed="${p === now}" title="${can ? who ? `${esc(who)}, so this job waits for it` : `Use the ${esc(p.name.toLowerCase())}` : "Needs a big tractor"}"><b>${esc(p.name)}</b><span>${can ? wide(p) + (who ? `, ${esc(who)}` : "") : "needs a big tractor"}</span></button>`; }).join("")}</div>`;
}
/** The tool a machine will use for a job on its list, as things stand. */
export function toolNow(c: Controls, t: Tractor, s: SoilGrid, q: { op: Op; crop: "corn" | "wheat" }): Tool | null {
  const kind = toolFor(q.op, q.crop), n = c.placeOf(t, s, q), o = n === 0 ? t.order : t.queue[n - 1], asked = o && "tool" in o ? c.farm.tools.find((p) => p.id === o.tool) : undefined;
  return n === 0 && t.field === s ? t.tool : asked ?? (t.tool && JOBS[t.tool.kind] === q.op && t.tool.kind === kind ? t.tool : c.toolsFor(t, kind)[0] ?? null);
}
