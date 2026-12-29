/** The slow-vehicle sign for the back of anything that's towed: an orange triangle, point up, in a dark red border. */
import * as THREE from "three";
import type { Kit } from "../kit";

/** A triangle facing back along x, point up. */
const triangle = (r: number, thick: number): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, thick, 3).rotateY(Math.PI / 2).rotateZ(Math.PI / 2);

/** `x` is the face it's fixed to, and `y` its middle. */
export function slowSign(k: Kit, x: number, y: number, z = 0, r = 0.24): void {
  k.add(triangle(r, 0.016), "#8f1a14", { at: [x - 0.008, y, z] }, { rough: 0.3 }).add(triangle(r * 0.68, 0.016), "#ff5a14", { at: [x - 0.014, y, z] }, { rough: 0.5 });
}
