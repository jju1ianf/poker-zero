#!/usr/bin/env bash
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

npm run build

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

cp -R packages/web/dist/. "$TMP_DIR/"
touch "$TMP_DIR/.nojekyll"

REMOTE_URL="$(git remote get-url origin)"

cd "$TMP_DIR"
git init -q
git config user.name "jju1ianf"
git config user.email "jju1ianf@users.noreply.github.com"
git checkout -q -b gh-pages
git add -A
git commit -q -m "Deploy Poker Zero offline PWA to GitHub Pages"
git push -f "$REMOTE_URL" gh-pages:gh-pages

echo "✓ Pushed dist/ to gh-pages branch!"
