import * as THREE from 'three';
import pkg from '../../package.json';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AirwayShape, Lumen, LumenData, NZ, OPEN } from './airwayGeometry';
import { depthMaterial, sectionMaterial, tissueMaterial, TissueOpts, U } from './materials';
import { buildHair } from './hair';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export interface PartMeta { id: string; label: string; group: string; kind: string; tissue: string | null; tris: number; c: [number, number, number] }
export interface Part { meta: PartMeta; mesh: THREE.Mesh; mat: THREE.MeshPhysicalMaterial | THREE.MeshBasicMaterial; baseOpacity: number }

const S: Record<string, Partial<TissueOpts> & { color: number; tex: string }> = {
  skull: { color: 0xe9dfc8, tex: 'bone' }, maxilla: { color: 0xe9dfc8, tex: 'bone' }, mandible: { color: 0xe9dfc8, tex: 'bone' }, teethU: { color: 0xf6f3ea, tex: 'plain', rough: 0.25, clear: 0.5 }, teethL: { color: 0xf6f3ea, tex: 'plain', rough: 0.25, clear: 0.5 },
  hyoid: { color: 0xeadfc6, tex: 'bone' }, cspine: { color: 0xe6dbc2, tex: 'bone' }, tspine: { color: 0xe6dbc2, tex: 'bone' }, lspine: { color: 0xe6dbc2, tex: 'bone' }, discs: { color: 0xb9c7c4, tex: 'cartilage' },
  ribs: { color: 0xece2cc, tex: 'bone' }, costal: { color: 0xc3d0cf, tex: 'cartilage', rough: 0.45 }, sternum: { color: 0xece2cc, tex: 'bone' }, girdle: { color: 0xe6dbc4, tex: 'bone' },
  icext: { color: 0xb4544a, tex: 'muscle' }, icint: { color: 0x9e463f, tex: 'muscle' }, diaphragm: { color: 0xb9564b, tex: 'muscle', rough: 0.5, side: THREE.DoubleSide },
  lungRS: { color: 0xd79a97, tex: 'lung', rough: 0.48 }, lungRM: { color: 0xcf8d8b, tex: 'lung', rough: 0.48 }, lungRI: { color: 0xd49391, tex: 'lung', rough: 0.48 }, lungLS: { color: 0xd79a97, tex: 'lung', rough: 0.48 }, lungLI: { color: 0xd18f8d, tex: 'lung', rough: 0.48 },
  trachea: { color: 0xd3dcdc, tex: 'cartilage', rough: 0.4, side: THREE.DoubleSide }, bronchi: { color: 0xdfe3df, tex: 'cartilage', rough: 0.42 },
  tongue: { color: 0xc25d57, tex: 'mucosa', rough: 0.45, clear: 0.35 }, genioglossus: { color: 0xa8443d, tex: 'muscle' }, suprahyoid: { color: 0xad4d44, tex: 'muscle' }, epiglottis: { color: 0xe0bd86, tex: 'mucosa', rough: 0.4, clear: 0.4, side: THREE.DoubleSide },
  thyroidc: { color: 0xb8cdd2, tex: 'cartilage' }, cricoid: { color: 0xb0c6cb, tex: 'cartilage' }, arytenoid: { color: 0xbfd0d3, tex: 'cartilage' }, vocal: { color: 0xe6d9cf, tex: 'muscle' },
  constrictor: { color: 0xb2564c, tex: 'muscle', side: THREE.DoubleSide }, tonsils: { color: 0xcf7f76, tex: 'mucosa', clear: 0.3 }, concha: { color: 0xcb7672, tex: 'mucosa', rough: 0.42, clear: 0.5 }, nasalmucosa: { color: 0xcf8580, tex: 'mucosa', rough: 0.45, clear: 0.4, side: THREE.DoubleSide }, nasalcart: { color: 0xb9ccd0, tex: 'cartilage', side: THREE.DoubleSide },
  velum: { color: 0xd3766f, tex: 'mucosa', rough: 0.42, clear: 0.45, side: THREE.DoubleSide }, uvula: { color: 0xd87a72, tex: 'mucosa', rough: 0.42, clear: 0.45, side: THREE.DoubleSide },
  medulla: { color: 0xe8cf9c, tex: 'brain' }, pons: { color: 0xe3c48f, tex: 'brain' }, midbrain: { color: 0xdcbd8c, tex: 'brain' }, cerebellum: { color: 0xcfa399, tex: 'brain' }, cerebrum: { color: 0xe0b9ab, tex: 'brain', rough: 0.42, clear: 0.35 }, cord: { color: 0xeadcb8, tex: 'plain' },
  vagus: { color: 0xe8c14a, tex: 'plain' }, hypoglossal: { color: 0xe8c14a, tex: 'plain' }, phrenic: { color: 0xf0b323, tex: 'nerve' },
  ra: { color: 0xa24c55, tex: 'vessel' }, rv: { color: 0xb05047, tex: 'muscle' }, la: { color: 0xb4524c, tex: 'vessel' }, lv: { color: 0xa8433c, tex: 'muscle' }, aorta: { color: 0xc23b34, tex: 'vessel' }, vcava: { color: 0x4a6fa0, tex: 'vessel' }, pa: { color: 0x5579aa, tex: 'vessel' }, pv: { color: 0xc4463e, tex: 'vessel' },
  liver: { color: 0x8c4439, tex: 'vessel', rough: 0.4, clear: 0.3 }, stomach: { color: 0xc98d7c, tex: 'vessel', rough: 0.45, clear: 0.3 }, oesophagus: { color: 0xc48a7c, tex: 'muscle' },
  rectus: { color: 0xb0524a, tex: 'muscle' }, extobl: { color: 0xa84d45, tex: 'muscle' }, transversus: { color: 0x9c453e, tex: 'muscle' },
  skinHead: { color: 0xd2a184, tex: 'skin', rough: 0.5 },
  shirt: { color: 0x647585, tex: 'shirt', rough: 0.93, side: THREE.DoubleSide, sheen: 0.5, sheenColor: 0x8fa3b8 }, collar: { color: 0x5b6c79, tex: 'rib', rough: 0.93, sheen: 0.5, sheenColor: 0x8fa3b8 },
  blanketSupine: { color: 0xa89c8a, tex: 'cloth', rough: 0.96, side: THREE.DoubleSide, sheen: 0.6, sheenColor: 0xd8cdbb }, blanketSide: { color: 0xa89c8a, tex: 'cloth', rough: 0.96, side: THREE.DoubleSide, sheen: 0.6, sheenColor: 0xd8cdbb }, pillowSupine: { color: 0xdbd9d3, tex: 'linen', rough: 0.9 }, pillowSide: { color: 0xdbd9d3, tex: 'linen', rough: 0.9 }, sheetSupine: { color: 0xcfcdc7, tex: 'linen', rough: 0.9, side: THREE.DoubleSide }, sheetSide: { color: 0xcfcdc7, tex: 'linen', rough: 0.9, side: THREE.DoubleSide },
};
const SEC: Record<string, [number, number]> = { // colour, pattern
  back: [0xa85a55, 9], skin: [0xd09a80, 8], fat: [0xefdcb8, 4], muscle: [0xb9635a, 3], muscle2: [0xb4574d, 3], brain: [0xa0746b, 0], white: [0xf2e8dd, 7], grey: [0xc9a79c, 7], cerebellum: [0xcd9f93, 5], cord: [0xe6c98c, 7], stem: [0xead2a0, 7], csf: [0xc9dde8, 0],
  bone: [0xf6f0e0, 1], air: [0x2a2224, 0], tooth: [0xfbf9f2, 0], cart: [0xb7cfd7, 7], disc: [0xc3d1cd, 7], oes: [0xc58a7d, 6], gland: [0xc88f80, 4], tongue: [0xc55f57, 6], gg: [0xb04d46, 2], epi: [0xe3c27c, 6], velum: [0xd57a71, 6],
};

export interface BodyState {
  shape: AirwayShape; rc: number; ab: number; dia: number; exaggeration: number; beat: number; drive: number; time: number;
  ext: number; yaw: number; jaw: number; advance: number; flow: number; vol: number; oral: number; gg: number;
}
export const REST: BodyState = { shape: OPEN, rc: 0, ab: 0, dia: 0, exaggeration: 1.5, beat: 0, drive: 0, time: 0, ext: 0, yaw: 0, jaw: 0, advance: 0, flow: 0, vol: 0, oral: 0, gg: 0 };
const V3 = THREE.Vector3;

export class AnatomyModel {
  root = new THREE.Group(); parts = new Map<string, Part>(); lumen!: Lumen; lumenMesh!: THREE.Mesh; private lumenPos!: Float32Array; private stations: number[] = [];
  particles!: Particles; private A = new Float32Array(NZ * 4); private G = new Float32Array(NZ * 4); selected?: string;
  async load(base: string, onProgress: (f: number) => void) {
    const [json, glb] = await Promise.all([fetchJson(base + 'anatomy.json'), loadModel(base, onProgress)]);
    this.lumen = new Lumen(json.lumen as LumenData); this.lumen.tables(OPEN, this.A, this.G); for (let i = 0; i < NZ; i++) U.uAG.value[i].fromArray(this.G, i * 4);
    const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb, ''); const metas = new Map<string, PartMeta>((json.parts as PartMeta[]).map(p => [p.id, p])); const v = new V3();
    const meshes: THREE.Mesh[] = []; g.scene.updateMatrixWorld(true); g.scene.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    for (const m of meshes) {
      const meta = metas.get(m.name)!; const src = m.geometry, P = src.getAttribute('position'), pos = new Float32Array(P.count * 3);
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P as THREE.BufferAttribute, i).applyMatrix4(m.matrixWorld); v.toArray(pos, i * 3); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', src.getAttribute('normal')); geo.setAttribute('aAo', src.getAttribute('color')); geo.setIndex(src.index); if (src.getAttribute('uv')) geo.setAttribute('uv', src.getAttribute('uv'));
      let mat: Part['mat'];
      if (meta.group === 'section') { const c = SEC[meta.tissue!] ?? SEC.fat; mat = sectionMaterial(c[0], meta.kind, c[1]); }
      else { const s = S[meta.id] ?? { color: 0xcccccc, tex: 'plain' }; mat = tissueMaterial({ kind: meta.kind, ...s } as TissueOpts); }
      const mesh = new THREE.Mesh(geo, mat); mesh.name = meta.id; mesh.frustumCulled = false; mesh.userData.part = meta.id; if (meta.group === 'section') mesh.renderOrder = 1 + +meta.id.slice(3);
      if (meta.group !== 'section') { mesh.castShadow = !meta.id.startsWith('sheet'); mesh.receiveShadow = true; mesh.customDepthMaterial = depthMaterial(meta.kind); }
      this.parts.set(meta.id, { meta, mesh, mat, baseOpacity: 1 }); this.root.add(mesh);
    }
    const hair = buildHair(this.parts.get('skinHead')!.mesh.geometry, U); this.parts.set('hair', { meta: { id: 'hair', label: 'Hair', group: 'skin', kind: 'skin', tissue: null, tris: 0, c: [0, 0, 1.68] }, mesh: hair, mat: hair.material as THREE.MeshPhysicalMaterial, baseOpacity: 1 }); this.root.add(hair);
    this.buildLumen(); this.particles = new Particles(this.lumen); this.root.add(this.particles.mesh);
  }
  private buildLumen() {
    for (let z = 1.587; z > 1.366; z -= z > 1.455 ? 0.0011 : 0.004) this.stations.push(z);
    const N = 56, n = this.stations.length, geo = new THREE.BufferGeometry(); this.lumenPos = new Float32Array(n * N * 3); const ao = new Uint8Array(n * N * 4).fill(235), idx: number[] = [], col = new Float32Array(n * N * 3);
    const c = new THREE.Color(), base = new THREE.Color(0xc9716b), tg = new THREE.Color(0xbf5b55), cord = new THREE.Color(0xf1e6dc), tr = new THREE.Color(0xd99f95), vel = new THREE.Color(0xd47a72), epi = new THREE.Color(0xe2b183);
    for (let i = 0; i < n; i++) for (let j = 0; j < N; j++) {
      const z = this.stations[i], a = j / N * 2 * Math.PI, front = Math.max(0, -Math.sin(a)); c.copy(base);
      if (z > 1.522 && z < 1.555) c.lerp(vel, front); if (z <= 1.522 && z > 1.511) c.lerp(tg, front); if (z <= 1.511 && z > 1.485) c.lerp(epi, front ** 2);
      c.lerp(cord, Math.exp(-(((z - 1.4745) / 0.0022) ** 2)) * 0.95); if (z < 1.468) c.lerp(tr, 0.7); c.toArray(col, (i * N + j) * 3);
      if (i < n - 1) { const A = i * N + j, B = i * N + (j + 1) % N; idx.push(A, A + N, B, B, A + N, B + N); }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(this.lumenPos, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('aAo', new THREE.BufferAttribute(ao, 4, true)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setIndex(idx); geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * N * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const mat = tissueMaterial({ color: 0xffffff, tex: 'mucosa', kind: 'static', rough: 0.36, clear: 0.7, side: THREE.DoubleSide }); mat.vertexColors = true;
    this.lumenMesh = new THREE.Mesh(geo, mat); this.lumenMesh.frustumCulled = false; this.lumenMesh.name = 'lumen'; this.root.add(this.lumenMesh);
    this.parts.set('lumen', { meta: { id: 'lumen', label: 'Pharyngeal lumen (mucosal surface)', group: 'upper airway', kind: 'static', tissue: null, tris: idx.length / 3, c: [0, -0.015, 1.52] }, mesh: this.lumenMesh, mat, baseOpacity: 1 }); this.updateLumen(OPEN);
  }
  private last = '';
  private updateLumen(s: AirwayShape) {
    const key = [s.av, s.ao, s.ah, s.lat, s.tongue, s.palate, s.advance].map(v => v.toFixed(3)).join(); if (key === this.last) return; this.last = key; // three open airways share one mesh update
    const N = 56, n = this.stations.length, tmp = new Float32Array(N * 2), P = this.lumenPos;
    for (let i = 0; i < n; i++) { this.lumen.section(this.stations[i], s, N, tmp); for (let j = 0; j < N; j++) { const k = (i * N + j) * 3; P[k] = tmp[j * 2]; P[k + 1] = tmp[j * 2 + 1]; P[k + 2] = this.stations[i]; } }
    const nr = this.lumenMesh.geometry.getAttribute('normal') as THREE.BufferAttribute, Q = nr.array as Float32Array; // inward normals by central differences on the grid
    for (let i = 0; i < n; i++) for (let j = 0; j < N; j++) {
      const a = (i * N + (j + 1) % N) * 3, b = (i * N + (j + N - 1) % N) * 3, c = (Math.min(n - 1, i + 1) * N + j) * 3, d = (Math.max(0, i - 1) * N + j) * 3;
      const ux = P[a] - P[b], uy = P[a + 1] - P[b + 1], uz = P[a + 2] - P[b + 2], vx = P[c] - P[d], vy = P[c + 1] - P[d + 1], vz = P[c + 2] - P[d + 2];
      let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1, k = (i * N + j) * 3; Q[k] = -x / l; Q[k + 1] = -y / l; Q[k + 2] = -z / l;
    }
    nr.needsUpdate = true; (this.lumenMesh.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }
  /** Push one physiological state into the shared uniforms. Called once per viewport, just before drawing it. */
  apply(b: BodyState, needLumen: boolean, needFlow: boolean) {
    this.lumen.tables(b.shape, this.A); for (let i = 0; i < NZ; i++) U.uAW.value[i].fromArray(this.A, i * 4);
    U.uResp.value.set(b.rc, b.ab, b.dia, b.exaggeration); U.uHead.value.set(-b.ext, b.yaw, b.jaw, b.advance); U.uBeat.value = b.beat; U.uNerve.value.set(Math.min(1.6, b.drive), b.time, b.gg, 0); U.uTime.value = b.time;
    if (needLumen) this.updateLumen(b.shape); if (needFlow) this.particles.update(b, this.lumen);
  }
  /** Approximate deformed position of a labelled point, for leader lines. */
  anchor(p: [number, number, number], kind: string, b: BodyState, out: THREE.Vector3): THREE.Vector3 {
    let [x, y, z] = p; if (kind === 'tongue') y += this.lumen.dTongue(z, b.shape); else if (kind === 'velum') y += this.lumen.dVelum(z, b.shape); else if (kind === 'epiglottis') y += this.lumen.dAnt(z, b.shape); else if (kind === 'diaphragm') z -= b.dia * b.exaggeration * 0.05;
    if (kind === 'jaw' || kind === 'tongue') y -= b.advance;
    const hw = THREE.MathUtils.smoothstep(z, 1.435, 1.535); if (hw && (b.ext || b.yaw)) { let a = -b.ext * hw, r0 = y - 0.012, r1 = z - 1.475; y = 0.012 + Math.cos(a) * r0 - Math.sin(a) * r1; z = 1.475 + Math.sin(a) * r0 + Math.cos(a) * r1; a = b.yaw * hw; r0 = x; r1 = y - 0.022; x = Math.cos(a) * r0 - Math.sin(a) * r1; y = 0.022 + Math.sin(a) * r0 + Math.cos(a) * r1; }
    return out.set(x, y, z);
  }
  select(id?: string) { for (const p of this.parts.values()) p.mat.userData.u.uSel.value = 0; this.selected = id; if (id) { const q = this.parts.get(id); if (q) q.mat.userData.u.uSel.value = 1; } }
}
/** The version in the address keeps browsers from pairing new code with a cached older model. */
const TAG = '?v=' + pkg.version, fetchJson = async (u: string) => { for (const a of [u + TAG, u]) { try { const r = await fetch(a); if (r.ok) return await r.json(); } catch { /* next address */ } } throw new Error(u); };
/** Some hosts do not serve .glb files. There, a base64 copy in anatomy.b64.json (made by scripts/encode-model.mjs) is used. */
async function loadModel(base: string, on: (f: number) => void): Promise<ArrayBuffer> {
  try { return await fetchBytes(base + 'anatomy.glb' + TAG, on); } catch { /* try the text copy */ }
  const t = new TextDecoder().decode(await fetchBytes(base + 'anatomy.b64.json', on, 12_400_000)), b = atob(JSON.parse(t).gz), o = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return new Response(new Blob([o]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
async function fetchBytes(url: string, on: (f: number) => void, size = 8_700_000): Promise<ArrayBuffer> {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); if (!r.body) return r.arrayBuffer(); const rd = r.body.getReader(), ch: Uint8Array[] = []; let n = 0; const tot = +(r.headers.get('content-length') ?? 0) || size;
  for (;;) { const { done, value } = await rd.read(); if (done) break; ch.push(value); n += value.length; on(Math.min(1, n / tot)); } const o = new Uint8Array(n); let k = 0; for (const c of ch) { o.set(c, k); k += c.length; } return o.buffer;
}

/**
 * Airflow tracers. Their position along the airway is a function of lung volume alone, so they advance with
 * inspiration, retreat with expiration, and stand still when no air moves.
 */
export class Particles {
  mesh: THREE.InstancedMesh; private paths: THREE.CatmullRomCurve3[] = []; private meta: { path: number; s: number; u: number; v: number }[] = []; private M = new THREE.Matrix4(); private q = new THREE.Quaternion(); private oralPath: THREE.CatmullRomCurve3;
  private lens: number[] = []; private table: Float32Array[] = []; static K = 640; planar = false; private c = new THREE.Color(); static N = 420;
  constructor(l: Lumen) {
    const trunk: THREE.Vector3[] = [[0, -0.1010, 1.5400], [0, -0.0985, 1.5520], [0, -0.0900, 1.5610], [0, -0.0740, 1.5670], [0, -0.0560, 1.5690], [0, -0.0400, 1.5700], [0, -0.0270, 1.5650]].map(p => new V3(p[0], p[1], p[2]));
    const oral: THREE.Vector3[] = [[0, -0.108, 1.5275], [0, -0.092, 1.5280], [0, -0.078, 1.5360], [0, -0.060, 1.5425], [0, -0.042, 1.5425], [0, -0.028, 1.5350]].map(p => new V3(p[0], p[1], p[2]));
    const mid = (z: number) => new V3(0, (l.ant(z) + l.pos(z)) / 2, z), down: THREE.Vector3[] = []; for (const z of [1.553, 1.543, 1.533, 1.522, 1.511, 1.500, 1.489, 1.478, 1.468, 1.456, 1.440, 1.420, 1.400, 1.380]) down.push(mid(z));
    const br: number[][][] = [
      [[-0.012, 0.016, 1.356], [-0.028, 0.018, 1.349], [-0.037, 0.006, 1.385], [-0.040, 0.004, 1.418]], [[-0.012, 0.016, 1.356], [-0.030, 0.018, 1.349], [-0.060, 0.036, 1.370], [-0.092, 0.058, 1.385]], [[-0.012, 0.016, 1.356], [-0.030, 0.018, 1.349], [-0.055, -0.010, 1.342], [-0.080, -0.052, 1.330]],
      [[-0.014, 0.017, 1.354], [-0.032, 0.020, 1.325], [-0.058, -0.012, 1.292], [-0.082, -0.058, 1.272]], [[-0.014, 0.017, 1.354], [-0.034, 0.022, 1.320], [-0.045, 0.040, 1.270], [-0.066, 0.062, 1.195]], [[-0.014, 0.017, 1.354], [-0.034, 0.022, 1.320], [-0.055, 0.030, 1.262], [-0.112, 0.026, 1.200]],
      [[0.010, 0.016, 1.355], [0.038, 0.020, 1.330], [0.062, 0.010, 1.345], [0.072, 0.036, 1.415]], [[0.010, 0.016, 1.355], [0.038, 0.020, 1.330], [0.066, 0.004, 1.338], [0.092, -0.050, 1.335]], [[0.010, 0.016, 1.355], [0.038, 0.020, 1.330], [0.072, -0.006, 1.318], [0.102, -0.066, 1.278]],
      [[0.012, 0.017, 1.352], [0.044, 0.021, 1.318], [0.070, 0.025, 1.285], [0.086, 0.060, 1.200]], [[0.012, 0.017, 1.352], [0.044, 0.021, 1.318], [0.076, 0.022, 1.270], [0.114, 0.026, 1.192]], [[0.012, 0.017, 1.352], [0.044, 0.021, 1.318], [0.080, 0.008, 1.265], [0.102, -0.036, 1.215]],
    ];
    for (const b of br) this.paths.push(new THREE.CatmullRomCurve3([...trunk, ...down, ...b.map(p => new V3(p[0], p[1], p[2]))], false, 'centripetal'));
    this.oralPath = new THREE.CatmullRomCurve3([...oral, ...down.slice(3), ...br[4].map(p => new V3(p[0], p[1], p[2]))], false, 'centripetal');
    this.paths.push(this.oralPath); const a = new V3(), b = new V3(); this.paths.forEach(p => { p.arcLengthDivisions = 300; this.lens.push(p.getLength()); const t = new Float32Array((Particles.K + 1) * 6); for (let k = 0; k <= Particles.K; k++) { p.getPointAt(k / Particles.K, a); p.getTangentAt(k / Particles.K, b); t.set([a.x, a.y, a.z, b.x, b.y, b.z], k * 6); } this.table.push(t); });
    const g = new THREE.SphereGeometry(1, 8, 6), m = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, toneMapped: false, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(g, m, Particles.N); this.mesh.frustumCulled = false; this.mesh.renderOrder = 90; this.mesh.name = 'flow'; let h = 1; const r = () => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0; h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
    for (let i = 0; i < Particles.N; i++) this.meta.push({ path: i % 12, s: r(), u: r() * 1.5 - 0.75, v: r() * 1.4 - 0.7 }); this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
  }
  update(b: BodyState, l: Lumen) {
    const Z = new V3(0, 0, 1), P = new V3(), T = new V3(), nOral = Math.round(Particles.N * Math.min(0.85, b.oral)), sp = Math.min(1, Math.abs(b.flow) / 0.45), insp = b.flow >= 0;
    const cin = [0.13, 0.47, 0.92], cex = [0.93, 0.42, 0.20];
    for (let i = 0; i < Particles.N; i++) {
      const m = this.meta[i], pi = i >= Particles.N - nOral ? 12 : m.path, tb = this.table[pi], L = this.lens[pi];
      let s = (m.s + b.vol * 0.62 / (L / 0.40)) % 1; if (s < 0) s += 1; const kf = s * Particles.K, k0 = Math.min(Particles.K - 1, kf | 0) * 6, fr = kf - k0 / 6, at = (j: number) => tb[k0 + j] * (1 - fr) + tb[k0 + 6 + j] * fr; P.set(at(0), at(1), at(2)); T.set(at(3), at(4), at(5)).normalize();
      let half = 0.0032, w = 0.004, sq = 1; const z = P.z;
      if (z < 1.558 && z > 1.366 && P.y > -0.03 + 0 * z) { const g = l.pos(z) - l.ant(z), f = l.factors(z, b.shape), d = z > 1.519 ? l.dVelum(z, b.shape) : l.dAnt(z, b.shape); const c = (l.ant(z) + d + l.pos(z)) / 2; half = Math.max(0, (g - d) / 2 - 0.0011); w = Math.max(0, l.half(z) * f.lat - 0.0012); sq = Math.min(1, half / 0.0016); if (z > 1.4) P.y = c; }
      else if (z >= 1.558) { half = 0.0125 * Math.max(0.15, 1 - ((P.y + 0.058) / 0.045) ** 2); w = 0.004; }
      P.y += m.u * half * (Math.abs(T.y) > 0.75 ? 0.15 : 1); if (Math.abs(T.y) > 0.75) P.z += m.u * half * 0.9; if (this.planar) P.x = 0.0052; else P.x += m.v * w;
      if (this.planar && z < 1.375) sq = 0; const lowf = z < 1.41 ? (1.41 - z) / 0.17 : 0; P.z -= Math.min(1, lowf) * b.dia * b.exaggeration * 0.04;
      const fade = Math.min(1, s * 14, (1 - s) * 9), r = 0.00066 * sq * fade * (0.55 + 0.6 * sp) * (z < 1.36 ? 2.6 : 1), st = 1 + 3.4 * sp;
      this.q.setFromUnitVectors(Z, T); this.M.compose(P, this.q, new V3(r, r, r * st)); this.mesh.setMatrixAt(i, this.M);
      const k = insp ? cin : cex, a = 0.35 + 0.65 * Math.min(1, sp * 2.2); this.c.setRGB(k[0] * a + 0.62 * (1 - a), k[1] * a + 0.62 * (1 - a), k[2] * a + 0.62 * (1 - a)); this.mesh.setColorAt(i, this.c);
    }
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true;
  }
}
