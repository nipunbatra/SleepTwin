"""Render the fixed views of one build in headless Chrome. Works with every version since 0.1.0."""
import base64
import functools
import http.server
import threading

import cv2
import numpy as np
from playwright.sync_api import sync_playwright

W, H = 1440, 960
UP = [0, -1, 0]
# name, title, compared with photographs, view, posture, scenario, time (s), pose
VIEWS = [
    ('body', 'Sleeping body', True, 'body', 'supine', 'normal', 31.5, None),
    ('room', 'Bedside', True, 'body', 'supine', 'normal', 31.5, dict(target=[0, 0.0, 1.22], dir=[0.62, -0.50, -0.62], dist=2.35, up=UP, fov=30)),
    ('portrait', 'Face', True, 'body', 'supine', 'normal', 31.5, dict(target=[0, -0.03, 1.575], dir=[0.80, -0.58, -0.12], dist=0.62, up=UP, fov=26)),
    ('shirt', 'Clothing', True, 'body', 'supine', 'normal', 31.5, dict(target=[0.02, -0.08, 1.27], dir=[0.55, -0.80, -0.10], dist=1.0, up=UP, fov=26)),
    ('side', 'On the side', True, 'body', 'left', 'normal', 31.5, None),
    ('sagittal', 'Head and neck cut', False, 'sagittal', 'supine', 'normal', 31.5, None),
    ('closeup', 'Closed airway', False, 'closeup', 'supine', 'osa', 88.0, None),
    ('endoscopic', 'Endoscope', False, 'endoscopic', 'supine', 'normal', 31.5, None),
    ('chest', 'Chest', False, 'chest', 'supine', 'normal', 31.5, None),
    ('transparent', 'Transparent body', False, 'transparent', 'supine', 'normal', 31.5, None),
]
SETUP = """async () => {
  const wait = () => new Promise((r) => setTimeout(r, 100)); while (!window.__app) await wait();
  const a = window.__app; if (a.ready) await a.ready; a.clock.playing = false; a.go('explore'); await wait(); window.__hold = true;
}"""
SHOT = """([view, posture, scenario, t, pose, W, H]) => {
  const a = window.__app, s = a.stage; a.go('explore'); window.__hold = true;
  const pick = (id, v) => { const e = document.getElementById(id); if (e) { e.value = v; e.dispatchEvent(new Event('change')); } };
  const tab = (n) => [...document.querySelectorAll('.tabs button, .tabs label')].find((b) => b.textContent === n)?.click();
  tab('Scenario'); pick('x-sc', scenario); pick('x-pos', posture);
  const p = s.ports[0]; p.setView(view, false); if (pose) p.orbit.set(pose, false); p.labels = 'none'; p.buildLabels(); a.clock.seek(t);
  s.pixelRatio = 1; Object.assign(p.el.style, { position: 'fixed', left: 0, top: 0, width: W + 'px', height: H + 'px', zIndex: 99 });
  const h = s.host; const old = h.getAttribute('style') || ''; Object.assign(h.style, { position: 'fixed', left: 0, top: 0, width: W + 'px', height: H + 'px', zIndex: 98 });
  s.quality?.('high'); s.pixelRatio = 1; for (let i = 0; i < 2; i++) s.render(false);
  const i = s.renderer.info.render, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(s.renderer.domElement, 0, 0, W, H);
  const out = { triangles: i.triangles, calls: i.calls, url: c.toDataURL('image/png') }; h.setAttribute('style', old); p.el.removeAttribute('style'); return out;
}"""


def serve(folder):
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(folder)))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return f'http://127.0.0.1:{s.server_port}/'


def render(dist, names=None):
    out, errors = [], []
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = b.new_page(viewport={'width': W, 'height': H + 40}, reduced_motion='reduce', color_scheme='light')
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: m.type == 'error' and 'ERR_' not in m.text and '404' not in m.text and errors.append(m.text[:600]))
        pg.goto(serve(dist) + '#explore', wait_until='domcontentloaded'); pg.evaluate(SETUP)
        for name, title, photo, view, posture, scenario, t, pose in VIEWS:
            if names and name not in names:
                continue
            r = pg.evaluate(SHOT, [view, posture, scenario, t, pose, W, H])
            img = cv2.imdecode(np.frombuffer(base64.b64decode(r.pop('url').split(',')[1]), np.uint8), 1)
            out.append((name, title, photo, img, r))
        b.close()
    if errors:
        raise SystemExit('Page errors: ' + '; '.join(errors[:4]))
    return out


if __name__ == '__main__':
    import pathlib, sys
    folder = pathlib.Path(sys.argv[2]); folder.mkdir(parents=True, exist_ok=True)
    for name, _, _, img, info in render(sys.argv[1], sys.argv[3:]):
        cv2.imwrite(str(folder / f'{name}.png'), img); print(name, info)
