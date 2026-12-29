/**
 * Where the crop meets the combine's header. A plant the knife takes doesn't
 * just vanish: it tips back, rides up onto the head and is drawn in toward the
 * middle. All of it goes by how far the knife has passed the plant, so it keeps
 * step with the combine however fast the clock runs, and stops when it does.
 * Only the close-up plants do this; farther off, the crop just goes.
 */
import * as THREE from "three";
import { workOf } from "../../game/config";
import type { Farm } from "../../game/farm";
import { PLANTED } from "../../game/land/soil";
import type { Tractor } from "../../game/machines/tractor";

/** Meters the knife travels while the head takes a plant in. */
const IN = 1.65;
/** There's the combine every farm starts with, and one big one to buy. */
const HEADS = 2;

export const reapIs = {
  /** The middle of the knife (x, z), and which way it's headed. */
  uReapAt: { value: Array.from({ length: HEADS }, () => new THREE.Vector4()) },
  /** The stretch of the knife that's in the crop, left to right; then how far behind it the head has plants, from and to. */
  uReapBy: { value: Array.from({ length: HEADS }, () => new THREE.Vector4()) },
};

/**
 * `onHeader` is 1 if a head has the plant at `w`, between nothing and -1 if its knife is just about to, else 0.
 * After that, `rideIn` moves the plant `p`, standing at `root`, and returns how high up the head it is.
 */
export const REAP_GL = /* glsl */ `uniform vec4 uReapAt[${HEADS}], uReapBy[${HEADS}];
  vec4 reapAt = vec4(0.0); float reapS = 0.0, reapV = 0.0, rode = 0.0;
  float onHeader(vec2 w){
    for (int i = 0; i < ${HEADS}; i++) {
      vec4 at = uReapAt[i], by = uReapBy[i]; vec2 d = w - at.xy;
      float s = -dot(d, at.zw), v = dot(d, vec2(-at.w, at.z));
      if (by.w <= by.z || v < by.x || v > by.y) continue;
      reapAt = at; reapS = s; reapV = v;
      if (s > by.z && s < min(by.w, ${IN.toFixed(2)})) return 1.0;
      if (s <= 0.0 && s > -0.45 && by.z == 0.0) return -(1.0 + s / 0.45);
    }
    return 0.0;
  }
  float rideIn(float on, inout vec2 root, inout vec3 p, float wheat){
    if (on == 0.0) return 0.0;
    vec2 f = reapAt.zw, r = vec2(-f.y, f.x);
    float a, lift = 0.0;
    if (on < 0.0) { // wheat is bent over by the reel; corn shivers as the snouts reach it
      a = -0.6 * wheat * on * on;
      p.xz += r * sin(reapS * 40.0) * 0.035 * on * p.y * (1.0 - wheat);
    } else {
      float tip = smoothstep(0.0, 0.45, reapS), go = smoothstep(0.3, ${IN.toFixed(2)}, reapS);
      // Its foot stays put for a moment, then the head carries it along.
      float back = mix(reapS, mix(0.9, 1.05, wheat), smoothstep(0.2, 1.6, reapS));
      a = mix(0.6 * wheat, mix(1.34, 1.48, wheat), tip * tip);
      // Corn draws in as it goes, so it doesn't stick far out of the back of the head.
      float corn = clamp((1.75 - back) / 2.4, 0.2, 1.0), grain = 1.15 * (1.0 - 0.6 * smoothstep(0.5, 1.0, go));
      p.y *= mix(1.0, mix(corn, grain, wheat), tip);
      p.xz *= mix(1.0, mix(1.0, 1.3, wheat), tip);
      root = reapAt.xy - f * back + r * reapV * (1.0 - 0.85 * go);
      lift = mix(0.8, 0.72, wheat) * tip;
      rode = tip;
    }
    float along = dot(p.xz, f), across = dot(p.xz, r);
    p = vec3(f * (along * cos(a) - p.y * sin(a)) + r * across, along * sin(a) + p.y * cos(a)).xzy;
    return lift;
  }`;

interface Head { x: number; z: number; run: number; since: number; from: number; to: number }
const heads = new WeakMap<Tractor, Head>();

/** Tell the shaders where each head is and what it has on it. */
export function reaping(farm: Farm): void {
  let n = 0;
  for (const t of farm.tractors) {
    if (!t.combine || !t.tool || n >= HEADS) continue;
    const q = t.toolPose, cos = Math.cos(q.h), sin = Math.sin(q.h), ahead = -workOf("harvest", t.tool.rig).back;
    const x = q.x + cos * ahead, z = q.z + sin * ahead;
    const h = heads.get(t) ?? { x, z, run: 0, since: IN, from: 0, to: 0 }, moved = Math.hypot(x - h.x, z - h.z);
    heads.set(t, h);
    h.x = x; h.z = z;
    // Which stretch of the knife has crop just ahead of it.
    let from = Infinity, to = -Infinity;
    if (t.cutting === "harvest") {
      const step = t.width / 9;
      for (let i = 0; i < 9; i++) {
        const v = (i - 4) * step, px = x + cos * 0.45 - sin * v, pz = z + sin * 0.45 + cos * v;
        if (farm.soils.find((s) => s.has(px, pz))?.at(px, pz) !== PLANTED) continue;
        from = Math.min(from, v - step / 2); to = Math.max(to, v + step / 2);
      }
    }
    if (from < to) {
      // A short gap, as in a bend, doesn't empty the head.
      h.run = h.since < IN ? h.run + h.since + moved : moved;
      h.since = 0; h.from = from; h.to = to;
    } else h.since += moved;
    reapIs.uReapAt.value[n]!.set(x, z, cos, sin);
    reapIs.uReapBy.value[n]!.set(h.from, h.to, h.since, h.since + h.run);
    n++;
  }
  for (; n < HEADS; n++) reapIs.uReapBy.value[n]!.set(0, 0, 0, 0);
}
