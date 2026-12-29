/** Dust, smoke, water, sparks, flying soil, and the gulls that follow a plow. */
import type { Crop } from "../game/crops/crop";
import * as THREE from "three";
import { BOTTOMS, PLOW_BACK, bottomAt } from "../game/config";
import type { Farm } from "../game/farm";
import type { Machine } from "./machines/machines";
import { RELIEF, high, reliefIs } from "./land/relief";
import { clodGeometry } from "./land/soilart";

const MAX = 2400;
interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; grow: number; life: number; color: THREE.Color; alpha: number; gravity: number; drag: number; hard: number }

const PRILL = new THREE.Color("#e6e3d8"), WATER = new THREE.Color("#dceaf0"), SPARK = new THREE.Color(6, 3.2, 0.9), DUST = new THREE.Color("#a8916f"), SOIL = new THREE.Color("#3f2c20"), HUSK = new THREE.Color("#cbb27c"), GRAIN = { corn: new THREE.Color("#dba53a"), wheat: new THREE.Color("#c79c63") }, CHAFF = new THREE.Color("#e0c078"), POWDER = new THREE.Color("#e9f0f7");
const rand = (a: number, b: number): number => a + Math.random() * (b - a);

export class Effects {
  readonly group = new THREE.Group();
  private readonly points: THREE.Points;
  private readonly live: { p: Puff; age: number }[] = [];
  private readonly pos = new Float32Array(MAX * 3);
  private readonly col = new Float32Array(MAX * 4);
  private readonly dat = new Float32Array(MAX * 2);
  /** Pixels per meter at distance 1, and the current daylight tint. */
  readonly uniforms = { uPx: { value: 1 }, uLight: { value: new THREE.Color(1, 1, 1) }, ...reliefIs };
  private readonly gulls: { root: THREE.Group; wings: THREE.Mesh[]; phase: number; home: THREE.Vector3; at: THREE.Vector3 }[] = [];
  private flock = 0;
  /** How dusty the ground is; set by the look. */
  dust = 1;
  private readonly clods = new THREE.InstancedMesh(clodGeometry(4, 0), new THREE.MeshStandardMaterial({ color: "#38271b", roughness: 0.95 }), 320);
  private readonly thrown: { at: THREE.Vector3; v: THREE.Vector3; spin: THREE.Euler; size: number }[] = [];
  private due = { smoke: 0, dust: 0, soil: 0, haze: 0, water: 0, husk: 0, grain: 0, splash: 0, powder: 0, mist: 0, prill: 0, trash: 0 };

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); g.setAttribute("aColor", new THREE.BufferAttribute(this.col, 4)); g.setAttribute("aData", new THREE.BufferAttribute(this.dat, 2));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 aColor; attribute vec2 aData; varying vec4 vC; varying float vHard; uniform float uPx; ${RELIEF}
        void main(){ vC = aColor; vHard = aData.y; vRaise = highAt(position.xz); vec4 mv = modelViewMatrix * vec4(position + vec3(0.0, vRaise, 0.0), 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = max(1.0, aData.x * uPx / -mv.z); }`,
      fragmentShader: `varying vec4 vC; varying float vHard; uniform vec3 uLight;
        void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = mix(exp(-r * r * 3.2) * (1.0 - smoothstep(0.7, 1.0, r)), 1.0 - smoothstep(0.75, 1.0, r), vHard);
          vec3 c = vC.rgb; c *= max(max(c.r, c.g), c.b) > 1.0 ? vec3(1.0) : uLight; gl_FragColor = vec4(c, vC.a * a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.clods.frustumCulled = false; this.clods.castShadow = true;
    this.group.add(this.points, this.clods);

    const white = new THREE.MeshStandardMaterial({ color: "#8d8a82", side: THREE.DoubleSide, roughness: 0.8 }), grey = new THREE.MeshStandardMaterial({ color: "#aab2b6", side: THREE.DoubleSide, roughness: 0.8 });
    const wing = new THREE.BufferGeometry();
    wing.setAttribute("position", new THREE.Float32BufferAttribute([0.14, 0, 0, -0.16, 0, 0, 0.1, 0.04, 0.4, -0.16, 0, 0, -0.08, 0.04, 0.42, 0.1, 0.04, 0.4, 0.1, 0.04, 0.4, -0.08, 0.04, 0.42, -0.16, 0, 0.85], 3)); wing.computeVertexNormals();
    for (let i = 0; i < 9; i++) {
      const root = new THREE.Group(), body = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6).scale(2.3, 0.9, 0.9), white);
      const wings = [1, -1].map((s) => { const w = new THREE.Mesh(wing, grey); w.scale.z = s; w.castShadow = true; root.add(w); return w; });
      root.add(body); root.scale.setScalar(0.62);
      const a = rand(0, 6.28), home = new THREE.Vector3(120 + Math.cos(a) * 20, 40, -80 + Math.sin(a) * 20);
      root.position.copy(home); this.group.add(root);
      this.gulls.push({ root, wings, phase: rand(0, 10), home, at: home.clone() });
    }
  }

  /** Snow to kick up, 0 to 1. */
  snow = 0;
  setLook(dust: number, snow: number): void { this.dust = dust; this.snow = snow; }

  private emit(p: Partial<Puff> & Pick<Puff, "x" | "y" | "z" | "color">): void {
    if (this.live.length >= MAX) return;
    this.live.push({ age: 0, p: { vx: 0, vy: 0, vz: 0, size: 1, grow: 0, life: 1, alpha: 0.4, gravity: 0, drag: 1, hard: 0, ...p } });
  }

  private count(kind: keyof Effects["due"], perSecond: number, dt: number): number {
    this.due[kind] += perSecond * dt;
    const n = Math.floor(this.due[kind]);
    this.due[kind] -= n;
    return Math.min(n, 60);
  }

  /** A jet from the nozzle to where it hits. */
  spray(from: THREE.Vector3, to: THREE.Vector3, dirty: boolean, dt: number): void {
    const n = this.count("water", 700, dt), d = to.clone().sub(from), flight = d.length() / 26;
    d.divideScalar(flight);
    for (let i = 0; i < n; i++) {
      const t = Math.random();
      if (i % 3) this.emit({ x: from.x + d.x * flight * t, y: from.y + d.y * flight * t, z: from.z + d.z * flight * t, vx: d.x, vy: d.y, vz: d.z, size: 0.12 + t * 0.3, life: flight * (1 - t) + 0.02, color: WATER, alpha: 0.45, drag: 0, hard: 0.3 });
      else {
        const muddy = dirty && Math.random() < 0.6;
        this.emit({ x: to.x, y: to.y, z: to.z, vx: rand(-2.4, 2.4), vy: rand(0.3, 3.2), vz: rand(-1.2, 3), size: muddy ? 0.12 : rand(0.2, 0.8), grow: muddy ? 0 : 1.2, life: rand(0.3, 0.7), color: muddy ? SOIL : WATER, alpha: muddy ? 0.9 : 0.22, gravity: 7, hard: muddy ? 0.7 : 0 });
      }
    }
  }

  /** Drops bouncing off the ground, close up. */
  splash(focus: THREE.Vector3, zoom: number, rain: number, real: number): void {
    const near = zoom * 1.1;
    for (let i = this.count("splash", 420 * rain * Math.min(1, zoom / 30) * (1 - Math.max(0, zoom - 45) / 25), real); i > 0; i--) this.emit({ x: focus.x + rand(-near, near), y: 0.04, z: focus.z + rand(-near, near), vx: rand(-0.3, 0.5), vy: rand(0.6, 1.5), vz: rand(-0.3, 0.3), size: rand(0.05, 0.11), grow: 0.25, life: rand(0.12, 0.24), color: WATER, alpha: 0.4, gravity: 9, hard: 0.2 });
  }

  sparks(at: THREE.Vector3): void {
    for (let i = 0; i < 26; i++) this.emit({ x: at.x, y: at.y, z: at.z, vx: rand(-3, 3), vy: rand(0.5, 4), vz: rand(-1, 3.5), size: 0.09, life: rand(0.25, 0.7), color: SPARK, alpha: 1, gravity: 9, hard: 1 });
  }

  /** Grain falling from a spout to wherever it lands. */
  grain(crop: Crop, x: number, z: number, y0: number, y1: number, dt: number): void {
    const fall = Math.sqrt((2 * Math.max(0.2, y0 - y1)) / 9.8);
    for (let i = this.count("grain", 420, dt); i > 0; i--) { const t = Math.random() * fall; this.emit({ x: x + rand(-0.1, 0.1), y: y0 - 4.9 * t * t, z: z + rand(-0.1, 0.1), vx: rand(-0.25, 0.25), vy: -9.8 * t, vz: rand(-0.25, 0.25), size: rand(0.07, 0.15), life: fall - t + 0.03, color: GRAIN[crop], alpha: 1, gravity: 9.8, drag: 0, hard: 1 }); }
    if (Math.random() < dt * 14) this.emit({ x, y: y1 + 0.2, z, vx: rand(0.1, 0.7), vy: rand(0.1, 0.5), vz: rand(-0.4, 0.3), size: 0.5, grow: 1.1, life: rand(0.8, 1.8), color: HUSK, alpha: 0.12 });
  }

  /** A puff of dust all round a new building. */
  thump(x: number, z: number, r: number): void {
    for (let i = 0; i < 70; i++) { const a = rand(0, 6.28), d = r * rand(0.7, 1.05); this.emit({ x: x + Math.cos(a) * d, y: rand(0.1, 0.8), z: z + Math.sin(a) * d, vx: Math.cos(a) * rand(0.5, 2.5), vy: rand(0.2, 1.4), vz: Math.sin(a) * rand(0.5, 2.5), size: rand(1, 2.2), grow: 1.6, life: rand(1, 2.4), color: DUST, alpha: 0.22, drag: 1.4 }); }
  }

  /** `near` is how far out to bother with: dust too small to see isn't worth drawing. */
  update(farm: Farm, models: Machine[], focus: THREE.Vector3, near: number, dt: number, real: number, time: number): void {
    for (const m of models) if (Math.hypot(m.unit.pose.x - focus.x, m.unit.pose.z - focus.z) < near) this.stir(m, dt, real);
    this.move(real);
    this.tumble(dt);
    const lead = farm.tractors.find((t) => t.cutting === "plow") ?? farm.tractors.find((t) => t.field && t.op === "plow"), p = lead?.pose;
    this.fly(lead?.cutting === "plow", lead !== undefined, p ? [p.x - Math.cos(p.h) * (PLOW_BACK + 5), p.z - Math.sin(p.h) * (PLOW_BACK + 5)] : [0, 0], real, time);
  }

  private stir(model: Machine, dt: number, real: number): void {
    const t = model.unit, h = t.pose.h, cos = Math.cos(h), sin = Math.sin(h), speed = Math.abs(t.speed);
    // Sped up, it covers a lot of ground between frames: spread things along that, and don't let them pile up.
    const gone = t.speed * dt, fast = dt / Math.max(real, 0.001), few = Math.min(1, 8 / fast), faint = Math.sqrt(Math.min(1, 6 / fast));
    const world = (dx: number, dz: number): [number, number] => { const on = dx - Math.random() * gone; return [t.pose.x + cos * on - sin * dz, t.pose.z + sin * on + cos * dz]; };

    if (t.engineOn) {
      const bad = 1 - t.parts.oil, e = model.exhaust, up = e.y - high(e.x, e.z), shade = 0.42 - 0.34 * Math.min(1, bad * (0.4 + t.load * 0.8));
      const col = new THREE.Color(shade, shade, shade * 1.03);
      for (let i = this.count("smoke", 7 + t.load * 26, real); i > 0; i--) { const back = Math.random() * gone; this.emit({ x: e.x - cos * back, y: up, z: e.z - sin * back, vx: rand(-0.2, 0.2) + 0.5, vy: rand(1.4, 2.2) + t.load, vz: rand(-0.2, 0.2), size: 0.28, grow: 0.9 + t.load, life: rand(0.9, 1.9), color: col, alpha: (0.1 + 0.32 * t.load) * (0.5 + bad) * faint, drag: 0.9 }); }
    }
    if (speed > 0.8) {
      const soil = t.onPlowed;
      for (let i = this.count("dust", speed * (soil || t.cutting ? 5 : 3) * this.dust * few, dt); i > 0; i--) {
        const [x, z] = world(-0.8, rand(0, 1) < 0.5 ? 1 : -1);
        this.emit({ x, y: 0.25, z, vx: rand(-0.4, 0.4) - cos * 0.5, vy: rand(0.2, 0.8), vz: rand(-0.4, 0.4) - sin * 0.5, size: 0.7, grow: 1.5, life: rand(1, 2.4), color: DUST, alpha: 0.13, drag: 0.8 });
      }
    }
    if (speed > 0.8 && this.snow > 0.3) {
      // Powder off the lugs, and a low cloud that hangs behind.
      for (let i = this.count("powder", speed * 9 * this.snow * few, dt); i > 0; i--) {
        const [x, z] = world(-1.1, (Math.random() < 0.5 ? 1 : -1) * rand(0.7, 1.1)), clump = Math.random() < 0.45;
        this.emit({ x, y: rand(0.1, 0.5), z, vx: rand(-0.5, 0.5) - cos * speed * 0.2, vy: clump ? rand(0.6, 1.9) : rand(0.1, 0.5), vz: rand(-0.5, 0.5) - sin * speed * 0.2, size: clump ? rand(0.05, 0.13) : 0.45, grow: clump ? 0 : 0.9, life: clump ? 0.5 : rand(0.6, 1.5), color: POWDER, alpha: clump ? 0.9 : 0.22, gravity: clump ? 6 : 0.1, drag: 0.9, hard: clump ? 0.8 : 0 });
      }
    }
    if (t.cutting === "harvest") {
      // Bits of leaf and chaff flying where the knife takes the crop.
      const wheat = t.tool?.crop === "wheat";
      for (let i = this.count("trash", speed * 7 * t.width * few, dt); i > 0; i--) {
        const [x, z] = world(-t.how.back + rand(-1.1, -0.1), rand(-0.5, 0.5) * t.width), back = rand(-0.2, 1.4);
        this.emit({ x, y: rand(0.9, wheat ? 1.3 : 1.8), z, vx: -cos * back + rand(-0.6, 0.6), vy: rand(1.0, 3.0), vz: -sin * back + rand(-0.6, 0.6), size: wheat ? rand(0.05, 0.1) : rand(0.08, 0.19), life: rand(0.4, 0.9), color: wheat ? CHAFF : HUSK, alpha: 0.95, gravity: 6, drag: 1, hard: 0.85 });
      }
      // Husks and leaf blowing out of the back, and dust off the head.
      for (let i = this.count("husk", 90 * few * (t.large ? 1.7 : 1), dt); i > 0; i--) {
        const [x, z] = world(t.large ? -6.6 : -5.9, rand(-0.8, 0.8) * (t.large ? 1.3 : 1.1)), out = rand(0.6, 2.6);
        this.emit({ x, y: rand(1.0, 1.6), z, vx: -cos * out + rand(-0.5, 0.9), vy: rand(-0.3, 0.9), vz: -sin * out + rand(-0.6, 0.5), size: t.tool?.crop === "wheat" ? rand(0.03, 0.08) : rand(0.05, 0.16), life: rand(0.6, 1.3), color: t.tool?.crop === "wheat" ? CHAFF : HUSK, alpha: 0.9, gravity: 3.2, drag: 1.3, hard: 0.8 });
      }
      for (let i = this.count("haze", 26 * this.dust * few, dt); i > 0; i--) {
        const [x, z] = Math.random() < 0.5 ? world(rand(2.6, 4.4) + (t.large ? 0.7 : 0), rand(-0.53, 0.53) * t.width) : world(-rand(5, 6.5), rand(-1, 1));
        this.emit({ x, y: rand(0.3, 1.4), z, vx: rand(0.4, 1.5), vy: rand(0.2, 0.7), vz: rand(-0.8, 0.1), size: rand(0.6, 1.4), grow: rand(0.8, 1.7), life: rand(1, 3), color: DUST, alpha: rand(0.03, 0.07), drag: 0.7 });
      }
    }
    if (t.cutting === "disc" || t.cutting === "plant") {
      // Dust boils up along the whole width, behind the blades or the openers.
      const q = t.toolPose, qc = Math.cos(q.h), qs = Math.sin(q.h), hard = t.cutting === "disc" ? 1 : 0.35, w = t.width / 2, back = t.how.back;
      for (let i = this.count("haze", 5.5 * t.width * hard * this.dust * few, dt); i > 0; i--) {
        const on = -back - rand(0, 1.8) - Math.random() * gone, z = rand(-w, w);
        this.emit({ x: q.x + qc * on - qs * z, y: rand(0.1, 0.5), z: q.z + qs * on + qc * z, vx: rand(0.3, 1.5), vy: rand(0.15, 0.7), vz: rand(-0.8, 0.1), size: rand(0.6, 1.3), grow: rand(0.8, 1.8), life: rand(1, 3.2), color: DUST, alpha: rand(0.02, 0.05), drag: 0.7 });
      }
    }
    if (t.cutting === "feed") {
      // Granules flung out to both sides in a wide fan, and a little dust off them.
      const q = t.toolPose, qc = Math.cos(q.h), qs = Math.sin(q.h), w = t.width / 2, back = t.how.back;
      for (let i = this.count("prill", 60 * t.width * few, dt); i > 0; i--) {
        const a = Math.PI + rand(-1.25, 1.25), v = w * rand(0.8, 1.9), dusty = Math.random() < 0.06, on = -back - Math.random() * gone, z = rand(-0.4, 0.4), out = Math.sin(a) * v, off = Math.cos(a) * v * 0.5;
        this.emit({ x: q.x + qc * on - qs * z, y: 0.85, z: q.z + qs * on + qc * z, vx: qc * off - qs * out, vy: rand(0.5, 1.5), vz: qs * off + qc * out, size: dusty ? 0.35 : rand(0.035, 0.06), grow: dusty ? 1.2 : 0, life: dusty ? rand(0.5, 1.1) : rand(0.45, 0.75), color: PRILL, alpha: dusty ? 0.08 : 0.95, gravity: dusty ? 0.3 : 4.5, drag: dusty ? 1.6 : 0.5, hard: dusty ? 0 : 0.8 });
      }
    }
    if (t.cutting === "spray") {
      // A fan of fine drops under every nozzle, and a little that hangs in the air.
      const q = t.toolPose, qc = Math.cos(q.h), qs = Math.sin(q.h), w = t.width / 2, back = t.how.back;
      for (let i = this.count("mist", 110 * t.width * few, dt); i > 0; i--) {
        const on = -back - Math.random() * gone, z = Math.round(rand(-w, w) / 0.5) * 0.5, drift = Math.random() < 0.12;
        this.emit({ x: q.x + qc * on - qs * z, y: 1.0, z: q.z + qs * on + qc * z, vx: rand(-0.5, 0.5) - qc * 0.8, vy: -rand(1.8, 3), vz: rand(-0.5, 0.5) - qs * 0.8, size: drift ? 0.3 : 0.09, grow: drift ? 0.9 : 0.5, life: drift ? rand(0.6, 1.3) : rand(0.25, 0.42), color: WATER, alpha: drift ? 0.13 : 0.5, drag: drift ? 2.4 : 0.6 });
      }
    }
    if (t.cutting === "plow") {
      const side = t.plow?.side ? -1 : 1, n = t.plow?.bottoms ?? BOTTOMS, q = t.toolPose, qc = Math.cos(q.h), qs = Math.sin(q.h);
      const world = (dx: number, dz: number): [number, number] => { const on = dx - Math.random() * gone; return [q.x + qc * on - qs * dz, q.z + qs * on + qc * dz]; };
      for (let i = this.count("soil", 47 * n, dt); i > 0 && this.thrown.length < this.clods.count; i--) {
        const b = bottomAt(Math.floor(Math.random() * n), n), [x, z] = world(-b.back + rand(0.05, 0.75), (b.wall + rand(0.55, 1.05)) * side), out = side * rand(0.3, 1.5), on = speed * rand(0.1, 0.4);
        this.thrown.push({ at: new THREE.Vector3(x, rand(0.2, 0.45), z), v: new THREE.Vector3(cos * on - sin * out, rand(0.3, 1.9), sin * on + cos * out), spin: new THREE.Euler(rand(0, 6), rand(0, 6), 0), size: 0.024 + 0.065 * Math.random() ** 2.2 });
      }
      for (let i = this.count("haze", 5 * n * this.dust * few, dt); i > 0; i--) {
        const [x, z] = world(-PLOW_BACK - rand(0.4, 2.6) * (n / BOTTOMS), rand(-1.6, 2) * (n / BOTTOMS) * side);
        this.emit({ x, y: rand(0.1, 0.5), z, vx: rand(0.4, 1.6), vy: rand(0.15, 0.6), vz: rand(-0.9, 0), size: rand(0.5, 1.1), grow: rand(0.7, 1.6), life: rand(0.9, 2.8), color: DUST, alpha: rand(0.015, 0.04), drag: 0.7 });
      }
    }
  }

  private tumble(dt: number): void {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (let i = this.thrown.length - 1; i >= 0; i--) {
      const c = this.thrown[i]!;
      c.v.y -= 9.8 * dt; c.at.addScaledVector(c.v, dt); c.spin.x += dt * 9; c.spin.y += dt * 5;
      if (c.at.y < 0.03) { this.thrown[i] = this.thrown[this.thrown.length - 1]!; this.thrown.pop(); }
    }
    this.thrown.forEach((c, i) => this.clods.setMatrixAt(i, m.compose(c.at, q.setFromEuler(c.spin), s.setScalar(c.size))));
    // The buffer keeps its full size; park the spares out of sight.
    m.makeScale(0, 0, 0);
    for (let i = this.thrown.length; i < this.clods.count; i++) this.clods.setMatrixAt(i, m);
    this.clods.instanceMatrix.needsUpdate = true;
  }

  private move(dt: number): void {
    let n = 0;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const l = this.live[i]!, p = l.p;
      l.age += dt;
      if (l.age >= p.life) { this.live[i] = this.live[this.live.length - 1]!; this.live.pop(); }
    }
    for (const { p, age } of this.live) {
      const f = age / p.life, slow = Math.exp(-p.drag * dt);
      p.vx *= slow; p.vz *= slow; p.vy = p.vy * slow - p.gravity * dt;
      p.x += p.vx * dt; p.y = Math.max(0.03, p.y + p.vy * dt); p.z += p.vz * dt;
      p.size += p.grow * dt;
      this.pos.set([p.x, p.y, p.z], n * 3);
      this.col.set([p.color.r, p.color.g, p.color.b, p.alpha * (p.hard ? 1 - f ** 4 : (1 - f) * Math.min(1, age * 8))], n * 4);
      this.dat.set([p.size, p.hard], n * 2);
      n++;
    }
    this.points.geometry.setDrawRange(0, n);
    for (const a of ["position", "aColor", "aData"]) this.points.geometry.attributes[a]!.needsUpdate = true;
  }

  private fly(cutting: boolean, plowing: boolean, [x, z]: [number, number], dt: number, time: number): void {
    // They take a minute to notice fresh worms, and a minute to lose interest.
    this.flock = THREE.MathUtils.clamp(this.flock + (cutting ? dt * 0.12 : plowing ? 0 : -dt * 0.15), 0, 1);
    const goal = new THREE.Vector3(), dir = new THREE.Vector3();
    this.gulls.forEach((g, i) => {
      const here = this.flock > (i + 1) / (this.gulls.length + 2), a = time * (0.45 + i * 0.03) + g.phase, r = 3 + (i % 4) * 1.7;
      if (here) goal.set(x + Math.cos(a) * r, 2.2 + (i % 3) * 1.3 + Math.sin(time * 0.9 + g.phase) * 0.9, z + Math.sin(a) * r);
      else goal.copy(g.home);
      dir.copy(goal).sub(g.at);
      const dist = dir.length(), step = Math.min(dist, dt * (here ? 4 + dist * 0.6 : 11 + dist * 0.1));
      if (dist > 0.01) { g.at.addScaledVector(dir, step / dist); g.root.rotation.y = -Math.atan2(dir.z, dir.x); }
      g.root.position.copy(g.at);
      g.root.visible = here || dist > 2;
      const flap = Math.sin(time * 9 + g.phase * 3) * (Math.sin(time * 0.7 + g.phase) > 0 ? 0.55 : 0.12);
      g.wings[0]!.rotation.x = -flap - 0.12; g.wings[1]!.rotation.x = flap + 0.12;
    });
  }
}
