/**
 * The last step for the realistic looks: soft shading where things meet the
 * ground, haze with distance, drifting cloud shadow, and a film-like finish.
 */
import * as THREE from "three";
import { NOISE } from "../kit";
import type { Light, Skies } from "./skies";

const VERT = "varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }";

export class Finish {
  private readonly scene = new THREE.Scene();
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private readonly cam = new THREE.Camera();
  private readonly picture = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.FloatType) });
  private readonly contact = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, format: THREE.RedFormat });
  private readonly u = {
    tPic: { value: this.picture.texture }, tDepth: { value: this.picture.depthTexture }, tContact: { value: this.contact.texture },
    uUnproj: { value: new THREE.Matrix4() }, uWorld: { value: new THREE.Matrix4() }, uHalf: { value: new THREE.Vector2() }, /** The share of the pictures in use. */ uUsed: { value: new THREE.Vector2(1, 1) }, uHalfUsed: { value: new THREE.Vector2(1, 1) }, uFull: { value: new THREE.Vector2() }, uPx: { value: 1 },
    uFocus: { value: new THREE.Vector4() }, uTime: { value: 0 }, uHaze: { value: new THREE.Color() }, uFar: { value: 1 }, uExposure: { value: 1 },
    uSat: { value: 1 }, uContrast: { value: 1 }, uTint: { value: new THREE.Color() }, uClouds: { value: 0 }, uFaded: { value: 0 }, uDay: { value: 1 },
    /** What's in the air: rain, snow, fog and wind, then how far the view has slid, how fine to draw it, and lightning. */
    uAir: { value: new THREE.Vector4() }, uSlide: { value: new THREE.Vector2() }, uFine: { value: 1 }, uFlash: { value: 0 },
  };
  private readonly shadeMat = new THREE.ShaderMaterial({
    uniforms: this.u, vertexShader: VERT, depthTest: false, depthWrite: false, toneMapped: false,
    fragmentShader: /* glsl */ `varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uUnproj; uniform vec2 uHalf, uFull, uUsed; uniform float uPx;
      // Work from the exact spot each depth was taken at. Anywhere between, sloping ground seems to shade itself, in stripes.
      vec3 at(vec2 uv){ uv = (floor(uv * uFull) + 0.5) / uFull; vec4 p = uUnproj * vec4(vec3(uv, texture2D(tDepth, uv * uUsed).x) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
      void main(){
        vec2 px = 1.0 / uHalf; vec3 p = at(vUv);
        vec3 r = at(vUv + vec2(px.x, 0.0)) - p, l = p - at(vUv - vec2(px.x, 0.0)), u = at(vUv + vec2(0.0, px.y)) - p, d = p - at(vUv - vec2(0.0, px.y));
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
        float R = 1.1, reach = clamp(R * uPx / -p.z, 3.0, 90.0), sum = 0.0;
        vec2 c = mod(floor(gl_FragCoord.xy), 4.0); float spin = (c.x + c.y * 4.0) * 0.3927;
        for (int i = 0; i < 14; i++) {
          float f = (float(i) + 0.5) / 14.0, a = spin + float(i) * 2.4;
          vec3 v = at(vUv + vec2(cos(a), sin(a)) * reach * f * px) - p; float vv = dot(v, v);
          sum += max(0.0, dot(v, n) - 0.012 - 0.00035 * -p.z) / (vv + 0.04) * max(0.0, 1.0 - vv / (R * R));
        }
        gl_FragColor = vec4(vec3(clamp(1.0 - sum * 0.17, 0.0, 1.0)), 1.0);
      }`,
  });
  private readonly gradeMat = new THREE.ShaderMaterial({
    uniforms: this.u, vertexShader: VERT, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */ `varying vec2 vUv; uniform sampler2D tPic, tDepth, tContact; uniform mat4 uWorld; uniform vec2 uHalf, uUsed, uHalfUsed; uniform vec3 uHaze, uTint; uniform vec4 uFocus;
      uniform float uTime, uFar, uExposure, uSat, uContrast, uClouds, uFaded, uDay, uFine, uFlash; uniform vec4 uAir; uniform vec2 uSlide, uFull; ${NOISE}
      // One sheet of falling streaks. The size is how many fit up the window.
      float streaks(vec2 p, float size, float speed, float slant, float much){
        p += uSlide * (0.7 + 6.0 / size); p.x += p.y * slant; p *= vec2(size * 2.6, size * 0.32);
        float col = floor(p.x), h = hash21(vec2(col, size)); p.y += uTime * speed * (0.85 + 0.3 * h) + h * 31.0;
        float row = floor(p.y), k = hash21(vec2(col, row + size)), across = abs(fract(p.x) - 0.2 - 0.6 * hash21(vec2(row, col))), up = fract(p.y), wide = max(0.05, 1.2 * size * 2.6 / uFull.y);
        return step(k, much) * smoothstep(wide, 0.0, across) * smoothstep(0.0, 0.25, up) * smoothstep(0.62, 0.4, up) * min(1.0, 0.05 / wide + 0.35); }
      float flakes(vec2 p, float size, float speed, float much){
        p += uSlide * (0.8 + 5.0 / size); p.x += uTime * 0.03 * (1.0 + 2.0 * uAir.w) + 0.012 * sin(uTime * 0.7 + p.y * 9.0 + size); p.y += uTime * speed; p *= size;
        vec2 c = floor(p); float k = hash21(c + size); vec2 at_ = 0.25 + 0.5 * vec2(hash21(c + 1.7), hash21(c + 4.1)); float r = 0.025 + 0.05 * hash21(c + 9.0), px = 1.4 * size / uFull.y;
        return step(k, much) * smoothstep(r + px, r - px, length(fract(p) - at_)); }
      void main(){
        float z = texture2D(tDepth, vUv * uUsed).x; vec4 w4 = uWorld * vec4(vec3(vUv, z) * 2.0 - 1.0, 1.0); vec3 w = w4.xyz / w4.w;
        // The average of a square of 4 by 4 dots, read in 9 goes by letting the card blend neighbors.
        vec2 t_ = vUv * uHalf - 2.0, b_ = floor(t_), f_ = t_ - b_; vec2 most_ = uHalf - 0.5, at0 = min(b_ + 0.5 + 1.0 / (2.0 - f_), most_) / uHalf * uHalfUsed, at1 = min(b_ + 3.0, most_) / uHalf * uHalfUsed, at2 = min(b_ + 4.5, most_) / uHalf * uHalfUsed; vec3 wx = vec3(2.0 - f_.x, 2.0, f_.x), wy = vec3(2.0 - f_.y, 2.0, f_.y);
        float ao = (dot(wx, vec3(texture2D(tContact, at0).r, texture2D(tContact, vec2(at1.x, at0.y)).r, texture2D(tContact, vec2(at2.x, at0.y)).r)) * wy.x
          + dot(wx, vec3(texture2D(tContact, vec2(at0.x, at1.y)).r, texture2D(tContact, at1).r, texture2D(tContact, vec2(at2.x, at1.y)).r)) * wy.y
          + dot(wx, vec3(texture2D(tContact, vec2(at0.x, at2.y)).r, texture2D(tContact, vec2(at1.x, at2.y)).r, texture2D(tContact, at2).r)) * wy.z) / 16.0;
        vec3 c = texture2D(tPic, min(vUv, 1.0 - 0.5 / uFull) * uUsed).rgb * mix(vec3(0.16, 0.13, 0.11), vec3(1.0), ao);
        if (uClouds * uDay > 0.0) c *= 1.0 - uClouds * smoothstep(0.35, 0.7, fbm(w.xz * 0.0065 + uTime * vec2(0.012, 0.005))) * 0.75 * uDay;
        float far = distance(w.xz, uFocus.xz);
        c = mix(c, uHaze * (0.04 + 0.5 * uDay), (1.0 - exp(-pow(max(far / uFocus.w - 60.0, 0.0) / uFar, 1.35))) * 0.92);
        // Fog lies on the land in slow banks, with treetops and roofs standing out of it.
        if (uAir.z > 0.01) { float bank = fbm(w.xz * 0.011 + uTime * vec2(0.02, 0.008)), low = exp(-max(w.y - 1.0, 0.0) / 7.0); c = mix(c, uHaze * (0.06 + 0.52 * uDay), clamp(uAir.z * (0.2 + (0.25 + 0.75 * smoothstep(0.25, 0.7, bank)) * 0.62 * low), 0.0, 0.9)); }
        vec2 air = (vUv - 0.5) * vec2(uFull.x / uFull.y, 1.0);
        if (uAir.x > 0.01) { float slant = 0.1 + 0.3 * uAir.w, fall = streaks(air, 16.0, 2.6, slant, uAir.x * 0.5) + 0.7 * streaks(air + 3.1, 27.0, 3.2, slant, uAir.x * 0.6) + 0.5 * streaks(air + 7.7, 44.0, 4.0, slant, uAir.x * 0.7);
          // Curtains of it drift across the land.
          float veil = uAir.x * (0.1 + 0.2 * vnoise(vec2(w.x * 0.02 + uTime * 0.35, w.z * 0.006)));
          c = mix(c, uHaze * (0.08 + 0.45 * uDay), veil); c += uHaze * fall * (0.03 + 0.24 * uDay) * uFine; }
        if (uAir.y > 0.01) { float fall = flakes(air, 13.0, 0.13, uAir.y * 0.55) + 0.85 * flakes(air + 2.3, 22.0, 0.1, uAir.y * 0.7) + 0.7 * flakes(air + 5.9, 38.0, 0.075, uAir.y * 0.8);
          c = mix(c, uHaze * (0.1 + 0.5 * uDay), uAir.y * 0.14); c = mix(c, vec3(0.1 + 0.85 * uDay), clamp(fall, 0.0, 1.0) * 0.75 * uFine); }
        c *= 1.0 + 1.6 * uFlash; c += vec3(0.05, 0.065, 0.1) * uFlash;
        vec2 e = vUv - 0.5; c *= uExposure * uTint * (1.0 - dot(e, e) * 0.62);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        float l = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        gl_FragColor.rgb = max(mix(vec3(l), gl_FragColor.rgb, uSat), 0.0);
        #include <colorspace_fragment>
        vec3 s = gl_FragColor.rgb; s = clamp(s, 0.0, 1.0);
        // Contrast with a soft end at both sides, so shade keeps its detail instead of going black.
        float mid = mix(0.25, 0.4, uDay), k = mix(1.05, uContrast, uDay);
        s = mix(mid * pow(s / mid, vec3(k)), 1.0 - (1.0 - mid) * pow((1.0 - s) / (1.0 - mid), vec3(k)), step(mid, s));
        s = mix(s, vec3(0.78, 0.68, 0.52), uFaded);
        s += (hash21(gl_FragCoord.xy + fract(uTime * 7.0) * 91.0) - 0.5) * (0.035 + 0.25 * uFaded);
        gl_FragColor = vec4(s, 1.0);
      }`,
  });

  /** How finely the land is drawn, where 1 is every dot of the screen. See pace.ts. */
  sharp = 1;

  constructor() { this.quad.frustumCulled = false; this.scene.add(this.quad); }

  /** What's falling and drifting. From very high up, single drops and flakes are too much. */
  setSky(k: Skies, zoom: number): void {
    this.u.uAir.value.set(k.rain, k.flakes, k.fog, k.wind); this.u.uFlash.value = k.flash * k.flash;
    this.u.uFine.value = 1 - 0.65 * THREE.MathUtils.smoothstep(zoom, 120, 600);
  }
  /** The view moved by this much, in window heights. */
  slide(x: number, y: number): void { const s = this.u.uSlide.value; if (Math.abs(x) + Math.abs(y) < 3) s.set((s.x + x) % 97, (s.y + y) % 97); }

  setLook(l: Light): void {
    const u = this.u;
    u.uHaze.value.copy(l.haze); u.uFar.value = l.hazeFar; u.uExposure.value = l.exposure; u.uSat.value = l.saturation; u.uContrast.value = l.contrast; u.uTint.value.copy(l.tint); u.uClouds.value = l.clouds; u.uFaded.value = l.faded;
  }

  render(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, focus: THREE.Vector3, zoom: number, time: number, day: number): void {
    const size = r.getDrawingBufferSize(new THREE.Vector2()), u = this.u;
    if (this.picture.width !== size.x || this.picture.height !== size.y) { this.picture.setSize(size.x, size.y); this.contact.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2)); }
    // Drawn a little small when the card can't keep up, in a corner of the same picture, since a new one would take time to make.
    const w = Math.round(size.x * this.sharp), h = Math.round(size.y * this.sharp), hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    for (const [t, x, y] of [[this.picture, w, h], [this.contact, hw, hh]] as const) { t.viewport.set(0, 0, x, y); t.scissor.set(0, 0, x, y); t.scissorTest = true; }
    u.uFull.value.set(w, h); u.uHalf.value.set(hw, hh); u.uUsed.value.set(w / size.x, h / size.y); u.uHalfUsed.value.set(hw / this.contact.width, hh / this.contact.height);
    u.uPx.value = hh / (2 * Math.tan((camera.fov * Math.PI) / 360));
    u.uUnproj.value.copy(camera.projectionMatrixInverse);
    u.uWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    u.uFocus.value.set(focus.x, focus.y, focus.z, Math.max(1, zoom / 170)); u.uTime.value = time; u.uDay.value = day;
    r.setRenderTarget(this.picture); r.clear(); r.render(scene, camera);
    this.quad.material = this.shadeMat; r.setRenderTarget(this.contact); r.render(this.scene, this.cam);
    this.quad.material = this.gradeMat; r.setRenderTarget(null); r.render(this.scene, this.cam);
  }
}
