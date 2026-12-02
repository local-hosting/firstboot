#!/usr/bin/env node
/**
 * Bootstrap runner: invoke foothold before it is in node_modules (sibling / npx).
 * Vendored to consumer `scripts/foothold-run.mjs` via `foothold init --copy-bootstrap`.
 */
import { spawnSync } from 'node:child_process'
import { resolveFootholdCliPath } from './resolve-cli.mjs'

const NPM_FALLBACK = process.env.FOOTHOLD_NPM_VERSION ?? '0.0.8'

const cwd = process.cwd()
const args = process.argv.slice(2)
const cli = resolveFootholdCliPath(cwd)

if (cli) {
  const r = spawnSync(process.execPath, [cli, ...args], {
    cwd,
    stdio: 'inherit',
    env: process.env,
  })
  process.exit(r.status ?? 1)
}

const r = spawnSync(
  'npx',
  ['--yes', `foothold@${NPM_FALLBACK}`, ...args],
  { cwd, stdio: 'inherit', env: process.env },
)
if (r.error && r.error.code === 'ENOENT') {
  console.error(
    'foothold-run: install Node/npm npx, set FOOTHOLD_ROOT, or clone westlane/foothold beside the desk',
  )
  process.exit(1)
}
process.exit(r.status ?? 1)