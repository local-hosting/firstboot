import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import type {
  DepAlignChange,
  DepAlignReport,
  DepAlignRepoReport,
  DependencyPolicyManifest,
  PolicyBlock,
} from '../types/dependency-policy.js'
import { POLICY_BLOCKS } from '../types/dependency-policy.js'
import { alignConsumerNpmResolutionsFile } from './consumer-npm-resolutions.js'

type PkgJson = {
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
  resolutions?: Record<string, string>
  overrides?: Record<string, string>
  workspaces?: string[] | { packages?: string[] }
}

function workspaceGlobRoots(repoRoot: string, pkg: PkgJson): string[] {
  const patterns: string[] = []
  if (Array.isArray(pkg.workspaces)) patterns.push(...pkg.workspaces)
  else if (pkg.workspaces?.packages) patterns.push(...pkg.workspaces.packages)

  const roots = new Set<string>()
  for (const pattern of patterns) {
    if (!pattern.includes('*')) {
      roots.add(resolve(repoRoot, pattern))
      continue
    }
    const base = pattern.split('*')[0]?.replace(/\/$/, '') ?? ''
    const parent = resolve(repoRoot, base || '.')
    if (!existsSync(parent)) continue
    for (const entry of readdirSync(parent, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const hit = join(parent, entry.name, 'package.json')
      if (existsSync(hit)) roots.add(join(parent, entry.name))
    }
  }

  if (roots.size === 0 && existsSync(join(repoRoot, 'packages'))) {
    for (const entry of readdirSync(join(repoRoot, 'packages'), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const hit = join(repoRoot, 'packages', entry.name, 'package.json')
      if (existsSync(hit)) roots.add(join(repoRoot, 'packages', entry.name))
    }
  }

  return [...roots]
}

export function listPackageJsonPaths(
  repoRoot: string,
  options: { includeWorkspaces?: boolean } = {},
): string[] {
  const rootPkg = join(repoRoot, 'package.json')
  if (!existsSync(rootPkg)) return []

  const paths = [rootPkg]
  if (!options.includeWorkspaces) return paths

  let pkg: PkgJson = {}
  try {
    pkg = JSON.parse(readFileSync(rootPkg, 'utf8')) as PkgJson
  } catch {
    return paths
  }

  for (const dir of workspaceGlobRoots(repoRoot, pkg)) {
    const pkgPath = join(dir, 'package.json')
    if (existsSync(pkgPath) && !paths.includes(pkgPath)) paths.push(pkgPath)
  }

  return paths
}

function blockAlwaysMerges(block: PolicyBlock): boolean {
  return block === 'resolutions' || block === 'overrides'
}

export function planAlignPackageJson(
  pkgPath: string,
  policy: DependencyPolicyManifest,
): DepAlignChange[] {
  const onlyIfPresent = policy.onlyIfPresent !== false
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as PkgJson
  const changes: DepAlignChange[] = []
  const file = pkgPath

  for (const block of POLICY_BLOCKS) {
    const desired = policy[block]
    if (!desired || Object.keys(desired).length === 0) continue

    const currentBlock = (pkg[block] ?? {}) as Record<string, string>

    for (const [name, after] of Object.entries(desired)) {
      if (!blockAlwaysMerges(block) && onlyIfPresent && currentBlock[name] === undefined) {
        continue
      }

      const before = currentBlock[name]
      if (before === after) continue

      if (!blockAlwaysMerges(block) && onlyIfPresent && before === undefined) {
        continue
      }

      changes.push({ file, block, package: name, before: before ?? '(missing)', after })
    }
  }

  return changes
}

export function applyAlignPackageJson(
  pkgPath: string,
  policy: DependencyPolicyManifest,
  changes: DepAlignChange[],
): void {
  if (changes.length === 0) return

  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as PkgJson
  const relChanges = changes.filter((c) => c.file === pkgPath)

  for (const change of relChanges) {
    const block = change.block
    const record = { ...(pkg[block] ?? {}) } as Record<string, string>
    record[change.package] = change.after
    pkg[block] = record
  }

  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
}

export function alignRepo(
  repoRoot: string,
  policy: DependencyPolicyManifest,
  options: { includeWorkspaces?: boolean; write?: boolean } = {},
): DepAlignRepoReport {
  const pkgPaths = listPackageJsonPaths(repoRoot, {
    includeWorkspaces: options.includeWorkspaces,
  })

  if (pkgPaths.length === 0) {
    return {
      repoRoot,
      status: 'skipped',
      reason: 'no package.json',
      changes: [],
    }
  }

  const changes: DepAlignChange[] = []
  const byFile = new Map<string, DepAlignChange[]>()

  for (const pkgPath of pkgPaths) {
    const planned = planAlignPackageJson(pkgPath, policy)
    if (planned.length === 0) continue
    byFile.set(pkgPath, planned)
    changes.push(...planned)
  }

  if (options.write) {
    for (const [pkgPath, fileChanges] of byFile) {
      applyAlignPackageJson(pkgPath, policy, fileChanges)
    }
  }

  const consumerPinChanges = alignConsumerNpmResolutionsFile(repoRoot, policy, {
    write: options.write,
  })
  changes.push(...consumerPinChanges)

  return {
    repoRoot,
    status: 'ok',
    changes,
  }
}

export function alignManyRepos(
  repoRoots: string[],
  policy: DependencyPolicyManifest,
  options: {
    includeWorkspaces?: boolean
    write?: boolean
    policyPath?: string | null
  } = {},
): DepAlignReport {
  const repos: DepAlignRepoReport[] = []

  for (const repoRoot of repoRoots) {
    try {
      repos.push(alignRepo(repoRoot, policy, options))
    } catch (err) {
      repos.push({
        repoRoot,
        status: 'error',
        reason: err instanceof Error ? err.message : String(err),
        changes: [],
      })
    }
  }

  return {
    policyPath: options.policyPath ?? null,
    repos,
  }
}

export function formatDepAlignReport(report: DepAlignReport, dryRun: boolean): string {
  const lines: string[] = []
  lines.push(
    dryRun
      ? 'foothold deps sync (dry-run — pass --write to apply)'
      : 'foothold deps sync (applied)',
  )
  if (report.policyPath) lines.push(`policy: ${report.policyPath}`)
  else lines.push('policy: (none — set desk .github/foothold/dependency-policy.json)')

  let total = 0
  for (const repo of report.repos) {
    if (repo.status === 'skipped') {
      lines.push(`⏭  ${repo.repoRoot} — ${repo.reason ?? 'skipped'}`)
      continue
    }
    if (repo.status === 'error') {
      lines.push(`❌ ${repo.repoRoot} — ${repo.reason ?? 'error'}`)
      continue
    }
    if (repo.changes.length === 0) {
      lines.push(`✅ ${repo.repoRoot} — already aligned`)
      continue
    }
    total += repo.changes.length
    const relRoot = repo.repoRoot
    lines.push(`📦 ${relRoot} (${repo.changes.length} change${repo.changes.length === 1 ? '' : 's'})`)
    for (const c of repo.changes) {
      const relFile =
        c.file === join(repo.repoRoot, 'package.json')
          ? 'package.json'
          : relative(repo.repoRoot, c.file)
      lines.push(`   ${relFile} [${c.block}] ${c.package}: ${c.before} → ${c.after}`)
    }
  }

  lines.push(`— ${total} change(s) across ${report.repos.length} repo(s)`)
  return lines.join('\n')
}