/** Lights on machines: beams ahead, work lights angled back over the implement, tail lights, and turning beacons. */
import * as THREE from "three";
import { inView } from "../seen";

type V3 = [number, number, number];

export interface LampPlan {
  /** Lamps facing ahead: where they sit. The first pair throws far, the rest light the ground close in. */
  ahead: V3[]; far: [V3, V3]; near: [V3, V3];
  /** Work lights on the right: where one sits and what it points at. The left mirrors it. */
  back: [V3, V3]; tail: V3; beacons: V3[];
}

// As built, every pixel on screen works out every spot light in full, lit or not, which halved the frame rate.
// Stop at the first one that's off (Spots keeps those at the end), and pass over the ones that don't reach. (No spot light here casts a shadow, so that part is left out.)
{
  const all = THREE.ShaderChunk.lights_fragment_begin, from = all.indexOf("#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )"), to = all.indexOf("#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )");
  if (from < 0 || to < from) throw new Error("three.js changed how it does spot lights: see lights.ts");
  THREE.ShaderChunk.lights_fragment_begin = all.slice(0, from) + `#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )
    for ( int s = 0; s < NUM_SPOT_LIGHTS; s ++ ) {
      if ( spotLights[ s ].color == vec3( 0.0 ) ) break;
      getSpotLightInfo( spotLights[ s ], geometryPosition, directLight );
      if ( directLight.visible ) RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    }
  #endif
  ` + all.slice(to);
}

/** One lamp that throws light. `from` and `to` are places on the machine. */
interface Beam { on: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; color: string; power: number; reach: number; spread: number; soft: number; fade: number; bright: number }
const shining: Beam[] = [];

/**
 * The spot lights themselves: a fixed set, lent each frame to the lamps that are
 * on and reach into view. The number never changes, because adding or taking away
 * a light rebuilds every material on the farm, which stops the game for a second.
 */
export class Spots {
  private readonly lights = Array.from({ length: 40 }, () => new THREE.SpotLight("#ffffff", 0));
  private readonly at = new THREE.Vector3();
  constructor(scene: THREE.Scene) { for (const l of this.lights) scene.add(l, l.target); }

  /** Call once the machines are where they'll be drawn, and the view is set. */
  update(): void {
    let n = 0;
    for (const b of shining) {
      if (n === this.lights.length) break;
      b.on.updateWorldMatrix(true, false);
      this.at.copy(b.from).applyMatrix4(b.on.matrixWorld);
      if (inView(this.at.x, this.at.z) < -b.reach) continue;
      const l = this.lights[n++]!;
      l.position.copy(this.at); l.target.position.copy(b.to).applyMatrix4(b.on.matrixWorld);
      l.color.set(b.color); l.intensity = b.bright; l.distance = b.reach; l.angle = b.spread; l.penumbra = b.soft; l.decay = b.fade;
    }
    for (; n < this.lights.length; n++) this.lights[n]!.intensity = 0;
    shining.length = 0;
  }
}

/** How dark it gets before drivers switch their lights on, from 0 to 1. */
export const DUSK = 0.12;
const WARM = "#ffd694", AMBER = "#ffb400", TURNS = 1.15;

let glowArt: THREE.CanvasTexture | null = null;
function glow(): THREE.CanvasTexture {
  if (glowArt) return glowArt;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d")!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, a] of [[0, 1], [0.12, 0.75], [0.3, 0.25], [0.6, 0.06], [1, 0]] as const) r.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return glowArt = new THREE.CanvasTexture(c);
}

/** A beacon's outline from the foot to the crown: straight sides with a molded ring, then a round top. */
const DOME = [[0.092, -0.09], [0.092, -0.06], [0.082, -0.052], [0.08, 0.025], [0.074, 0.055], [0.058, 0.08], [0.032, 0.095], [0.0001, 0.1]].map(([a, b]) => new THREE.Vector2(a, b));

export class Lamps {
  private readonly beams: Beam[] = [];
  private readonly white = Lamps.halo(WARM); private readonly red = Lamps.halo("#ff2a14");
  private readonly tail = new THREE.MeshStandardMaterial({ color: "#a11d16", emissive: "#ff2410", emissiveIntensity: 0, roughness: 0.3 });
  private readonly spins: { halo: THREE.SpriteMaterial; lens: THREE.MeshStandardMaterial }[] = [];
  private readonly sweeps: Beam[] = [];
  private on = 0; private call = 0; private turn = 0;

  /** `rear`: what the tail lights are on, if that's another part. `calls`: this one's beacons also sweep the ground around it, with a beam out of each side. */
  constructor(private readonly body: THREE.Object3D, private readonly lens: THREE.MeshStandardMaterial, plan: LampPlan, calls = false, rear = body) {
    const flip = ([x, y, z]: V3): V3 => [x, y, -z];
    this.beam(plan.far, 150, 60, 0.5); this.beam(plan.near, 45, 26, 0.95);
    for (const side of [plan.back, plan.back.map(flip) as [V3, V3]]) { this.beam(side, 55, 24, 0.72); this.glowAt(this.white, side[0], 0.9); }
    for (const p of plan.ahead) this.glowAt(this.white, p, 0.8);
    for (const p of [plan.tail, flip(plan.tail)]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 0.2), this.tail); m.position.set(...p); rear.add(m); this.glowAt(this.red, p, 0.55, rear);
    }
    for (const p of plan.beacons) {
      const halo = Lamps.halo("#ffa800"), lens = new THREE.MeshStandardMaterial({ color: "#e58a1c", emissive: "#ff9c00", emissiveIntensity: 0, roughness: 0.2 });
      const m = new THREE.Mesh(new THREE.LatheGeometry(DOME, 18).scale(calls ? 1.5 : 1, calls ? 1.3 : 1, calls ? 1.5 : 1), lens); m.position.set(...p); body.add(m);
      halo.color.multiplyScalar(calls ? 4 : 2); // far brighter than paint, so it shows by day
      this.glowAt(halo, p, calls ? 4.2 : 1.6); this.spins.push({ halo, lens });
    }
    if (calls) {
      const at = plan.beacons.reduce((a, b) => [a[0] + b[0] / plan.beacons.length, a[1] + b[1] / plan.beacons.length, a[2] + b[2] / plan.beacons.length] as V3, [0, 1.7, 0] as V3);
      for (let i = 0; i < 2; i++) this.sweeps.push({ on: body, from: new THREE.Vector3(...at), to: new THREE.Vector3(), color: AMBER, power: 260, reach: 36, spread: 0.5, soft: 0.8, fade: 0.8, bright: 0 });
    }
  }

  private static halo(color: string): THREE.SpriteMaterial { return new THREE.SpriteMaterial({ map: glow(), color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }); }

  private glowAt(m: THREE.SpriteMaterial, p: V3, size: number, on = this.body): void { const s = new THREE.Sprite(m); s.position.set(...p); s.scale.setScalar(size); on.add(s); }

  private beam([from, to]: [V3, V3], power: number, reach: number, spread: number): void {
    this.beams.push({ on: this.body, from: new THREE.Vector3(...from), to: new THREE.Vector3(...to), color: WARM, power, reach, spread, soft: 0.9, fade: 1, bright: 0 });
  }

  /** `lit`: the lights are switched on. `beacon`: the beacons are turning. Both ease in, on your clock and not the farm's. */
  update(real: number, lit: boolean, beacon: boolean): void {
    const step = Math.min(1, real * 7);
    this.on += (Number(lit) - this.on) * step; this.call += (Number(beacon) - this.call) * step;
    if (this.on < 0.002) this.on = 0; if (this.call < 0.002) this.call = 0;
    if (this.on) for (const b of this.beams) { b.bright = b.power * this.on; shining.push(b); }
    this.lens.emissiveIntensity = this.on * 4; this.tail.emissiveIntensity = this.on * 2.5;
    this.white.opacity = this.on * 0.8; this.red.opacity = this.on * 0.7;
    this.turn = (this.turn + real * TURNS * 6.283) % 6.283;
    this.spins.forEach((s, i) => {
      // Brightest as a beam comes round to face you; never quite out. Two beams, two flashes a turn.
      const flash = Math.max(0, Math.cos(this.turn * (this.sweeps.length || 1) + i * Math.PI)) ** 5 * this.call;
      s.halo.opacity = Math.min(1, flash * 1.1 + 0.12 * this.call); s.lens.emissiveIntensity = flash * 5 + this.call * 0.8;
    });
    this.sweeps.forEach((l, i) => { const a = this.turn + i * Math.PI, p = l.from; l.to.set(p.x + Math.cos(a) * 11, 0, p.z - Math.sin(a) * 11); if (this.call) { l.bright = l.power * this.call; shining.push(l); } });
  }
}
