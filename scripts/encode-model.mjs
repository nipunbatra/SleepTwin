// Writes dist/models/anatomy.b64.json for hosts that do not serve .glb files. Run after `npm run build`.
import { readFileSync, writeFileSync } from 'node:fs';
writeFileSync('dist/models/anatomy.b64.json', JSON.stringify({ glb: readFileSync('dist/models/anatomy.glb').toString('base64') }));
