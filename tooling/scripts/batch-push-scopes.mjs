#!/usr/bin/env node
/**
 * Push scopes-only branch when consumer-scopes.json is new on disk.
 * Usage: node batch-push-scopes.mjs /path/to/repo ...
 */
import { execSync } from 'node:child_process'
import { copyFileSync, existsSync } from 'node:fs'
import { join, basename } from 'node:path'

const BR = 'chore/consumer-scopes-vocabulary'
const MSG = 'chore(foothold): adopt checkouts and deskRoot scopes vocabulary'
const BODY = 'Depends on https://github.com/westlane/foothold/pull/13 (foothold 0.0.12).'
const WORKER_TEMPLATE =
  process.env.FOOTHOLD_DESK_ROOT ??
  join(process.env.HOME ?? '', 'Documents/GitHub/fieldwisehq/fieldwise-worker/consumer-scopes.json')
const MIG = new URL('./migrate-consumer-scopes-vocabulary.mjs', import.meta.url).pathname
const CANON =
  (process.env.FOOTHOLD_DESK_ROOT ??
    join(process.env.HOME ?? '', 'Documents/GitHub/fieldwisehq')) +
  '/fieldwise-locker/.github/foothold/consumer-scopes.json'

function sh(cmd, cwd) {
  return execSync(cmd, { cwd, encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'] }).trim()
}

function defaultBranch(cwd) {
  try {
    const sym = sh('git symbolic-ref -q refs/remotes/origin/HEAD', cwd)
    return sym.split('/').pop()
  } catch {
    try {
      sh('git show-ref --quiet refs/remotes/origin/main', cwd)
      return 'main'
    } catch {
      return 'master'
    }
  }
}

function pushRepo(dir) {
  const name = basename(dir)
  if (!existsSync(join(dir, '.git'))) {
    console.log(`skip ${name} (no git)`)
    return
  }
  const desk = join(dir, '.github/foothold/consumer-scopes.json')
  const root = join(dir, 'consumer-scopes.json')
  sh('git fetch origin', dir)
  const base = defaultBranch(dir)
  sh(`git switch -C ${BR} origin/${base}`, dir)

  if (existsSync(desk) && name.startsWith('fieldwise-')) {
    copyFileSync(CANON, desk)
  } else if (existsSync(root)) {
    sh(`node "${MIG}" consumer-scopes.json`, dir)
  } else if (existsSync(WORKER_TEMPLATE)) {
    copyFileSync(WORKER_TEMPLATE, root)
    sh(`node "${MIG}" consumer-scopes.json`, dir)
  } else {
    console.log(`skip ${name} (no scopes file)`)
    return
  }

  const track = existsSync(desk) ? '.github/foothold/consumer-scopes.json' : 'consumer-scopes.json'
  const stat = sh(`git add -f ${track} && git diff --cached --name-only`, dir)
  if (!stat) {
    console.log(`skip ${name} (no staged diff)`)
    return
  }
  try {
    sh(`git commit -m ${JSON.stringify(MSG)}`, dir)
  } catch {
    console.log(`skip ${name} (commit failed)`)
    return
  }
  sh(`git push -u origin ${BR}`, dir)
  let url
  try {
    url = sh(`gh pr view ${BR} --json url -q .url`, dir)
  } catch {
    url = sh(
      `gh pr create --base ${base} --head ${BR} --title "chore: consumer-scopes checkouts and deskRoot" --body ${JSON.stringify(BODY)}`,
      dir,
    ).split('\n').pop()
  }
  console.log(`pushed ${name}: ${url}`)
}

for (const dir of process.argv.slice(2)) {
  try {
    pushRepo(dir)
  } catch (e) {
    console.error(`fail ${basename(dir)}:`, e.message)
  }
}