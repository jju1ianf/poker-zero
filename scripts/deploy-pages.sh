#!/usr/bin/env bash
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

# Publish the tested static bundle on top of the current Pages history.
git fetch origin main gh-pages
source_ref="$(git rev-parse HEAD)"
if [[ "$source_ref" != "$(git rev-parse origin/main)" || -n "$(git status --porcelain)" ]]; then
  echo 'Deploy a clean checkout of the published main commit.' >&2
  exit 1
fi
tmp_dir="$(mktemp -d)"
pages="$tmp_dir/pages"
cleanup() {
  if [[ -e "$pages/.git" ]]; then git worktree remove --force "$pages"; fi
  rm -rf "$tmp_dir"
  npm run build
}
trap cleanup EXIT
npm --workspace=@poker-zero/poker-engine run build
VITE_STATIC_MODE=true npm --workspace=@poker-zero/web run build
OFFLINE_SHOT_DIR="$tmp_dir/screens" node e2e/offline-iphone.mjs
git worktree add --detach "$pages" origin/gh-pages
git -C "$pages" rm -rq --ignore-unmatch -- assets index.html manifest.webmanifest sw.js apple-touch-icon.png icon-192.png icon-512.png
cp -R packages/web/dist/. "$pages/"
touch "$pages/.nojekyll"
git -C "$pages" add -A
git -C "$pages" commit -m "Deploy offline Poker Zero from ${source_ref:0:12}"
git -C "$pages" push origin HEAD:gh-pages
echo "Published $(git -C "$pages" rev-parse HEAD) from $source_ref"
