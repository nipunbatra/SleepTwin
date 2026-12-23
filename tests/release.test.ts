import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { Box3, Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import quality from '../src/data/quality.json';
const root = resolve(import.meta.dirname, '..'), { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }, entry = (quality.versions as { version: string; source: string }[]).find(v => v.version === version);
/** Same as fingerprint() in scripts/quality/measure.py. */
function fingerprint() { const h = createHash('sha256'); for (const d of ['public/models', 'src/anatomy', 'src/physiology']) { const F = readdirSync(join(root, d), { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => join(f.parentPath, f.name).slice(root.length + 1)).sort(); for (const f of F) { h.update(f); h.update(readFileSync(join(root, f))); } } return h.digest('hex').slice(0, 16); }
describe('release', () => {
  it('heads the changelog', () => { expect(readFileSync(join(root, 'CHANGELOG.md'), 'utf8').match(/^## (\S+) \(\d{4}-\d{2}-\d{2}\)/m)?.[1]).toBe(version); });
  it('has been measured', () => { expect(entry, 'run: npm run quality').toBeDefined(); for (const [v] of quality.views) expect(existsSync(join(root, `public/quality/${version}/${v}.webp`))).toBe(true); });
  it('has not changed since it was measured', () => { expect(entry?.source, 'raise the version, add a changelog entry, then run: npm run quality').toBe(fingerprint()); });
});
describe('the sleeper', () => {
  it('is clothed: no skin below the collar, and nothing of the body below the waist, is in the model', async () => {
    const b = readFileSync(join(root, 'public/models/anatomy.glb')), g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''), low = new Map<string, number>(); g.scene.updateMatrixWorld(true);
    g.scene.traverse(o => { if ((o as Mesh).isMesh) low.set(o.name, new Box3().setFromObject(o, true).min.z); }); const names = [...low.keys()];
    expect(names.filter(n => /skin/i.test(n))).toEqual(['skinHead']); expect(low.get('skinHead')!).toBeGreaterThan(1.35); expect(low.has('shirt') && low.has('collar')).toBe(true);
    for (const [n, z] of low) if (!/^(blanket|sheet|pillow)/.test(n)) expect(z, n).toBeGreaterThan(0.93);
  });
});
