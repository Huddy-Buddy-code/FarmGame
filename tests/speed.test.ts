import { describe, expect, it } from "vitest";
import type { Farm } from "../src/game/farm";
import { Speed } from "../src/ui/speed";
import type { Stage } from "../src/view/stage";

describe("the frame rate counter", () => {
  it("shows the last half second, not an old average", () => {
    const speed = new Speed({} as Farm, { pace: { hz: 144, card: 0, sharp: 1 } } as unknown as Stage);
    expect(speed.fps).toBe(0);
    for (let i = 0; i < 200; i++) speed.update(1000 / 144, 1);
    expect(speed.fps).toBeCloseTo(144, 0);
    for (let i = 0; i < 60; i++) speed.update(1000 / 60, 1);
    expect(speed.fps).toBeCloseTo(60, 0);
  });
});
