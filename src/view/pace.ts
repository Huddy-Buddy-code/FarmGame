/**
 * Keeps the picture smooth. Times the graphics card, and when it can't finish
 * within one refresh of the screen, draws the land a little less finely until it
 * can. The panels stay sharp. With time to spare it goes back up.
 */
const LEAST = 0.7, STEP = 0.05;
/** The share of each refresh the card may use. The rest is for the browser, and for sudden views that cost more. */
const SHARE = 0.86;

/** Times a screen refreshes each second. Measured on an empty page, before there's anything to slow it down. */
export function refreshRate(): Promise<number> {
  return new Promise((ok) => {
    const at: number[] = [], done = (): void => { const gaps = at.slice(1).map((t, i) => t - at[i]!).sort((a, b) => a - b), mid = gaps[gaps.length >> 1]; ok(mid ? Math.min(240, Math.max(50, 1000 / mid)) : 144); };
    const late = setTimeout(done, 500); // a hidden page isn't drawn at all
    const tick = (t: number): void => { at.push(t); if (at.length < 24) requestAnimationFrame(tick); else { clearTimeout(late); done(); } };
    requestAnimationFrame(tick);
  });
}

/** What to draw at next, given how long the card took at `sharp`. Up only with room to spare, so it doesn't hunt back and forth. */
export function sharper(sharp: number, took: number, budget: number): number {
  if (took > budget) return Math.max(LEAST, Math.min(sharp - STEP, Math.floor((sharp * Math.sqrt(budget / took)) / STEP) * STEP));
  const up = Math.min(1, sharp + STEP);
  return took * (up / sharp) ** 2 < budget * 0.88 ? up : sharp;
}

interface Timer { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }

export class Pace {
  sharp = 1;
  /** Screen refreshes a second. */
  hz = 144;
  /** Hold it at full sharpness, for measuring. */
  hold = false;
  /** How long the card has been taking, in milliseconds, or 0 if the browser won't say. */
  card = 0;
  private readonly timer: Timer | null;
  private readonly asked: { q: WebGLQuery; sharp: number }[] = [];
  private readonly spare: WebGLQuery[] = [];
  private seen = 0;

  constructor(private readonly g: WebGL2RenderingContext) { this.timer = g.getExtension("EXT_disjoint_timer_query_webgl2") as Timer | null; }

  /** Draw a frame and time it. The answer comes a few frames later. */
  time(draw: () => void): void {
    const { g, timer } = this;
    if (this.hold) this.sharp = 1;
    if (!timer) { draw(); return; }
    this.hear(timer);
    const q = this.asked.length < 8 ? this.spare.pop() ?? g.createQuery() : null;
    if (!q) { draw(); return; }
    g.beginQuery(timer.TIME_ELAPSED_EXT, q); draw(); g.endQuery(timer.TIME_ELAPSED_EXT);
    this.asked.push({ q, sharp: this.sharp });
  }

  private hear(timer: Timer): void {
    const { g } = this, bad = g.getParameter(timer.GPU_DISJOINT_EXT) as boolean;
    while (this.asked.length && g.getQueryParameter(this.asked[0]!.q, g.QUERY_RESULT_AVAILABLE)) {
      const { q, sharp } = this.asked.shift()!, took = (g.getQueryParameter(q, g.QUERY_RESULT) as number) / 1e6;
      this.spare.push(q);
      if (bad || sharp !== this.sharp) continue; // from before the last change
      this.card = this.seen ? this.card + (took - this.card) * 0.12 : took; this.seen++;
      if (this.hold) continue;
      // Quick to ease off, slow to come back.
      const budget = (1000 / this.hz) * SHARE, next = sharper(this.sharp, this.card, budget);
      if (next < this.sharp ? this.seen > 12 : next > this.sharp && this.seen > 200) { this.sharp = next; this.seen = 0; }
    }
  }
}
