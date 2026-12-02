import { spawnSync, type SpawnSyncReturns } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { applyEnsureToProcess } from '../auth/ensure.js'
import { probeGitHubPackages } from '../auth/probe.js'
import { resolveRootFromEnv } from '../discovery/paths.js'
import { writeConsumerRegistryFiles } from '../npmrc/templates.js'
import type {
  CheckoutReport,
  DoctorReport,
  ProveStepResult,
  WorkspaceCheckout,
  WorkspaceProveConfig,
} from '../types/workspace.js'
import { runGraphCheck } from '../graph/check.js'
import { loadDependencyPolicyForRepo } from '../deps/policy.js'
import { resolveWorkspaceForRepo } from './load.js'
import {
  checkRuntime,
  mergeRuntimeConfig,
  probeRuntime,
  readPackageRuntimeHints,
} from './runtime.js'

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

function absoluteCheckoutPath(
  repoRoot: string,
  checkout: WorkspaceCheckout,
  env: NodeJS.ProcessEnv,
): string {
  return resolveRootFromEnv(env, checkout.rootEnv, checkout.path, repoRoot)
}

export function inspectCheckout(
  repoRoot: string,
  checkout: WorkspaceCheckout,
  env: NodeJS.ProcessEnv = process.env,
): CheckoutReport {
  const absolutePath = absoluteCheckoutPath(repoRoot, checkout, env)
  const required = checkout.required !== false
  const marker = checkout.marker ?? 'package.json'

  if (!existsSync(absolutePath)) {
    return {
      id: checkout.id,
      path: checkout.path,
      absolutePath,
      status: 'missing',
      required,
      repo: checkout.repo,
      ref: checkout.ref,
      marker,
      message: `missing checkout at ${checkout.path}`,
    }
  }

  const markerPath = resolve(absolutePath, marker)
  if (!existsSync(markerPath)) {
    return {
      id: checkout.id,
      path: checkout.path,
      absolutePath,
      status: 'marker-missing',
      required,
      repo: checkout.repo,
      ref: checkout.ref,
      marker,
      message: `checkout present but marker missing: ${marker}`,
    }
  }

  return {
    id: checkout.id,
    path: checkout.path,
    absolutePath,
    status: 'ok',
    required,
    repo: checkout.repo,
    ref: checkout.ref,
    marker,
    message: 'ok',
  }
}

export function cloneCheckout(
  repoRoot: string,
  checkout: WorkspaceCheckout,
  env: NodeJS.ProcessEnv,
  run: RunCommand = defaultRunCommand,
): { ok: boolean; detail: string } {
  if (!checkout.repo) {
    return {
      ok: false,
      detail: `${checkout.id}: no repo URL (add repo to consumer-workspace.json)`,
    }
  }

  const absolutePath = absoluteCheckoutPath(repoRoot, checkout, env)
  if (existsSync(absolutePath)) {
    return { ok: true, detail: `${checkout.id}: already present` }
  }

  mkdirSync(dirname(absolutePath), { recursive: true })
  const args = ['clone']
  if (checkout.ref) {
    args.push('--branch', checkout.ref, '--single-branch')
  }
  args.push(checkout.repo, absolutePath)

  const result = run('git', args, { cwd: repoRoot, env })
  if (result.status !== 0) {
    const err = (result.stderr || result.stdout || '').trim()
    return {
      ok: false,
      detail: `${checkout.id}: git clone failed${err ? `: ${err}` : ''}`,
    }
  }
  return { ok: true, detail: `${checkout.id}: cloned → ${checkout.path}` }
}

async function runProveSteps(
  repoRoot: string,
  prove: WorkspaceProveConfig,
  env: NodeJS.ProcessEnv,
  run: RunCommand,
): Promise<ProveStepResult[]> {
  const steps: ProveStepResult[] = []
  const ensureOn = prove.ensure !== false
  const writeOn = prove.writeCheck !== false
  const probeOn = prove.probe !== false

  if (ensureOn) {
    const result = applyEnsureToProcess(env)
    steps.push({
      step: 'ensure',
      ok: result.ok,
      detail: result.ok ? 'token ok' : result.message,
    })
    if (!result.ok) return steps
  }

  if (writeOn) {
    try {
      writeConsumerRegistryFiles({ repoRoot, check: true })
      steps.push({ step: 'write --check', ok: true, detail: 'registry files match' })
    } catch (err) {
      steps.push({
        step: 'write --check',
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
      })
      return steps
    }
  }

  if (probeOn) {
    const probe = await probeGitHubPackages(repoRoot, env)
    steps.push({
      step: 'probe',
      ok: probe.ok,
      detail: probe.message ?? (probe.ok ? 'ok' : 'probe failed'),
    })
    if (!probe.ok) return steps
  }

  const deskPolicy = loadDependencyPolicyForRepo(repoRoot, env).manifest
  const graphProve =
    prove.graph === true ||
    (prove.graph !== false && deskPolicy?.graph?.proveDefault === true)
  if (graphProve) {
    const graph = runGraphCheck(repoRoot, { policyGraph: deskPolicy, run, env })
    steps.push({
      step: 'graph',
      ok: graph.ok,
      detail: graph.ok
        ? graph.optedIn
          ? 'ok'
          : 'skipped (opt in with consumer-graph.json)'
        : graph.steps.find((s) => !s.ok)?.detail ?? 'graph failed',
    })
    if (!graph.ok) return steps
  }

  if (prove.install) {
    const install = run('yarn', ['install'], { cwd: repoRoot, env })
    steps.push({
      step: 'yarn install',
      ok: install.status === 0,
      detail:
        install.status === 0
          ? 'ok'
          : (install.stderr || install.stdout || 'install failed').trim(),
    })
    if (install.status !== 0) return steps
  }

  for (const script of prove.scripts ?? []) {
    const runResult = run('yarn', ['run', script], { cwd: repoRoot, env })
    steps.push({
      step: `yarn ${script}`,
      ok: runResult.status === 0,
      detail:
        runResult.status === 0
          ? 'ok'
          : (runResult.stderr || runResult.stdout || 'script failed').trim().slice(0, 500),
    })
    if (runResult.status !== 0) return steps
  }

  return steps
}

export type DoctorOptions = {
  repoRoot?: string
  env?: NodeJS.ProcessEnv
  clone?: boolean
  prove?: boolean
  workspacePath?: string
  runCommand?: RunCommand
}

export async function runDoctor(options: DoctorOptions = {}): Promise<DoctorReport> {
  const repoRoot = resolve(options.repoRoot ?? process.cwd())
  const env = { ...(options.env ?? process.env) }
  const run = options.runCommand ?? defaultRunCommand

  const resolved = resolveWorkspaceForRepo(repoRoot, env, options.workspacePath)
  if (!resolved) {
    return {
      repoRoot,
      workspacePath: null,
      derivedFromScopes: false,
      checkouts: [],
      cloned: [],
      runtime: [],
      prove: [],
      ok: false,
    }
  }

  const runtimeCfg = mergeRuntimeConfig(
    resolved.manifest.runtime,
    readPackageRuntimeHints(repoRoot),
  )
  const runtime = runtimeCfg
    ? checkRuntime(runtimeCfg, probeRuntime(run, repoRoot, env))
    : []
  const runtimeOk = runtime.every((r) => r.ok)

  const cloned: string[] = []
  let checkouts = resolved.manifest.checkouts.map((c) =>
    inspectCheckout(repoRoot, c, env),
  )

  if (options.clone) {
    for (const checkout of resolved.manifest.checkouts) {
      const report = checkouts.find((c) => c.id === checkout.id)
      if (report?.status !== 'missing') continue
      const result = cloneCheckout(repoRoot, checkout, env, run)
      if (result.ok && result.detail.includes('cloned')) {
        cloned.push(checkout.id)
      }
      if (!result.ok) {
        // keep missing status; message updated below after re-inspect
        report!.message = result.detail
        continue
      }
    }
    checkouts = resolved.manifest.checkouts.map((c) => inspectCheckout(repoRoot, c, env))
  }

  const layoutOk = checkouts.every((c) => c.status === 'ok' || !c.required)

  let prove: ProveStepResult[] = []
  if (options.prove) {
    const proveCfg = resolved.manifest.prove ?? {
      ensure: true,
      writeCheck: true,
      probe: true,
    }
    prove = await runProveSteps(repoRoot, proveCfg, env, run)
  }

  const proveOk = prove.every((p) => p.ok)
  const ok = runtimeOk && layoutOk && (!options.prove || proveOk)

  return {
    repoRoot,
    workspacePath: resolved.workspacePath,
    derivedFromScopes: resolved.derivedFromScopes,
    checkouts,
    cloned,
    runtime,
    prove,
    ok,
  }
}

export function formatDoctorReport(report: DoctorReport): string {
  const lines: string[] = []
  const source = report.workspacePath
    ? report.workspacePath
    : report.derivedFromScopes
      ? 'derived from consumer-scopes.json'
      : 'no workspace or scopes'
  lines.push(`doctor: ${report.repoRoot}`)
  lines.push(`source: ${source}`)

  if (report.checkouts.length === 0) {
    lines.push('no checkouts configured (add consumer-workspace.json or sibling roots in consumer-scopes.json)')
  }

  for (const step of report.runtime) {
    lines.push(
      `${step.ok ? '✅' : '❌'} ${step.step}${step.detail ? `: ${step.detail}` : ''}`,
    )
  }

  for (const c of report.checkouts) {
    const mark =
      c.status === 'ok' ? '✅' : c.required ? '❌' : '⚠️'
    lines.push(`${mark} ${c.id} (${c.path}): ${c.message}`)
  }

  for (const id of report.cloned) {
    lines.push(`📥 cloned ${id}`)
  }

  for (const step of report.prove) {
    lines.push(`${step.ok ? '✅' : '❌'} prove ${step.step}${step.detail ? `: ${step.detail}` : ''}`)
  }

  lines.push(report.ok ? '✅ doctor ok' : '❌ doctor failed')
  return lines.join('\n')
}
