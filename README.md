# SleepTwin

An interactive 3D simulation of breathing during sleep: normal breathing, obstructive apnea and central apnea on one clock, from the brainstem to the sensor.

**SleepTwin is educational and has not been clinically validated. It is not a medical device.** The anatomy and physiology have not yet been reviewed by a clinician.

## Run

```bash
npm install
npm run dev      # local server
npm test         # physiology, geometry, sensors, scoring, exports
npm run build    # static site in dist/
```

The app is static and needs no backend or keys. It is live at <https://nipunbatra.github.io/SleepTwin/>, served from the `gh-pages` branch; `scripts/publish.sh` builds and publishes. `vite.config.ts` uses a relative base, so any repository name works. Some hosts refuse `.glb` files; for those, run `node scripts/encode-model.mjs` after the build (it needs the uncompressed model in `work/`) and the app loads the text copy instead.

## Versions

Every version is rendered from the same viewpoints and measured. Results, before-and-after pictures, the changelog and the plans are on the [progress page](https://nipunbatra.github.io/SleepTwin/progress.html). To release:

1. Make the change, raise `version` in `package.json`, and add an entry to `CHANGELOG.md`.
2. If the anatomy changed, run `pipeline/run.sh`.
3. `npm run quality` renders and measures the version.
4. `npm test`, then `scripts/publish.sh`. The tests fail if the entry or the measurements are missing or out of date.

## What is in it

| Page | Purpose |
|---|---|
| Compare | Normal, obstructive and central, with identical event timing |
| Explore | Nine views, collapse mechanisms, model parameters, structures, a guided sequence |
| Signals | Synthetic polysomnography with an explanation of every channel |
| Sensors | Twelve sensors, six experiments, and a sensor-fusion benchmark |
| Thermal | Radiometric thermal camera, nostril region, and nine failure cases |
| Night | A reproducible overnight recording with an illustrative AHI; open any event in 3D |
| Challenge | Classify unlabelled recordings, then see the hidden physiology |
| Treatment | Conceptual before and after views, without settings or units |
| Dataset | Thermal frames, masks, landmarks, colour frames, CSV, JSON and EDF+ |
| Method | Equations, assumptions, limits, sources |

## How it fits together

```
physiology/   mechanics, airway, neural control, gas exchange, scenarios -> engine.ts -> Trace
sensors/      Trace -> observations (polysomnography, thermal camera, contactless)
learn/        scorer, fusion benchmark
night/        hypnogram, posture, events, full-night run with exact re-simulation
dataset/      EDF+, 16-bit PNG, CSV, ZIP
anatomy/      lumen geometry, one GPU deformation field, materials, views
pages/, ui/   interface
pipeline/     Blender and Python scripts that build public/models
```

Everything on screen and in every export reads the same `Trace`. The engine is deterministic: a seed fixes the result, and any moment of a night can be re-simulated from a snapshot.

## Documentation

- [Model](docs/MODEL.md): equations, units, parameters
- [Uncertainty](docs/UNCERTAINTY.md): what is established, assumed or illustrative
- [References](docs/REFERENCES.md)
- [Assets](ASSETS-LICENSE.md)

## Licence

Code: MIT. Anatomical assets and generated datasets: CC BY-SA 4.0.
