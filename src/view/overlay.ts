/** Things drawn on the ground to show what you've picked and where it's going. */
import * as THREE from "three";
import type { PathPoint } from "../game/driving/dubins";
import { corners } from "../game/buildings";
import { footprint } from "../game/farm";
import type { Farm } from "../game/farm";
import type { Field, Pt } from "../game/land/land";
import { Tractor } from "../game/machines/tractor";
import { RELIEF, reliefIs } from "./land/relief";
import type { Unit } from "../game/machines/tractor";

const HEIGHT = 0.32;
const DONE = "#62e0a0", PICKED = "#ffc93c", ROUTE = "#ffd772", LATER = "#dfe6ea";

/** A band along a line, a steady width on screen however far out you are. */
class Ribbon {
  readonly mesh: THREE.Mesh;
  private readonly u;
  constructor(color: string, dashed: boolean, wide: { value: number }, clock: { value: number }) {
    this.u = { uColor: { value: new THREE.Color(color) }, uWide: wide, uTime: clock, uFrom: { value: 0 }, uTo: { value: 1e9 }, uFade: { value: 1 }, uDash: { value: dashed ? 1 : 0 }, ...reliefIs };
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec3 aSide; uniform float uWide; varying float vD, vE; ${RELIEF} void main(){ vD = aSide.z; vE = position.y; vec2 w = position.xz + aSide.xy * uWide; vRaise = highAt(w); gl_Position = projectionMatrix * viewMatrix * vec4(w.x, ${HEIGHT.toFixed(2)} + vRaise, w.y, 1.0); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uWide, uTime, uFrom, uTo, uFade, uDash; varying float vD, vE;
        void main(){ if (vD < uFrom || vD > uTo) discard;
          float gap = uWide * 9.0, f = fract((vD - uTime * uWide * 7.0) / gap), run = uDash > 0.5 ? smoothstep(0.0, 0.08, f) * smoothstep(0.62, 0.54, f) : 0.72 + 0.28 * smoothstep(0.0, 0.1, f) * smoothstep(0.5, 0.4, f);
          gl_FragColor = vec4(uColor, run * smoothstep(1.0, 0.6, abs(vE)) * 0.92 * uFade); }`,
    });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
  }

  set(points: Pt[] | null): void {
    const g = this.mesh.geometry;
    this.mesh.visible = points !== null && points.length > 1;
    if (!points || points.length < 2) return;
    const pos: number[] = [], side: number[] = [], idx: number[] = [];
    let d = 0;
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)]!, b = points[Math.min(points.length - 1, i + 1)]!, len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      if (i) d += Math.hypot(p.x - a.x, p.z - a.z);
      for (const s of [1, -1]) { pos.push(p.x, s, p.z); side.push((-(b.z - a.z) / len) * s, ((b.x - a.x) / len) * s, d); }
      if (i) { const n = i * 2; idx.push(n - 2, n - 1, n, n, n - 1, n + 1); }
    });
    this.long = d;
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aSide", new THREE.Float32BufferAttribute(side, 3)); g.setIndex(idx);
  }
  /** How far along it goes. */
  long = 0;
  from(d: number): void { this.u.uFrom.value = d; }
  /** Show it only up to here, and only so strongly. */
  upTo(d: number, fade: number): void { this.u.uTo.value = d; this.u.uFade.value = fade; }
}

/** Every few points is plenty for drawing. */
const thin = (p: PathPoint[]): PathPoint[] => p.filter((_, i) => i % 3 === 0 || i === p.length - 1);

interface Trail { now: Ribbon; later: Ribbon; path: PathPoint[] | null; version: number; legs: Pt[]; at: PathPoint | null; todo: Pt[]; stops: Pt[] }

export class Overlay {
  readonly group = new THREE.Group();
  private readonly wide = { value: 0.3 };
  private readonly bold = { value: 0.6 };
  private readonly clock = { value: 0 };
  private readonly trails = new Map<Tractor, Trail>();
  private readonly rings: THREE.Mesh[] = [];
  private readonly pins: THREE.Mesh[] = [];
  private readonly outline = new Ribbon(PICKED, false, this.wide, this.clock);
  private readonly pings: { mesh: THREE.Mesh; age: number }[] = [];
  private outlined: Field | null = null;
  /** Runs round a field where a job was just finished. */
  private readonly shine: Ribbon;
  private shining = Infinity;
  /** Outlines of where machines live, with a point at the front. */
  private readonly plots = new Map<Unit, { line: Ribbon; at: unknown }>();

  constructor() { this.shine = new Ribbon(DONE, false, this.bold, this.clock); this.group.add(this.outline.mesh, this.shine.mesh); }

  /** Light up the edge of a field, once round. */
  glow(field: Field): void { this.shine.set([...field.poly, field.poly[0]!]); this.shining = 0; }

  private disc(inner: number, color: string): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.RingGeometry(inner, 1, 44).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false }));
    m.renderOrder = 4;
    m.position.y = HEIGHT;
    this.group.add(m);
    return m;
  }

  /** A quick pulse where an order landed. */
  ping(x: number, z: number, good = true): void {
    const mesh = this.disc(0.72, good ? "#8fe07a" : "#ff5a3c");
    mesh.position.x = x; mesh.position.z = z;
    this.pings.push({ mesh, age: 0 });
  }

  update(farm: Farm, picked: Unit[], field: Field | null, homes: Unit[], zoom: number, real: number): void {
    this.clock.value += real;
    this.wide.value = Math.max(0.16, zoom * 0.0026); this.bold.value = this.wide.value * 1.9;
    this.shining += real;
    this.shine.mesh.visible = this.shining < 2.2;
    if (this.shine.mesh.visible) this.shine.upTo(this.shine.long * (1 - (1 - Math.min(1, this.shining / 0.8)) ** 2), 1 - Math.max(0, this.shining - 1.4) / 0.8);
    // Rings under what's picked. Bigger from far off, so you can still find it.
    while (this.rings.length < picked.length) this.rings.push(this.disc(0.9, PICKED));
    this.rings.forEach((r, i) => {
      const t = picked[i];
      r.visible = t !== undefined;
      if (t) { const on = t instanceof Tractor ? (t.combine && t.large ? 0 : t.large ? 1.7 : t.truck ? 2.4 : 1.1) : t.middle; r.position.x = t.pose.x + Math.cos(t.pose.h) * on; r.position.z = t.pose.z + Math.sin(t.pose.h) * on; r.scale.setScalar(Math.max(t instanceof Tractor ? (t.combine && t.large ? 6.4 : t.large ? 4.7 : t.truck ? 4.4 : 3.4) : Math.max(3.4, t.half), zoom * 0.016)); }
    });

    if (this.outlined !== field) { this.outlined = field; this.outline.set(field ? [...field.poly, field.poly[0]!] : null); }

    for (const [m, p] of this.plots) if (!homes.includes(m)) { this.group.remove(p.line.mesh); p.line.mesh.geometry.dispose(); this.plots.delete(m); }
    for (const m of homes) {
      let p = this.plots.get(m);
      if (!p) { p = { line: new Ribbon(LATER, false, this.wide, this.clock), at: null }; this.plots.set(m, p); this.group.add(p.line.mesh); }
      if (p.at === m.home) continue;
      p.at = m.home;
      const box = footprint(m), [a, b, c, d] = corners(m.home, box) as [Pt, Pt, Pt, Pt], tip = { x: (b.x + c.x) / 2 + Math.cos(m.home.h) * 1.1, z: (b.z + c.z) / 2 + Math.sin(m.home.h) * 1.1 };
      p.line.set([a, b, tip, c, d, a]);
    }

    let pin = 0;
    for (const [t, tr] of this.trails) if (!picked.includes(t)) { this.group.remove(tr.now.mesh, tr.later.mesh); this.trails.delete(t); }
    for (const t of picked) {
      if (!(t instanceof Tractor)) continue;
      let tr = this.trails.get(t);
      if (!tr) {
        tr = { now: new Ribbon(ROUTE, false, this.wide, this.clock), later: new Ribbon(LATER, true, this.wide, this.clock), path: null, version: -1, legs: [], at: null, todo: [], stops: [] };
        this.trails.set(t, tr);
        this.group.add(tr.now.mesh, tr.later.mesh);
      }
      if (tr.path !== t.path) { tr.path = t.path; tr.now.set(t.path && thin(t.path)); }
      tr.now.from(t.along);
      if (tr.version !== t.version) {
        tr.version = t.version; tr.legs = []; tr.at = null;
        tr.todo = t.queue.map((o) => farm.whereTo(o, t)).filter((p) => p !== null);
        const first = t.order && farm.whereTo(t.order, t);
        tr.stops = [...(first ? [first] : []), ...tr.todo];
        tr.later.set(null);
      }
      // Work out where the queued legs will run, one a frame so nothing hitches.
      const next = tr.todo.shift();
      if (next) {
        const end = t.path?.[t.path.length - 1], from = tr.at ?? { ...((t.order && farm.whereTo(t.order, t)) || t.pose), h: end?.h ?? t.pose.h }, leg = farm.roads.plan(from, next, [], undefined, undefined, true);
        tr.legs.push(...thin(leg)); tr.at = leg[leg.length - 1]!;
        tr.later.set(tr.legs);
      }
      for (const p of tr.stops) {
        const m = this.pins[pin] ??= this.disc(0.55, "#fff6dc");
        pin++;
        m.visible = true; m.position.x = p.x; m.position.z = p.z; m.scale.setScalar(Math.max(0.9, zoom * 0.0075));
      }
    }
    for (; pin < this.pins.length; pin++) this.pins[pin]!.visible = false;

    for (let i = this.pings.length - 1; i >= 0; i--) {
      const p = this.pings[i]!, f = (p.age += real) / 0.55;
      p.mesh.scale.setScalar(Math.max(1.6, zoom * 0.02) * (1.25 - 0.9 * f));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - f * f;
      if (f >= 1) { this.group.remove(p.mesh); this.pings.splice(i, 1); }
    }
  }
}
