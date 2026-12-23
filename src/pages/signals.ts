import { Viewport } from '../anatomy/stage';
import { h, select, seg } from '../ui/dom';
import { App, bodyState, chan, makeSim, Page, phase, Sim, stripEvents } from '../ui/sim';
import { Strip } from '../ui/strip';
import { info, SIGNALS } from '../content/info';
import { cite } from '../content/references';
import { ScenarioId, SCENARIOS } from '../physiology/scenarios';
import type { SignalId } from '../sensors/psg';
export function signalsPage(app: App): Page {
  let id: ScenarioId = 'osa', sim: Sim = makeSim(id), sel: SignalId = 'nasalPressure'; const st = () => bodyState(sim, app.clock.t), port = new Viewport({ view: 'sagittal', state: st, labels: 'none', pose: { target: [0.004, -0.014, 1.520], dist: 0.45 } }), port2 = new Viewport({ view: 'chest', state: st, labels: 'none' }), stage = h('div', { class: 'stage duo' }, port.el, port2.el), card = h('div', { class: 'sigcard' }), say = h('p', { class: 'say' });
  const show = (i: SignalId) => { sel = i; strip.picked = i; const q = info(i); card.replaceChildren(h('h2', null, q.label), h('p', { class: 'ev', 'data-ev': q.ev }, q.ev), h('h3', null, 'What it measures'), h('p', null, q.measures), h('h3', null, 'How it is obtained'), h('p', null, q.how), h('h3', null, 'Limits'), h('p', { html: q.limits + ' ' + (q.refs.length ? cite(...q.refs) : '') })); };
  const strip = new Strip({ label: 'Synthetic polysomnography', window: 60, axis: true, chans: SIGNALS.map(s => chan(() => sim, s.id)), events: () => stripEvents(sim), onSeek: t => app.clock.seek(t), onPick: i => show(i as SignalId) }); show(sel);
  const sc = select('s-sc', 'Scenario', SCENARIOS.map(s => [s.id, s.name]), id, v => { id = v; sim = makeSim(id); app.transport.setSim(sim); app.clock.seek(14); }), win = seg('Time window', [['20', '20 s'], ['60', '60 s'], ['120', '2 min']], '60', v => (strip.o.window = +v));
  const el = h('div', { class: 'page split sigs' }, h('div', { class: 'mainc' }, h('div', { class: 'bar1' }, sc, win, say), strip.el), h('aside', { class: 'side' }, stage, card, h('p', { class: 'note' }, 'Select a channel name to read about it. Every trace comes from the same simulated state, passed through a model of its sensor.'))); let n = 0;
  return { el, sim: () => sim, show: () => { app.clock.duration = 180; if (app.clock.t > 180) app.clock.t = 20; app.stage.mount(stage, [port, port2]); }, hide: () => app.stage.unmount(), frame: t => { strip.draw(t); if (n++ % 6 === 0) { const p = phase(sim, t); if (say.textContent !== p) say.textContent = p; } } };
}
