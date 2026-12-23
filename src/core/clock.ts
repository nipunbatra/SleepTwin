/** The single simulation clock. Every view, signal and sensor reads the same time. */
export class Clock {
  t = 0; playing = true; speed = 1; duration = 180; loop = true;
  private last = 0; private subs = new Set<() => void>();
  tick(nowMs: number) {
    const dt = this.last ? Math.min(0.1, (nowMs - this.last) / 1000) : 0; this.last = nowMs;
    if (!this.playing) return;
    this.t += dt * this.speed;
    if (this.t >= this.duration) this.t = this.loop ? this.t % this.duration : this.duration - 1e-3;
  }
  seek(t: number) { this.t = Math.max(0, Math.min(this.duration - 1e-3, t)); this.emit(); }
  toggle() { this.playing = !this.playing; this.emit(); }
  on(f: () => void) { this.subs.add(f); return () => this.subs.delete(f); }
  emit() { this.subs.forEach(f => f()); }
}
