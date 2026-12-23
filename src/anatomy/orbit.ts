import * as THREE from 'three';
export interface Pose { target: [number, number, number]; dir: [number, number, number]; dist: number; up: [number, number, number]; fov?: number }
/** Small orbit control with an arbitrary up axis (the sleeper lies down, so "up" is anterior or lateral). */
export class Orbit {
  cam = new THREE.PerspectiveCamera(28, 1, 0.01, 12); target = new THREE.Vector3(); dir = new THREE.Vector3(1, 0, 0); up = new THREE.Vector3(0, -1, 0); dist = 1; fov = 28;
  private a?: { t0: number; T: THREE.Vector3; D: THREE.Vector3; r: number; U: THREE.Vector3; f: number; p: Pose }; moved = false; enabled = true;
  set(p: Pose, animate = false) {
    if (animate) { this.a = { t0: performance.now(), T: this.target.clone(), D: this.dir.clone(), r: this.dist, U: this.up.clone(), f: this.fov, p }; return; }
    this.a = undefined; this.target.fromArray(p.target); this.dir.fromArray(p.dir).normalize(); this.up.fromArray(p.up).normalize(); this.dist = p.dist; this.fov = p.fov ?? 28;
  }
  bind(el: HTMLElement) {
    const pts = new Map<number, [number, number]>(); let pinch = 0;
    el.addEventListener('pointerdown', e => { if (!this.enabled) return; el.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); this.moved = false; this.a = undefined; });
    el.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; if (Math.abs(dx) + Math.abs(dy) > 2) this.moved = true; pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this.zoom(pinch / d); pinch = d; return; }
      if (e.shiftKey || e.buttons === 2 || e.buttons === 4) this.pan(dx, dy, el.clientHeight); else this.rotate(dx * 0.0065, dy * 0.0065);
    });
    const end = (e: PointerEvent) => { pts.delete(e.pointerId); pinch = 0; }; el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', e => { if (!this.enabled) return; e.preventDefault(); this.a = undefined; this.zoom(Math.exp(e.deltaY * 0.0011)); }, { passive: false });
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.tabIndex = 0;
    el.addEventListener('keydown', e => { const k: Record<string, () => void> = { ArrowLeft: () => this.rotate(-0.08, 0), ArrowRight: () => this.rotate(0.08, 0), ArrowUp: () => this.rotate(0, -0.08), ArrowDown: () => this.rotate(0, 0.08), '+': () => this.zoom(0.9), '=': () => this.zoom(0.9), '-': () => this.zoom(1.1) }; if (k[e.key]) { k[e.key](); e.preventDefault(); e.stopPropagation(); } });
  }
  rotate(ax: number, ay: number) {
    this.dir.applyAxisAngle(this.up, -ax); const right = new THREE.Vector3().crossVectors(this.up, this.dir); if (right.lengthSq() < 1e-6) return; right.normalize();
    const ang = this.dir.angleTo(this.up), na = Math.min(Math.PI - 0.12, Math.max(0.12, ang - ay)); this.dir.applyAxisAngle(right, na - ang).normalize();
  }
  zoom(f: number) { this.dist = Math.min(6, Math.max(0.03, this.dist * f)); }
  pan(dx: number, dy: number, h: number) { const s = 2 * this.dist * Math.tan(this.fov * Math.PI / 360) / h, r = new THREE.Vector3().crossVectors(this.up, this.dir).normalize(), u = new THREE.Vector3().crossVectors(this.dir, r); this.target.addScaledVector(r, -dx * s).addScaledVector(u, dy * s); }
  update(aspect: number) {
    if (this.a) {
      const a = this.a, k = Math.min(1, (performance.now() - a.t0) / 750), s = k * k * (3 - 2 * k);
      this.target.lerpVectors(a.T, new THREE.Vector3(...a.p.target), s); this.dir.lerpVectors(a.D, new THREE.Vector3(...a.p.dir).normalize(), s).normalize(); this.up.lerpVectors(a.U, new THREE.Vector3(...a.p.up), s).normalize();
      this.dist = Math.exp(Math.log(a.r) * (1 - s) + Math.log(a.p.dist) * s); this.fov = a.f * (1 - s) + (a.p.fov ?? 28) * s; if (k >= 1) this.a = undefined;
    }
    // presets are framed for 1.6:1; narrower viewports step back so the subject still fits
    const fit = Math.max(1, 1.6 / aspect * 0.92), c = this.cam; c.fov = this.fov; c.aspect = aspect; c.near = Math.max(0.0015, this.dist * 0.03); c.far = this.dist * fit + 4; c.up.copy(this.up);
    c.position.copy(this.target).addScaledVector(this.dir, this.fov > 60 ? this.dist : this.dist * fit); c.lookAt(this.target); c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
}
