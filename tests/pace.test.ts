import { describe, expect, it } from "vitest";
import { rate } from "../src/ui/speed";
import { Pace } from "../src/view/pace";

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

/** Play `n` frames on a 144 Hz screen, where a view takes `cost` ms at full sharpness. The timer counts the wait for the screen, as the real one does. */
const ONE = 1000 / 144;
function play(load: { cost: number; work?: number }): { p: Pace; run: (n: number) => number[] } {
  const took = (): number => 1 + (load.cost - 1) * p.sharp ** 2, p: Pace = new Pace(card(() => Math.max(ONE - 0.1, took())));
  return { p, run: (n) => { const seen: number[] = []; for (let i = 0; i < n; i++) { p.time(() => undefined); p.frame(Math.ceil(Math.max(took(), load.work ?? 1) / ONE - 1e-6) * ONE, load.work ?? 1); seen.push(p.sharp); } return seen; } };
}

describe("keeping the picture smooth", () => {
  it("stays sharp while frames are on time, though the timer reads nearly a whole refresh", () => { const { p, run } = play({ cost: 4 }); expect(new Set(run(5000))).toEqual(new Set([1])); expect(p.card).toBeGreaterThan(6.8); });
  it("eases off when the card is behind, and sharpens again after", () => {
    const load = { cost: 9 }, { p, run } = play(load);
    run(1500); expect(p.sharp).toBeLessThan(1); expect(1 + 8 * p.sharp ** 2).toBeLessThan(ONE);
    load.cost = 4; run(9000); expect(p.sharp).toBe(1);
  });
  it("tries sharper less and less often when it doesn't fit", () => { const seen = play({ cost: 9 }).run(40000), last = seen.slice(-20000); expect(last.filter((v, i) => i && v !== last[i - 1]).length).toBeLessThan(12); });
  it("never goes blurrier than its limit", () => { const { p, run } = play({ cost: 60 }); run(3000); expect(p.sharp).toBeCloseTo(0.7); });
  it("leaves the picture alone when it's the code that's slow", () => { const { p, run } = play({ cost: 4, work: 12 }); run(3000); expect(p.sharp).toBe(1); });
  it("pays no mind to loading, a hidden tab, or a single hitch", () => { const p = new Pace(card(() => 20)); for (let i = 0; i < 390; i++) { p.time(() => undefined); p.frame(30, 1); } for (let i = 0; i < 3000; i++) { p.time(() => undefined); p.frame(i % 400 ? ONE : i % 800 ? 30 : 900, 1); } expect(p.sharp).toBe(1); });
  it("stays at full sharpness while it's being measured", () => { const { p, run } = play({ cost: 60 }); p.hold = true; run(2000); expect(p.sharp).toBe(1); });
  it("does without a timer", () => { const p = new Pace({ getExtension: () => null } as unknown as WebGL2RenderingContext); let drawn = 0; p.time(() => { drawn++; }); for (let i = 0; i < 2000; i++) p.frame(20, 1); expect(drawn).toBe(1); expect(p.sharp).toBe(1); });
});
