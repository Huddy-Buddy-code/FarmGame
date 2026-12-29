/** Camera, light, and drawing: turns the farm's state into a picture. */
import * as THREE from "three";
import { high, lie, stiffen } from "./land/relief";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { KINDS, depthInBox, outOf } from "../game/buildings";
import type { Building } from "../game/buildings";
import type { Pose } from "../game/config";
import { footprint } from "../game/farm";
import type { Farm } from "../game/farm";
import { inRect } from "../game/cattle/herd";
import { REACH, depthIn, fieldAt } from "../game/land/land";
import type { Field, Pt } from "../game/land/land";
import { season } from "../game/crops/crop";
import { RIGS } from "../game/config";
import type { RigId } from "../game/config";
import { beside } from "../game/machines/tractor";
import { Tractor } from "../game/machines/tractor";
import type { Tool, Unit } from "../game/machines/tractor";
import { Cattle } from "./cattle/cattle";
import { Clutter } from "./land/clutter";
import { CornField, YAW, cornIs } from "./plants/corn";
import { Country } from "./land/country";
import { Effects } from "./effects";
import { Finish } from "./sky/finish";
import { Pace } from "./pace";
import { CombineModel } from "./machines/combine";
import { FOUR_ROW, HARVESTER } from "./machines/harvesters";
import { PlanterModel, WagonModel } from "./machines/harvest";
import { CartModel, StockModel, TrailerModel, pickupShape } from "./machines/haulers";
import { BigSprayerModel, SprayerModel } from "./machines/sprayers";
import { BigSpreaderModel, SpreaderModel } from "./machines/spreaders";
import { AirDrillModel, DiscModel, DrillModel } from "./machines/tillage";
import { BigPlanterModel } from "./machines/wide";
import { sift } from "./plants/scatter";
import { look, stay } from "./seen";
import { Spots } from "./machines/lights";
import { seeded } from "./kit";
import type { MachineSkin } from "./kit";
import { Ground } from "./land/ground";
import { shade } from "./sky/looks";
import type { LookId } from "./sky/looks";
import { PlowModel, TractorModel } from "./machines/machines";
import type { Machine } from "./machines/machines";
import { Overlay } from "./overlay";
import { Scenery } from "./plants/scenery";
import { Skies } from "./sky/skies";
import { WINTER } from "../game/crops/weather";
import { lying } from "./land/snow";
import { tractorShape } from "./machines/shapes";
import { BigPlowModel, dualsShape, quadShape } from "./machines/bigrigs";
import { Ghost, Structures } from "./structures";
import { TreeShade } from "./plants/treeshade";
import { Weeds } from "./plants/weeds";

/** How each kind of tool is drawn. */
interface ToolModel { readonly root: THREE.Group; readonly unit: Tool; readonly skin: MachineSkin; update(dt: number, real: number): void }
const MODELS: Partial<Record<RigId, new (t: Tool) => ToolModel>> = { plow: PlowModel, bigplow: BigPlowModel, disc: DiscModel, planter: PlanterModel, bigplanter: BigPlanterModel, drill: DrillModel, airdrill: AirDrillModel, spreader: SpreaderModel, bigspreader: BigSpreaderModel, sprayer: SprayerModel, bigsprayer: BigSprayerModel, wagon: WagonModel, cart: CartModel, trailer: TrailerModel, stock: StockModel };

/** What's under the pointer, and the spot on the ground there. */
export interface Target { ground: Pt | null; tractor?: Tractor; tool?: Tool; building?: Building; field?: Field; /** The cows' pasture. */ herd?: boolean }

/** Screen-right and screen-up, flattened onto the ground. */
const RIGHT = new THREE.Vector3(Math.cos(YAW), 0, -Math.sin(YAW)), UP = new THREE.Vector3(-Math.sin(YAW), 0, -Math.cos(YAW));
const ZOOM_MIN = 9;
const ZOOM_MAX = 900;
/** How far the camera looks down, and from there toward it. */
const PITCH = (32 * Math.PI) / 180, VIEW = new THREE.Vector3(Math.sin(YAW) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(YAW) * Math.cos(PITCH));

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 10, 900);
  readonly ground: Ground;
  readonly effects = new Effects();
  readonly overlay = new Overlay();
  readonly structures = new Structures();
  readonly ghost = new Ghost();
  private readonly tractors: Machine[] = [];
  private readonly tools: ToolModel[] = [];
  private readonly pipe = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: "#141516", roughness: 0.6 }));
  private readonly corn: CornField;
  private readonly weeds = new Weeds(seeded(21));
  /** What the player has picked, for drawing. */
  picked: Tractor[] = [];
  pickedField: Field | null = null;
  pickedTool: Tool | null = null;
  /** Machines to mark the homes of. */
  homes: Unit[] = [];
  /** Meters of ground from the top of the window to the bottom. */
  zoom = 62;
  readonly focus = new THREE.Vector3(-30, 0, -10);
  /** The focus, up on the land as it lies there. */
  private readonly eye = new THREE.Vector3(-30, 0, -10);
  /** The machine the camera stays with, if any. */
  follow: Tractor | null = null;

  private readonly wantFocus = new THREE.Vector3(-30, 0, -10);
  private readonly aimed = new THREE.Vector3(-30, 0, -10);
  /** Where the view is headed, with the unevenness of the mouse taken out. */
  private readonly glide = new THREE.Vector3(-30, 0, -10);
  private wantZoom = 62;
  private readonly scenery: Scenery;
  private readonly clutter = new Clutter();
  private readonly cattle: Cattle | null;
  private readonly treeShade: TreeShade;
  private readonly sun = new THREE.DirectionalLight("#fff", 3);
  private readonly sky = new THREE.HemisphereLight("#cfe2f2", "#8a7350", 1);
  private readonly ray = new THREE.Raycaster();
  private readonly farm: Farm;
  readonly country = new Country();
  private readonly finish = new Finish();
  readonly pace: Pace;
  private readonly spots = new Spots(this.scene);
  readonly skies = new Skies();
  private readonly was = new THREE.Vector3();
  private time = 0;
  /** For passing a spot around without making a new one each time. */
  readonly scratch = new THREE.Vector3();
  night = 0;

  constructor(canvas: HTMLCanvasElement, farm: Farm) {
    this.farm = farm;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, alpha: false, powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();

    this.pace = new Pace(this.renderer.getContext() as WebGL2RenderingContext);
    this.ground = new Ground(this.renderer);
    this.scenery = new Scenery(this.ground);
    this.treeShade = new TreeShade([...this.scenery.trees, ...this.country.woods]);
    this.corn = new CornField(this.renderer, seeded(8));
    this.cattle = farm.herd && new Cattle(farm, farm.herd);
    if (this.cattle) this.scene.add(this.cattle.group);
    for (const m of farm.units) this.bringOn(m);
    farm.on((e) => { if (e.type === "delivered") this.bringOn(e.unit); });
    farm.on((e) => { if (e.type === "built") { this.structures.raise(e.building); this.effects.thump(e.building.x, e.building.z, KINDS[e.building.kind].w / 2 + 1.5); } });
    stiffen(this.pipe); this.pipe.castShadow = true;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(3072, 3072);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.radius = 2.5;
    this.scene.add(this.country.group, this.ground.group, this.scenery.group, this.clutter.group, this.structures.group, this.corn.group, this.weeds.mesh, this.pipe, this.overlay.group, this.ghost.group, this.effects.group, this.sun, this.sun.target, this.sky);
    this.resize();
  }

  /** Put a machine in the scene. */
  private bringOn(m: Unit): void {
    if (m instanceof Tractor) this.tractors.push(m.combine ? new CombineModel(m, m.make === "harvester" ? HARVESTER : FOUR_ROW) : new TractorModel(m, { row: tractorShape, duals: dualsShape, quad: quadShape, harvester: tractorShape, pickup: pickupShape }[m.make]));
    else this.tools.push(new MODELS[(Object.keys(RIGS) as RigId[]).find((k) => RIGS[k] === m.rig)!]!(m));
    const { root } = [...this.tractors, ...this.tools].find((q) => q.unit === m)!;
    stiffen(root); this.scene.add(root);
  }

  /** Fetch the real countryside. Rejects when offline; the farm still works. */
  loadCountry(): Promise<void> { return this.country.load(); }

  /** The look picked by hand, or null while the light follows the weather. */
  get held(): LookId | null { return this.skies.held; }
  setLook(id: LookId | null): void { this.skies.held = id; }

  /** Bring the light, the wet and the snow up to date with the sky. */
  private weather(real: number, calm: boolean): void {
    const k = this.skies, l = k.now;
    k.update(this.farm, real, calm);
    shade.uWet.value = k.wet; shade.uSnow.value = k.snow; lying.uDeep.value = k.deep * 0.0254; lying.uFell.value = this.farm.sky.fell % WINTER; lying.winter = Math.floor(this.farm.sky.fell / WINTER); shade.uRain.value = k.rain; shade.uTick.value = this.time % 1000;
    this.effects.setLook(l.dust, k.snow); this.finish.setLook(l);
    this.finish.setSky(k, this.zoom);
    this.sun.shadow.radius = l.softness;
  }

  /** Draw everything once, seen or not, so nothing stutters the first time it appears. */
  warmUp(): void {
    const put: (() => void)[] = [];
    this.scene.traverse((o) => { const { visible, frustumCulled } = o; put.push(() => { o.visible = visible; o.frustumCulled = frustumCulled; }); o.frustumCulled = false; o.visible = true; });
    this.update(0, 0.001);
    this.scene.traverse((o) => { o.visible = true; });
    this.finish.render(this.renderer, this.scene, this.camera, this.focus, 60, 0, 1);
    for (const f of put) f();
  }

  resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---- Camera ---------------------------------------------------------------

  /** Slide the view by a distance in screen pixels. */
  pan(dx: number, dy: number): void {
    const m = this.zoom / window.innerHeight;
    this.wantFocus.addScaledVector(RIGHT, -dx * m).addScaledVector(UP, (dy * m) / Math.sin(PITCH));
    this.follow = null;
    this.keepIn();
  }

  private keepIn(): void {
    this.wantFocus.x = THREE.MathUtils.clamp(this.wantFocus.x, REACH.x0, REACH.x1);
    this.wantFocus.z = THREE.MathUtils.clamp(this.wantFocus.z, REACH.z0, REACH.z1);
  }

  /** Center on a spot. */
  goTo(x: number, z: number, zoom?: number): void { this.follow = null; this.wantFocus.set(x, 0, z); this.keepIn(); if (zoom) this.wantZoom = zoom; }

  /** The corners of the ground in view, clockwise from the top left. */
  view(): Pt[] {
    const w = window.innerWidth, h = window.innerHeight;
    return [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => this.groundAt(x!, y!) ?? { x: 0, z: 0 });
  }

  /** Zoom toward whatever is under the pointer. */
  zoomBy(factor: number, px: number, py: number): void {
    const next = THREE.MathUtils.clamp(this.wantZoom * factor, ZOOM_MIN, ZOOM_MAX);
    if (!this.follow) {
      const m = (this.wantZoom - next) / window.innerHeight;
      this.wantFocus.addScaledVector(RIGHT, (px - window.innerWidth / 2) * m).addScaledVector(UP, (-(py - window.innerHeight / 2) * m) / Math.sin(PITCH));
      this.keepIn();
    }
    this.wantZoom = next;
  }

  watch(t: Tractor, zoom?: number): void { this.follow = t; if (zoom) this.wantZoom = Math.min(this.wantZoom, zoom); }

  /** Hold a see-through copy of a machine over a spot it might live. */
  ghostUnit(m: Unit, at: Pose, ok: boolean): void { this.ghost.showUnit([...this.tractors, ...this.tools].find((q) => q.unit === m)!.root, at, footprint(m), ok); }

  // ---- Pointing -------------------------------------------------------------

  private aim(px: number, py: number): void {
    this.ray.setFromCamera(new THREE.Vector2((px / window.innerWidth) * 2 - 1, 1 - (py / window.innerHeight) * 2), this.camera);
  }

  /** The ground under a point on the screen. */
  groundAt(px: number, py: number): Pt | null {
    this.aim(px, py);
    // Meet the ground at one height, see how high it really is there, and try again: it soon settles.
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.eye.y), p = new THREE.Vector3();
    for (let i = 0; i < 9; i++) { if (!this.ray.ray.intersectPlane(plane, p)) return null; plane.constant = -high(p.x, p.z); }
    return { x: p.x, z: p.z };
  }

  /** Pixels on screen for each meter on the ground. */
  get scale(): number { return window.innerHeight / this.zoom; }

  /** What's under the pointer. Machines get a little slack, so they're easy to hit from up high. */
  pick(px: number, py: number): Target {
    const ground = this.groundAt(px, py), slack = Math.max(17, 2.6 * this.scale);
    const near = <T extends { pose: { x: number; z: number; h: number } }>(all: T[], middle: (o: T) => number): T | undefined => {
      let best: T | undefined, bestD = slack;
      for (const o of all) { const ahead = middle(o), s = this.toScreen(new THREE.Vector3(o.pose.x + Math.cos(o.pose.h) * ahead, 1.1, o.pose.z + Math.sin(o.pose.h) * ahead)), d = Math.hypot(s.x - px, s.y - py); if (d < bestD) { best = o; bestD = d; } }
      return best;
    };
    const tractor = near(this.farm.tractors, (t) => (t.truck ? 2.4 : 1.2));
    if (tractor) return { ground, tractor };
    const tool = this.zoom < 200 ? near(this.farm.tools.filter((p) => !p.by), (p) => p.middle) : undefined;
    if (tool) return { ground, tool };
    const hit = this.ray.intersectObjects(this.structures.pickers, false)[0]?.object.userData.building as Building | undefined;
    const building = hit ?? (ground ? this.farm.buildings.find((b) => KINDS[b.kind].service && depthInBox(b, KINDS[b.kind].area, ground.x, ground.z) > 0) : undefined);
    if (building) return { ground, building };
    if (ground && this.farm.herd && inRect(this.farm.herd.land, ground.x, ground.z)) return { ground, herd: true };
    return { ground, field: (ground && fieldAt(ground.x, ground.z)) ?? undefined };
  }

  /** Tractors inside a box on the screen. */
  inside(x0: number, y0: number, x1: number, y1: number): Tractor[] {
    return this.farm.tractors.filter((t) => { const s = this.toScreen(new THREE.Vector3(t.pose.x, 1, t.pose.z)); return s.x > x0 && s.x < x1 && s.y > y0 && s.y < y1; });
  }

  /** The hose from a pickup's pump to whatever it's filling. */
  private hose(): void {
    const from = this.tractors.find((m) => m.unit.truck && m.unit.work?.kind === "fuel" && !m.unit.at), who = from?.unit.order?.kind === "refill" ? from.unit.order.who : 0, to = who ? this.tractors.find((m) => m.unit.id === who) : undefined;
    this.pipe.visible = to !== undefined;
    if (!from || !to || this.pipe.userData.who === who) { if (!to) this.pipe.userData.who = 0; return; }
    const left = to.root.worldToLocal(from.root.getWorldPosition(new THREE.Vector3())).z > 0 ? 1 : -1;
    const a = from.root.localToWorld(new THREE.Vector3(0.72, 1.6, 0.3)), b = to.root.localToWorld(new THREE.Vector3(0.95, 0.95, left * 0.62)), m = a.clone().lerp(b, 0.5); m.y = high(m.x, m.z) + 0.1;
    const over = a.clone().lerp(b, 0.12); over.y = a.y + 0.12;
    this.pipe.geometry.dispose(); this.pipe.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, over, m, b]), 28, 0.03, 7); this.pipe.userData.who = who;
  }

  /** Water and sparks for whatever's being worked on. */
  private service(real: number): void {
    this.hose();
    for (const m of this.tractors) {
      const t = m.unit, w = t.work;
      if (t.pouring && Math.hypot(t.pose.x - this.focus.x, t.pose.z - this.focus.z) < this.zoom * 1.6 + 20) {
        // From the combine's spout, or the wagon's chute, or down out of a bin.
        if (t.combine) { const p = beside(t.stance, t.auger!.ahead, t.auger!.side); this.effects.grain(t.tool!.crop, p.x, p.z, t.large ? 3.7 : 3.1, t.at ? 0.5 : 2.4, real); }
        else if (w?.label === "Loading") { const p = beside(t.pose, -t.tool!.reach, 0); this.effects.grain(t.tool!.crop, p.x, p.z, 3.9, t.tool!.big ? 3 : 2.4, real); }
        else if (t.tool?.rig.spout) { const { rig, pose, reach, crop, big } = t.tool, s = rig.spout!, p = beside(pose, s.ahead + reach, s.side); this.effects.grain(crop, p.x, p.z, big ? 3.6 : 0.85, 0.2, real); }
      }
      if (!w || !t.at) continue;
      if (w.kind === "wash") {
        // The jet sweeps from the nose back, up and down as it goes.
        const from = t.truck ? 5.8 : t.large ? 4 : 2.9, long = t.combine ? 8 : from + (t.tool?.tail ?? (t.truck ? 1.4 : 1.1)), x = from - w.done * long, a = this.time * 5;
        const to = m.root.localToWorld(new THREE.Vector3(x + Math.sin(a * 0.7) * 0.25, 1.4 + Math.sin(a) * 0.45, 0.7 * Math.sin(a * 0.43))), n = outOf(t.at, 1.7, 0.5);
        to.y -= high(to.x, to.z);
        this.effects.spray(new THREE.Vector3(n.x, 3.4, n.z), to, true, real);
      } else if (w.kind === "shop" && Math.random() < real * 1.6) { const p = m.root.localToWorld(new THREE.Vector3(1.4 + Math.random(), 0.8, 0.4)); p.y -= high(p.x, p.z); this.effects.sparks(p); }
    }
  }

  /** `v.y` is how far above the ground. */
  toScreen(v: THREE.Vector3): { x: number; y: number } {
    const p = v.clone().setY(v.y + high(v.x, v.z)).project(this.camera);
    return { x: ((p.x + 1) / 2) * window.innerWidth, y: ((1 - p.y) / 2) * window.innerHeight };
  }

  groundToScreen(x: number, z: number): { x: number; y: number } { return this.toScreen(new THREE.Vector3(x, 0, z)); }

  // ---- Every frame ----------------------------------------------------------

  /** `dt` is game time (0 when paused); `real` is wall-clock time. */
  update(dt: number, real: number): void {
    const farm = this.farm;
    this.time += real;
    this.weather(real, dt <= 0 || farm.passing !== null);
    this.light();
    // Lamps come on in a storm or thick fog, too.
    const dim = Math.max(this.night, this.skies.gloom);
    for (const t of this.tractors) t.update(dt, real, this.time, dim);
    for (const p of this.tools) p.update(dt, real);
    // Snow settles on machines left out, and shakes off the ones at work.
    const snow = this.skies.snow;
    for (const m of [...this.tractors, ...this.tools]) { const by = m.unit instanceof Tractor ? m.unit : m.unit.by; m.skin.frost = snow < 0.01 || by?.engineOn || farm.shedAt((by ?? m.unit).pose) ? 0 : snow; }
    this.corn.update(farm, this.zoom); this.weeds.update(farm, this.zoom); this.country.thin(this.zoom);
    // Loose clods are costly, and only show on turned ground that isn't under tall corn.
    farm.soils.forEach((s, i) => { this.scenery.turned[i] = s.share(1) > 0 || (s.share(2) > 0 && (s.stand(farm.day)?.height ?? 9) < 1.2); this.scenery.stubbly[i] = s.share(0) > 0 && !cornIs.uKind.value[i]; });
    this.scenery.clods.visible = this.skies.snow < 0.5 && farm.soils.some((s) => (s.share(1) > 0 || (s.stand(farm.day)?.height ?? 9) < 1.2) && depthIn(s.field, this.focus) > -70);
    this.structures.update(farm, this.picked, real);
    this.clutter.update(farm); this.cattle?.update(farm, dt, real, this.zoom, this.focus);
    if (dt > 0) this.service(real);
    if (this.skies.rain > 0.02 && this.zoom < 70) this.effects.splash(this.focus, this.zoom, this.skies.rain, real);
    this.treeShade.update(this.renderer);
    this.effects.update(farm, this.tractors, this.focus, this.zoom > 260 ? 0 : this.zoom * 1.6 + 20, dt, dt > 0 ? real : 0, this.time);
    this.overlay.update(farm, this.pickedTool ? [this.pickedTool] : this.picked, this.pickedField, this.homes, this.zoom, real);

    if (this.follow) { const p = this.follow.pose; this.wantFocus.set(p.x + Math.cos(p.h) * 1.5, 0, p.z + Math.sin(p.h) * 1.5); this.glide.copy(this.wantFocus); }
    else this.glide.lerp(this.wantFocus, 1 - Math.exp(-real * 22));
    // `aimed` is where the target was last frame.
    // Trail the target smoothly even when frames come unevenly: solved for a target that moved steadily since last frame.
    // The faster it goes, the tighter the camera holds it, so it's never left behind.
    const was = this.aimed, moved = was.clone().sub(this.glide).divideScalar(Math.max(real, 1e-4)), k = this.follow ? Math.max(5, moved.length() / (this.zoom * 0.2)) : 22, lag = moved.divideScalar(k);
    this.focus.sub(was).sub(lag).multiplyScalar(Math.exp(-real * k)).add(this.glide).add(lag);
    was.copy(this.glide);
    // Look a little past the focus: the far half of the view covers more ground.
    const x = this.focus.x + UP.x * this.zoom * 0.25, z = this.focus.z + UP.z * this.zoom * 0.25;
    this.ground.update(farm, x, z);
    this.scenery.update(real, this.time, dim, x, z, this.zoom, this.skies.wind);
    // Rain and snow slide by with the land when the view moves.
    this.finish.slide(this.focus.clone().sub(this.was).dot(RIGHT) / this.zoom, (this.focus.clone().sub(this.was).dot(UP) * Math.sin(PITCH)) / this.zoom); this.was.copy(this.focus);
    this.zoom += (this.wantZoom - this.zoom) * (1 - Math.exp(-real * 6));
    const dist = this.zoom / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.eye.set(this.focus.x, lie(this.focus.x, this.focus.z), this.focus.z);
    this.camera.position.copy(this.eye).addScaledVector(VIEW, dist);
    this.camera.near = Math.max(4, dist - this.zoom * 0.55 - 45); this.camera.far = dist * 2.3 + 1500;
    this.camera.lookAt(this.eye);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    look(this.camera, this.eye.y); sift(this.zoom); this.ground.show(); stay(this.camera); this.spots.update();
    this.effects.uniforms.uPx.value = (window.innerHeight * this.renderer.getPixelRatio() * this.finish.sharp) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.finish.sharp = this.pace.sharp;
    this.pace.time(() => this.finish.render(this.renderer, this.scene, this.camera, this.eye, this.zoom, this.time, 1 - this.night * 0.88));
  }

  private light(): void {
    const hour = this.farm.minutes / 60, t = (hour - 5.6) / (19.2 - 5.6);
    const up = Math.sin(THREE.MathUtils.clamp(t, 0, 1) * Math.PI);
    this.night = 1 - smooth(0.02, 0.3, up);
    const day = 1 - this.night, low = 1 - smooth(0.25, 0.75, up);
    // East in the morning, round the south to the west; the moon takes over after.
    const az = this.night > 0.98 ? 2.2 : 0.35 + THREE.MathUtils.clamp(t, 0, 1) * 2.7, el = this.night > 0.98 ? 0.8 : 0.2 + up * 0.72 * this.skies.now.sunHeight, l = this.skies.now;
    const dir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    shade.uSun.value.copy(dir); shade.uDay.value = day;
    const s = season(this.farm.moment);
    shade.uGreen.value = s.green; shade.uTurn.value = s.turned; shade.uFallen.value = (1 - s.leaves) * (1 - s.green);
    // In steps, since each change redraws the shade under every tree.
    shade.uLeaves.value = Math.round(s.leaves * 40) / 40; shade.uLeafSize.value = Math.round((l.leafSize + (Math.max(0.68, l.leafSize) - l.leafSize) * s.green) * 20) / 20;
    const span = Math.min(330, Math.max(14, this.zoom * 0.95)), cam = this.sun.shadow.camera;
    this.sun.target.position.copy(this.eye);
    this.sun.position.copy(this.eye).addScaledVector(dir, 160 + span);
    if (Math.abs(cam.right - span) > 0.01) { cam.left = cam.bottom = -span; cam.right = cam.top = span; cam.near = 10; cam.far = 320 + span * 2.4; cam.updateProjectionMatrix(); }
    this.sun.color.copy(l.sunColor).lerp(new THREE.Color("#ffb066"), low * day * 0.5 * Math.min(1, l.sun / 4.5)).lerp(new THREE.Color("#8fb0e6"), this.night);
    this.sun.intensity = l.sun * day * (1 - low * 0.2) + 3.4 * this.night * (1 - 0.65 * smooth(0.5, 1, this.farm.sky.cloud));
    this.sky.color.copy(l.skyColor).lerp(new THREE.Color("#5f7fb5"), this.night);
    this.sky.groundColor.copy(l.bounce).lerp(new THREE.Color("#2b3040"), this.night);
    this.sky.intensity = l.sky * day + 2 * this.night;
    this.scene.environmentIntensity = l.env * day + 0.07 * this.night;
    this.effects.uniforms.uLight.value.copy(this.sun.color).lerp(new THREE.Color(1, 1, 1), 0.5).multiplyScalar((0.3 + 1.35 * day) * 0.52);
  }
}
