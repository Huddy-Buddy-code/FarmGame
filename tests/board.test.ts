/** Lining jobs up on a field, from a tractor or from the job board, and checking them off. */
import { describe, expect, it } from "vitest";
import { Farm } from "../src/game/farm";
import type { Finished } from "../src/game/farm";
import type { FieldOrder, Order } from "../src/game/machines/tractor";
import { chime } from "../src/sound/hear";
import { Controls } from "../src/ui/controls";
import type { Step } from "../src/ui/controls";
import type { Stage } from "../src/view/stage";
import { farm, idle, plantNow, runUntil } from "./help/help";

const controls = (f: Farm): Controls => new Controls(f, { structures: {}, overlay: { ping() {} }, ghost: { show() {} }, watch() {}, goTo() {} } as unknown as Stage);
const step = (c: Controls, id: string, op: string, crop = "corn"): Step => c.steps(c.farm.soil(id)).find((q) => q.op === op && (op !== "plant" || q.crop === crop))!;
const list = (t: { order: Order | null; queue: Order[] }): string[] => [...(t.order ? [t.order] : []), ...t.queue].map((o) => o.kind);

describe("lining jobs up for a tractor", () => {
  it("starts the first and adds the rest in order", () => {
    const { f, a } = farm(), c = controls(f), s = f.soil("corner"); c.pick([a]);
    c.press(s, step(c, "corner", "plow"), false); c.press(s, step(c, "corner", "feed"), true); c.press(s, step(c, "corner", "plant"), true);
    expect(list(a)).toEqual(["plow", "feed", "plant"]);
    expect(["plow", "feed", "plant"].map((op) => c.placeOf(a, s, step(c, "corner", op)))).toEqual([0, 1, 2]);
    // Another click takes one off. The one it's doing stays.
    c.press(s, step(c, "corner", "feed"), true); c.press(s, step(c, "corner", "plow"), true);
    expect(list(a)).toEqual(["plow", "plant"]);
  });

  it("plows first when it's told to plant bare ground, and swaps one crop for the other", () => {
    const { f, a } = farm(), c = controls(f), s = f.soil("corner"); c.pick([a]);
    c.press(s, step(c, "corner", "plant"), false); expect(list(a)).toEqual(["plow", "plant"]);
    c.press(s, step(c, "corner", "plant", "wheat"), true);
    expect(list(a)).toEqual(["plow", "plant"]); expect((a.queue[0] as FieldOrder).crop).toBe("wheat");
  });

  it("uses the tool you pick for each job, without losing the rest of the list", () => {
    const { f, a } = farm(), c = controls(f), s = f.soil("corner"), spare = f.tools.find((p) => p.name === "Spare plow")!; c.pick([a]);
    c.press(s, step(c, "corner", "plow"), false); c.press(s, step(c, "corner", "feed"), true);
    c.retool(a, s, step(c, "corner", "plow"), spare);
    expect(list(a)).toEqual(["plow", "feed"]);
    runUntil(f, () => a.field === s, 3000); expect(a.tool).toBe(spare);
    // Once it's working, it keeps what it has.
    c.retool(a, s, step(c, "corner", "plow"), f.tools[0]!); expect(a.tool).toBe(spare); expect((a.order as FieldOrder).tool).toBe(spare.id);
  });

  it("only a combine can take a harvest", () => { const { f, a } = farm(), c = controls(f); c.pick([a]); expect(c.whyNotPicked({ op: "harvest", crop: "corn", no: null, after: false, done: null })).toBe("Takes a combine"); });
});

describe("lining jobs up from the board", () => {
  it("gives one tractor the whole list, each job with the tool that was picked", () => {
    const { f, b } = farm(), c = controls(f), s = f.soil("corner"), spare = f.tools.find((p) => p.name === "Spare plow")!;
    c.open(s, "plant"); expect([c.plan!.op, ...c.plan!.then.map((q) => q.op)]).toEqual(["plow", "plant"]);
    c.setUp("feed"); c.assign(b); c.planTool("plow", spare); c.go();
    expect(list(b)).toEqual(["plow", "plant", "feed"]); expect(b.order).toMatchObject({ tool: spare.id });
  });

  it("taking the plowing out takes the planting with it", () => {
    const { f } = farm(), c = controls(f);
    c.open(f.soil("corner"), "plant"); c.setUp("feed"); c.setUp("plow");
    expect(c.plan!.op).toBe("feed"); expect(c.plan!.then).toEqual([]);
    c.setUp("feed"); expect(c.plan).toBeNull();
  });
});

describe("getting them done", () => {
  it("planting waits for another tractor's plowing, and each job is checked off once", () => {
    const { f, a, b } = farm(), done: Finished[] = []; f.on((e) => { if (e.type === "finished") done.push(e.job); });
    a.give({ kind: "plow", field: "middle" }); b.give({ kind: "plant", field: "middle", crop: "corn" });
    runUntil(f, () => b.waiting !== null, 60); expect(b.waiting).toBe(`Waiting for ${a.name} to plow the middle field`); expect(b.waitsOn).toBe(a);
    runUntil(f, () => !a.busy && !b.busy, 60000);
    expect(done.map((q) => [q.op, q.label])).toEqual([["plow", "Plow the middle field"], ["plant", "Plant corn, middle field"]]);
    // Saved with the farm, and gone after two days.
    const n = new Farm(); n.unpack(f.pack()); expect(n.finished).toEqual(f.finished);
    n.day += 2; expect(n.finished.every((q) => n.ago(q) >= 2)).toBe(true);
  });

  it("does what it can first if the ground isn't plowed yet", () => {
    const { f, a, b } = farm();
    b.give({ kind: "plow", field: "middle" });
    a.give({ kind: "plant", field: "middle", crop: "corn" }); a.give({ kind: "plow", field: "corner" }, true);
    runUntil(f, () => a.order?.kind === "plow", 30);
    expect(list(a)).toEqual(["plow", "plant"]); expect((a.order as FieldOrder).field).toBe("corner");
  });

  it("repairs are checked off too", () => {
    const { f, a } = farm(); a.parts.oil = 0.2; a.give({ kind: "fix", parts: ["oil"] }); runUntil(f, idle(a), 6000);
    expect(f.finished.map((q) => q.label)).toEqual([`Repair ${a.name}`]);
  });

  it("a farm saved before there was a board opens with nothing checked off", () => {
    const { f } = farm(), old = f.pack() as Partial<ReturnType<Farm["pack"]>>; delete old.finished;
    const n = new Farm(); n.unpack(old as ReturnType<Farm["pack"]>); expect(n.finished).toEqual([]);
  });

  it("a planted field lists what's been done, and sprays when the weeds are up", () => {
    const { f } = farm(), c = controls(f); plantNow(f, "corner", f.day); f.soil("corner").when = { plow: f.day, plant: f.day };
    const all = c.steps(f.soil("corner")); expect(all.find((q) => q.op === "plant")!.done).toBe(f.day); expect(all.find((q) => q.op === "harvest")!.no).toMatch(/^Not ripe/);
  });

  it("the notes climb, then stay at the top", () => { expect(chime(2)[0]).toBeGreaterThan(chime(1)[0]); expect(chime(9)).toEqual(chime(6)); });
});
