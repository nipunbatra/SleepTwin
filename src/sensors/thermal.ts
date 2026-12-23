/**
 * Thermal camera. The scene is rendered once per pose into "basis" images: a resting surface temperature and the
 * sensitivity of every pixel to each breathing-heated node. Any frame in time is then
 *     T(x, t) = Tbase(x) + sum_k w_k(x) dT_k(t)
 * passed through emissivity and reflected background, detector noise and fixed pattern. No RGB image is recoloured.
 */
import * as THREE from 'three';
import { U, clipA, clipB } from '../anatomy/materials';
import { DEFORM_GLSL, KIND } from '../anatomy/deform.glsl';
import { AnatomyModel, BodyState, REST } from '../anatomy/model';
import { Rng, clamp } from '../core/rng';
import type { NodeTraces } from './thermalNode';

export type CamPose = 'foot' | 'overhead' | 'bedside';
export interface ThermalSettings {
  width: number; height: number; hfov: number; distance: number; pose: CamPose; yaw: number; ext: number; ambient: number; netd: number; contrast: number;
  occlusion: number; motion: number; oral: number; tracking: boolean; roiDx: number; roiDy: number; roiSize: number; fps: number; seed: number; faceScale: number;
}
/** 256 x 192, 12 um pitch, 3.2 mm lens, NETD under 40 mK, 25 Hz: the uncooled LWIR module reported in the ApneaEye preprint. */
export const TC001 = { width: 256, height: 192, hfov: 56, netd: 0.04, fps: 25 };
export const THERMAL_DEFAULTS: ThermalSettings = { ...TC001, distance: 0.75, pose: 'foot', yaw: 0, ext: 0.12, ambient: 23, contrast: 1, occlusion: 0, motion: 0.15, oral: 0, tracking: true, roiDx: 0, roiDy: 0, roiSize: 1, seed: 5, faceScale: 1 };
export const LANDMARKS: Record<string, [number, number, number]> = {
  noseTip: [0, -0.1155, 1.5560], nostrilRight: [-0.0068, -0.1010, 1.5485], nostrilLeft: [0.0068, -0.1010, 1.5485], mouthRight: [-0.0220, -0.0870, 1.5280], mouthLeft: [0.0220, -0.0870, 1.5280], upperLip: [0, -0.0985, 1.5330],
  eyeRightOuter: [-0.0455, -0.0735, 1.5890], eyeRightInner: [-0.0170, -0.0780, 1.5880], eyeLeftInner: [0.0170, -0.0780, 1.5880], eyeLeftOuter: [0.0455, -0.0735, 1.5890], chin: [0, -0.0880, 1.4990], forehead: [0, -0.0880, 1.6350],
};
export interface Basis { w: number; h: number; base: Float32Array; wN: Float32Array; wL: Float32Array; wM: Float32Array; label: Uint8Array; landmarks: Record<string, { x: number; y: number; visible: boolean }>; key: string }
export const LABELS = { background: 0, face: 1, nostril: 2, mouth: 3, clothing: 4, bedding: 5 } as const;

const FRAG = /* glsl */`
precision highp float; varying vec3 vP; varying vec3 vN; varying vec3 vV; uniform int uPart; uniform float uAmb; uniform float uOcc; uniform float uOral; uniform int uPass;
float g2(vec2 d){ return exp(-dot(d,d)); }
void main(){
  float a=uAmb-23.; vec3 p=vP; float ax=abs(p.x), front=smoothstep(-.02,-.06,p.y); float T=33.6+.10*a, wn=0.,wl=0.,wm=0.; float lab=1.; float eps=.98;
  if(uPart==0){
    T+=1.3*g2(vec2((ax-.018)/.009,(p.z-1.588)/.008))*front;            // inner canthus
    T+=.7*g2(vec2(p.x/.045,(p.z-1.628)/.022))*front;                    // forehead
    T-=2.6*(1.-.08*a)*g2(vec2(p.x/.013,(p.z-1.560)/.016))*smoothstep(-.093,-.112,p.y); // nose tip
    T-=.8*g2(vec2((ax-.038)/.018,(p.z-1.556)/.02))*front;               // cheeks
    T+=.5*g2(vec2(p.x/.022,(p.z-1.531)/.008))*front;                    // lips
    T+=.9*smoothstep(1.505,1.47,p.z);                                    // neck
    float hair=smoothstep(.0,.012,p.z-(1.632+.25*(-.045-p.y)*step(p.y,-.045)-.42*max(0.,p.y+.045)))*step(-.09,p.y); T=mix(T,uAmb+.55*(33.5-uAmb),hair*.8);
    float under=smoothstep(.15,-.45,vN.z)*smoothstep(-.088,-.096,p.y);
    wn=under*exp(-(pow((ax-.0068)/.0050,2.)+pow((p.y+.1010)/.0085,2.)+pow((p.z-1.5490)/.0060,2.)));
    wl=front*exp(-(pow(p.x/.0135,2.)+pow((p.z-1.5420)/.0058,2.)))*smoothstep(-.085,-.092,p.y)*.85+.45*wn;
    float lens=smoothstep(1.52655,1.5272,p.z)*(1.-smoothstep(1.5290,1.5297,p.z))*smoothstep(.0225,.018,ax)*smoothstep(-.085,-.09,p.y); wm=lens*uOral+.32*uOral*exp(-(pow(p.x/.018,2.)+pow((p.z-1.528)/.0065,2.)))*front;
    if(wn>.28) lab=2.; if(lens*uOral>.3) lab=3.;
    if(p.z<uOcc){ T=uAmb+.52*(33.5-uAmb); wl=0.; wm*=0.; wn=wn*.02; eps=.95; lab=5.; }
  } else if(uPart==1){ T=32.2-.12*ax*100.*.1+.12*a; lab=1.; }
  else if(uPart==2){ T=uAmb+.50*(33.5-uAmb)+.25*sin(p.x*70.+p.z*90.); eps=.95; lab=4.; }
  else if(uPart==3){ T=uAmb+.26*(33.-uAmb)+.2*sin(p.x*40.+p.z*55.); eps=.95; lab=5.; }
  else { float d=length(vec2(p.x,p.z-1.60)); T=uAmb+.6+3.4*exp(-pow(d/.115,4.)); eps=.95; lab=5.; }
  float cosv=clamp(dot(normalize(vN),normalize(vV)),0.,1.); eps*=1.-.55*pow(1.-cosv,4.);
  float K=273.15, Ta=pow(eps*pow(T+K,4.)+(1.-eps)*pow(uAmb+K,4.),.25)-K;
  gl_FragColor=uPass==0? vec4(Ta,wn*eps,wl*eps,wm*eps) : vec4(lab,cosv,0.,1.);
}`;
const PART: Record<string, number> = { skinHead: 0, ears: 1, skinBody: 1, shirt: 2, blanketSupine: 3, blanketSide: 3, pillowSupine: 4, pillowSide: 4 };
export class ThermalCamera {
  private mats = new Map<string, THREE.ShaderMaterial>(); private rt?: THREE.WebGLRenderTarget; cam = new THREE.PerspectiveCamera(42, 4 / 3, 0.05, 6);
  private env = { uAmb: { value: 23 }, uOcc: { value: 0 }, uOral: { value: 0 }, uPass: { value: 0 } }; private scene = new THREE.Scene(); cache?: Basis;
  constructor(private renderer: THREE.WebGLRenderer, private model: AnatomyModel) {}
  static occZ(o: number) { return o <= 0 ? 0 : 1.492 + 0.092 * o; }
  place(s: ThermalSettings) {
    const T = new THREE.Vector3(0, -0.085, 1.565), dir = s.pose === 'foot' ? new THREE.Vector3(0, -0.60, -0.80) : s.pose === 'overhead' ? new THREE.Vector3(0, -1, -0.10) : new THREE.Vector3(0.74, -0.55, -0.38);
    const c = this.cam; c.up.set(s.pose === 'bedside' ? 0 : 0, s.pose === 'bedside' ? -1 : 0, s.pose === 'bedside' ? 0 : 1); c.position.copy(T).addScaledVector(dir.normalize(), s.distance); c.lookAt(T); c.aspect = s.width / s.height; c.fov = 2 * Math.atan(Math.tan(s.hfov * Math.PI / 360) / c.aspect) * 180 / Math.PI; c.near = 0.05; c.far = 6; c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  body(s: ThermalSettings, b: BodyState = REST): BodyState { return { ...b, yaw: s.yaw, ext: s.ext, jaw: 0.10 * s.oral, oral: s.oral }; }
  /** Render basis images at twice the detector resolution and box-average, which stands in for the pixel footprint. */
  basis(s: ThermalSettings): Basis {
    const key = JSON.stringify([s.width, s.height, s.hfov, s.distance, s.pose, s.yaw, s.ext, s.ambient, s.occlusion, s.oral, s.faceScale]); if (this.cache?.key === key) return this.cache;
    const ss = 2, W = s.width * ss, H = s.height * ss; if (!this.rt || this.rt.width !== W || this.rt.height !== H) { this.rt?.dispose(); this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); }
    this.place(s); this.model.apply(this.body(s), false, false); const old = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>(), vis = new Map<THREE.Object3D, boolean>(), root = this.model.root, parent = root.parent; this.scene.add(root); root.scale.set(s.faceScale, 1, 1); root.updateMatrixWorld(true);
    for (const o of root.children) { vis.set(o, o.visible); const id = o.name, k = PART[id]; o.visible = k !== undefined && !id.endsWith('Side'); if (!o.visible) continue; const m = o as THREE.Mesh; old.set(m, m.material); let t = this.mats.get(id); if (!t) { const meta = this.model.parts.get(id)!.meta; t = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: `${DEFORM_GLSL}\nattribute vec4 aAo; varying vec3 vP,vN,vV; void main(){ vP=position; vec3 q=dfm(position); vec3 t1=normalize(abs(normal.x)<.8?cross(normal,vec3(1.,0.,0.)):cross(normal,vec3(0.,1.,0.))),t2=cross(normal,t1); vec3 c=cross(dfm(position+t1*5e-4)-q,dfm(position+t2*5e-4)-q); vN=length(c)>1e-12?normalize(c):normal; vec4 w=modelMatrix*vec4(q,1.); vV=cameraPosition-w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`, fragmentShader: FRAG, uniforms: { ...U, ...this.env, uKind: { value: KIND[meta.kind] ?? 0 }, uPart: { value: k } } }); this.mats.set(id, t); } m.material = t; }
    const r = this.renderer, ot = r.getRenderTarget(), sc = r.getScissorTest(), tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(this.rt); this.env.uAmb.value = s.ambient; this.env.uOcc.value = ThermalCamera.occZ(s.occlusion); this.env.uOral.value = s.oral;
    const buf = [new Float32Array(W * H * 4), new Float32Array(W * H * 4)], cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(); r.setScissorTest(false);
    for (let p = 0; p < 2; p++) { this.env.uPass.value = p; r.setClearColor(0x000000, 0); r.clear(); r.render(this.scene, this.cam); r.readRenderTargetPixels(this.rt, 0, 0, W, H, buf[p]); }
    r.setRenderTarget(ot); r.setClearColor(cc, ca); r.setScissorTest(sc); r.toneMapping = tm; for (const [m, x] of old) m.material = x; for (const [o, x] of vis) o.visible = x; root.scale.set(1, 1, 1); parent?.add(root); root.updateMatrixWorld(true);
    const n = s.width * s.height, B: Basis = { w: s.width, h: s.height, base: new Float32Array(n), wN: new Float32Array(n), wL: new Float32Array(n), wM: new Float32Array(n), label: new Uint8Array(n), landmarks: {}, key };
    for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) { let t = 0, a = 0, b = 0, c = 0; const cnt = [0, 0, 0, 0, 0, 0]; for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) { const k = ((H - 1 - (y * ss + j)) * W + x * ss + i) * 4; const bg = buf[1][k] < 0.5; t += bg ? s.ambient + 0.4 : buf[0][k]; if (!bg) { a += buf[0][k + 1]; b += buf[0][k + 2]; c += buf[0][k + 3]; } cnt[Math.round(buf[1][k])]++; } const q = y * s.width + x, d = ss * ss; B.base[q] = t / d; B.wN[q] = a / d; B.wL[q] = b / d; B.wM[q] = c / d; let l = 0; for (let e = 1; e < 6; e++) if (cnt[e] > cnt[l]) l = e; if (cnt[2] >= 2) l = 2; B.label[q] = l; }
    const v = new THREE.Vector3(), body = this.body(s); for (const [k, p] of Object.entries(LANDMARKS)) { this.model.anchor(p, k === 'chin' ? 'jaw' : '', body, v); v.x *= s.faceScale; v.project(this.cam); const x = (v.x + 1) / 2 * s.width, y = (1 - v.y) / 2 * s.height, li = clamp(Math.round(y), 0, s.height - 1) * s.width + clamp(Math.round(x), 0, s.width - 1); B.landmarks[k] = { x, y, visible: x >= 0 && y >= 0 && x < s.width && y < s.height && (B.label[li] === 1 || B.label[li] === 2 || B.label[li] === 3) }; }
    return (this.cache = B);
  }
}
export interface Roi { x: number; y: number; w: number; h: number }
/** Region of interest from the nostril landmarks, plus the user's size and offset (offset models a localisation error). */
export function nostrilRoi(b: Basis, s: ThermalSettings): Roi {
  const l = b.landmarks.nostrilLeft, r = b.landmarks.nostrilRight, up = b.landmarks.upperLip, nt = b.landmarks.noseTip, cx = (l.x + r.x) / 2, cy = (l.y + r.y) / 2, face = Math.max(4, Math.hypot(up.x - nt.x, up.y - nt.y)), w = Math.max(3, Math.abs(l.x - r.x) + face * 0.42) * s.roiSize, h = Math.max(3, face * 0.62) * s.roiSize;
  return { x: cx - w / 2 + s.roiDx, y: cy - h * 0.42 + s.roiDy, w, h };
}
/** Slow drift plus occasional shifts of the head in the image, in pixels. */
export function motionTrace(n: number, fs: number, amp: number, seed: number, pxPerMm: number): { x: Float32Array; y: Float32Array } {
  const r = new Rng(seed * 31 + 7), x = new Float32Array(n), y = new Float32Array(n); let a = 0, b = 0, ta = 0, tb = 0, next = r.range(8, 25); for (let i = 0; i < n; i++) { const t = i / fs; if (t > next) { ta = r.normal() * 11 * amp * pxPerMm; tb = r.normal() * 7 * amp * pxPerMm; next = t + r.range(10, 40); } a += (ta - a) / fs / 0.5; b += (tb - b) / fs / 0.5; x[i] = a + 0.5 * amp * pxPerMm * Math.sin(t * 0.8); y[i] = b + 0.4 * amp * pxPerMm * Math.sin(t * 0.63 + 1); } return { x, y };
}
const bil = (a: Float32Array, w: number, h: number, x: number, y: number) => { x = clamp(x, 0, w - 1.001); y = clamp(y, 0, h - 1.001); const i = x | 0, j = y | 0, f = x - i, g = y - j, k = j * w + i; return (a[k] * (1 - f) + a[k + 1] * f) * (1 - g) + (a[k + w] * (1 - f) + a[k + w + 1] * f) * g; };
/** Mean ROI temperature over the whole trace. Untracked ROIs stay put while the face moves beneath them. */
export function roiSignal(b: Basis, s: ThermalSettings, tn: NodeTraces, fs: number, mot: { x: Float32Array; y: Float32Array }): { signal: Float32Array; swing: number; pixels: number } {
  const n = tn.nostril.length, o = new Float32Array(n), R = nostrilRoi(b, s), nx = Math.max(1, Math.round(R.w)), ny = Math.max(1, Math.round(R.h)), rng = new Rng(s.seed + 77), cache = new Map<string, [number, number, number, number]>(); const px = nx * ny; let lo = 1e9, hi = -1e9;
  const at = (dx: number, dy: number) => { const qx = Math.round(dx * 2) / 2, qy = Math.round(dy * 2) / 2, k = qx + ',' + qy; let c = cache.get(k); if (!c) { c = [0, 0, 0, 0]; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = R.x + (i + 0.5) * R.w / nx - 0.5 + qx, y = R.y + (j + 0.5) * R.h / ny - 0.5 + qy; c[0] += bil(b.base, b.w, b.h, x, y); c[1] += bil(b.wN, b.w, b.h, x, y); c[2] += bil(b.wL, b.w, b.h, x, y); c[3] += bil(b.wM, b.w, b.h, x, y); } c = c.map(v => v / px) as typeof c; cache.set(k, c); } return c; };
  // Tracking follows the nostrils with a small lag and residual jitter
  let tx = mot.x[0], ty = mot.y[0]; const flick = 0.35 * s.netd; let drift = 0; for (let i = 0; i < n; i++) { if (s.tracking) { tx += (mot.x[i] - tx) / fs / 0.25; ty += (mot.y[i] - ty) / fs / 0.25; } else { tx = 0; ty = 0; } const c = at(tx - mot.x[i], ty - mot.y[i]); const v = c[0] + s.contrast * (c[1] * (tn.nostril[i] - tn.ref.nostril) + c[2] * (tn.lip[i] - tn.ref.lip) + c[3] * (tn.mouth[i] - tn.ref.mouth)); o[i] = v + (s.netd / Math.sqrt(px)) * rng.normal() + flick * 0.12 * rng.normal() + (drift += -drift / fs / 4 + 0.35 * s.netd * Math.sqrt(2 / (4 * fs)) * rng.normal()); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return { signal: o, swing: hi - lo, pixels: px };
}
/** One radiometric frame in degrees Celsius. */
export function thermalFrame(b: Basis, s: ThermalSettings, dN: number, dL: number, dM: number, mx: number, my: number, frame: number, out?: Float32Array): Float32Array {
  const n = b.w * b.h, o = out ?? new Float32Array(n), r = new Rng((s.seed * 7919 + frame * 104729) >>> 0), fp = new Rng(s.seed * 13 + 5); const c = s.contrast; let k = 0;
  for (let y = 0; y < b.h; y++) { const row = 0.25 * s.netd * r.normal(); for (let x = 0; x < b.w; x++, k++) { let v: number; if (mx || my) { const X = x - mx, Y = y - my; v = bil(b.base, b.w, b.h, X, Y) + c * (bil(b.wN, b.w, b.h, X, Y) * dN + bil(b.wL, b.w, b.h, X, Y) * dL + bil(b.wM, b.w, b.h, X, Y) * dM); } else v = b.base[k] + c * (b.wN[k] * dN + b.wL[k] * dL + b.wM[k] * dM); o[k] = v + s.netd * r.normal() + 0.5 * s.netd * fp.normal() + row; } } return o;
}
export type Colormap = 'gray' | 'ironbow' | 'rainbow' | 'arctic';
const STOPS: Record<Colormap, [number, number, number, number][]> = {
  gray: [[0, 0, 0, 0], [1, 255, 255, 255]], ironbow: [[0, 0, 0, 10], [0.13, 32, 0, 110], [0.32, 128, 0, 152], [0.5, 205, 38, 100], [0.68, 240, 110, 20], [0.85, 255, 195, 20], [1, 255, 255, 232]],
  rainbow: [[0, 0, 0, 90], [0.2, 0, 60, 230], [0.4, 0, 200, 210], [0.55, 40, 210, 60], [0.72, 250, 230, 20], [0.88, 250, 90, 10], [1, 255, 235, 235]], arctic: [[0, 5, 10, 60], [0.35, 20, 110, 200], [0.6, 130, 200, 230], [0.75, 230, 200, 120], [1, 250, 120, 10]],
};
export function colormap(c: Colormap): Uint8ClampedArray { const o = new Uint8ClampedArray(256 * 3), s = STOPS[c]; for (let i = 0; i < 256; i++) { const t = i / 255; let j = 0; while (j < s.length - 2 && s[j + 1][0] < t) j++; const f = (t - s[j][0]) / (s[j + 1][0] - s[j][0]); for (let k = 0; k < 3; k++) o[i * 3 + k] = s[j][k + 1] * (1 - f) + s[j + 1][k + 1] * f; } return o; }
export function paintThermal(ctx: CanvasRenderingContext2D, T: Float32Array, w: number, h: number, lo: number, hi: number, map: Uint8ClampedArray) { const im = ctx.createImageData(w, h); for (let i = 0; i < w * h; i++) { const v = Math.round(clamp((T[i] - lo) / (hi - lo)) * 255) * 3; im.data[i * 4] = map[v]; im.data[i * 4 + 1] = map[v + 1]; im.data[i * 4 + 2] = map[v + 2]; im.data[i * 4 + 3] = 255; } ctx.putImageData(im, 0, 0); }
