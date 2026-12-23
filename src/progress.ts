import './ui/style.css';
import './progress.css';
import changelog from '../CHANGELOG.md?raw';
import roadmap from '../docs/ROADMAP.md?raw';
import quality from './data/quality.json';
import { REFS } from './content/references';
import { h } from './ui/dom';
interface View { triangles: number; calls: number; distance?: number; blank?: boolean }
interface Check { name: string; value: number; ok: boolean }
interface Entry { version: string; date: string; image: Record<string, number>; views: Record<string, View>; geometry: { triangles: number; parts: number; drawn: number; calls: number }; download: number; tests: { passed: number; of: number }; model: (Check & { unit: string; range: number[]; ref: string })[]; anatomy: (Check & { mean: number; sd: number })[]; deviation: Record<string, number>; speed?: Record<string, number> }
const V = quality.versions as unknown as Entry[], now = V[V.length - 1], first = V[0], photo = quality.photographs as unknown as Record<string, number[]> & { n: number }, views = quality.views as unknown as [string, string, boolean][], page = document.getElementById('page')!;
const NS = 'http://www.w3.org/2000/svg', svg = (t: string, a: Record<string, string | number>, ...k: (Node | string)[]) => { const e = document.createElementNS(NS, t); for (const [n, v] of Object.entries(a)) e.setAttribute(n, String(v)); e.append(...k); return e; };
const src = (e: Entry, view: string) => `./quality/${e.version}/${view}.webp`, title = (k: string) => views.find(v => v[0] === k)![1];

// --- picture, divider and version bar
let view = 'portrait', cur = V.length - 1, base = Math.max(0, cur - 1);
const A = h('img', { class: 'old', alt: '' }) as HTMLImageElement, B = h('img', { alt: '' }) as HTMLImageElement, la = h('span', { class: 'tag l' }), lb = h('span', { class: 'tag r' });
const range = h('input', { type: 'range', min: '0', max: '100', step: '0.5', value: '50', 'aria-label': 'Position of the divider between the two versions' }) as HTMLInputElement, pair = h('div', { class: 'pair', style: '--at:50%' }, B, A, h('i'), la, lb, range); range.addEventListener('input', () => pair.style.setProperty('--at', range.value + '%'));
const tabs = h('div', { class: 'vtabs', role: 'group', 'aria-label': 'View' }), bar = h('div', { class: 'vbar', role: 'group', 'aria-label': 'Version' }), say = h('p', { class: 'mu vsay' });
const dist = (e: Entry) => { const q = e.views[view]; return q.blank ? 'blank frame' : q.distance === undefined ? '' : q.distance.toFixed(2); };
function show() {
  const a = V[base], b = V[cur]; A.src = src(a, view); A.alt = `${title(view)}, version ${a.version}`; B.src = src(b, view); B.alt = `${title(view)}, version ${b.version}`; la.textContent = a.version; lb.textContent = b.version; pair.classList.toggle('same', a === b);
  tabs.replaceChildren(...views.map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(k === view), on: { click: () => { view = k; show(); } } }, t)));
  bar.replaceChildren(...V.map((e, i) => h('button', { type: 'button', class: i <= cur ? 'done' : '', 'aria-pressed': String(i === cur), on: { click: () => { cur = i; base = Math.max(0, i - 1); show(); } } }, h('i'), h('b', null, e.version), h('span', null, i ? headline[e.version] ?? e.date : 'First version'))), h('div', { class: 'next' }, h('i'), h('b', null, next.version), h('span', null, 'Planned: ' + next.line)));
  const isPhoto = views.find(v => v[0] === view)![2]; say.textContent = isPhoto ? `Distance from photographs for this view: ${dist(a)} in ${a.version}${a === b ? '' : `, ${dist(b)} in ${b.version}`}. A typical photograph scores 1.` : 'This view is an anatomical illustration, so it is not compared with photographs.';
}
// --- text
const inline = (s: string): (Node | string)[] => s.split(/(`[^`]+`)/).map(q => (q.startsWith('`') ? h('code', null, q.slice(1, -1)) : q));
const blocks = (md: string) => { const out: HTMLElement[] = []; let list: HTMLElement | null = null; for (const l of md.split('\n')) { if (l.startsWith('### ')) { out.push(h('h4', null, l.slice(4))); list = null; } else if (l.startsWith('- ')) { if (!list) out.push((list = h('ul'))); list.append(h('li', null, ...inline(l.slice(2)))); } else if (l.trim()) { out.push(h('p', null, ...inline(l))); list = null; } } return out; };
const parts = (md: string) => md.split(/^## /m).slice(1).map(b => { const i = b.indexOf('\n'), head = b.slice(0, i), m = head.match(/^(\S+) \((.+)\)/); return { version: m?.[1] ?? head, note: m?.[2] ?? '', body: b.slice(i + 1).trim() }; });
const releases = parts(changelog), plans = parts(roadmap).filter(p => /^\d/.test(p.version)), next = { version: plans[0].version, line: plans[0].note }, headline: Record<string, string> = Object.fromEntries(releases.map(r => [r.version, r.body.split('\n')[0].replace(/\.$/, '')]));
// --- table
const typ = (k: string, d = 0, u = '') => [`${photo[k][0].toFixed(d)}${u} to ${photo[k][2].toFixed(d)}${u}`, `typical ${photo[k][1].toFixed(d)}${u}`], num = (n: number) => n.toLocaleString('en-US'), ds = (e: Entry) => Object.values(e.views).flatMap(v => (v.distance === undefined ? [] : [v.distance])), count = (c: Check[]) => `${c.filter(q => q.ok).length} of ${c.length}`;
type Row = [string, string, (e: Entry) => string, string[]?]; const rows: (string | Row)[] = [
  'Closeness to photographs, five clothed views',
  ['Distance from photographs', 'Median. 1 is a typical photograph; lower is better.', e => e.image.distance.toFixed(2), typ('distance', 1)], ['Worst view', '', e => (Object.values(e.views).some(v => v.blank) ? 'one view blank' : Math.max(...ds(e)).toFixed(2))], ['Plain areas', 'Share of the picture with almost no texture.', e => e.image.flat.toFixed(0) + '%', typ('flat', 0, '%')], ['Contrast', 'Spread of brightness, 0 to 255.', e => e.image.contrast.toFixed(0), typ('contrast')], ['Colourfulness', '', e => e.image.colour.toFixed(0), typ('colour')],
  'Anatomy',
  ['Pharynx measurements within the range of healthy men', 'Twelve distances against an MRI study of ten men.', e => count(e.anatomy)], ['Largest departure from the atlas', 'Distance that holds 95% of the surface, worst of nine structures.', e => Math.max(...Object.values(e.deviation)).toFixed(2) + ' mm'],
  'Physiology',
  ['Simulator results within published ranges', 'Tidal volume, rate, CO₂, oxygen, diaphragm movement, cycle length.', e => count(e.model)], ['Automated tests passed', '', e => `${e.tests.passed} of ${e.tests.of}`],
  'Detail and speed',
  ['Triangles in the model', '', e => num(Math.round(e.geometry.triangles / 1000) * 1000)], ['Triangles drawn, sleeping body', 'Includes hair and shadows.', e => num(Math.round(e.geometry.drawn / 1000) * 1000)], ['Download', '', e => e.download.toFixed(1) + ' MB'], ['Frames per second, sleeping body', 'Chrome on one laptop. The display limits it to 60 or 120.', e => (e.speed?.body ? e.speed.body.toFixed(0) : 'not measured')], ['Frames per second, three-way comparison', '', e => (e.speed?.compare ? e.speed.compare.toFixed(0) : 'not measured')],
];
const newest = [...V].reverse(), table = h('table', null, h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Measure'), ...newest.map(e => h('th', { scope: 'col' }, e.version)), h('th', { scope: 'col' }, 'Photographs'))), h('tbody', null, ...rows.map(r => (typeof r === 'string' ? h('tr', null, h('th', { colspan: String(V.length + 2), scope: 'rowgroup' }, r)) : h('tr', null, h('td', null, r[0], r[1] ? h('small', null, r[1]) : ''), ...newest.map(e => h('td', { class: e === now ? 'now' : '' }, r[2](e))), h('td', null, ...(r[3] ? [r[3][0], h('small', null, r[3][1])] : [])))))));
// --- distance by view
const shade = (i: number) => (i === V.length - 1 ? 'var(--flow)' : `color-mix(in srgb, var(--ink) ${Math.round(28 + 30 * (V.length > 2 ? i / (V.length - 2) : 1))}%, var(--bg))`);
function dots() {
  const P = views.filter(v => v[2]), W = Math.min(1080, page.clientWidth - 40), L = W < 600 ? 112 : 180, R = 16, rh = 40, H = P.length * rh, top = Math.ceil(Math.max(...V.flatMap(ds)) * 2) / 2, X = (v: number) => L + v / top * (W - L - R), s = svg('svg', { viewBox: `0 0 ${W} ${H + 46}`, class: 'dots', role: 'img', 'aria-label': 'Distance from photographs for each view and version' });
  s.append(svg('rect', { x: X(photo.distance[0]), y: 0, width: X(photo.distance[2]) - X(photo.distance[0]), height: H, fill: 'var(--shade)' })); for (let v = 0; v <= top; v += 0.5) s.append(svg('line', { x1: X(v), x2: X(v), y1: 0, y2: H, stroke: 'var(--line)' }), svg('text', { x: X(v), y: H + 18, 'text-anchor': 'middle', 'font-size': 13, fill: 'var(--mute)' }, v.toFixed(1))); s.append(svg('text', { x: X(top), y: H + 40, 'text-anchor': 'end', 'font-size': 13, fill: 'var(--mute)' }, 'Distance from photographs, lower is better'));
  P.forEach(([k, t], i) => { const y = (i + 0.5) * rh, pts = V.map(e => e.views[k].distance); s.append(svg('text', { x: 0, y: y + 5, 'font-size': W < 600 ? 13 : 15, fill: 'var(--ink)' }, t)); const f = pts.filter((q): q is number => q !== undefined); if (f.length > 1) s.append(svg('line', { x1: X(f[0]), x2: X(f[f.length - 1]), y1: y, y2: y, stroke: 'var(--mute)', 'stroke-width': 1.5 })); pts.forEach((d, j) => { if (d === undefined) return; s.append(svg('circle', { cx: X(d), cy: y, r: j === V.length - 1 ? 7 : 5.5, fill: shade(j), stroke: 'var(--bg)', 'stroke-width': 2 }, svg('title', {}, `${t}, version ${V[j].version}: ${d.toFixed(2)}`))); }); }); return s;
}
// --- anatomy against MRI
function ranges() {
  const Q = now.anatomy, W = Math.min(1080, page.clientWidth - 40), small = W < 600, L = small ? 150 : 260, R = small ? 58 : 190, rh = 34, H = Q.length * rh, X = (z: number) => L + (Math.max(-5, Math.min(5, z)) + 5) / 10 * (W - L - R), s = svg('svg', { viewBox: `0 0 ${W} ${H + 46}`, class: 'dots', role: 'img', 'aria-label': 'Pharynx measurements of the model against healthy men' });
  s.append(svg('rect', { x: X(-2), y: 0, width: X(2) - X(-2), height: H, fill: 'var(--shade)' }), svg('line', { x1: X(0), x2: X(0), y1: 0, y2: H, stroke: 'var(--mute)' })); for (const z of [-4, -2, 0, 2, 4]) s.append(svg('text', { x: X(z), y: H + 18, 'text-anchor': 'middle', 'font-size': 13, fill: 'var(--mute)' }, z ? `${z > 0 ? '+' : '−'}${Math.abs(z)}` : 'mean')); s.append(svg('text', { x: X(5), y: H + 40, 'text-anchor': 'end', 'font-size': 13, fill: 'var(--mute)' }, 'Standard deviations from the mean of healthy men'));
  Q.forEach((q, i) => { const y = (i + 0.5) * rh, z = (q.value - q.mean) / q.sd; s.append(svg('text', { x: 0, y: y + 5, 'font-size': small ? 12 : 15, fill: 'var(--ink)' }, small ? q.name.replace('Airway ', '').replace(/^./, c => c.toUpperCase()) : q.name), svg('circle', { cx: X(z), cy: y, r: 6.5, fill: q.ok ? 'var(--flow)' : 'var(--bg)', stroke: q.ok ? 'var(--bg)' : 'var(--accent)', 'stroke-width': q.ok ? 2 : 3 }, svg('title', {}, `${q.name}: ${q.value} mm; healthy men ${q.mean} ± ${q.sd} mm`)), svg('text', { x: W, y: y + 5, 'text-anchor': 'end', 'font-size': small ? 12 : 14, fill: 'var(--mute)' }, small ? `${q.value.toFixed(0)} mm` : `${q.value.toFixed(1)} mm, men ${q.mean} ± ${q.sd}`)); }); return s;
}
const c1 = h('div'), c2 = h('div'), draw = () => { c1.replaceChildren(dots()); c2.replaceChildren(ranges()); }, ref = (id: string) => { const r = REFS.find(q => q.id === id)!; return h('a', { href: r.url ?? '#' }, r.text); }, better = (1 - now.image.distance / first.image.distance) * 100, bad = now.anatomy.filter(q => !q.ok).map(q => q.name.toLowerCase());
const GH = 'https://github.com/nipunbatra/SleepTwin';
page.append(
  h('h1', null, `Version ${now.version} is ${better.toFixed(0)}% closer to photographs than the first`), h('p', { class: 'mu' }, 'Every version is rendered from the same viewpoints and measured in the same way. Choose a view, drag across the picture, and step through the versions below it.'),
  tabs, pair, bar, say,
  h('h2', null, 'Measurements'), h('div', { class: 'wide' }, table),
  h('p', { class: 'note' }, 'The distance finds rendering faults such as flat colour, missing texture and hard edges. It cannot tell whether the anatomy is right or whether a picture is believable to a clinician. The photographs are general scenes, not sleeping people.'),
  h('h2', null, 'Which views need the most work'), h('p', null, 'Each dot is one version. The shaded band holds nine in ten photographs.'), h('div', { class: 'key' }, ...V.map((e, i) => h('span', null, h('i', { style: `background:${shade(i)}` }), e.version)), h('span', null, h('i', { class: 'band' }), 'Photographs')), c1,
  h('h2', null, 'Anatomy against healthy men'), h('p', null, `Distances in the model at rest, compared with magnetic resonance images of ten awake men lying on their backs. The band is two standard deviations either side of the mean.${bad.length ? ` Outside it: ${bad.join(', ')}.` : ''}`), c2,
  h('h2', null, 'Changelog'), ...releases.map(r => h('section', { class: 'release', id: 'v' + r.version }, h('div', null, h('h3', null, r.version), h('time', { datetime: r.note }, r.note)), h('div', null, ...blocks(r.body)))),
  h('h2', null, 'Planned'), ...plans.map(r => h('section', { class: 'release plan' }, h('div', null, h('h3', null, r.version), h('span', { class: 'mu' }, r.note)), h('div', null, ...blocks(r.body)))),
  h('h2', null, 'How this is measured'), h('p', null, 'Ten fixed views are rendered at 1440 by 960 pixels. For the five clothed views, 46 statistics of each picture, such as local contrast, colour and texture at several scales, are compared with those of 500 photographs from the Berkeley Segmentation Dataset. The scripts are in ', h('a', { href: GH + '/tree/main/scripts/quality' }, 'scripts/quality'), '. A test stops a release that has no changelog entry or has not been measured.'),
  h('p', null, 'Pharynx: ', ref('daniel')), h('p', null, 'Diaphragm: ', ref('boussuges')), h('p', null, 'Cycle length: ', ref('csrsp')), h('p', null, 'Tidal volume: ', ref('tidal')), h('p', null, 'Rate, arterial CO₂ and oxygen saturation use common textbook ranges for resting adults.'),
);
show(); draw(); addEventListener('resize', draw);
