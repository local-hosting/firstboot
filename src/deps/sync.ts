import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { resolveDeskRepoRoots } from '../config/desk.js'
import { alignManyRepos, formatDepAlignReport } from './align.js'
import { loadDependencyPolicyForRepo, loadDependencyPolicyManifest } from './policy.js'
import type { DepAlignReport } from '../types/dependency-policy.js'

export type DepsSyncOptions = {
  cwd: string
  policyPath?: string
  scanConfigPath?: string
  parent?: string
  depth?: number
  includeWorkspaces?: boolean
  write?: boolean
}

export function resolveDepsSyncRepos(options: DepsSyncOptions): string[] {
  const { repoRoots } = resolveDeskRepoRoots(options.cwd, {
    orgScanConfigPath: options.scanConfigPath,
    parent: options.parent,
    depth: options.depth,
  })
  return repoRoots
}

export function runDepsSync(options: DepsSyncOptions): DepAlignReport {
  const anchor = resolve(options.cwd)
  const explicitPolicy = options.policyPath
    ? resolve(anchor, options.policyPath)
    : undefined
  const explicitScanConfig = options.scanConfigPath
    ? resolve(anchor, options.scanConfigPath)
    : undefined

  const { path: policyPath, manifest } = loadDependencyPolicyForRepo(
    anchor,
    process.env,
    explicitPolicy,
  )

  if (explicitPolicy && !existsSync(explicitPolicy)) {
    throw new Error(`policy file missing: ${explicitPolicy}`)
  }

  const policy =
    explicitPolicy != null
      ? loadDependencyPolicyManifest(explicitPolicy)
      : manifest

  const resolvedPolicyPath = explicitPolicy ?? policyPath

  if (!policy || !resolvedPolicyPath) {
    throw new Error(
      'dependency policy not found — add desk .github/foothold/dependency-policy.json or set FOOTHOLD_DEPS_POLICY_PATH',
    )
  }

  const repoRoots = resolveDepsSyncRepos({
    ...options,
    scanConfigPath: explicitScanConfig,
    parent: options.parent ? resolve(anchor, options.parent) : undefined,
  })
  return alignManyRepos(repoRoots, policy, {
    includeWorkspaces: options.includeWorkspaces,
    write: options.write,
    policyPath: resolvedPolicyPath,
  })
}

export { formatDepAlignReport }