#!/usr/bin/env bash
# Publish dist/ to the gh-pages branch, which GitHub Pages serves.
set -euo pipefail
cd "$(dirname "$0")/.."; root=$PWD; url=$(git remote get-url origin); v=$(node -p "require('./package.json').version"); t=$(mktemp -d)
npm run build
cp -r dist/. "$t"; touch "$t/.nojekyll"; cd "$t"
git init -q -b gh-pages; git add -A; git commit -q -m "Site $v from $(git -C "$root" rev-parse --short HEAD)"; git push -qf "$url" gh-pages; rm -rf "$t"; echo "published $v"
