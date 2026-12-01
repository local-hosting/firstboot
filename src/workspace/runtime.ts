import type { SpawnSyncReturns } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ProveStepResult, WorkspaceRuntimeConfig } from '../types/workspace.js'
import { satisfiesVersion } from './semver-lite.js'

export type RuntimeRunCommand = (
  command: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv },
) => SpawnSyncReturns<string>

export type RuntimeProbe = {
  nodeVersion: string
  yarnVersion: string | null
  platform: NodeJS.Platform
  arch: string
}

export function readPackageRuntimeHints(repoRoot: string): WorkspaceRuntimeConfig {
  const pkgPath = join(repoRoot, 'package.json')
  if (!existsSync(pkgPath)) return {}
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
    engines?: { node?: string }
    packageManager?: string
  }
  const out: WorkspaceRuntimeConfig = {}
  if (pkg.engines?.node) out.node = pkg.engines.node
  if (pkg.packageManager) out.packageManager = pkg.packageManager
  return out
}

/** Workspace `runtime` wins; fill gaps from package.json engines / packageManager. */
export function mergeRuntimeConfig(
  fromWorkspace: WorkspaceRuntimeConfig | undefined,
  fromPackage: WorkspaceRuntimeConfig,
): WorkspaceRuntimeConfig | null {
  const merged: WorkspaceRuntimeConfig = {
    ...fromPackage,
    ...fromWorkspace,
  }
  if (
    !merged.node &&
    !merged.packageManager &&
    !merged.os &&
    !merged.arch
  ) {
    return null
  }
  return merged
}

export function probeRuntime(
  run: RuntimeRunCommand,
  cwd: string,
  env: NodeJS.ProcessEnv,
): RuntimeProbe {
  const yarn = run('yarn', ['--version'], { cwd, env })
  const yarnVersion =
    yarn.status === 0 ? (yarn.stdout || '').trim().split('\n').pop() || null : null
  return {
    nodeVersion: process.versions.node,
    yarnVersion,
    platform: process.platform,
    arch: process.arch,
  }
}

function matchesList(
  actual: string,
  expected: string | string[] | undefined,
): { ok: boolean; detail: string } | null {
  if (expected == null) return null
  const list = Array.isArray(expected) ? expected : [expected]
  const ok = list.includes(actual)
  return {
    ok,
    detail: ok
      ? `${actual}`
      : `got ${actual}, expected ${list.join(' | ')}`,
  }
}

export function checkRuntime(
  config: WorkspaceRuntimeConfig,
  probe: RuntimeProbe,
): ProveStepResult[] {
  const steps: ProveStepResult[] = []

  if (config.node) {
    const ok = satisfiesVersion(probe.nodeVersion, config.node)
    steps.push({
      step: 'runtime node',
      ok,
      detail: ok
        ? `${probe.nodeVersion} satisfies ${config.node}`
        : `${probe.nodeVersion} does not satisfy ${config.node}`,
    })
  }

  if (config.packageManager) {
    const expected = config.packageManager
    const name = expected.split('@')[0] ?? 'yarn'
    if (name !== 'yarn') {
      steps.push({
        step: 'runtime packageManager',
        ok: false,
        detail: `only yarn is checked today (got ${expected})`,
      })
    } else if (!probe.yarnVersion) {
      steps.push({
        step: 'runtime packageManager',
        ok: false,
        detail: `yarn not available; expected ${expected}`,
      })
    } else {
      const ok = satisfiesVersion(probe.yarnVersion, expected)
      steps.push({
        step: 'runtime packageManager',
        ok,
        detail: ok
          ? `yarn@${probe.yarnVersion} satisfies ${expected}`
          : `yarn@${probe.yarnVersion} does not satisfy ${expected}`,
      })
    }
  }

  const os = matchesList(probe.platform, config.os)
  if (os) {
    steps.push({ step: 'runtime os', ok: os.ok, detail: os.detail })
  }

  const arch = matchesList(probe.arch, config.arch)
  if (arch) {
    steps.push({ step: 'runtime arch', ok: arch.ok, detail: arch.detail })
  }

  return steps
}
