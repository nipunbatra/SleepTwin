#!/usr/bin/env bash
# Rebuild public/models from the source atlases. Needs git, unzip, gcc, Node, Python 3.13 and pipeline/requirements.txt.
set -euo pipefail
cd "$(dirname "$0")/.."
export SLEEPTWIN_WORK="${SLEEPTWIN_WORK:-$PWD/work}" SLEEPTWIN_VENDOR="${SLEEPTWIN_VENDOR:-$PWD/vendor}"
mkdir -p "$SLEEPTWIN_WORK" "$SLEEPTWIN_VENDOR/bodyparts3d"
if [ ! -f "$SLEEPTWIN_VENDOR/Z-Anatomy/Startup.blend" ]; then
  git clone --depth 1 https://github.com/Z-Anatomy/Models-of-human-anatomy "$SLEEPTWIN_VENDOR/z-src"
  unzip -oq "$SLEEPTWIN_VENDOR/z-src/Z-Anatomy.zip" -d "$SLEEPTWIN_VENDOR"
fi
if [ ! -f "$SLEEPTWIN_VENDOR/bodyparts3d/FMA7163.stl" ]; then
  git clone --depth 1 --filter=blob:none --no-checkout https://github.com/Kevin-Mattheus-Moerman/BodyParts3D "$SLEEPTWIN_VENDOR/bp3d-src"
  for id in FMA7163 FMA52748 FMA52734 FMA7487; do git -C "$SLEEPTWIN_VENDOR/bp3d-src" show "HEAD:assets/BodyParts3D_data/stl/$id.stl" > "$SLEEPTWIN_VENDOR/bodyparts3d/$id.stl"; done
fi
for s in extract ears register_skin skin_shell section head shell cloth export; do echo "== $s"; python3 "pipeline/$s.py" 2>&1 | grep -v depsgraph | tail -4; done
node scripts/pack-model.mjs "$SLEEPTWIN_WORK"   # compress into public/models
python3 pipeline/deviation.py                       # checks against the atlas and MRI, into src/data/atlas.json
