import { spawnSync, type SpawnSyncReturns } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parse as parseYaml } from 'yaml'
import type {
  DeskRepoEntry,
  DeskRepoReport,
  DeskReposFile,
  DeskSyncReport,
} from '../types/desk.js'

export type DeskRunCommand = (
  command: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv },
) => SpawnSyncReturns<string>

function defaultRun(
  command: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv },
): SpawnSyncReturns<string> {
  return spawnSync(command, args, {
    cwd: options.cwd,
    env: options.env,
    encoding: 'utf8',
    shell: false,
  })
}

export function resolveDeskReposPath(
  deskRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  explicit?: string,
): string | null {
  if (explicit) return resolve(explicit)
  if (env.DESK_REPOS_PATH && existsSync(env.DESK_REPOS_PATH)) {
    return env.DESK_REPOS_PATH
  }
  const candidates = [
    join(deskRoot, 'desk.repos.yaml'),
    join(deskRoot, 'desk.repos.yml'),
    join(deskRoot, '.desk.repos.yaml'),
  ]
  for (const path of candidates) {
    if (existsSync(path)) return path
  }
  return null
}

export function loadDeskReposFile(path: string): DeskReposFile {
  const raw = parseYaml(readFileSync(path, 'utf8')) as DeskReposFile
  if (!raw || typeof raw !== 'object' || !raw.repositories) {
    throw new Error(`desk file missing repositories: map (${path})`)
  }
  return raw
}

export function listDeskRepos(file: DeskReposFile): {
  path: string
  entry: DeskRepoEntry
}[] {
  return Object.entries(file.repositories)
    .map(([path, entry]) => ({ path, entry }))
    .sort((a, b) => a.path.localeCompare(b.path))
}

export function inspectDeskRepo(
  deskRoot: string,
  relPath: string,
  entry: DeskRepoEntry,
): DeskRepoReport {
  const absolutePath = resolve(deskRoot, relPath)
  if (entry.type && entry.type !== 'git') {
    return {
      path: relPath,
      absolutePath,
      status: 'wrong-type',
      url: entry.url,
      version: entry.version,
      message: `unsupported type ${entry.type} (only git)`,
    }
  }
  if (!existsSync(absolutePath)) {
    return {
      path: relPath,
      absolutePath,
      status: 'missing',
      url: entry.url,
      version: entry.version,
      message: 'missing',
    }
  }
  if (!existsSync(join(absolutePath, '.git'))) {
    return {
      path: relPath,
      absolutePath,
      status: 'not-git',
      url: entry.url,
      version: entry.version,
      message: 'path exists but is not a git checkout',
    }
  }
  return {
    path: relPath,
    absolutePath,
    status: 'ok',
    url: entry.url,
    version: entry.version,
    message: 'ok',
  }
}

function cloneGit(
  absolutePath: string,
  entry: DeskRepoEntry,
  env: NodeJS.ProcessEnv,
  run: DeskRunCommand,
): { ok: boolean; detail: string } {
  mkdirSync(dirname(absolutePath), { recursive: true })
  const args = ['clone']
  if (entry.version) {
    args.push('--branch', entry.version, '--single-branch')
  }
  args.push(entry.url, absolutePath)
  const result = run('git', args, { cwd: dirname(absolutePath), env })
  if (result.status !== 0) {
    return {
      ok: false,
      detail: (result.stderr || result.stdout || 'git clone failed').trim(),
    }
  }
  return { ok: true, detail: 'cloned' }
}

function updateGit(
  absolutePath: string,
  entry: DeskRepoEntry,
  env: NodeJS.ProcessEnv,
  run: DeskRunCommand,
): { ok: boolean; detail: string } {
  if (!entry.version) {
    return { ok: true, detail: 'present (no version pin)' }
  }
  const fetch = run('git', ['fetch', '--all', '--tags'], {
    cwd: absolutePath,
    env,
  })
  if (fetch.status !== 0) {
    return {
      ok: false,
      detail: (fetch.stderr || fetch.stdout || 'git fetch failed').trim(),
    }
  }
  const co = run('git', ['checkout', entry.version], {
    cwd: absolutePath,
    env,
  })
  if (co.status !== 0) {
    return {
      ok: false,
      detail: (co.stderr || co.stdout || 'git checkout failed').trim(),
    }
  }
  return { ok: true, detail: `checked out ${entry.version}` }
}

export type DeskSyncOptions = {
  deskRoot?: string
  deskFile?: string
  env?: NodeJS.ProcessEnv
  /** Clone missing repos. Default true. */
  clone?: boolean
  /** Fetch + checkout version on existing clones. Default false. */
  update?: boolean
  dryRun?: boolean
  runCommand?: DeskRunCommand
}

export function syncDesk(options: DeskSyncOptions = {}): DeskSyncReport {
  const deskRoot = resolve(options.deskRoot ?? process.cwd())
  const env = options.env ?? process.env
  const run = options.runCommand ?? defaultRun
  const doClone = options.clone !== false
  const deskFile = resolveDeskReposPath(deskRoot, env, options.deskFile)
  if (!deskFile) {
    throw new Error(
      'No desk.repos.yaml found (pass --file, set DESK_REPOS_PATH, or add desk.repos.yaml)',
    )
  }

  const file = loadDeskReposFile(deskFile)
  const cloned: string[] = []
  const updated: string[] = []
  const repos: DeskRepoReport[] = []

  for (const { path: relPath, entry } of listDeskRepos(file)) {
    let report = inspectDeskRepo(deskRoot, relPath, entry)

    if (report.status === 'wrong-type') {
      repos.push(report)
      continue
    }

    if (report.status === 'missing' && doClone && !options.dryRun) {
      const result = cloneGit(report.absolutePath, entry, env, run)
      if (!result.ok) {
        repos.push({ ...report, message: result.detail })
        continue
      }
      cloned.push(relPath)
      report = inspectDeskRepo(deskRoot, relPath, entry)
      report = { ...report, message: result.detail }
    } else if (report.status === 'missing' && options.dryRun) {
      report = { ...report, message: `would clone ${entry.url}` }
    } else if (
      report.status === 'ok' &&
      options.update &&
      entry.version &&
      !options.dryRun
    ) {
      const result = updateGit(report.absolutePath, entry, env, run)
      if (!result.ok) {
        repos.push({ ...report, status: 'error', message: result.detail })
        continue
      }
      updated.push(relPath)
      report = { ...report, message: result.detail }
    } else if (report.status === 'ok' && options.update && options.dryRun) {
      report = {
        ...report,
        message: entry.version
          ? `would checkout ${entry.version}`
          : 'present',
      }
    }

    repos.push(report)
  }

  const ok = options.dryRun
    ? repos.every((r) => r.status === 'ok' || r.status === 'missing')
    : repos.every((r) => r.status === 'ok')

  return {
    deskRoot,
    deskFile,
    repos,
    cloned,
    updated,
    ok,
  }
}

export function formatDeskSyncReport(report: DeskSyncReport): string {
  const lines: string[] = [
    `desk: ${report.deskRoot}`,
    `file: ${report.deskFile}`,
  ]
  for (const r of report.repos) {
    const mark = r.status === 'ok' ? '✅' : r.status === 'missing' ? '❌' : '⚠️'
    lines.push(`${mark} ${r.path}: ${r.message}`)
  }
  for (const p of report.cloned) lines.push(`📥 cloned ${p}`)
  for (const p of report.updated) lines.push(`🔄 updated ${p}`)
  lines.push(report.ok ? '✅ desk ok' : '❌ desk failed')
  return lines.join('\n')
}

/** Map desk repos to consumer-workspace checkouts (paths relative to a consumer under the desk). */
export function deskToCheckouts(
  desk: DeskReposFile,
  consumerRelPath: string,
): { id: string; path: string; repo: string; ref?: string; marker: string }[] {
  const consumerParts = consumerRelPath.split('/').filter(Boolean)
  return listDeskRepos(desk).map(({ path: repoPath, entry }) => {
    const repoParts = repoPath.split('/').filter(Boolean)
    // Walk up to desk root, then down into the sibling path.
    const up = consumerParts.map(() => '..').join('/') || '.'
    let rel: string
    if (up === '.') {
      rel = repoPath
    } else if (
      consumerParts.length >= 1 &&
      repoParts.length >= 1 &&
      consumerParts[0] === repoParts[0]
    ) {
      // same org folder: my-org/app → ../platform
      const fromOrg = consumerParts.slice(1)
      const toOrg = repoParts.slice(1)
      const upInOrg = fromOrg.map(() => '..').join('/') || '.'
      rel =
        upInOrg === '.'
          ? toOrg.join('/')
          : `${upInOrg}/${toOrg.join('/')}`
    } else {
      rel = `${up}/${repoPath}`
    }
    return {
      id: repoPath,
      path: rel.replace(/\\/g, '/'),
      repo: entry.url,
      ref: entry.version,
      marker: 'package.json',
    }
  })
}
