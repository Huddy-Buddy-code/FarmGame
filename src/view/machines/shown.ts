/**
 * Where a tractor that bends in the middle is drawn. The game drives it by its back axle, but the real thing swings
 * both halves about the joint, so the back half is drawn a little off that line while the joint is opening or closing.
 * Whatever's hitched behind asks here, so it stays on the drawbar.
 */
import { ahead, type Tool, type Tractor } from "../../game/machines/tractor";
import type { Pose } from "../../game/config";

export const shown = new WeakMap<Tractor, Pose>();

/** The pose to draw a tractor at, or to hang a mounted tool from. */
export function poseOf(t: Tractor): Pose;
export function poseOf(t: Tractor | null | undefined): Pose | undefined;
export function poseOf(t: Tractor | null | undefined): Pose | undefined { return t ? shown.get(t) ?? t.pose : undefined; }

/** A wagon's own pose, swung over to meet its pin where that's drawn. */
export function trailed(w: Tool): Pose {
  const at = w.by && shown.get(w.by);
  if (!at) return w.pose;
  const pin = ahead(at, -w.rig.pin!), h = Math.atan2(pin.z - w.pose.z, pin.x - w.pose.x);
  return ahead({ ...pin, h }, -w.rig.tongue!);
}

/** The drawn pose for a bend: the pose turned by `by` about the joint, `joint` meters ahead of the back axle. */
export function swung(p: Pose, joint: number, by: number): Pose {
  const at = ahead(p, joint);
  return ahead({ ...at, h: p.h + by }, -joint);
}
