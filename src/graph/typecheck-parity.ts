import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import type { ResolvedGraphConfig } from './discover.js'
import type { ConsumerGraphManifest, TypecheckParityPolicy } from '../types/graph-policy.js'
import { loadConsumerGraphManifest, resolveConsumerGraphPath } from './discover.js'

const DEFAULT_VITEST_CONFIGS = [
  'conf/vitest.config.ts',
  'vitest.config.ts',
  'config/vitest.config.ts',
] as const

const DEFAULT_TSCONFIG_BASE = [
  'conf/tsconfig.base.json',
  'tsconfig.base.json',
  'config/tsconfig.base.json',
] as const

const SCOPED_PKG_RE = /^@[\w.-]+\/[\w.-]+/

/** CI / Railway registry-only installs — sibling `packageRoots` paths are not on disk. */
export function isRegistryOnlyConsumerEnv(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (env.CONSUMER_REGISTRY_ONLY === '1') return true
  if (env.GITHUB_ACTIONS === 'true') return true
  return false
}

export type TypecheckParityViolation = {
  code: 'vitest-alias-unwired' | 'package-root-missing' | 'package-root-path-missing'
  package: string
  detail: string
}

export type TypecheckParityWarning = {
  code: 'redundant-tsconfig-path'
  package: string
  detail: string
}

export type TypecheckParityReport = {
  ok: boolean
  vitestPackages: string[]
  tsconfigPackages: string[]
  violations: TypecheckParityViolation[]
  warnings: TypecheckParityWarning[]
}

function normalizePackageSpecifier(spec: string): string | null {
  const bare = spec.replace(/\/\*$/, '').trim()
  if (!SCOPED_PKG_RE.test(bare)) return null
  return bare
}

function mergePolicy(
  manifest: ConsumerGraphManifest | null,
): Required<
    Pick<TypecheckParityPolicy, 'enabled' | 'redundantTsconfigPaths' | 'requireNodeModules'>
  > &
  Pick<TypecheckParityPolicy, 'vitestConfig' | 'tsconfig' | 'vitestAliasOnly'> {
  const policy = manifest?.typecheckParity ?? {}
  return {
    enabled: policy.enabled ?? true,
    redundantTsconfigPaths: policy.redundantTsconfigPaths ?? 'warn',
    requireNodeModules: policy.requireNodeModules ?? true,
    vitestAliasOnly: policy.vitestAliasOnly ?? [],
    vitestConfig: policy.vitestConfig,
    tsconfig: policy.tsconfig,
  }
}

function resolveConfigFiles(
  repoRoot: string,
  rels: string[] | undefined,
  defaults: readonly string[],
): string[] {
  const candidates = rels?.length ? rels : [...defaults]
  return candidates
    .map((rel) => resolve(repoRoot, rel))
    .filter((path) => existsSync(path))
}

export function readTsconfigPathKeys(repoRoot: string, tsconfigFiles?: string[]): string[] {
  const files = resolveConfigFiles(repoRoot, tsconfigFiles, DEFAULT_TSCONFIG_BASE)
  const keys = new Set<string>()
  for (const file of files) {
    let json: { compilerOptions?: { paths?: Record<string, string | string[]> } }
    try {
      json = JSON.parse(readFileSync(file, 'utf8')) as typeof json
    } catch {
      continue
    }
    const paths = json.compilerOptions?.paths ?? {}
    for (const key of Object.keys(paths)) {
      const normalized = normalizePackageSpecifier(key)
      if (normalized) keys.add(normalized)
    }
  }
  return [...keys].sort()
}

function extractVitestScopedPackages(repoRoot: string, vitestFiles?: string[]): string[] {
  const files = resolveConfigFiles(repoRoot, vitestFiles, DEFAULT_VITEST_CONFIGS)
  const found = new Set<string>()
  const patterns = [
    /find:\s*['"](@[^'"]+)['"]/g,
    /find:\s*\/(\^@[^/]+)\\\/[^/]+\//g,
    /['"](@[\w.-]+\/[\w.-]+)['"]\s*:/g,
    /['"](@[\w.-]+\/[\w.-]+)['"]/g,
  ]
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    for (const re of patterns) {
      re.lastIndex = 0
      let match: RegExpExecArray | null
      while ((match = re.exec(text)) !== null) {
        const pkg = normalizePackageSpecifier(match[1]!)
        if (pkg) found.add(pkg)
      }
    }
  }
  return [...found].sort()
}

function workspacePackageNames(repoRoot: string): Set<string> {
  const names = new Set<string>()
  const pkgPath = join(repoRoot, 'package.json')
  if (!existsSync(pkgPath)) return names
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
    workspaces?: string[] | { packages?: string[] }
  }
  const patterns: string[] = Array.isArray(pkg.workspaces)
    ? pkg.workspaces
    : (pkg.workspaces?.packages ?? [])
  for (const pattern of patterns) {
    const base = pattern.replace(/\/?\*$/, '').replace(/\/\*\*$/, '')
    const abs = join(repoRoot, base)
    if (!existsSync(abs)) continue
    let entries: string[] = []
    try {
      entries = readdirSync(abs, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => join(abs, d.name))
    } catch {
      continue
    }
    if (entries.length === 0 && existsSync(join(abs, 'package.json'))) {
      entries = [abs]
    }
    for (const dir of entries) {
      const child = join(dir, 'package.json')
      if (!existsSync(child)) continue
      try {
        const childPkg = JSON.parse(readFileSync(child, 'utf8')) as { name?: string }
        if (childPkg.name) names.add(childPkg.name)
      } catch {
        // skip
      }
    }
  }
  return names
}

function nodeModulesPackageExists(repoRoot: string, packageName: string): boolean {
  const [scope, name] = packageName.split('/')
  if (!scope?.startsWith('@') || !name) return false
  return existsSync(join(repoRoot, 'node_modules', scope, name))
}

export function checkTypecheckInstallParity(
  repoRoot: string,
  graphCfg: ResolvedGraphConfig,
  manifest?: ConsumerGraphManifest | null,
): TypecheckParityReport {
  const root = resolve(repoRoot)
  const graphPath = resolveConsumerGraphPath(root)
  const loaded =
    manifest ?? (graphPath ? loadConsumerGraphManifest(graphPath) : null)
  const policy = mergePolicy(loaded)

  const vitestPackages = extractVitestScopedPackages(root, policy.vitestConfig)
  const tsconfigPackages = readTsconfigPathKeys(root, policy.tsconfig)
  const violations: TypecheckParityViolation[] = []
  const warnings: TypecheckParityWarning[] = []

  if (!policy.enabled) {
    return { ok: true, vitestPackages, tsconfigPackages, violations, warnings }
  }

  const packageRoots = graphCfg.packageRoots
  const workspaceNames = workspacePackageNames(root)
  const vitestAliasOnly = new Set(policy.vitestAliasOnly)
  const required = new Set<string>([
    ...vitestPackages,
    ...Object.keys(packageRoots),
  ])

  for (const pkg of required) {
    if (workspaceNames.has(pkg)) continue
    const rootPath = packageRoots[pkg]
    if (rootPath) {
      if (!existsSync(rootPath) && !isRegistryOnlyConsumerEnv()) {
        violations.push({
          code: 'package-root-path-missing',
          package: pkg,
          detail: `consumer-graph packageRoots points at missing path ${rootPath}`,
        })
      }
      if (
        policy.requireNodeModules &&
        !vitestAliasOnly.has(pkg) &&
        !nodeModulesPackageExists(root, pkg)
      ) {
        violations.push({
          code: 'package-root-missing',
          package: pkg,
          detail:
            'not in node_modules — run foothold consumer-install (avoid tsconfig path shims)',
        })
      }
      if (
        policy.redundantTsconfigPaths !== 'ignore' &&
        tsconfigPackages.includes(pkg)
      ) {
        warnings.push({
          code: 'redundant-tsconfig-path',
          package: pkg,
          detail:
            'tsconfig paths duplicates consumer-graph packageRoots; remove paths and rely on install',
        })
      }
      continue
    }

    if (vitestPackages.includes(pkg)) {
      violations.push({
        code: 'vitest-alias-unwired',
        package: pkg,
        detail:
          'Vitest resolves this package but consumer-graph packageRoots has no entry (and it is not a workspace package)',
      })
    }
  }

  const ok =
    violations.length === 0 &&
    (policy.redundantTsconfigPaths === 'fail'
      ? warnings.length === 0
      : true)

  return { ok, vitestPackages, tsconfigPackages, violations, warnings }
}

export function formatTypecheckParityViolations(report: TypecheckParityReport): string {
  const lines: string[] = []
  for (const v of report.violations) {
    lines.push(`${v.package}: ${v.detail}`)
  }
  for (const w of report.warnings) {
    lines.push(`warn ${w.package}: ${w.detail}`)
  }
  return lines.join('\n')
}

export function formatTypecheckParityStep(report: TypecheckParityReport): string {
  if (report.violations.length === 0 && report.warnings.length === 0) {
    const count = report.vitestPackages.length
    return count > 0 ? `${count} vitest package(s) wired` : 'no vitest scoped aliases'
  }
  return formatTypecheckParityViolations(report).slice(0, 500)
}