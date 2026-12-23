// Writes dist/models/anatomy.b64.json for hosts that do not serve .glb files. Run after `npm run build`.
//   node scripts/encode-model.mjs [work folder with the uncompressed anatomy.glb]
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const gz = gzipSync(readFileSync((process.argv[2] ?? 'work') + '/anatomy.glb'), { level: 9 }); writeFileSync('dist/models/anatomy.b64.json', JSON.stringify({ gz: gz.toString('base64') })); console.log((gz.length * 4 / 3e6).toFixed(1) + ' MB');
