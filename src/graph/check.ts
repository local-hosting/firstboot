import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync, type SpawnSyncReturns } from 'node:child_process'
import { loadDependencyPolicyForRepo } from '../deps/policy.js'
import {
  loadConsumerGraphManifest,
  resolveConsumerGraphPath,
  resolveGraphConfigForRepo,
} from './discover.js'
import {
  checkBrowserSourceGraph,
  formatBrowserGraphViolations,
} from './browser-source-graph.js'
import {
  checkTypecheckInstallParity,
  formatTypecheckParityStep,
} from './typecheck-parity.js'
import type {
  ConsumerGraphManifest,
  GraphCheckReport,
  GraphCheckStep,
  GraphSyncReport,
  GraphSyncRepoReport,
} from '../types/graph-policy.js'
import type { DependencyPolicyManifest } from '../types/dependency-policy.js'
import { resolveDepsSyncRepos } from '../deps/sync.js'
import type { DepsSyncOptions } from '../deps/sync.js'

export type RunCommand = (
  command: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv },
) => SpawnSyncReturns<string>

function defaultRunCommand(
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

function step(
  name: string,
  status: GraphCheckStep['status'],
  ok: boolean,
  detail?: string,
): GraphCheckStep {
  return { step: name, ok, status, detail }
}

function runKnip(
  repoRoot: string,
  knip: boolean | 'if-present' | 'never',
  knipConfig: string | null,
  run: RunCommand,
  env: NodeJS.ProcessEnv,
): GraphCheckStep {
  if (knip === 'never') {
    return step('knip', 'skipped', true, 'disabled by policy')
  }
  const pkgPath = join(repoRoot, 'package.json')
  if (!existsSync(pkgPath)) {
    return step('knip', 'skipped', true, 'no package.json')
  }
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
    scripts?: Record<string, string>
  }
  const scripts = pkg.scripts ?? {}
  const cmd = scripts['audit:redundancy'] ? 'audit:redundancy' : scripts.knip ? 'knip' : null
  if (!cmd && !knipConfig) {
    return step('knip', 'skipped', true, 'no knip script')
  }
  const args =
    cmd != null
      ? knipConfig
        ? ['run', cmd, '--', '--config', knipConfig]
        : ['run', cmd]
      : ['knip', '--config', knipConfig!]
  const result = run('yarn', args, { cwd: repoRoot, env })
  const ok = result.status === 0
  return step(
    `yarn ${cmd}`,
    ok ? 'ok' : 'failed',
    ok,
    ok ? 'ok' : (result.stderr || result.stdout || 'knip failed').trim().slice(0, 400),
  )
}

export type GraphCheckOptions = {
  policyGraph?: DependencyPolicyManifest | null
  repoGraph?: ConsumerGraphManifest | null
  run?: RunCommand
  env?: NodeJS.ProcessEnv
}

export function runGraphCheck(
  repoRoot: string,
  options: GraphCheckOptions = {},
): GraphCheckReport {
  const root = resolve(repoRoot)
  const env = options.env ?? process.env
  const run = options.run ?? defaultRunCommand

  const policy =
    options.policyGraph ??
    loadDependencyPolicyForRepo(root, env).manifest
  const repoGraphPath = resolveConsumerGraphPath(root)
  const repoGraph =
    options.repoGraph ??
    (repoGraphPath ? loadConsumerGraphManifest(repoGraphPath) : null)

  const cfg = resolveGraphConfigForRepo(root, policy, repoGraph)
  const steps: GraphCheckStep[] = []

  if (!cfg.optedIn) {
    steps.push(step('graph', 'skipped', true, 'no consumer-graph.json or graph scripts'))
    return { repoRoot: root, optedIn: false, steps, ok: true }
  }

  if (cfg.browserEntries.length > 0) {
    const violations = checkBrowserSourceGraph(cfg.browserEntries, {
      preferBrowser: cfg.preferBrowser,
      preferBrowserRootOnly: cfg.preferBrowserRootOnly,
      packageRoots: cfg.packageRoots,
    })
  const ok = violations.length === 0
    steps.push(
      step(
        'browser-source-graph',
        ok ? 'ok' : 'failed',
        ok,
        ok
          ? `${cfg.browserEntries.length} entry file(s)`
          : formatBrowserGraphViolations(violations).slice(0, 500),
      ),
    )
    if (!ok) {
      return { repoRoot: root, optedIn: true, steps, ok: false }
    }
  } else {
    steps.push(step('browser-source-graph', 'skipped', true, 'no browserEntries'))
  }

  const typecheckParity = checkTypecheckInstallParity(root, cfg, repoGraph)
  const typecheckEnabled = repoGraph?.typecheckParity?.enabled !== false
  if (typecheckEnabled && repoGraphPath) {
    const parityOk =
      typecheckParity.ok &&
      (repoGraph?.typecheckParity?.redundantTsconfigPaths === 'fail'
        ? typecheckParity.warnings.length === 0
        : true)
    steps.push(
      step(
        'typecheck-install-parity',
        parityOk ? 'ok' : 'failed',
        parityOk,
        formatTypecheckParityStep(typecheckParity),
      ),
    )
    if (!parityOk) {
      return { repoRoot: root, optedIn: true, steps, ok: false }
    }
  } else {
    steps.push(step('typecheck-install-parity', 'skipped', true, 'no consumer-graph.json'))
  }

  for (const script of cfg.scripts) {
    const result = run('yarn', ['run', script], { cwd: root, env })
    const ok = result.status === 0
    steps.push(
      step(
        `yarn ${script}`,
        ok ? 'ok' : 'failed',
        ok,
        ok ? 'ok' : (result.stderr || result.stdout || 'script failed').trim().slice(0, 400),
      ),
    )
    if (!ok) {
      return { repoRoot: root, optedIn: true, steps, ok: false }
    }
  }

  const knipStep = runKnip(root, cfg.knip, cfg.knipConfig, run, env)
  steps.push(knipStep)
  if (!knipStep.ok) {
    return { repoRoot: root, optedIn: true, steps, ok: false }
  }

  for (const configRel of cfg.dependencyCruiserConfig) {
    const configAbs = join(root, configRel)
    if (!existsSync(configAbs)) continue
    const hasScript = existsSync(join(root, 'package.json'))
    const pkg = hasScript
      ? (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
          scripts?: Record<string, string>
        })
      : { scripts: {} }
    if (pkg.scripts?.['check:deps']) {
      continue
    }
    const result = run(
      'yarn',
      ['exec', 'dependency-cruiser', '--config', configRel, '.'],
      { cwd: root, env },
    )
    const ok = result.status === 0
    steps.push(
      step(
        `dependency-cruiser (${configRel})`,
        ok ? 'ok' : 'failed',
        ok,
        ok ? 'ok' : (result.stderr || result.stdout || 'depcruise failed').trim().slice(0, 400),
      ),
    )
    if (!ok) {
      return { repoRoot: root, optedIn: true, steps, ok: false }
    }
  }

  return { repoRoot: root, optedIn: true, steps, ok: steps.every((s) => s.ok) }
}

export function formatGraphCheckReport(report: GraphCheckReport): string {
  const lines = [`graph: ${report.repoRoot}`, `opted-in: ${report.optedIn}`]
  for (const s of report.steps) {
    const mark = s.status === 'skipped' ? '⏭' : s.ok ? '✅' : '❌'
    lines.push(`${mark} ${s.step}${s.detail ? `: ${s.detail}` : ''}`)
  }
  lines.push(report.ok ? '✅ graph ok' : '❌ graph failed')
  return lines.join('\n')
}

export type GraphSyncOptions = DepsSyncOptions

export function runGraphSync(options: GraphSyncOptions): GraphSyncReport {
  const anchor = resolve(options.cwd)
  const explicitPolicy = options.policyPath
    ? resolve(anchor, options.policyPath)
    : undefined
  const { path: policyPath, manifest } = loadDependencyPolicyForRepo(
    anchor,
    process.env,
    explicitPolicy,
  )

  const repoRoots = resolveDepsSyncRepos({ ...options, cwd: anchor })
  const repos: GraphSyncRepoReport[] = []

  for (const repoRoot of repoRoots) {
    try {
      const report = runGraphCheck(repoRoot, { policyGraph: manifest })
      repos.push({
        ...report,
        status: report.optedIn ? (report.ok ? 'ok' : 'error') : 'skipped',
      })
    } catch (err) {
      repos.push({
        repoRoot,
        optedIn: false,
        steps: [],
        ok: false,
        status: 'error',
        reason: err instanceof Error ? err.message : String(err),
      })
    }
  }

  return { policyPath, repos }
}

export function formatGraphSyncReport(report: GraphSyncReport): string {
  const lines = [`graph sync (${report.repos.length} repo(s))`]
  if (report.policyPath) lines.push(`policy: ${report.policyPath}`)
  for (const repo of report.repos) {
    lines.push(`\n${formatGraphCheckReport(repo)}`)
    if (repo.reason) lines.push(`error: ${repo.reason}`)
  }
  const failed = report.repos.some((r) => r.status === 'error')
  lines.push(failed ? '\n❌ graph sync failed' : '\n✅ graph sync ok')
  return lines.join('\n')
}