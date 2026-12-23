import './ui/style.css';
import pkg from '../package.json';
import { AnatomyModel } from './anatomy/model';
import { Stage } from './anatomy/stage';
import { Clock } from './core/clock';
import { h, isDark } from './ui/dom';
import { App, Page } from './ui/sim';
import { Transport } from './ui/transport';
import { comparePage } from './pages/compare'; import { explorePage } from './pages/explore'; import { signalsPage } from './pages/signals'; import { sensorsPage } from './pages/sensors'; import { thermalPage } from './pages/thermal'; import { nightPage } from './pages/night'; import { challengePage } from './pages/challenge'; import { treatmentPage } from './pages/treatment'; import { datasetPage } from './pages/dataset'; import { methodPage } from './pages/method';
const PAGES: [string, string, (a: App) => Page][] = [['compare', 'Compare', comparePage], ['explore', 'Explore', explorePage], ['signals', 'Signals', signalsPage], ['sensors', 'Sensors', sensorsPage], ['thermal', 'Thermal', thermalPage], ['night', 'Night', nightPage], ['challenge', 'Challenge', challengePage], ['treatment', 'Treatment', treatmentPage], ['dataset', 'Dataset', datasetPage], ['method', 'Method', methodPage]];
const root = document.getElementById('app')!, boot = document.getElementById('boot')!;
async function start() {
  const bar = document.getElementById('bootbar') as HTMLElement, msg = document.getElementById('bootmsg')!; const model = new AnatomyModel();
  try { await model.load(new URL('models/', document.baseURI).href, f => { bar.style.width = f * 100 + '%'; msg.textContent = f < 1 ? `Loading anatomy, ${Math.round(f * 100)}%` : 'Preparing the model'; }); } catch (e) { msg.textContent = 'The anatomy could not be loaded: ' + (e as Error).message; return; } let stage: Stage; try { stage = new Stage(model); } catch { msg.textContent = 'This page needs WebGL 2, which this browser does not provide.'; return; }
  const clock = new Clock(), app = { clock, model, stage } as App, built = new Map<string, Page>(); let cur: Page | undefined, name = ''; app.transport = new Transport(clock); if (matchMedia('(prefers-reduced-motion: reduce)').matches) clock.playing = false;
  const main = h('main'), nav = h('nav', { 'aria-label': 'Sections' }, ...PAGES.map(([id, t]) => h('a', { href: '#' + id, 'data-id': id }, t)), h('a', { href: './progress.html', class: 'ver' }, 'Version ' + pkg.version));
  app.go = (id, arg) => { const p = PAGES.find(q => q[0] === id) ?? PAGES[0]; if (name === p[0]) { if (arg) cur?.show?.(arg); return; } cur?.hide?.(); let g = built.get(p[0]); if (!g) { g = p[2](app); built.set(p[0], g); } name = p[0]; cur = g; main.replaceChildren(g.el); main.scrollTop = 0; document.body.dataset.page = name; g.show?.(arg); app.transport.setSim(g.sim?.()); nav.querySelectorAll('a').forEach(a => { const on = a.dataset.id === name; a.toggleAttribute('aria-current', on); if (on) a.scrollIntoView({ block: 'nearest', inline: 'center' }); }); if (location.hash.slice(1) !== name) history.replaceState(null, '', '#' + name); };
  document.addEventListener('click', e => { const a = (e.target as HTMLElement).closest('a'); if (!a) return; if (a.dataset.ref) { e.preventDefault(); app.go('method', { ref: a.dataset.ref }); } else if (a.getAttribute('href')?.startsWith('#')) { e.preventDefault(); app.go(a.getAttribute('href')!.slice(1)); } }); addEventListener('hashchange', () => app.go(location.hash.slice(1)));
  addEventListener('keydown', e => { if (e.code === 'Space' && !/INPUT|SELECT|TEXTAREA|BUTTON|A/.test((e.target as HTMLElement).tagName)) { e.preventDefault(); clock.toggle(); } });
  root.append(h('header', { class: 'top' }, h('a', { class: 'brand', href: '#compare' }, 'SleepTwin'), nav), main, app.transport.el); boot.remove(); clock.t = 33; app.go(location.hash.slice(1) || 'compare'); Object.assign(window, { __app: app });
  let err = 0; const loop = (n: number) => { requestAnimationFrame(loop); if ((window as any).__hold) return; clock.tick(n); const d = isDark(); try { cur?.frame(clock.t, d); app.stage.render(d); app.transport.frame(); } catch (e) { if (err++ < 3) console.error(e); } }; requestAnimationFrame(loop);
}
start();
