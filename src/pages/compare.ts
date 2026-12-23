import { Viewport } from '../anatomy/stage';
import { h, seg } from '../ui/dom';
import { App, bodyState, chan, makeSim, Page, phase, Sim, status, stripEvents } from '../ui/sim';
import { Strip } from '../ui/strip';
import { cite } from '../content/references';
/** Normal, obstructive and central, on one clock with identical event timing. */
export function comparePage(app: App): Page {
  const opt = { seed: 7, duration: 180, eventDuration: 24, first: 24 }, sims: Sim[] = [makeSim('normal', opt), makeSim('osa', { ...opt, mechanism: 'multilevel' }), makeSim('csa', opt)];
  const T = [['Normal breathing', 'Drive, effort and airflow rise and fall together.'], ['Obstructive apnea', 'Effort continues. The airway is closed.'], ['Central apnea', 'Drive stops. The airway can stay open.']], ROWS = ['Airway', 'Drive', 'Effort', 'Airflow'] as const;
  const cells: Record<string, HTMLElement>[] = [], ports: Viewport[] = [], strips: Strip[] = [], says: HTMLElement[] = []; const stage = h('div', { class: 'cmp', 'data-sel': '1' });
  sims.forEach((s, i) => {
    const st = () => bodyState(s, app.clock.t), a = new Viewport({ view: 'sagittal', state: st, labels: 'few', pose: { target: [0.004, -0.0300, 1.5230], dist: 0.232 }, extra: [{ text: '', at: [0.004, -0.0125, 1.530], live: () => { const q = status(s, app.clock.t); return [q.airway === 'Closed' ? 'Airway closed' : q.airway === 'Narrowed' ? 'Airway narrowed' : 'Airway open', q.airway === 'Closed']; } }] }), b = new Viewport({ view: 'chest', state: st, labels: 'none', pose: { target: [0, 0, 1.262], dir: [0.30, -0.95, 0.06], dist: 0.80 } }); ports.push(a, b);
    const strip = new Strip({ label: T[i][0] + ' signals', window: 60, chans: [chan(() => s, 'flow', { label: 'Airflow', range: [-0.7, 0.75] }), chan(() => s, 'thorax', { label: 'Chest effort', range: [-0.26, 0.42] }), chan(() => s, 'abdomen', { label: 'Abdominal effort', range: [-0.12, 0.6] }), chan(() => s, 'ppl', { label: 'Chest pressure', range: [-23, -1] }), chan(() => s, 'spo2', { label: 'SpO₂', range: [85, 99] })], events: () => stripEvents(s), onSeek: t => app.clock.seek(t) }); strips.push(strip);
    const c: Record<string, HTMLElement> = {}, tb = h('dl', { class: 'state' }, ...ROWS.map(r => h('div', null, h('dt', null, r), (c[r] = h('dd'))))); cells.push(c); const say = h('p', { class: 'say', 'aria-live': 'off' }); says.push(say);
    stage.append(h('section', { class: 'col', 'data-i': String(i) }, h('header', null, h('h2', null, T[i][0]), h('p', null, T[i][1])), h('div', { class: 'ports' }, a.el, b.el), tb, say, strip.el));
  });
  const pick = seg('Condition', [['0', 'Normal'], ['1', 'Obstructive'], ['2', 'Central']], '1', v => (stage.dataset.sel = v)); pick.classList.add('only-narrow');
  const el = h('div', { class: 'page compare' }, h('div', { class: 'lead' }, h('h1', null, 'Airflow stops in both apneas. Effort tells them apart.'), h('p', { html: `All three sleepers share one clock. Both apneas start and end at the same moment, so any difference you see comes from the mechanism. Oxygen falls late, and by a similar amount, in both. ${cite('statpearls', 'javaheri')}` }), pick), stage);
  let n = 0; return { el, sim: () => sims[1], show: () => { app.clock.duration = 180; if (app.clock.t < 1 || app.clock.t > 180) app.clock.t = 33; app.stage.mount(stage, ports); }, hide: () => app.stage.unmount(), frame: t => { strips.forEach(s => s.el.offsetParent && s.draw(t)); if (n++ % 6 === 0) sims.forEach((s, i) => { const q = status(s, t), c = cells[i], put = (k: string, v: string) => { if (c[k].textContent !== v) { c[k].textContent = v; c[k].dataset.v = v; } }; put('Airway', q.airway); put('Drive', q.drive); put('Effort', q.effort); put('Airflow', q.flow); const p = phase(s, t); if (says[i].textContent !== p) says[i].textContent = p; }); } };
}
