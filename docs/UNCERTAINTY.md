# Uncertainty

| Level | Content | Trust |
|---|---|---|
| Established physiology | Drive, muscle, pressure, flow, in that order. Effort persists in obstructive and is absent in central apnea. Saturation lags. Several collapse sites. | Cited in the app |
| Simplified model | One lung compartment, three airway levels, two gas stores, one delayed reflex | Tuned to textbook values, not fitted to people |
| Illustrative animation | Tissue displacement, chest motion enlarged 1.5 times, tracers, nerve pulses | Timing follows the model; appearance measures nothing |
| Synthetic observation | All sensor traces and images | Plausible noise and delay, not device specifications |
| Clinically validated measurement | None | |

## Assumptions that matter most

1. **Paradox.** Volume shift between chest and abdomen in obstruction is assumed. It decides how well a single averaged torso signal works in the benchmark. Check it against recorded belts before drawing conclusions.
2. **Skin temperature.** Resting maps and the three heat-balance rates are assumed. The simulated breath swing at the nostrils is about 1 °C at 0.75 m with the default camera. Real swings vary with room, distance and face.
3. **Event onset** is scripted. The model does not predict when an event happens.
4. **Arousal** is random at event end and is not linked to effort.
5. **One body.** A single adult male atlas. Its tongue is about 56 by 34 mm, against 75 by 46 mm in healthy men on MRI, and the hand-posed soft palate is about 44 mm long, against 38 mm. Anatomy varies with sex, age, ancestry and body habitus.
6. **Scorer.** On simulated nights with working sensors it matches the simulated event type about 93% of the time. It was developed on the same simulator, so this says nothing about real recordings.

7. **Appearance.** The bedroom, clothing, hair, skin colour and stubble are invented. The shirt is simulated over a loose hull and hides the body contour, so chest motion seen on it is a smoothed version of the model.
8. **Brain.** The atlas has no mesh for the front part of the cingulate gyrus. A plain surface fills that part of the midline cut.

## Before public teaching use

Ask a sleep physician and an anatomist to review the palate pose, collapse patterns, event timing, desaturation course and all wording.
