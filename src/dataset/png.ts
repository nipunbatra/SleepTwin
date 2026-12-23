import { zlibSync } from 'fflate';
const T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** Greyscale or RGB PNG at 8 or 16 bits. 16-bit is used for radiometric frames, which canvas export cannot write. */
export function encodePng(w: number, h: number, px: Uint8Array | Uint16Array, channels: 1 | 3 = 1, text?: Record<string, string>): Uint8Array {
  const d16 = px instanceof Uint16Array, bpp = channels * (d16 ? 2 : 1), raw = new Uint8Array((w * bpp + 1) * h); let o = 0, k = 0; for (let y = 0; y < h; y++) { raw[o++] = 0; for (let x = 0; x < w * channels; x++) { const v = px[k++]; if (d16) { raw[o++] = v >> 8; raw[o++] = v & 255; } else raw[o++] = v; } }
  const parts: Uint8Array[] = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], ch = (t: string, b: Uint8Array) => { const c = new Uint8Array(12 + b.length), v = new DataView(c.buffer); v.setUint32(0, b.length); for (let i = 0; i < 4; i++) c[4 + i] = t.charCodeAt(i); c.set(b, 8); v.setUint32(8 + b.length, crc(c.subarray(4, 8 + b.length))); parts.push(c); };
  const hd = new Uint8Array(13), v = new DataView(hd.buffer); v.setUint32(0, w); v.setUint32(4, h); hd[8] = d16 ? 16 : 8; hd[9] = channels === 1 ? 0 : 2; ch('IHDR', hd); for (const [a, b] of Object.entries(text ?? {})) ch('tEXt', new TextEncoder().encode(`${a}\0${b}`)); ch('IDAT', zlibSync(raw, { level: 6 })); ch('IEND', new Uint8Array(0));
  const n = parts.reduce((a, b) => a + b.length, 0), out = new Uint8Array(n); let q = 0; for (const p of parts) { out.set(p, q); q += p.length; } return out;
}
