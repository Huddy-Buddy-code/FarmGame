/**
 * Lying snow, for every shader that draws ground: how the wind has shaped it,
 * what still pokes out, and where wheels have been since it last fell.
 */
import * as THREE from "three";
import { LAND } from "../../game/land/land";
import { Marks } from "../../game/land/marks";

/** Meters across of each map of tracks, finest first. The first three follow the camera, like the maps in trace.ts. */
export const SNOW_MAPS = 4, SNOW_DOTS = 2048;
export const lying = {
  /** r = how hard wheels pressed, g = that, times the inches that had fallen by then. */
  tSnow: { value: new THREE.DataArrayTexture() as THREE.Texture },
  /** Where cattle have stepped. Only the picture needs them, so they aren't saved with the farm. */
  hooves: new Marks(20000),
  /** Which winter it is: tracks from any other are long gone. */
  winter: 0,
  /** Meters lying on open ground, and inches that have come down this winter. */
  uDeep: { value: 0 }, uFell: { value: 0 },
  /** 1 once there are any tracks to look up. */
  uTracked: { value: 0 },
};

const size = LAND.size.toFixed(2);
/** Needs NOISE and TRACE, and `aim(w)` called first for `pressed`. */
export const SNOW_GL = /* glsl */ `uniform sampler2DArray tSnow; uniform float uDeep, uFell, uTracked;
  // How fresh and firm the tracks are, 0 to 1. Two inches of new snow hides them.
  float pressed(vec2 w, vec2 dx, vec2 dy){ if (uTracked < 0.5) return 0.0; vec2 c = vec2(0.0);
    if (k2 < 1.0) c = textureGrad(tSnow, vec3(w / ${size}, 3.0), dx / ${size}, dy / ${size}).rg;
    if (k1 < 1.0 && k2 > 0.0) c = mix(c, textureGrad(tSnow, vec3(w / uG2.z, 2.0), dx / uG2.z, dy / uG2.z).rg, k2);
    if (k0 < 1.0 && k1 > 0.0) c = mix(c, textureGrad(tSnow, vec3(w / uG1.z, 1.0), dx / uG1.z, dy / uG1.z).rg, k1);
    if (k0 > 0.0) c = mix(c, textureGrad(tSnow, vec3(w / uG0.z, 0.0), dx / uG0.z, dy / uG0.z).rg, k0);
    return c.x < 0.004 ? 0.0 : min(1.0, c.x) * (1.0 - smoothstep(0.2, 2.0, uFell - c.y / c.x)); }
  // The wind's work: long swells, tongues lying along it, and small ripples across it. px = meters under each pixel.
  float drifted(vec2 w, float px){ vec2 q = mat2(0.88, -0.47, 0.47, 0.88) * w; q.y += 1.6 * vnoise(q * 0.13);
    float h = 0.5 * (vnoise(q * vec2(0.028, 0.055) + 4.0) - 0.5) + 0.3 * (vnoise(q * vec2(0.09, 0.27) + 9.0) - 0.5);
    float a = 1.0 - smoothstep(0.25, 0.8, px); if (a > 0.0) h += a * 0.13 * (vnoise(q * vec2(0.42, 1.3) + 2.0) - 0.5);
    float b = 1.0 - smoothstep(0.05, 0.14, px); if (b > 0.0) h += b * 0.022 * (vnoise(vec2(q.x * 4.6 + 2.2 * vnoise(q * 0.9), q.y * 1.1)) - 0.5) * smoothstep(0.3, 0.7, vnoise(q * 0.21 + 50.0));
    return h; }
  vec2 driftTip(vec2 w, float px, float h){ vec2 a = dFdx(w), b = dFdy(w), d = vec2(dFdx(h), dFdy(h));
    if (px > 0.025) return vec2(b.y * d.x - a.y * d.y, a.x * d.y - b.x * d.x) / (a.x * b.y - a.y * b.x); // unless very close, the pixels next door are near enough
    float e = max(0.06, px); return vec2(drifted(w + vec2(e, 0.0), px) - h, drifted(w + vec2(0.0, e), px) - h) / e; }
  // White on the crests, blue in the hollows. press = squeezed by a wheel.
  vec3 snowColor(float h, float press){ return mix(mix(vec3(0.43, 0.505, 0.61), vec3(0.62, 0.665, 0.72), clamp(0.5 + h * 1.5, 0.0, 1.0)), vec3(0.33, 0.385, 0.46), press * 0.75); }
  // Now and then a crystal catches the sun, and another as you move past.
  float glint(vec2 w, float px){ float k = 1.0 - smoothstep(0.008, 0.02, px); if (k <= 0.0) return 0.0;
    vec2 c = floor(w * 34.0); float r = fract(hash21(c) + dot(cameraPosition.xz, vec2(0.11, 0.07))); return k * step(0.993, hash21(c + 5.0)) * smoothstep(0.12, 0.0, abs(r - 0.5)); }`;
