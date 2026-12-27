/**
 * The last step for the realistic looks: soft shading where things meet the
 * ground, haze with distance, drifting cloud shadow, and a film-like finish.
 */
import * as THREE from "three";
import { NOISE } from "./kit";
import type { Look } from "./looks";

const VERT = "varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }";

export class Finish {
  private readonly scene = new THREE.Scene();
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private readonly cam = new THREE.Camera();
  private readonly picture = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.FloatType) });
  private readonly contact = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  private readonly u = {
    tPic: { value: this.picture.texture }, tDepth: { value: this.picture.depthTexture }, tContact: { value: this.contact.texture },
    uUnproj: { value: new THREE.Matrix4() }, uWorld: { value: new THREE.Matrix4() }, uHalf: { value: new THREE.Vector2() }, uFull: { value: new THREE.Vector2() }, uPx: { value: 1 },
    uFocus: { value: new THREE.Vector4() }, uTime: { value: 0 }, uHaze: { value: new THREE.Color() }, uFar: { value: 1 }, uExposure: { value: 1 },
    uSat: { value: 1 }, uContrast: { value: 1 }, uTint: { value: new THREE.Color() }, uClouds: { value: 0 }, uFaded: { value: 0 }, uDay: { value: 1 },
  };
  private readonly shadeMat = new THREE.ShaderMaterial({
    uniforms: this.u, vertexShader: VERT, depthTest: false, depthWrite: false, toneMapped: false,
    fragmentShader: /* glsl */ `varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uUnproj; uniform vec2 uHalf, uFull; uniform float uPx;
      // Work from the exact spot each depth was taken at. Anywhere between, sloping ground seems to shade itself, in stripes.
      vec3 at(vec2 uv){ uv = (floor(uv * uFull) + 0.5) / uFull; vec4 p = uUnproj * vec4(vec3(uv, texture2D(tDepth, uv).x) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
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
    fragmentShader: /* glsl */ `varying vec2 vUv; uniform sampler2D tPic, tDepth, tContact; uniform mat4 uWorld; uniform vec2 uHalf; uniform vec3 uHaze, uTint; uniform vec4 uFocus;
      uniform float uTime, uFar, uExposure, uSat, uContrast, uClouds, uFaded, uDay; ${NOISE}
      void main(){
        float z = texture2D(tDepth, vUv).x; vec4 w4 = uWorld * vec4(vec3(vUv, z) * 2.0 - 1.0, 1.0); vec3 w = w4.xyz / w4.w;
        float ao = 0.0; for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) ao += texture2D(tContact, vUv + (vec2(float(i), float(j)) - 1.5) / uHalf).r; ao /= 16.0;
        vec3 c = texture2D(tPic, vUv).rgb * mix(vec3(0.16, 0.13, 0.11), vec3(1.0), ao);
        float cloud = smoothstep(0.35, 0.7, fbm(w.xz * 0.0065 + uTime * vec2(0.012, 0.005)));
        c *= 1.0 - uClouds * cloud * 0.75 * uDay;
        float far = distance(w.xz, uFocus.xz);
        c = mix(c, uHaze * (0.04 + 0.5 * uDay), (1.0 - exp(-pow(max(far / uFocus.w - 60.0, 0.0) / uFar, 1.35))) * 0.92);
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

  constructor() { this.quad.frustumCulled = false; this.scene.add(this.quad); }

  setLook(l: Look): void {
    const u = this.u;
    u.uHaze.value.set(l.haze); u.uFar.value = l.hazeFar; u.uExposure.value = l.exposure; u.uSat.value = l.saturation; u.uContrast.value = l.contrast; u.uTint.value.set(l.tint); u.uClouds.value = l.clouds; u.uFaded.value = l.faded ?? 0;
  }

  render(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, focus: THREE.Vector3, zoom: number, time: number, day: number): void {
    const size = r.getDrawingBufferSize(new THREE.Vector2()), u = this.u;
    if (this.picture.width !== size.x || this.picture.height !== size.y) { this.picture.setSize(size.x, size.y); this.contact.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2)); }
    u.uFull.value.copy(size); u.uHalf.value.set(this.contact.width, this.contact.height);
    u.uPx.value = this.contact.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    u.uUnproj.value.copy(camera.projectionMatrixInverse);
    u.uWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    u.uFocus.value.set(focus.x, focus.y, focus.z, Math.max(1, zoom / 170)); u.uTime.value = time; u.uDay.value = day;
    r.setRenderTarget(this.picture); r.clear(); r.render(scene, camera);
    this.quad.material = this.shadeMat; r.setRenderTarget(this.contact); r.render(this.scene, this.cam);
    this.quad.material = this.gradeMat; r.setRenderTarget(null); r.render(this.scene, this.cam);
  }
}
