import * as THREE from 'three';
import { DEFORM_GLSL, KIND } from './deform.glsl';
import type { U as Uniforms } from './materials';
/** Hair density on the head, 0 to 1. The shader tints the scalp with the same function that places the strands. */
export const SCALP_GLSL = /* glsl */`
float scalp(vec3 p){
  float ax=abs(p.x), line=1.634+.22*max(0.,-.045-p.y)-.010*smoothstep(.030,.052,ax)*smoothstep(-.02,-.05,p.y)-.44*max(0.,p.y+.045);
  float s=smoothstep(-.004,.016,p.z-line)*smoothstep(-.100,-.092,p.y);
  float burn=smoothstep(.056,.064,ax)*smoothstep(-.0250,-.0170,p.y)*(1.-smoothstep(-.0110,-.0050,p.y))*smoothstep(1.580,1.606,p.z); s=max(s,burn*.62);
  float ear=smoothstep(.0600,.0660,ax)*smoothstep(-.0120,-.0060,p.y)*(1.-smoothstep(.0225,.0290,p.y))*(1.-smoothstep(1.6065,1.6130,p.z)); s*=1.-ear;
  return s*smoothstep(1.528,1.549,p.z);
}`;
const ss = THREE.MathUtils.smoothstep, st = (a: number, b: number, x: number) => (a < b ? ss(x, a, b) : 1 - ss(x, b, a));
export function scalp(x: number, y: number, z: number): number {
  const ax = Math.abs(x), line = 1.634 + 0.22 * Math.max(0, -0.045 - y) - 0.010 * st(0.030, 0.052, ax) * st(-0.02, -0.05, y) - 0.44 * Math.max(0, y + 0.045); let s = st(-0.004, 0.016, z - line) * st(-0.100, -0.092, y);
  s = Math.max(s, st(0.056, 0.064, ax) * st(-0.0250, -0.0170, y) * (1 - st(-0.0110, -0.0050, y)) * st(1.580, 1.606, z) * 0.62); s *= 1 - st(0.0600, 0.0660, ax) * st(-0.0120, -0.0060, y) * (1 - st(0.0225, 0.0290, y)) * (1 - st(1.6065, 1.6130, z)); return s * st(1.528, 1.549, z);
}
export const HAIR_COUNT = 62000;
/** Short hair, eyebrows and lashes as instanced ribbons rooted on the skin mesh. Deterministic. */
export function buildHair(skin: THREE.BufferGeometry, U: typeof Uniforms): THREE.Mesh {
  const P = skin.getAttribute('position'), I = skin.index!, A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3(), Q = new THREE.Vector3(), T = new THREE.Vector3(), J = new THREE.Vector3(); let h = 7; const r = () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const root: number[] = [], nor: number[] = [], dir: number[] = [], mis: number[] = [], tris: { i: number; w: number; k: number }[] = []; let sum = 0; const brows: { i: number; w: number }[] = [];
  for (let i = 0; i < I.count; i += 3) { A.fromBufferAttribute(P, I.getX(i)); B.fromBufferAttribute(P, I.getX(i + 1)); C.fromBufferAttribute(P, I.getX(i + 2)); Q.copy(A).add(B).add(C).divideScalar(3); if (Q.z < 1.52) continue; const area = N.subVectors(B, A).cross(J.subVectors(C, A)).length() / 2, d = scalp(Q.x, Q.y, Q.z); if (d > 0.02) { sum += area * d; tris.push({ i, w: sum, k: d }); } const ax = Math.abs(Q.x), bx = (ax - 0.030) / 0.0175, bz = Q.z - (1.6098 - 0.0036 * bx * bx + 0.0018 * bx); if (Q.y < -0.06 && Math.abs(bx) < 1.02) { const k = Math.max(0, 1 - Math.abs(bz) / (0.0046 - 0.0020 * Math.max(0, bx))) * (1 - Math.max(0, Math.abs(bx) - 0.75) * 2.6); if (k > 0.02) brows.push({ i, w: area * k }); } }
  const on = (i: number) => { A.fromBufferAttribute(P, I.getX(i)); B.fromBufferAttribute(P, I.getX(i + 1)); C.fromBufferAttribute(P, I.getX(i + 2)); N.subVectors(B, A).cross(J.subVectors(C, A)).normalize(); let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; } Q.copy(A).multiplyScalar(1 - u - v).addScaledVector(B, u).addScaledVector(C, v); };
  const put = (len: number, lift: number, curl: number, kind: number) => { T.addScaledVector(N, -T.dot(N)).normalize(); root.push(Q.x, Q.y, Q.z); nor.push(N.x, N.y, N.z); dir.push(T.x, T.y, T.z); mis.push(len, lift, curl + kind * 4, r()); };
  const order: number[] = []; for (let k = 0; k < HAIR_COUNT; k++) order.push((k * 0.6180339887498949) % 1); // low discrepancy, so a shortened list stays even
  for (const o of order) { let lo = 0, hi = tris.length - 1; const w = o * sum; while (lo < hi) { const m = (lo + hi) >> 1; tris[m].w < w ? (lo = m + 1) : (hi = m); } on(tris[lo].i); // combed away from the crown, forwards on top and downwards at the sides
    const cx = Q.x - 0.012, cy = Q.y - 0.045, cz = Q.z - 1.690, sw = 0.55 * Math.exp(-(cx * cx + cy * cy + cz * cz) / 0.0012); T.set(cx + sw * cy, cy - sw * cx, cz).normalize(); const side = st(0.045, 0.068, Math.abs(Q.x)); T.x *= 0.7; T.z -= 0.55 * side + 0.25 * st(-0.01, 0.06, Q.y); T.y -= 0.35 * (1 - side) * st(0.03, -0.04, Q.y); T.x += (r() - 0.5) * 0.55; T.y += (r() - 0.5) * 0.55; T.z += (r() - 0.5) * 0.55; const top = st(1.632, 1.672, Q.z) * (1 - side * 0.6); put((0.0050 + 0.0125 * top) * (0.65 + 0.7 * r()) * (0.55 + 0.45 * tris[lo].k), 0.55 + 0.5 * r() - 0.2 * side, r() - 0.5, 0); }
  let bs = 0; for (const b of brows) { bs += b.w; b.w = bs; } for (let k = 0; k < 850; k++) { const w = r() * bs, b = brows.find(q => q.w >= w); if (!b) break; on(b.i); const s = Math.sign(Q.x), bx = (Math.abs(Q.x) - 0.030) / 0.0175; T.set(s * (0.75 + 0.25 * bx), 0.12, 0.62 - 0.85 * (bx + 0.6)); T.x += (r() - 0.5) * 0.25; T.z += (r() - 0.5) * 0.35; put(0.0042 + 0.0030 * r(), 0.30 + 0.12 * r(), r() - 0.5, 1); }
  // lashes: from the closed lid margin, down over the lower lid and curling out
  const lid: THREE.Vector3[][] = [[], []]; for (let i = 0; i < P.count; i++) { Q.fromBufferAttribute(P, i); const ax = Math.abs(Q.x), e = (ax - 0.0315) / 0.0150; if (Q.y < -0.05 && Math.abs(e) < 1 && Math.abs(Q.z - (1.5864 + 0.0034 * e * e)) < 0.0007) lid[Q.x > 0 ? 0 : 1].push(Q.clone()); }
  lid.forEach((L, s) => { if (!L.length) return; const g = s ? -1 : 1; for (let k = 0; k < 120; k++) { const e = -0.86 + 1.80 * r(), x = g * (0.0315 + 0.0150 * e); let b = L[0], bd = 9; for (const q of L) { const d = Math.abs(q.x - x); if (d < bd) { bd = d; b = q; } } Q.copy(b); Q.x = x; Q.y -= 0.0002; N.set(g * 0.15 * e, -1, -0.15).normalize(); T.set(g * (0.42 * e + 0.12 + (r() - 0.5) * 0.25), 0, -1); put((0.0036 + 0.0024 * r()) * (0.72 + 0.28 * (1 - Math.abs(e - 0.3))), 0.85, 1.3, 2); } });
  const g = new THREE.InstancedBufferGeometry(), v: number[] = [], ix: number[] = []; for (let k = 0; k < 4; k++) { v.push(-1, k / 3, 0, 1, k / 3, 0); if (k < 3) { const q = k * 2; ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); const n = root.length / 3; const F = (a: number[], s: number) => new THREE.InstancedBufferAttribute(new Float32Array(a), s);
  // eyebrows and lashes first, so that thinning out the hair on slow machines never removes them
  const k0 = HAIR_COUNT * 3, sw = (a: number[], s: number) => { const c = HAIR_COUNT * s; return a.slice(c).concat(a.slice(0, c)); }; void k0;
  g.setAttribute('iR', F(sw(root, 3), 3)); g.setAttribute('iN', F(sw(nor, 3), 3)); g.setAttribute('iT', F(sw(dir, 3), 3)); g.setAttribute('iM', F(sw(mis, 4), 4)); g.instanceCount = n; g.userData = { full: n, fixed: n - HAIR_COUNT };
  const m = new THREE.ShaderMaterial({
    uniforms: { ...U, uKind: { value: KIND.skin }, uSel: { value: 0 }, opacity: { value: 1 }, ...HAIR }, side: THREE.DoubleSide,
    vertexShader: `${DEFORM_GLSL}\nattribute vec3 iR,iN,iT; attribute vec4 iM; uniform float uPx; varying vec3 vT,vN,vV; varying vec4 vM; varying float vCover;
      vec3 at(float t){ float l=iM.x*t, k=iM.z>1.5?mod(iM.z+.5,4.)-.5:iM.z; float up=iM.y*(1.-.45*t); return iR+iN*(l*up*.62+.0002)+iT*(l*(1.-.28*iM.y))+cross(iN,iT)*l*t*k*.35+(iM.z>5.?iN*l*t*t*.45:vec3(0.)); }
      void main(){ float t=position.y; vec3 p=dfm(at(t)), d=dfm(at(t+.08))-dfm(at(t-.08)); vec3 n=dfm(iR+iN*.002)-dfm(iR); vec4 mv=viewMatrix*vec4(p,1.); vec3 T=normalize(mat3(viewMatrix)*d), V=normalize(-mv.xyz);
        float w0=(iM.z>5.?.000040:iM.z>1.5?.000048:.000062)*(1.-.75*t*t), px=uPx*-mv.z, w=max(w0,px*.62); vCover=clamp(w0/w*(iM.z>1.5?1.35:1.9),0.,1.); mv.xyz+=normalize(cross(T,V))*w*position.x; vT=T; vN=normalize(mat3(viewMatrix)*n); vV=V; vM=vec4(t,iM.w,iM.y,iM.z); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */`uniform vec3 uKey,uKeyCol,uSky,uGround; uniform float uSel,opacity; varying vec3 vT,vN,vV; varying vec4 vM; varying float vCover;
      void main(){ float h=fract(52.9829189*fract(dot(gl_FragCoord.xy+vM.y*61.,vec2(.06711056,.00583715)))); if(vCover<h*.92) discard;
        vec3 L=normalize((viewMatrix*vec4(uKey,0.)).xyz), T=normalize(vT), V=normalize(vV); vec3 base=mix(vec3(.030,.021,.016),vec3(.075,.050,.036),vM.y*vM.y); if(vM.w>1.5) base*=.8;
        float tl=dot(T,L), dif=sqrt(max(0.,1.-tl*tl)), wrap=clamp(dot(vN,L)*.75+.25,0.,1.); vec3 H=normalize(L+V); float th=dot(T,H), s1=pow(sqrt(max(0.,1.-pow(th+.06,2.))),130.), s2=pow(sqrt(max(0.,1.-pow(th-.10,2.))),38.);
        float root=mix(.38,1.,smoothstep(0.,.75,vM.x)); vec3 up=normalize((viewMatrix*vec4(0.,-1.,0.,0.)).xyz); vec3 amb=mix(uGround,uSky,dot(vN,up)*.5+.5);
        vec3 c=(base*(uKeyCol*wrap*dif+amb*1.5)+uKeyCol*wrap*(s1*.050+s2*base*1.4)+amb*.012)*root; c=mix(c,vec3(.98,.62,.16),clamp(uSel,0.,1.)*.45); gl_FragColor=vec4(c,opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  m.userData.u = { uSel: m.uniforms.uSel }; const mesh = new THREE.Mesh(g, m); mesh.name = 'hair'; mesh.frustumCulled = false; mesh.raycast = () => {}; return mesh;
}
/** Lighting of the hair, set by the stage for every viewport. */
export const HAIR = { uPx: { value: 0.0005 }, uKey: { value: new THREE.Vector3(0, -1, 0) }, uKeyCol: { value: new THREE.Color(1, 1, 1) }, uSky: { value: new THREE.Color(0.5, 0.5, 0.5) }, uGround: { value: new THREE.Color(0.2, 0.2, 0.2) } };
