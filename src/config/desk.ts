import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { readConsumerInstallConfig } from './paths.js'
import { resolveOrgScanConfigPath } from './paths.js'
import { resolveRootsFromConfig } from '../scan/config.js'
import { discoverGitRepos } from '../scan/leaks.js'

const DESK_MARKERS = [
  'consumer-scopes.json',
  'org-scan.json',
  'dependency-policy.json',
] as const

/** Directory containing desk foothold policy (`.github/foothold` or `foothold/`). */
export function findDeskFootholdDir(
  repoRoot: string,
  maxLevels = 12,
): string | null {
  let dir = resolve(repoRoot)
  for (let i = 0; i < maxLevels; i++) {
    for (const rel of ['.github/foothold', 'foothold']) {
      const desk = join(dir, rel)
      if (DESK_MARKERS.some((name) => existsSync(join(desk, name)))) {
        return desk
      }
    }
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return null
}

export function resolveDeskRepoRoots(
  anchor: string,
  options: {
    orgScanConfigPath?: string | null
    parent?: string
    depth?: number
  } = {},
): { repoRoots: string[]; orgScanConfigPath: string | null } {
  if (options.orgScanConfigPath) {
    const { repoRoots } = resolveRootsFromConfig(options.orgScanConfigPath)
    return { repoRoots, orgScanConfigPath: options.orgScanConfigPath }
  }

  if (options.parent) {
    const depth = options.depth ?? 1
    const parent = resolve(anchor, options.parent)
    return {
      repoRoots: discoverGitRepos(parent, depth),
      orgScanConfigPath: null,
    }
  }

  const discovered = resolveOrgScanConfigPath(anchor, process.env)
  if (discovered) {
    const { repoRoots } = resolveRootsFromConfig(discovered)
    return { repoRoots, orgScanConfigPath: discovered }
  }

  const desk = findDeskFootholdDir(anchor)
  if (desk) {
    const parent = dirname(desk)
    const repoRoots = discoverGitRepos(parent, 1)
    if (repoRoots.length > 0) {
      return { repoRoots, orgScanConfigPath: null }
    }
  }

  return { repoRoots: [resolve(anchor)], orgScanConfigPath: null }
}

const SHADOW_PATHS = [
  'consumer-scopes.json',
  'tooling/consumer-scopes.json',
  'config/consumer-scopes.json',
  'dependency-policy.json',
  'tooling/dependency-policy.json',
  'org-scan.json',
] as const

export type ConfigShadowReport = {
  repoRoot: string
  deskDir: string | null
  warnings: string[]
}

export function auditRepoConfigShadowing(repoRoot: string): ConfigShadowReport {
  const deskDir = findDeskFootholdDir(repoRoot)
  const warnings: string[] = []

  if (!deskDir) {
    return { repoRoot, deskDir: null, warnings }
  }

  for (const rel of SHADOW_PATHS) {
    if (existsSync(join(repoRoot, rel))) {
      warnings.push(`redundant ${rel} — desk SSoT: ${deskDir}`)
    }
  }

  const pkg = readConsumerInstallConfig(repoRoot)
  if (pkg.consumerInstall?.manifest) {
    warnings.push(
      'remove package.json consumerInstall.manifest (scopes resolve via desk walk-up)',
    )
  }
  if (pkg.devRegistry?.manifest) {
    warnings.push('remove package.json devRegistry (retired — use foothold write + desk scopes)')
  }

  return { repoRoot, deskDir, warnings }
}

export function formatConfigShadowReport(reports: ConfigShadowReport[]): string {
  const withWarnings = reports.filter((r) => r.warnings.length > 0)
  if (withWarnings.length === 0) {
    return `✅ No per-repo config shadows (${reports.length} repo(s); desk walk-up is enough)`
  }

  const lines: string[] = ['Per-repo foothold files override desk policy — remove them:']
  for (const r of withWarnings) {
    lines.push(`\n${r.repoRoot}`)
    for (const w of r.warnings) lines.push(`  • ${w}`)
  }
  lines.push(`\n— ${withWarnings.length} repo(s) with redundant config`)
  return lines.join('\n')
}