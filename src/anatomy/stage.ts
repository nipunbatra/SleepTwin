import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AnatomyModel, BodyState } from './model';
import { Orbit, Pose } from './orbit';
import { clipA, clipB, U } from './materials';
import { bedroomEnvironment, Room } from './room';
import { HAIR, HAIR_COUNT } from './hair';
import { G, LabelDef, ViewDef, ViewId, VIEWS } from './views';
import type { Posture } from '../physiology/types';

export interface PortOptions { view: ViewId; state: () => BodyState; labels?: 'full' | 'few' | 'none'; posture?: () => Posture; interactive?: boolean; onPick?: (id: string | undefined) => void; extra?: LabelDef[]; pose?: Partial<Pose> }
/** One rectangular window onto the shared model. Its state function decides which physiology it shows. */
export class Viewport {
  orbit = new Orbit(); el: HTMLElement; svg: SVGSVGElement; def!: ViewDef; hidden = new Set<string>(); shown = new Set<string>(); alpha = new Map<string, number>(); clipZ = 10; clipX?: number; labels: 'full' | 'few' | 'none'; showFlow = true; private nodes: { g: SVGGElement; l: LabelDef; line: SVGPolylineElement; dot: SVGCircleElement; tx: SVGTextElement; w: number }[] = [];
  constructor(public o: PortOptions) {
    this.el = document.createElement('div'); this.el.className = 'port'; this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.svg.classList.add('labels'); this.el.append(this.svg); this.labels = o.labels ?? 'full';
    this.setView(o.view, false); if (o.interactive !== false) { this.orbit.bind(this.el); this.el.setAttribute('aria-label', 'Drag to rotate, scroll to zoom, shift-drag to pan'); this.el.setAttribute('role', 'img'); } else this.el.style.pointerEvents = 'none';
  }
  setView(v: ViewId, animate = true) { const prev = this.def; this.def = VIEWS[v]; const far = prev && (prev.id === 'endoscopic' || v === 'endoscopic'); this.orbit.set({ ...this.def.pose, ...this.o.pose, up: this.upFor(), ...this.dirFor() }, animate && !far); this.hidden.clear(); this.shown.clear(); this.alpha.clear(); this.clipX = undefined; this.clipZ = 10; this.buildLabels(); }
  upFor(): [number, number, number] { const p = this.o.posture?.() ?? 'supine'; if (this.def.pose.up[1] !== -1 || p === 'supine' || this.def.id === 'endoscopic') return this.def.pose.up; return this.def.id === 'body' || this.def.id === 'transparent' ? (p === 'left' ? [-1, 0, 0] : [1, 0, 0]) : this.def.pose.up; }
  /** Lying on the side, the room turns with the mattress and the camera faces the sleeper. */
  dirFor(): Partial<Pose> { const p = this.o.posture?.() ?? 'supine'; if (p === 'supine' || !(this.def.id === 'body' || this.def.id === 'transparent')) return {}; const s = p === 'left' ? -1 : 1; return { dir: [s * 0.55, -0.86, 0.10], target: [s * 0.0, 0, this.def.pose.target[2]] }; }
  reset() { this.setView(this.def.id); }
  buildLabels() {
    this.svg.textContent = ''; this.nodes = []; if (this.labels === 'none') return; const NS = 'http://www.w3.org/2000/svg';
    for (const l of [...this.def.labels, ...(this.o.extra ?? [])]) { if (this.labels === 'few' && !l.live && !['Tongue', 'Soft palate', 'Diaphragm', 'Lung', 'Epiglottis', 'Nasal cavity', 'Ribs'].includes(l.text)) continue; const g = document.createElementNS(NS, 'g'), line = document.createElementNS(NS, 'polyline'), dot = document.createElementNS(NS, 'circle'), tx = document.createElementNS(NS, 'text'); dot.setAttribute('r', '2.2'); tx.textContent = l.text; g.append(line, dot, tx); this.svg.append(g); this.nodes.push({ g, l, line, dot, tx, w: l.text.length * 6.7 }); }
  }
  layoutLabels(m: AnatomyModel, b: BodyState, w: number, h: number) {
    if (!this.nodes.length) return; this.svg.style.display = this.def.right && w < 820 ? 'none' : ''; const v = new THREE.Vector3(), L: { n: Viewport['nodes'][0]; x: number; y: number; ty: number }[] = [], R: typeof L = [], small = w < 560;
    for (const n of this.nodes) { if (n.l.live) { const [s, a] = n.l.live(); if (n.tx.textContent !== s) { n.tx.textContent = s; n.w = s.length * 7.4; n.g.setAttribute('class', a ? 'alert' : 'livel'); } } m.anchor(n.l.at, n.l.kind ?? '', b, v).project(this.orbit.cam); const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h, off = x < 4 || x > w - 4 || y < 4 || y > h - 4 || v.z > 1 || (small && !!n.l.minor); n.g.style.display = off ? 'none' : ''; if (off) continue; (x < w / 2 && !this.def.right ? L : R).push({ n, x, y, ty: y }); }
    const place = (A: typeof L, left: boolean) => {
      A.sort((a, b) => a.y - b.y); const gap = small ? 17 : 21; const top = 16, bot = h - 14; for (let i = 0; i < A.length; i++) A[i].ty = Math.max(i ? A[i - 1].ty + gap : top, A[i].y); let over = A.length ? A[A.length - 1].ty - bot : 0; if (over > 0) for (let i = A.length - 1; i >= 0; i--) { A[i].ty = Math.min(A[i].ty, i === A.length - 1 ? bot : A[i + 1].ty - gap); }
      for (const q of A) { const tx = left ? 12 : w - 12, ex = left ? tx + q.n.w + 6 : tx - q.n.w - 6; q.n.tx.setAttribute('x', String(tx)); q.n.tx.setAttribute('y', String(q.ty + 4)); q.n.tx.setAttribute('text-anchor', left ? 'start' : 'end'); q.n.dot.setAttribute('cx', q.x.toFixed(1)); q.n.dot.setAttribute('cy', q.y.toFixed(1)); const bend = left ? Math.max(ex + 6, Math.min(q.x, ex + 26)) : Math.min(ex - 6, Math.max(q.x, ex - 26)); q.n.line.setAttribute('points', `${ex.toFixed(1)},${q.ty.toFixed(1)} ${bend.toFixed(1)},${q.ty.toFixed(1)} ${q.x.toFixed(1)},${q.y.toFixed(1)}`); }
    }; place(L, true); place(R, false);
  }
}
export class Stage {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); key = new THREE.DirectionalLight(0xffffff, 2.1); rim = new THREE.DirectionalLight(0xdfe8ff, 0.8); scope = new THREE.PointLight(0xfff2e6, 0, 0.3, 1.2); ports: Viewport[] = []; host?: HTMLElement; room = new Room(); private envLab: THREE.Texture; private envRoom: THREE.Texture; level = 0; planes = new THREE.Group(); private ray = new THREE.Raycaster(); pixelRatio = Math.min(2, window.devicePixelRatio || 1); private slow = 0; private last = 0;
  constructor(public model: AnatomyModel) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); this.renderer.localClippingEnabled = true; this.renderer.autoClear = false; this.renderer.toneMapping = THREE.NeutralToneMapping; this.renderer.toneMappingExposure = 1.0; this.renderer.setClearColor(0, 0); this.renderer.domElement.className = 'gl';
    const pm = new THREE.PMREMGenerator(this.renderer); this.envLab = pm.fromScene(new RoomEnvironment(), 0.04).texture; this.envRoom = bedroomEnvironment(pm); this.scene.environment = this.envLab; this.scene.environmentIntensity = 0.55; this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.key.castShadow = false; this.key.shadow.mapSize.set(2048, 2048); this.key.shadow.bias = -0.0004; this.key.shadow.normalBias = 0.0016; this.scene.add(this.key, this.key.target, this.rim, this.rim.target, this.scope, model.root);
    this.scene.add(this.room.group);
    for (const z of [1.538, 1.515, 1.499]) { const p = new THREE.Mesh(new THREE.RingGeometry(0.0, 0.021, 64), new THREE.MeshBasicMaterial({ color: 0x1b6fe0, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })); p.position.set(0, -0.0155, z); this.planes.add(p); } this.planes.name = 'planes'; this.scene.add(this.planes);
  }
  mount(host: HTMLElement, ports: Viewport[]) { this.host = host; host.prepend(this.renderer.domElement); this.ports = ports; }
  unmount() { this.renderer.domElement.remove(); this.host = undefined; this.ports = []; }
  pick(p: Viewport, cx: number, cy: number): string | undefined {
    const r = p.el.getBoundingClientRect(), v = new THREE.Vector2((cx - r.left) / r.width * 2 - 1, 1 - (cy - r.top) / r.height * 2); this.configure(p); this.ray.setFromCamera(v, p.orbit.cam);
    const c = p.clipX ?? p.def.clipX, hits = this.ray.intersectObjects(this.model.root.children.filter(o => o.visible && o.name !== 'flow'), false).filter(h => { const id = h.object.name; return id.startsWith('sec') || c === undefined || h.point.x < c + 0.0005; });
    let best: THREE.Intersection | undefined; for (const h of hits) { const a = this.model.parts.get(h.object.name); if (!a) continue; if (h.object.name.startsWith('sec')) { if (!best || !best.object.name.startsWith('sec') || h.object.renderOrder > best.object.renderOrder) best = h; } else if (!best && (a.mat.opacity > 0.3)) best = h; } best ??= hits[0]; return best?.object.name;
  }
  /** Detail for slow machines: fewer strands of hair, then a smaller shadow map. */
  setLevel(n: number) { this.level = n; const g = this.model.parts.get('hair')?.mesh.geometry as THREE.InstancedBufferGeometry; if (g) g.instanceCount = g.userData.fixed + Math.round(HAIR_COUNT * [1, 0.55, 0.3][n]); const s = [2048, 1536, 1024][n], sh = this.key.shadow; if (sh.mapSize.x !== s) { sh.mapSize.set(s, s); sh.map?.dispose(); (sh as { map: unknown }).map = null; } }
  quality(q: 'high' | 'low') { this.setLevel(q === 'high' ? 0 : 2); }
  configure(p: Viewport) {
    const d = p.def, on = new Set<string>(d.show), side = (p.o.posture?.() ?? 'supine') !== 'supine', left = p.o.posture?.() === 'left';
    for (const [id, a] of this.model.parts) {
      const m = a.mesh; let vis: boolean; if (a.meta.group === 'section') vis = on.has('section'); else if (a.meta.group === 'bed') { const k = id.replace(/Side|Supine/, ''); vis = on.has(k) && (id.endsWith('Side') === side); m.scale.x = side && !left ? -1 : 1; } else vis = on.has(id);
      const key = a.meta.group === 'bed' ? id.replace(/Side|Supine/, '') : id; if (p.hidden.has(key) || (a.meta.group === 'section' && p.hidden.has('sec:' + a.meta.label))) vis = false; if (p.shown.has(key)) vis = a.meta.group === 'bed' ? id.endsWith('Side') === side : true; m.visible = vis;
      if (vis && a.meta.group !== 'section') { const o = p.alpha.get(id) ?? d.opacity?.[id] ?? 1, mat = a.mat as THREE.MeshPhysicalMaterial, tr = o < 0.995; mat.opacity = o; if (mat.transparent !== tr) { mat.transparent = tr; mat.needsUpdate = true; } mat.depthWrite = o > 0.55; m.renderOrder = tr ? 20 + (id.startsWith('skin') || id === 'collar' || id === 'shirt' ? 30 : a.meta.group === 'thorax' ? 5 : 0) : 0; }
    }
    this.room.group.visible = on.has('room') && !p.hidden.has('room'); this.room.pose(p.o.posture?.() ?? 'supine'); this.planes.visible = on.has('planes');
    const cx = p.clipX ?? d.clipX; clipA.constant = cx ?? 10; clipB.constant = p.clipZ; this.model.particles.mesh.visible = !!d.flow && p.showFlow; this.model.particles.planar = !!d.planar;
  }
  render(dark: boolean) {
    const host = this.host; if (!host) return; const W = host.clientWidth, H = host.clientHeight; if (!W || !H) return; const now = performance.now(), dt = now - this.last; this.last = now;
    if (dt > 24 && dt < 400) { if (++this.slow > 25) { this.slow = 0; if (this.pixelRatio > 1.2) this.pixelRatio = Math.max(1, this.pixelRatio * 0.8); else if (this.level < 2) this.setLevel(this.level + 1); else if (this.pixelRatio > 0.8) this.pixelRatio = Math.max(0.8, this.pixelRatio * 0.85); } } else this.slow = Math.max(0, this.slow - 0.5);
    const c = this.renderer.domElement; if (c.width !== Math.floor(W * this.pixelRatio) || c.height !== Math.floor(H * this.pixelRatio)) { this.renderer.setPixelRatio(this.pixelRatio); this.renderer.setSize(W, H, false); }
    const hr = host.getBoundingClientRect(); this.renderer.setScissorTest(false); this.renderer.clear(); this.renderer.setScissorTest(true); U.uDark.value = dark ? 1 : 0;
    for (const p of this.ports) {
      const r = p.el.getBoundingClientRect(), x = r.left - hr.left, y = hr.bottom - r.bottom, w = r.width, h = r.height; if (w < 2 || h < 2) continue; this.renderer.setViewport(x, y, w, h); this.renderer.setScissor(x, y, w, h); this.drawPort(p, w / h); p.layoutLabels(this.model, p.o.state(), w, h);
    }
  }
  /** One viewport as a large PNG at full detail. The render target of the page is put back afterwards. */
  async still(p: Viewport, dark: boolean, width = 3840): Promise<Blob | null> {
    const w0 = p.el.clientWidth, h0 = p.el.clientHeight, max = Math.min(width, this.renderer.capabilities.maxTextureSize), k = Math.min(max / w0, 4096 / h0), W = Math.round(w0 * k), H = Math.round(h0 * k), pr = this.pixelRatio, lv = this.level, r = this.renderer;
    this.setLevel(0); this.pixelRatio = k; r.setPixelRatio(1); r.setSize(W, H, false); r.setScissorTest(false); r.setViewport(0, 0, W, H); r.clear(); U.uDark.value = dark ? 1 : 0; this.drawPort(p, w0 / h0);
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!; g.fillStyle = dark ? '#121314' : '#fff'; g.fillRect(0, 0, W, H); g.drawImage(r.domElement, 0, 0); this.pixelRatio = pr; this.setLevel(lv); r.domElement.width = 1; // forces a resize on the next frame
    return new Promise(ok => c.toBlob(ok, 'image/png'));
  }
  drawPort(p: Viewport, aspect: number) {
    const b = p.o.state(); p.orbit.update(aspect); this.configure(p); this.model.apply(b, !!p.def.lumen, this.model.particles.mesh.visible); const o = p.orbit, right = new THREE.Vector3().crossVectors(o.up, o.dir).normalize(), endo = p.def.id === 'endoscopic';
    const room = !!p.def.room, night = U.uDark.value > 0.5, sh = this.key.shadow; const cast = !!p.def.shadow && (room || p.el.clientHeight > 320); this.key.castShadow = cast;
    if (room) { // daylight from a window beyond the bed; at night, moonlight and a bedside lamp
      this.key.position.set(-0.95, -1.15, -0.42).applyQuaternion(this.room.group.quaternion).multiplyScalar(1.6).add(o.target); this.scene.environment = this.envRoom; this.scene.environmentRotation.set(0, 0, this.room.group.rotation.z); this.scene.environmentIntensity = night ? 0.10 : 0.80; this.key.color.set(night ? 0x9fb8ff : 0xfff3e2); this.key.intensity = night ? 0.55 : 2.5; this.rim.position.copy(o.target).addScaledVector(o.dir, 1).addScaledVector(o.up, 0.5); this.rim.target.position.copy(o.target); this.rim.target.updateMatrixWorld(); this.rim.intensity = night ? 0.06 : 0.42; this.room.lamp.intensity = night ? 1.1 : 0; this.scope.intensity = 0;
    } else {
      this.key.position.copy(o.target).addScaledVector(o.up, 1.5).addScaledVector(o.dir, 1.4).addScaledVector(right, -0.9); this.rim.position.copy(o.target).addScaledVector(o.dir, -1).addScaledVector(right, 1.2).addScaledVector(o.up, 0.4); this.rim.target.position.copy(o.target); this.rim.target.updateMatrixWorld(); this.key.color.set(0xffffff); this.scene.environment = this.envLab; this.scene.environmentRotation.set(0, 0, 0); this.room.lamp.intensity = 0;
      this.key.intensity = endo ? 0 : cast ? 2.5 : 2.1; this.rim.intensity = endo ? 0 : 0.8; this.scene.environmentIntensity = endo ? 0.16 : 0.55; this.scope.intensity = endo ? 0.0075 : 0; this.scope.decay = 1.7; this.scope.distance = 0; if (endo) this.scope.position.copy(o.cam.position).addScaledVector(o.up, 0.002);
    }
    this.key.target.position.copy(o.target); this.key.target.updateMatrixWorld();
    if (cast) { const r = Math.min(1.25, Math.max(0.26, o.dist * 0.62)), c = sh.camera; if (Math.abs(c.right - r) > 1e-4) { c.left = c.bottom = -r; c.right = c.top = r; c.near = 0.1; c.far = 6; c.updateProjectionMatrix(); } sh.radius = Math.min(16, (room ? 0.011 : 0.006) / (2 * r) * sh.mapSize.x); }
    if (room) { HAIR.uPx.value = 2 * Math.tan(o.cam.fov * Math.PI / 360) / Math.max(1, p.el.clientHeight * this.pixelRatio); HAIR.uKey.value.copy(this.key.position).sub(o.target).normalize(); HAIR.uKeyCol.value.copy(this.key.color).multiplyScalar(this.key.intensity / Math.PI * 1.6); const e = night ? 0.05 : 0.45; HAIR.uSky.value.setRGB(e, e * 1.02, e * 1.06); HAIR.uGround.value.setRGB(e * 0.4, e * 0.36, e * 0.3); }
    this.renderer.render(this.scene, o.cam);
  }
}
