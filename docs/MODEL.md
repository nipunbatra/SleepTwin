# Model

Fixed step, 10 ms. Units: L, s, cmH₂O for mechanics; mmHg for gases. Code: `src/physiology/`.

## Mechanics

- Muscle pressure: `Pmus = 7.7 · D(t) · s(φ)`, where `s` rises as a sine through inspiration (40% of the cycle) and decays with a 0.28 s time constant.
- Flow: `Q = (Pmus − Pel(V) + 0.35·Paw) / (Rua + 1.8 + 1.2·|Q|)`; volume: `dV/dt = Q`.
- Recoil: `Pel = (V/C) / (1 − x⁴)`, `x = V / limit`, limits +2.6 and −0.95 L about an FRC of 2.2 L. `1/C = 1/0.20 + 1/0.16`.
- Pleural pressure: `Ppl = −5 − V/0.20 − Q·Rtot`.
- Compartments: `RC = 0.42·V − iso`, `AB = 0.58·V + iso`. `iso` grows with the pressure lost across the upper airway, so `RC + AB = V` always holds.

## Upper airway

Three compliant levels in series (velopharynx 1.46 cm², oropharynx 2.13 cm², hypopharynx 2.94 cm² when open), after a nasal inlet of 3.6 cmH₂O·s/L and a parallel oral inlet.

- Tube law: `g(p) = 1 − exp(−(p/2.1)^1.25)` for `p > 0`, otherwise 0.
- Wall motion: `dA/dt = (Amax·g(Plumen − Pclose) − A) / 0.06`.
- Resistance: `R = k/A²`, closed below 0.003 cm².
- Closing pressure: baseline −13, plus sleep stage, posture, parameters and the scripted event, minus 5 per unit of extra dilator activity.

Flow limitation is not scripted. It appears when luminal pressure falls towards closing pressure. Geometry and mechanics share the same areas (checked by a test).

## Control

`D = 1 + G·[0.085·(Pc − 41.6) + 0.095·(Pp − 41.6)·(1 + 0.03h) + 0.035h]`, zero below 0.12. `Pc` and `Pp` are PaCO₂ after a circulatory delay and 45 s or 4 s filtering. `h` is saturation below 95%. With `G = 2.6` and a 17 s delay the loop oscillates with pauses and a cycle of roughly 70 s. The cycle lengthens as the delay grows.

## Gas exchange

Two alveolar and two tissue stores with constant metabolism (O₂ 0.235, CO₂ 0.19 L/min) and cardiac output (5 L/min). Dead space 0.15 L. Severinghaus saturation. The finger reading adds 7 s of transit to the chemoreceptor delay and a 3.5 s average.

## Events

An event raises the closing pressure (obstructive), removes drive (central), or both in sequence (mixed). Duration, severity, mechanism, paradox and arousal vary by seed.

## Sensors

Nasal pressure follows a square law and sees the nose only. The thermistor saturates and lags by 0.42 s. Belts carry gain error and drift. The oximeter reports half-percent steps at 1 Hz. The thermal camera is described in the Method page and `src/sensors/thermal.ts`.

## Reference behaviour

| Quantity | Simulated | Test |
|---|---|---|
| Tidal volume, rest | about 0.49 L | 0.38 to 0.62 |
| Ventilation, rest | about 6.4 L/min | 5 to 8 |
| PaCO₂, rest | about 41 mmHg | 37 to 46 |
| Flow in obstructive apnea | below 0.03 L/s | yes |
| Pleural pressure in obstruction | below −13 cmH₂O | yes |
| Lowest SpO₂ after about 26 s | about 87 to 88%, obstructive and central alike | within 4 points |
