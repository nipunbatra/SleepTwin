import { Clock } from '../core/clock';
import { clock as fmt, h } from './dom';
import type { Sim } from './sim';
import { EVENT_LABEL } from '../physiology/types';
/** Shared transport: play, scrub, speed. Drives the one simulation clock. */
export class Transport {
  el: HTMLElement; private btn: HTMLButtonElement; private bar: HTMLElement; private marks: HTMLElement; private head: HTMLElement; private time: HTMLElement; private sp: HTMLSelectElement; private last = -1;
  constructor(private c: Clock) {
    this.btn = h('button', { type: 'button', class: 'play', 'aria-label': 'Pause', on: { click: () => c.toggle() } }); this.marks = h('div', { class: 'marks' }); this.head = h('div', { class: 'head' }); this.time = h('span', { class: 'time' });
    this.bar = h('div', { class: 'bar', role: 'slider', tabindex: '0', 'aria-label': 'Simulation time', 'aria-valuemin': '0', on: { pointerdown: (e: PointerEvent) => { this.bar.setPointerCapture(e.pointerId); this.seek(e); }, pointermove: (e: PointerEvent) => { if (e.buttons) this.seek(e); }, keydown: (e: KeyboardEvent) => { if (e.key === 'ArrowRight') c.seek(c.t + 2); if (e.key === 'ArrowLeft') c.seek(c.t - 2); } } }, this.marks, this.head);
    this.sp = h('select', { id: 'speed', 'aria-label': 'Playback speed', on: { change: () => { c.speed = +this.sp.value; } } }, ...[0.25, 0.5, 1, 2, 4].map(v => h('option', { value: String(v), selected: v === 1 }, v + '×')));
    this.el = h('footer', { class: 'transport' }, this.btn, this.time, this.bar, this.sp, h('span', { class: 'disc' }, 'Educational simulation. Not a medical device.')); c.on(() => this.sync()); this.sync();
  }
  private seek(e: PointerEvent) { const r = this.bar.getBoundingClientRect(); this.c.seek(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * this.c.duration); }
  private sync() { this.btn.setAttribute('aria-label', this.c.playing ? 'Pause' : 'Play'); this.btn.classList.toggle('on', this.c.playing); this.last = -1; }
  setSim(s?: Sim, offset = 0) { this.marks.textContent = ''; if (s) for (const e of s.res.sch.events) { const a = (e.start - offset) / this.c.duration * 100, b = (e.end - offset) / this.c.duration * 100; if (b < 0 || a > 100) continue; this.marks.append(h('i', { style: `left:${Math.max(0, a)}%;width:${Math.min(100, b) - Math.max(0, a)}%`, title: EVENT_LABEL[e.type] })); } }
  frame() { const k = Math.floor(this.c.t * 10); if (k === this.last) return; this.last = k; this.head.style.left = this.c.t / this.c.duration * 100 + '%'; this.time.textContent = `${fmt(this.c.t)} / ${fmt(this.c.duration)}`; this.bar.setAttribute('aria-valuenow', this.c.t.toFixed(0)); this.bar.setAttribute('aria-valuemax', this.c.duration.toFixed(0)); }
}
