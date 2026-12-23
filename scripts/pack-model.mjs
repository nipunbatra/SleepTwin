// Compress work/anatomy.glb into public/models/anatomy.glb with EXT_meshopt_compression, then gzip.
//   node scripts/pack-model.mjs [work folder]
import { MeshoptEncoder as E } from 'meshoptimizer';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
await E.ready;
const dir = process.argv[2] ?? process.env.SLEEPTWIN_WORK ?? 'work', b = readFileSync(dir + '/anatomy.glb'), n = b.readUInt32LE(12), J = JSON.parse(b.subarray(20, 20 + n).toString()), bin = b.subarray(28 + n);
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }, BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, raw = i => { const v = J.bufferViews[i]; return Buffer.from(bin.subarray(v.byteOffset, v.byteOffset + v.byteLength)); };
const views = [], chunks = []; let off = 0, fall = 0;
for (const m of J.meshes) for (const p of m.primitives) {
  const ia = J.accessors[p.indices], iv = J.bufferViews[ia.bufferView], ib = raw(ia.bufferView), count = J.accessors[p.attributes.POSITION].count;
  const src = BYTES[ia.componentType] === 2 ? new Uint32Array(new Uint16Array(ib.buffer, ib.byteOffset, ia.count)) : new Uint32Array(ib.buffer.slice(ib.byteOffset, ib.byteOffset + ia.count * 4));
  const [remap, unique] = E.reorderMesh(src, true, true); // src is rewritten in place
  const put = (data, c, stride, mode, filter) => { const enc = E.encodeGltfBuffer(data, c, stride, mode); chunks.push(enc); const pad = (4 - enc.length % 4) % 4; chunks.push(new Uint8Array(pad)); views.push({ buffer: 1, byteOffset: fall, byteLength: c * stride, ...(mode === 'ATTRIBUTES' ? { byteStride: stride, target: 34962 } : { target: 34963 }), extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: off, byteLength: enc.length, byteStride: stride, mode, count: c } } }); off += enc.length + pad; fall += c * stride; return views.length - 1; };
  for (const a of new Set(Object.values(p.attributes))) { const A = J.accessors[a], v = J.bufferViews[A.bufferView], s = v.byteStride, d = raw(A.bufferView), o = new Uint8Array(unique * s); for (let i = 0; i < count; i++) if (remap[i] !== 0xffffffff) o.set(d.subarray(i * s, i * s + s), remap[i] * s); A.bufferView = put(o, unique, s, 'ATTRIBUTES'); A.count = unique; }
  const small = unique < 65536, out = small ? new Uint16Array(src) : src; ia.componentType = small ? 5123 : 5125; ia.bufferView = put(new Uint8Array(out.buffer, out.byteOffset, out.byteLength), ia.count, small ? 2 : 4, 'TRIANGLES');
}
J.bufferViews = views; J.buffers = [{ byteLength: off }, { byteLength: fall, extensions: { EXT_meshopt_compression: { fallback: true } } }];
for (const k of ['extensionsUsed', 'extensionsRequired']) J[k] = [...new Set([...J[k], 'EXT_meshopt_compression'])];
let j = Buffer.from(JSON.stringify(J)); j = Buffer.concat([j, Buffer.alloc((4 - j.length % 4) % 4, 32)]); const body = Buffer.concat(chunks), h = Buffer.alloc(20), c = Buffer.alloc(8); h.write('glTF'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + j.length + body.length, 8); h.writeUInt32LE(j.length, 12); h.write('JSON', 16); c.writeUInt32LE(body.length); c.write('BIN\0', 4);
const glb = Buffer.concat([h, j, c, body]), gz = gzipSync(glb, { level: 9 }); writeFileSync('public/models/anatomy.glb', glb); copyFileSync(dir + '/anatomy.json', 'public/models/anatomy.json');
console.log(`${(b.length / 1e6).toFixed(1)} MB -> ${(glb.length / 1e6).toFixed(2)} MB, gzip ${(gz.length / 1e6).toFixed(2)} MB`);
