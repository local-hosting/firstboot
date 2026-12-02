#!/usr/bin/env bash
# Push scopes-only PRs. Run from a machine with gh auth and clean intent.
# Usage: ./tooling/scripts/push-consumer-scopes-vocabulary-prs.sh repo1 repo2 ...
set -euo pipefail

ROOT="${FOOTHOLD_DESK_ROOT:-$HOME/Documents/GitHub}"
CANON="$ROOT/fieldwisehq/fieldwise-locker/.github/foothold/consumer-scopes.json"
MIG="$(cd "$(dirname "$0")/../.." && pwd)/tooling/scripts/migrate-consumer-scopes-vocabulary.mjs"
BR=chore/consumer-scopes-vocabulary
MSG='chore(foothold): adopt checkouts and deskRoot scopes vocabulary'

apply_scopes() {
  local dir="$1"
  local name
  name=$(basename "$dir")
  cd "$dir"
  if [ -f .github/foothold/consumer-scopes.json ] && [[ "$name" == fieldwise-* ]]; then
    cp "$CANON" .github/foothold/consumer-scopes.json
  elif [ -f consumer-scopes.json ]; then
    node "$MIG" consumer-scopes.json
  elif [ -f .github/foothold/consumer-scopes.json ]; then
    node "$MIG" .github/foothold/consumer-scopes.json
  fi
}

default_branch() {
  local ref
  ref=$(git symbolic-ref -q refs/remotes/origin/HEAD 2>/dev/null || true)
  if [ -n "$ref" ]; then
    basename "$ref"
    return
  fi
  if git show-ref --quiet refs/remotes/origin/main; then echo main; return; fi
  if git show-ref --quiet refs/remotes/origin/master; then echo master; return; fi
  echo main
}

push_one() {
  local dir="$1"
  local name
  name=$(basename "$dir")
  [ -d "$dir/.git" ] || { echo "skip $name"; return; }
  cd "$dir"
  git fetch origin
  local base
  base=$(default_branch)
  git switch -C "$BR" "origin/$base"
  apply_scopes "$dir"
  [ -f consumer-scopes.json ] && git add -f consumer-scopes.json
  [ -f .github/foothold/consumer-scopes.json ] && git add -f .github/foothold/consumer-scopes.json
  git diff --cached --quiet && { echo "skip $name (no diff)"; return; }
  git commit -m "$MSG"
  git push -u origin "$BR"
  gh pr view "$BR" --json url -q .url 2>/dev/null || \
    gh pr create --base "$base" --head "$BR" \
      --title "chore: consumer-scopes checkouts and deskRoot" \
      --body 'Scopes vocabulary only; requires foothold 0.0.12 (legacy alias still works).'
  echo "pushed $name"
}

if [ "$#" -gt 0 ]; then
  for p in "$@"; do push_one "$p"; done
else
  echo "Pass repo directories. Example:"
  echo "  $0 $ROOT/fieldwisehq/fieldwise-locker $ROOT/fieldwisehq/fieldwise-canvas"
fi