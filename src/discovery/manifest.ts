import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { resolveConsumerScopesPath, bundledExampleManifestPath } from '../config/paths.js'
import type {
  ConsumerScopesManifest,
  MonorepoConfig,
  PackageOverrideConfig,
} from '../types/consumer-scopes.js'
import {
  parseScopedPackageName,
  resolvePackageRootFromOrgLayout,
  resolveRootFromEnv,
} from './paths.js'
import type { ScopeConfig } from '../types/consumer-scopes.js'

const EMPTY_MANIFEST: ConsumerScopesManifest = { scopes: {} }

const PUBLIC_NPM_REGISTRIES = new Set([
  'https://registry.npmjs.org',
  'https://registry.npmjs.com',
])

export function scopeRegistryIsPublicNpm(registry: string | undefined): boolean {
  if (!registry) return false
  const norm = registry.trim().replace(/\/+$/, '')
  return PUBLIC_NPM_REGISTRIES.has(norm)
}

export function scopeSkipsSiblingInstall(scopeCfg: ScopeConfig): boolean {
  if (scopeCfg.siblingInstall === false) return true
  const hasMonorepos = (scopeCfg.monorepos?.length ?? 0) > 0
  const hasOverrides =
    scopeCfg.packages !== undefined && Object.keys(scopeCfg.packages).length > 0
  if (hasMonorepos || hasOverrides) return false
  return scopeRegistryIsPublicNpm(scopeCfg.registry)
}

export function loadConsumerScopesManifest(path: string): ConsumerScopesManifest {
  return JSON.parse(readFileSync(path, 'utf8')) as ConsumerScopesManifest
}

export function loadConsumerScopesForRepo(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  explicitPath?: string,
): ConsumerScopesManifest | null {
  const path = resolveConsumerScopesPath(repoRoot, env, explicitPath)
  if (!path) return null
  return loadConsumerScopesManifest(path)
}

/** @deprecated Bundled example only — use loadConsumerScopesForRepo */
export function defaultManifestPath(): string {
  return bundledExampleManifestPath()
}

export function listDeclaredScopedDeps(repoRoot: string): string[] {
  const pkgPath = join(repoRoot, 'package.json')
  if (!existsSync(pkgPath)) return []
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
    optionalDependencies?: Record<string, string>
  }
  const names = new Set<string>()
  for (const block of [pkg.dependencies, pkg.devDependencies, pkg.optionalDependencies]) {
    if (!block) continue
    for (const name of Object.keys(block)) {
      if (name.startsWith('@')) names.add(name)
    }
  }
  return [...names].sort()
}

function discoverMonorepoPackages(monorepoRoot: string): Record<string, string> {
  const packagesDir = join(monorepoRoot, 'packages')
  if (!existsSync(packagesDir)) return {}
  const map: Record<string, string> = {}
  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const rel = join('packages', entry.name)
    if (existsSync(join(monorepoRoot, rel, 'package.json'))) {
      map[entry.name] = rel
    }
  }
  return map
}

function monorepoRoot(
  repoRoot: string,
  mono: MonorepoConfig,
  env: NodeJS.ProcessEnv,
): string | null {
  const root = resolveRootFromEnv(env, mono.rootEnv, mono.defaultRoot, repoRoot)
  const marker = mono.marker ?? 'package.json'
  if (!existsSync(join(root, marker))) return null
  return root
}

function resolveFromMonorepo(
  repoRoot: string,
  mono: MonorepoConfig,
  shortName: string,
  env: NodeJS.ProcessEnv,
): string | null {
  const root = monorepoRoot(repoRoot, mono, env)
  if (!root) return null

  const packages = mono.packages ?? (mono.discoverPackages ? discoverMonorepoPackages(root) : {})
  const rel = packages[shortName]
  if (!rel) return null

  const abs = join(root, rel)
  if (!existsSync(join(abs, 'package.json'))) return null
  return abs
}

function resolvePackageOverride(
  repoRoot: string,
  cfg: PackageOverrideConfig,
  env: NodeJS.ProcessEnv,
): string | null {
  if (cfg.skipEnv && env[cfg.skipEnv] === '1') return null
  if (!cfg.defaultRoot) return null

  const root = resolveRootFromEnv(env, cfg.rootEnv, cfg.defaultRoot, repoRoot)
  const installPath = cfg.installPath ?? '.'
  const abs = join(root, installPath)
  const marker = cfg.marker ?? 'package.json'
  if (!existsSync(join(abs, marker))) return null

  if (cfg.requireBuilt && !existsSync(join(abs, cfg.requireBuilt))) return null
  return abs
}

export function resolveSiblingInstallPath(
  repoRoot: string,
  packageName: string,
  manifest: ConsumerScopesManifest,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const parsed = parseScopedPackageName(packageName)
  if (!parsed) return null

  const scopeCfg = manifest.scopes[parsed.scope]
  if (!scopeCfg) return null

  const override = scopeCfg.packages?.[parsed.shortName]
  if (override) {
    return resolvePackageOverride(repoRoot, override, env)
  }

  for (const mono of scopeCfg.monorepos ?? []) {
    const path = resolveFromMonorepo(repoRoot, mono, parsed.shortName, env)
    if (path) return path
  }

  if (scopeSkipsSiblingInstall(scopeCfg)) {
    return null
  }

  // Sibling git repos under an org folder (not a packages/* monorepo).
  return resolvePackageRootFromOrgLayout(repoRoot, packageName)
}

export function isRegistryOnly(manifest: ConsumerScopesManifest, env: NodeJS.ProcessEnv): boolean {
  for (const key of manifest.registryOnlyEnv ?? []) {
    if (key === 'GITHUB_ACTIONS' && env.GITHUB_ACTIONS === 'true') return true
    if (env[key] === '1' || env[key] === 'true') return true
  }
  return false
}

export function scopePatternFromManifest(manifest: ConsumerScopesManifest): RegExp | null {
  const scopes = Object.keys(manifest.scopes)
  if (scopes.length === 0) return null
  const inner = scopes.map((s) => s.replace(/^@/, '')).join('|')
  return new RegExp(`^@(?:${inner})/[^/]+$`, 'u')
}

export function manifestOrEmpty(manifest: ConsumerScopesManifest | null): ConsumerScopesManifest {
  return manifest ?? EMPTY_MANIFEST
}