# Changelog

Newest version first. Every version has an entry here and a set of measurements in `src/data/quality.json`. Both are shown at <https://nipunbatra.github.io/SleepTwin/progress.html>.

## 0.2.0 (2026-12-23)

A realistic sleeper in a real room.

### Added
- Progress page with a version bar, before-and-after pictures, measurements and this changelog.
- Twelve pharynx measurements compared with MRI of healthy men, and six simulator results compared with published ranges.
- Hair, eyebrows and lashes as 63,000 separate strands.
- A bedroom with window light by day, and moonlight with a bedside lamp in the dark theme.
- Cast shadows on the sleeper and between the ribs, lungs and heart.
- A button in Explore that saves the current view as a large picture.

### Changed
- Shirt, blanket and pillow come from a cloth simulation. The shirt is simulated over a loose hull, so no body contour can show.
- The head is one continuous surface. Closed eyelids and ears are part of it instead of added patches.
- Skin scatters light, with pores, stubble and uneven colour.
- The midline cut shows the real folds of the brain in place of a drawn pattern.
- Finer bones, lungs, heart and diaphragm. The model has 1.16 million triangles, up from 0.64 million, in a slightly smaller download.

### Fixed
- The airflow tracers took most of the time of each frame in the three-way comparison.
- Lying on the left side placed the camera inside the mattress and showed a blank frame.
- Torn skin edge at the collar, and skin colour that did not match at the ears.

### Known faults
- The tongue of the source atlas is shorter and narrower than in healthy men, and the soft palate, posed by hand, is longer.
- The endoscope view is still a simple tube with procedural texture.
- The atlas has no mesh for the front part of the cingulate gyrus, so a plain surface fills that part of the cut.
- The shirt does not refold when the sleeper turns on the side.
- No clinician has reviewed the model yet.

## 0.1.0 (2026-12-23)

First public version: normal, obstructive and central breathing on one clock, nine views, 17 signals, sensor and thermal labs, a simulated night, a reading challenge and a dataset generator.
