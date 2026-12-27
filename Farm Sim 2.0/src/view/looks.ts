/** The visual styles. Same farm, same rules; only the picture changes. */
import * as THREE from "three";

export type LookId = "clear" | "dust" | "mud" | "evening" | "photo";
export interface Look {
  name: string; blurb: string;
  sun: number; sunColor: string; /** Scales the sun's height: low means long shadows. */ sunHeight: number; softness: number;
  sky: number; skyColor: string; bounce: string; env: number;
  leafSize: number;
  wet: number; dust: number;
  haze: string; hazeFar: number;
  /** How far black has washed out, for old film. */ faded?: number;
  exposure: number; saturation: number; contrast: number; tint: string; clouds: number;
}

export const LOOKS: Record<LookId, Look> = {
  clear: {
    name: "Clear day", blurb: "Blue sky, clean air, true color",
    sun: 5.4, sunColor: "#fff3e0", sunHeight: 0.74, softness: 1.8, sky: 0.95, skyColor: "#a3c6f2", bounce: "#6e6b52", env: 0.27,
    leafSize: 0.62, wet: 0, dust: 0.7, haze: "#a9c2d8", hazeFar: 1500,
    exposure: 1.02, saturation: 1.04, contrast: 1.62, tint: "#fdfcfa", clouds: 0.25,
  },
  dust: {
    name: "Dust & sun", blurb: "Hard light and a dry fall",
    sun: 4.9, sunColor: "#fff0da", sunHeight: 0.62, softness: 2, sky: 0.8, skyColor: "#b4c9e2", bounce: "#7d6a52", env: 0.22,
    leafSize: 0.52, wet: 0, dust: 1.7, haze: "#d3c1a0", hazeFar: 480,
    exposure: 1.0, saturation: 0.84, contrast: 1.55, tint: "#fffaf2", clouds: 0.5,
  },
  mud: {
    name: "Mud season", blurb: "Overcast, wet and heavy",
    sun: 2.3, sunColor: "#f1efe8", sunHeight: 0.85, softness: 6, sky: 1.35, skyColor: "#c6d0d8", bounce: "#5a5046", env: 0.45,
    leafSize: 0.7, wet: 1, dust: 0.12, haze: "#a9b1b5", hazeFar: 620,
    exposure: 0.92, saturation: 0.76, contrast: 1.6, tint: "#f3f8ff", clouds: 0.25,
  },
  evening: {
    name: "Harvest evening", blurb: "Low amber sun, long shadows",
    sun: 6, sunColor: "#ffc896", sunHeight: 0.14, softness: 3, sky: 0.95, skyColor: "#8b9fd0", bounce: "#6a5548", env: 0.24,
    leafSize: 0.56, wet: 0, dust: 2.2, haze: "#e2b48c", hazeFar: 380,
    exposure: 1.2, saturation: 0.9, contrast: 1.38, tint: "#fff8f0", clouds: 0.3,
  },
  photo: {
    name: "Old photograph", blurb: "Faded color, like a family album",
    sun: 4.4, sunColor: "#fff0d4", sunHeight: 0.7, softness: 2.5, sky: 1.15, skyColor: "#cdd3d0", bounce: "#80705a", env: 0.26,
    leafSize: 0.56, wet: 0, dust: 1.5, haze: "#d8cbaa", hazeFar: 420,
    exposure: 1.3, saturation: 0.55, contrast: 1.45, tint: "#ffedc9", clouds: 0.3, faded: 0.13,
  },
};

/** Settings every shader shares, so switching looks needs no rebuilding. */
export const shade = {
  /** Toward the sun (or moon), and how much daylight there is. */
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uDay: { value: 1 }, tTrees: { value: new THREE.Texture() as THREE.Texture },
  /** The season: how green the grass is, and how far the leaves have turned. */
  uGreen: { value: 0 }, uTurn: { value: 0 }, /** Leaves lying about: thick in fall, gone by summer. */ uFallen: { value: 0 },
  uWet: { value: 0 }, /** Snow lying on everything, 0 to 1. */ uSnow: { value: 0 }, /** Rain coming down, and a clock for its ripples. */ uRain: { value: 0 }, uTick: { value: 0 }, uLeaves: { value: 1 }, uLeafSize: { value: 1 },
  tPhoto: { value: new THREE.Texture() as THREE.Texture }, uPhotoRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uPhotoOn: { value: 0 },
};

/** The color of lying snow. */
export const SNOW = "vec3(0.56, 0.62, 0.70)";

/** GLSL that puts a leaf card's corner `p` in place. A fallen leaf is gone, though some leave a twig. The shade on the ground uses it too. */
export const LEAF_CARD = /* glsl */ `float across = step(1.5, aCard.w), falls = aCard.w - across * 2.0, gone = step(uLeaves, falls) * step(0.0005, falls);
  float twig = falls > 0.985 ? 1.0 : step(fract(falls * 91.7), 0.3);
  p = aCard.xyz + (p - aCard.xyz) * (falls < 0.0005 ? 0.62 : uLeafSize) * mix(1.0, twig * mix(1.7, 0.07, across), gone);`;
