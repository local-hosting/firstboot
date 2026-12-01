#!/usr/bin/env bash
# Resolve the foothold CLI in lockstep with the composite action pin.
# Prefer the action repo's committed dist/ (same git SHA as uses: …@sha).
set -euo pipefail

foothold_action_repo_root() {
  if [[ -z "${GITHUB_ACTION_PATH:-}" ]]; then
    return 1
  fi
  # …/foothold/.github/actions/<name> → repo root
  local root
  root="$(cd "${GITHUB_ACTION_PATH}/../../.." && pwd)"
  if [[ -f "${root}/package.json" ]] && grep -q '"name": "foothold"' "${root}/package.json" 2>/dev/null; then
    printf '%s\n' "${root}"
    return 0
  fi
  return 1
}

ensure_action_runtime_deps() {
  local root="$1"
  if [[ -d "${root}/node_modules/yaml" ]]; then
    return 0
  fi
  # Only the CLI runtime dep — do not resolve optional peers (@westlane/vite-resolver).
  local ver
  ver="$(node -p "JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).dependencies.yaml" "${root}/package.json")"
  (cd "${root}" && npm install "yaml@${ver}" --no-save --ignore-scripts --no-audit --no-fund)
}

run_foothold() {
  if [[ -n "${FOOTHOLD_CLI:-}" ]]; then
    exec "${FOOTHOLD_CLI}" "$@"
  fi

  local action_root=""
  if action_root="$(foothold_action_repo_root)"; then
    if [[ -f "${action_root}/dist/cli.js" ]]; then
      ensure_action_runtime_deps "${action_root}"
      exec node "${action_root}/dist/cli.js" "$@"
    fi
  fi

  if [[ -f dist/cli.js ]]; then
    exec node dist/cli.js "$@"
  fi

  if [[ -n "${FOOTHOLD_NPM_VERSION:-}" ]]; then
    exec npx --yes --package="foothold@${FOOTHOLD_NPM_VERSION}" -- foothold "$@"
  fi

  echo "foothold: no CLI at action dist/, ./dist/cli.js, or FOOTHOLD_NPM_VERSION" >&2
  echo "Pin westlane/foothold/.github/actions/*@<sha> (committed dist) or set FOOTHOLD_CLI." >&2
  exit 1
}

run_foothold "$@"
