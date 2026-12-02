#!/usr/bin/env node
/**
 * Push scopes-only branch when consumer-scopes.json is new on disk.
 * Usage: FOOTHOLD_DESK_ROOT=/path/to/desk node batch-push-scopes.mjs /path/to/repo ...
 *
 * Optional: FOOTHOLD_CANON_SCOPES, FOOTHOLD_WORKER_SCOPES — absolute paths to template
 * consumer-scopes JSON files (desk and worker layouts). Real product paths stay in env,
 * not in this script.
 */
import { execSync } from 'node:child_process'
import { copyFileSync, existsSync } from 'node:fs'
import { join, basename } from 'node:path'

const BR = 'chore/consumer-scopes-vocabulary'
const MSG = 'chore(foothold): adopt checkouts and deskRoot scopes vocabulary'
const BODY = 'Adopt foothold checkouts/deskRoot consumer-scopes vocabulary.'
const deskRoot = process.env.FOOTHOLD_DESK_ROOT ?? ''
const CANON = process.env.FOOTHOLD_CANON_SCOPES ?? ''
const WORKER_TEMPLATE = process.env.FOOTHOLD_WORKER_SCOPES ?? ''
const MIG = new URL('./migrate-consumer-scopes-vocabulary.mjs', import.meta.url).pathname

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

  if (existsSync(desk) && CANON && existsSync(CANON)) {
    copyFileSync(CANON, desk)
  } else if (existsSync(root)) {
    sh(`node "${MIG}" consumer-scopes.json`, dir)
  } else if (WORKER_TEMPLATE && existsSync(WORKER_TEMPLATE)) {
    copyFileSync(WORKER_TEMPLATE, root)
    sh(`node "${MIG}" consumer-scopes.json`, dir)
  } else {
    console.log(`skip ${name} (no scopes file; set FOOTHOLD_CANON_SCOPES / FOOTHOLD_WORKER_SCOPES)`)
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
      `gh pr create --base ${base} --head ${BR} --title ${JSON.stringify(MSG)} --body ${JSON.stringify(BODY)}`,
      dir,
    )
  }
  console.log(`${name}: ${url}`)
}

const repos = process.argv.slice(2)
if (repos.length === 0) {
  console.error(
    'usage: FOOTHOLD_DESK_ROOT=… FOOTHOLD_CANON_SCOPES=… FOOTHOLD_WORKER_SCOPES=… batch-push-scopes.mjs <repo>…',
  )
  process.exit(1)
}
if (deskRoot) {
  console.log(`desk: ${deskRoot}`)
}
for (const dir of repos) pushRepo(dir)
