/** The whole farm in the corner. Click it to look somewhere; right-click to send someone there. */
import { KINDS, corners } from "../game/buildings";
import type { Farm } from "../game/farm";
import { REACH, ROADS, wooded } from "../game/land/land";
import type { Pt } from "../game/land/land";
import { PHOTO } from "../view/land/country";
import type { Stage } from "../view/stage";
import type { Tractor } from "../game/machines/tractor";

const W = 168, H = Math.round((W * (REACH.z1 - REACH.z0)) / (REACH.x1 - REACH.x0)), DPR = 2, K = (W * DPR) / (REACH.x1 - REACH.x0);

export class Minimap {
  readonly canvas = document.createElement("canvas");
  private readonly base = document.createElement("canvas");
  private hasPhoto = false;
  private wait = 0;

  constructor(private readonly farm: Farm, private readonly stage: Stage, send: (p: Pt, later: boolean) => void) {
    for (const c of [this.canvas, this.base]) { c.width = W * DPR; c.height = H * DPR; }
    this.canvas.style.width = `${W}px`; this.canvas.style.height = `${H}px`;
    this.canvas.setAttribute("aria-label", "Map of the farm");
    this.drawBase();
    const at = (e: PointerEvent): Pt => { const r = this.canvas.getBoundingClientRect(); return { x: REACH.x0 + ((e.clientX - r.left) / r.width) * (REACH.x1 - REACH.x0), z: REACH.z0 + ((e.clientY - r.top) / r.height) * (REACH.z1 - REACH.z0) }; };
    let down = false;
    this.canvas.addEventListener("pointerdown", (e) => { const p = at(e); if (e.button === 2) send(p, e.shiftKey); if (e.button) return; down = true; this.canvas.setPointerCapture(e.pointerId); stage.goTo(p.x, p.z); });
    this.canvas.addEventListener("pointermove", (e) => { if (down) { const p = at(e); stage.goTo(p.x, p.z); } });
    for (const n of ["pointerup", "pointercancel"]) this.canvas.addEventListener(n, () => { down = false; });
  }

  private line(g: CanvasRenderingContext2D, pts: Pt[], close = false): void {
    g.beginPath();
    pts.forEach((p, i) => { const x = (p.x - REACH.x0) * K, y = (p.z - REACH.z0) * K; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    if (close) g.closePath();
  }

  private drawBase(): void {
    const g = this.base.getContext("2d")!, photo = this.stage.country.photo;
    if (photo) {
      this.hasPhoto = true;
      const s = photo.width / PHOTO.size;
      g.filter = "saturate(0.45) brightness(0.95) sepia(0.35)";
      g.drawImage(photo, (REACH.x0 - PHOTO.x0) * s, (REACH.z0 - PHOTO.z0) * s, (REACH.x1 - REACH.x0) * s, (REACH.z1 - REACH.z0) * s, 0, 0, W * DPR, H * DPR);
      g.filter = "none";
    } else {
      g.fillStyle = "#6d6546"; g.fillRect(0, 0, W * DPR, H * DPR);
      g.fillStyle = "#4a4632";
      for (let y = 0; y < H * DPR; y += 4) for (let x = 0; x < W * DPR; x += 4) if (wooded(REACH.x0 + x / K, REACH.z0 + y / K)) g.fillRect(x, y, 4, 4);
    }
    g.strokeStyle = "#cfc6b2"; g.lineWidth = 3;
    for (const r of ROADS) { this.line(g, r.line); g.stroke(); }
  }

  update(picked: Tractor[], real: number): void {
    this.wait -= real;
    if (this.wait > 0) return;
    this.wait = 0.1;
    if (!this.hasPhoto && this.stage.country.photo) this.drawBase();
    const g = this.canvas.getContext("2d")!, f = this.farm;
    g.drawImage(this.base, 0, 0);
    for (const s of f.soils) {
      this.line(g, s.field.poly, true);
      // Bare, plowed brown, then green crops turning gold.
      const c = s.stand(f.day), t = c?.tan ?? 0, up = Math.min(1, (c?.height ?? 0) / (s.crop === "corn" ? 0.8 : 0.28)), mix = (a: number, b: number, k: number): number => a + (b - a) * k;
      g.fillStyle = `rgba(58, 38, 24, ${0.12 + 0.75 * (s.share(1) + s.share(2))})`; g.fill();
      if (c) { g.fillStyle = `rgba(${mix(78, 196, t)}, ${mix(118, 164, t)}, ${mix(44, 96, t)}, ${0.92 * up * s.share(2)})`; g.fill(); }
      g.strokeStyle = "rgba(255, 244, 214, 0.75)"; g.lineWidth = 2; g.stroke();
    }
    g.fillStyle = "#f3ead2";
    for (const b of f.buildings) { const k = KINDS[b.kind]; this.line(g, corners(b, [-k.d / 2 - 2, -k.w / 2 - 2, k.d / 2 + 2, k.w / 2 + 2]), true); g.fill(); }
    this.line(g, this.stage.view(), true);
    g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke();
    for (const t of f.tractors) {
      g.beginPath(); g.arc((t.pose.x - REACH.x0) * K, (t.pose.z - REACH.z0) * K, picked.includes(t) ? 8 : 6.5, 0, 7);
      g.fillStyle = t.paint; g.fill();
      g.strokeStyle = picked.includes(t) ? "#ffc93c" : "#fff"; g.lineWidth = picked.includes(t) ? 4 : 2.5; g.stroke();
    }
  }
}
