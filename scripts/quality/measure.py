"""Measure one version of SleepTwin and add it to the history.

    npm run build && npm run quality

Renders fixed views of the built site in headless Chrome, compares image statistics of the five
photographic views with photographs, and collects geometry, download size, tests, the simulator
checks and the anatomy checks (src/data/atlas.json, written by pipeline/deviation.py).
Results go to src/data/quality.json and public/quality/.

Needs: pip install playwright opencv-python-headless numpy scipy
"""
import argparse
import datetime
import gzip
import hashlib
import json
import pathlib
import subprocess

import cv2
import numpy as np

from features import Photographs, prepare, readable, vector
from render import VIEWS, render

ROOT = pathlib.Path(__file__).resolve().parents[2]
HISTORY = ROOT / 'src/data/quality.json'


def fingerprint(root):
    """Hash of everything that decides what is drawn and simulated. tests/release.test.ts computes the same."""
    h = hashlib.sha256()
    for d in ('public/models', 'src/anatomy', 'src/physiology'):
        for f in sorted((root / d).rglob('*'), key=lambda f: f.relative_to(root).as_posix()):
            if f.is_file():
                h.update(f.relative_to(root).as_posix().encode()); h.update(f.read_bytes())
    return h.hexdigest()[:16]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', default=str(ROOT / 'dist'))
    ap.add_argument('--source', default=str(ROOT), help='source tree the build came from')
    ap.add_argument('--version', default=json.loads((ROOT / 'package.json').read_text())['version'])
    ap.add_argument('--date', default=datetime.date.today().isoformat())
    ap.add_argument('--atlas', default=str(ROOT / 'src/data/atlas.json'))
    ap.add_argument('--trial', action='store_true', help='print the image distances without recording them')
    a = ap.parse_args()
    dist, source = pathlib.Path(a.dist), pathlib.Path(a.source)
    ref = np.load(pathlib.Path(__file__).with_name('photographs.npz')); photos = Photographs(ref['vectors'].astype(float)); names = [str(n) for n in ref['names']]
    folder = pathlib.Path('/tmp/sleeptwin-trial') if a.trial else ROOT / 'public/quality' / a.version; folder.mkdir(parents=True, exist_ok=True)
    views = {}
    for name, title, photo, img, info in render(dist):
        cv2.imwrite(str(folder / f'{name}.webp'), cv2.resize(img, (1200, 800), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 86])
        views[name] = {'triangles': info['triangles'], 'calls': info['calls']}
        if photo and img.std() < 3:  # nothing was drawn, for example because the camera sits inside an object
            views[name]['blank'] = True; print(f'  {title}: blank')
        elif photo:
            im = prepare(img); views[name] |= {'distance': round(float(photos.distance(vector(im))[0]), 2), **{k: round(float(v), 2) for k, v in readable(im).items()}}
            print(f"  {title}: {views[name]['distance']}", flush=True)
    pv = [v for v in views.values() if 'distance' in v]; med = lambda k: round(float(np.median([v[k] for v in pv])), 2)
    print('  median', med('distance'))
    if a.trial:
        return
    skip = {'quality'}; files = [f for f in dist.rglob('*') if f.is_file() and not skip & set(f.parts) and not f.name.startswith('progress') and not f.name.endswith('.b64.json')]
    size = sum(len(gzip.compress(f.read_bytes())) if f.suffix in ('.js', '.css', '.html', '.json') else f.stat().st_size for f in files)
    glb = json.loads((dist / 'models/anatomy.json').read_text())
    report = pathlib.Path('/tmp/sleeptwin-tests.json')
    subprocess.run(['npx', 'vitest', 'run', '--exclude', 'tests/release.test.ts', '--reporter=json', f'--outputFile={report}'], cwd=source, capture_output=True)
    t = json.loads(report.read_text())
    model = json.loads(subprocess.run(['npx', 'tsx', str(ROOT / 'scripts/quality/model.ts')], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
    atlas = json.loads(pathlib.Path(a.atlas).read_text())
    entry = {
        'version': a.version, 'date': a.date, 'source': fingerprint(source), 'image': {k: med(k) for k in ['distance', *names]}, 'views': views,
        'geometry': {'triangles': sum(p['tris'] for p in glb['parts']), 'parts': len(glb['parts']), 'drawn': views['body']['triangles'], 'calls': views['body']['calls']},
        'download': round(size / 1e6, 2), 'tests': {'passed': t['numPassedTests'], 'of': t['numTotalTests']}, 'model': model, **atlas,
    }
    H = json.loads(HISTORY.read_text()) if HISTORY.exists() else {'versions': []}
    old = next((v for v in H['versions'] if v['version'] == a.version), None)
    if old and 'speed' in old:
        entry['speed'] = old['speed']
    H['photographs'] = {'n': len(ref['vectors']), 'distance': [round(float(q), 2) for q in np.percentile(photos.ref / photos.unit, [5, 50, 95])], **{n: [round(float(q), 2) for q in np.percentile(ref['readable'][:, i], [5, 50, 95])] for i, n in enumerate(names)}}
    H['views'] = [[n, t_, p] for n, t_, p, *_ in VIEWS]
    H['versions'] = sorted([v for v in H['versions'] if v['version'] != a.version] + [entry], key=lambda v: [int(x) for x in v['version'].split('.')])
    HISTORY.write_text(json.dumps(H, indent=1, ensure_ascii=False) + '\n'); print('recorded', a.version)


if __name__ == '__main__':
    main()
