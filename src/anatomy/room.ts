import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { tissueMaterial } from './materials';
/** Bedroom in the coordinates of a sleeper on the back: x lateral, y down, z towards the head. The group is turned for the other postures. */
export class Room {
  group = new THREE.Group(); lamp = new THREE.PointLight(0xffc78a, 0, 5, 1.8);
  constructor() {
    this.group.name = 'room'; const M = 0.128 + 0.012, floor = M + 0.55, add = (g: THREE.BufferGeometry, tex: string, color: number, x: number, y: number, z: number, o: { cast?: boolean; side?: THREE.Side } = {}) => { const n = g.getAttribute('position').count, a = new Uint8Array(n * 4).fill(255); g.translate(x, y, z); g.setAttribute('aAo', new THREE.BufferAttribute(a, 4, true)); const m = new THREE.Mesh(g, tissueMaterial({ color, tex, kind: 'bed', side: o.side })); m.receiveShadow = tex !== 'lamp'; m.castShadow = o.cast ?? true; m.frustumCulled = false; this.group.add(m); return m; };
    const box = (w: number, h: number, d: number, r = 0.012) => new RoundedBoxGeometry(w, h, d, 3, r);
    add(box(1.38, 0.18, 2.10, 0.05), 'linen', 0xe6e3dc, 0, M + 0.135, 0.855); // mattress body under the fitted sheet
    add(box(1.48, 0.16, 2.20, 0.01), 'wood', 0xa9794d, 0, M + 0.29, 0.86); for (const x of [-0.66, 0.66]) for (const z of [-0.16, 1.88]) add(box(0.07, 0.20, 0.07, 0.008), 'wood', 0xa9794d, x, floor - 0.10, z);
    add(box(1.56, 1.18, 0.045, 0.014), 'wood', 0xa9794d, 0, floor - 0.61, 1.985); // headboard
    add(box(0.46, 0.44, 0.38, 0.01), 'wood', 0xa9794d, -1.05, floor - 0.24, 1.80); add(new THREE.CylinderGeometry(0.055, 0.065, 0.02, 40), 'linen', 0xd8d4cb, -1.05, floor - 0.47, 1.82); add(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 20), 'linen', 0x8a7a62, -1.05, floor - 0.57, 1.82);
    add(new THREE.CylinderGeometry(0.125, 0.095, 0.20, 48, 1, true), 'lamp', 0xf4e6cf, -1.05, floor - 0.76, 1.82, { side: THREE.DoubleSide, cast: false }); add(box(0.15, 0.022, 0.21, 0.003), 'linen', 0x5b6d6a, -0.94, floor - 0.472, 1.72); // lamp and book
    this.lamp.position.set(-1.05, floor - 0.78, 1.82); this.group.add(this.lamp);
    const wall = (w: number, h: number, x: number, y: number, z: number, rx: number, ry: number, tex: string, c: number) => { const g = new THREE.PlaneGeometry(w, h, 1, 1); g.rotateX(rx); g.rotateY(ry); return add(g, tex, c, x, y, z, { cast: false, side: THREE.FrontSide }); }, H = 2.7, y = floor - H / 2, X = 2.3, z0 = -2.6, z1 = 2.03, D = z1 - z0, zc = (z0 + z1) / 2;
    wall(2 * X, D, 0, floor, zc, Math.PI / 2, 0, 'floor', 0xb08a63); wall(2 * X, D, 0, floor - H, zc, -Math.PI / 2, 0, 'plaster', 0xf3f1ec); wall(2 * X, H, 0, y, z1, 0, Math.PI, 'plaster', 0xd9d8d2); wall(2 * X, H, 0, y, z0, 0, 0, 'plaster', 0xe4e2dc); wall(D, H, -X, y, zc, 0, Math.PI / 2, 'plaster', 0xe4e2dc); wall(D, H, X, y, zc, 0, -Math.PI / 2, 'plaster', 0xe4e2dc);
    // window with a deep frame, a bright pane and linen curtains
    const wy = floor - 1.42, wz = 0.35, fx = -X + 0.03; add(new THREE.PlaneGeometry(1.7, 1.35).rotateY(Math.PI / 2), 'pane', 0xf2f6ff, -X + 0.012, wy, wz, { cast: false, side: THREE.FrontSide }); for (const [w, h, dz, dy] of [[1.80, 0.07, 0, -0.70], [1.88, 0.05, 0, 0.71], [0.07, 1.42, -0.87, 0], [0.07, 1.42, 0.87, 0], [0.045, 1.38, 0, 0], [1.72, 0.035, 0, -0.18]]) add(box(0.07, h, w, 0.006), 'linen', 0xf4f2ee, fx, wy + dy, wz + dz, { cast: false });
    for (const e of [-1, 1]) { const g = new THREE.PlaneGeometry(0.52, 2.15, 120, 6), q = g.getAttribute('position'); for (let i = 0; i < q.count; i++) { const u = q.getX(i), v = q.getY(i); q.setZ(i, 0.028 * Math.sin(u * 62 + 0.8 * Math.sin(u * 9) + e) * (1 + 0.25 * v) + 0.012 * Math.sin(u * 23 + v * 1.1)); } g.rotateY(Math.PI / 2); g.computeVertexNormals(); add(g, 'linen', 0xd9d3c6, -X + 0.11, floor - 1.12, wz + e * 1.05, { cast: false, side: THREE.DoubleSide }); }
  }
  /** Turn the room about the sleeper: for the left side, the mattress lies on +x. */
  pose(posture: 'supine' | 'left' | 'right') { const g = this.group, s = posture === 'supine', up = 0.262 - 0.128; g.rotation.z = s ? 0 : posture === 'left' ? -Math.PI / 2 : Math.PI / 2; g.position.set(s ? 0 : posture === 'left' ? up : -up, 0, 0); g.updateMatrixWorld(true); }
}
/** Reflections and soft fill for the bedroom: a large window on one side of a pale room with a wooden floor. */
export function bedroomEnvironment(pm: THREE.PMREMGenerator): THREE.Texture {
  const s = new THREE.Scene(), m = (c: number, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }), q = (w: number, h: number, mat: THREE.Material, x: number, y: number, z: number, rx: number, ry: number) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); p.rotation.set(rx, ry, 0); p.position.set(x, y, z); s.add(p); };
  s.add(new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.7, 4.6), [m(0xd9d3c8, 0.62), m(0xd9d3c8, 0.42), m(0x8d6d4d, 0.34), m(0xf2efe9, 0.74), m(0xd9d3c8, 0.55), m(0xd9d3c8, 0.5)])); // +y is down
  q(1.9, 1.5, m(0xe9f1ff, 9), -2.28, -0.45, -0.3, 0, Math.PI / 2); q(1.0, 1.3, m(0xe9f1ff, 3.0), -0.4, -0.45, -2.28, 0, 0); const t = pm.fromScene(s, 0.02, 0.05, 20).texture; return t;
}
