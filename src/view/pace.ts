/**
 * Keeps the picture smooth. When frames keep coming late and it's the graphics
 * card that's behind, the land is drawn a little less finely until they don't.
 * The panels stay sharp. Once it's smooth, it goes back up.
 *
 * Late frames are what counts. The card's timer can't be trusted alone: with
 * the screen holding it to its own pace, it counts the wait as work, and reads
 * nearly a whole refresh while the card is half idle.
 */
const LEAST = 0.7, DOWN = 0.1, UP = 0.05;
/** Frames to judge by, and how many of them have to be late. */
const JUDGE = 60, LATE = 15;
/** Frames to let go by after loading, and smooth ones to wait for before sharpening. */
const START = 400, WAIT = 240, LONGEST = 30000;

/** Times a screen refreshes each second. Measured on an empty page, before there's anything to slow it down. */
export function refreshRate(): Promise<number> {
  return new Promise((ok) => {
    const at: number[] = [], done = (): void => { const gaps = at.slice(1).map((t, i) => t - at[i]!).sort((a, b) => a - b), mid = gaps[gaps.length >> 1]; ok(mid ? Math.min(240, Math.max(50, 1000 / mid)) : 144); };
    const late = setTimeout(done, 500); // a hidden page isn't drawn at all
    const tick = (t: number): void => { at.push(t); if (at.length < 24) requestAnimationFrame(tick); else { clearTimeout(late); done(); } };
    requestAnimationFrame(tick);
  });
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
  private readonly asked: WebGLQuery[] = [];
  private readonly spare: WebGLQuery[] = [];
  private timed = false;
  /** Frames so far, those since the last change or judging, and the late ones among them. */
  private frames = 0; private judged = 0; private late = 0;
  /** Smooth frames in a row since the last change, and how many it takes to try sharper. */
  private smooth = 0; private wait = WAIT; private raised = false;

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
    this.asked.push(q);
  }

  private hear(timer: Timer): void {
    const { g } = this, bad = g.getParameter(timer.GPU_DISJOINT_EXT) as boolean;
    while (this.asked.length && g.getQueryParameter(this.asked[0]!, g.QUERY_RESULT_AVAILABLE)) {
      const q = this.asked.shift()!, took = (g.getQueryParameter(q, g.QUERY_RESULT) as number) / 1e6;
      this.spare.push(q);
      if (!bad) { this.card = this.timed ? this.card + (took - this.card) * 0.12 : took; this.timed = true; }
    }
  }

  /** Once a frame: how long since the last one, and how much of that was the game's own work, in milliseconds. */
  frame(gap: number, work: number): void {
    const one = 1000 / this.hz;
    // Loading, or a tab that was hidden, says nothing about the view.
    if (this.hold || ++this.frames < START || gap > 250) { this.judged = this.late = this.smooth = 0; return; }
    // Late because the code took too long? Then a softer picture wouldn't help.
    if (gap > one * 1.5 && work < one * 0.7) this.late++;
    if (++this.judged < JUDGE) return;
    const behind = this.late >= LATE && this.card > one * 0.8, fine = this.late <= 1;
    this.judged = this.late = 0;
    if (behind) {
      // Sharpening was too much for it: wait longer before trying again.
      this.wait = this.raised && this.smooth < WAIT ? Math.min(LONGEST, this.wait * 2) : WAIT;
      this.sharp = Math.max(LEAST, this.sharp - DOWN); this.smooth = 0; this.raised = false;
    } else if (fine) {
      this.smooth += JUDGE;
      if (this.sharp < 1 && this.smooth >= this.wait) { this.sharp = Math.min(1, this.sharp + UP); this.smooth = 0; this.raised = true; }
    }
  }
}
