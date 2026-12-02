#!/usr/bin/env node
/**
 * Yarn Berry yarnPath entry: `yarn install` → foothold install (portals + yarn + restore).
 * Other commands delegate to real Yarn with YARN_IGNORE_PATH so this wrapper is not re-entered.
 */
const { spawnSync } = require('node:child_process')
const { existsSync } = require('node:fs')
const { dirname, join, resolve } = require('node:path')

function findRepoRoot(start) {
  let dir = resolve(start)
  for (let i = 0; i < 24; i++) {
    if (existsSync(join(dir, 'package.json'))) return dir
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return resolve(start)
}

const repoRoot = findRepoRoot(process.cwd())
const args = process.argv.slice(2)
if (process.env.FOOTHOLD_YARN_WRAP_TRACE === '1') {
  console.error(`foothold yarn-wrap: cwd=${repoRoot} args=${args.join(' ')}`)
}
const runMjs = join(repoRoot, 'scripts/foothold/run.mjs')

function findBerryCli(root) {
  const rel = join(root, '.yarn/releases')
  if (!existsSync(rel)) return null
  const fs = require('node:fs')
  const release = fs.readdirSync(rel).find((f) => f.startsWith('yarn-') && f.endsWith('.cjs'))
  return release ? join(rel, release) : null
}

if (args[0] === 'install') {
  if (!existsSync(runMjs)) {
    console.error('foothold yarn-wrap: missing scripts/foothold/run.mjs — run foothold init')
    process.exit(1)
  }
  let status = spawnSync(process.execPath, [runMjs, 'portals-apply', '--quiet'], {
    cwd: repoRoot,
    stdio: 'inherit',
    env: process.env,
  }).status
  if (status !== 0) process.exit(status ?? 1)

  const berry = findBerryCli(repoRoot)
  const installArgs = ['install', ...args.slice(1)]
  const yarnEnv = { ...process.env, YARN_IGNORE_PATH: '1' }
  if (berry) {
    status = spawnSync(process.execPath, [berry, ...installArgs], {
      cwd: repoRoot,
      stdio: 'inherit',
      env: yarnEnv,
    }).status
  } else {
    status = spawnSync('yarn', installArgs, {
      cwd: repoRoot,
      stdio: 'inherit',
      env: yarnEnv,
      shell: false,
    }).status
  }

  spawnSync(process.execPath, [runMjs, 'portals-restore', '--quiet'], {
    cwd: repoRoot,
    stdio: 'inherit',
    env: process.env,
  })
  spawnSync(process.execPath, [runMjs, 'consumer-install'], {
    cwd: repoRoot,
    stdio: 'inherit',
    env: process.env,
  })
  process.exit(status ?? 1)
}

const env = { ...process.env, YARN_IGNORE_PATH: '1' }
const r = spawnSync('yarn', args, { cwd: repoRoot, stdio: 'inherit', env, shell: false })
process.exit(r.status ?? 1)