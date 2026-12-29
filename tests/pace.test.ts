import { describe, expect, it } from "vitest";
import { rate } from "../src/ui/speed";
import { Pace, sharper } from "../src/view/pace";

/** A card that takes `fixed` ms however fine the picture is, and `full` more at full sharpness. */
const settle = (fixed: number, full: number, budget: number): number[] => { const seen = [1]; for (let i = 0; i < 40; i++) seen.push(sharper(seen.at(-1)!, fixed + full * seen.at(-1)! ** 2, budget)); return seen; };

describe("keeping the picture smooth", () => {
  it("leaves a quick card at full sharpness", () => { expect(settle(1, 3, 6)).toEqual(Array(41).fill(1)); });
  it("eases off just enough, then holds still", () => {
    const seen = settle(1.5, 6, 6), end = seen.at(-1)!;
    expect(1.5 + 6 * end ** 2).toBeLessThanOrEqual(6);
    expect(end).toBeGreaterThan(0.75);
    expect(new Set(seen.slice(-10)).size).toBe(1);
  });
  it("never goes blurrier than its limit", () => { expect(settle(20, 20, 6).at(-1)).toBe(0.7); });
  it("comes back up when there's time again", () => { let s = 0.7; for (let i = 0; i < 20; i++) s = sharper(s, 1 + 3 * s ** 2, 6); expect(s).toBe(1); });
});

describe("counting frames", () => {
  it("gives the overall rate, and that of the slowest hundredth", () => {
    const { fps, low } = rate([...Array<number>(198).fill(5), 50, 50]);
    expect(fps).toBeCloseTo(200000 / 1090); expect(low).toBeCloseTo(20);
  });
});

/** Stands in for the graphics card: each answer is ready three frames after it's asked for. */
function card(cost: () => number): WebGL2RenderingContext {
  let now = 0, open: { at: number; ns: number } | null = null;
  return {
    QUERY_RESULT: 1, QUERY_RESULT_AVAILABLE: 2, getExtension: () => ({ TIME_ELAPSED_EXT: 3, GPU_DISJOINT_EXT: 4 }), getParameter: () => false, createQuery: () => ({ at: 0, ns: 0 }),
    beginQuery: (_: number, q: { at: number; ns: number }) => { open = q; }, endQuery: () => { open!.at = ++now; open!.ns = cost() * 1e6; },
    getQueryParameter: (q: { at: number; ns: number }, what: number) => (what === 2 ? now - q.at >= 3 : q.ns),
  } as unknown as WebGL2RenderingContext;
}

describe("timing the card", () => {
  it("eases off when the view gets heavy, and sharpens again after", () => {
    let load = 9; const p: Pace = new Pace(card(() => 1 + load * p.sharp ** 2)), run = (n: number): void => { for (let i = 0; i < n; i++) p.time(() => undefined); };
    run(400); expect(p.sharp).toBeLessThan(1); expect(1 + load * p.sharp ** 2).toBeLessThan(1000 / 144);
    load = 3; run(4000); expect(p.sharp).toBe(1);
  });
  it("stays at full sharpness while it's being measured", () => { const p = new Pace(card(() => 30)); p.hold = true; for (let i = 0; i < 200; i++) p.time(() => undefined); expect(p.sharp).toBe(1); expect(p.card).toBeCloseTo(30); });
  it("does without a timer", () => { const p = new Pace({ getExtension: () => null } as unknown as WebGL2RenderingContext); let drawn = 0; p.time(() => { drawn++; }); expect(drawn).toBe(1); expect(p.sharp).toBe(1); });
});
