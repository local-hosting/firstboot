import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { createEphemeralRegistryAuth } from '../auth/ephemeral.js'
import { ensureGitHubPackagesAuth } from '../auth/ensure.js'
import {
  isRegistryOnly,
  listDeclaredScopedDeps,
  loadConsumerScopesForRepo,
  resolveSiblingInstallPath,
  scopeSkipsSiblingInstall,
} from '../discovery/manifest.js'
import {
  parseScopedPackageName,
  resolvePackageRootFromOrgLayout,
} from '../discovery/paths.js'
import type { ConsumerScopesManifest } from '../types/consumer-scopes.js'
import { runConsumerInstall } from './consumer-install.js'
import {
  planAllSiblingPortals,
  runPortalsApply,
  runPortalsRestore,
} from './ephemeral-portals.js'
import { runYarnCli } from './yarn-cli.js'

const DEP_BLOCKS = ['dependencies', 'devDependencies', 'optionalDependencies', 'resolutions'] as const

type PkgJson = {
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
  resolutions?: Record<string, string>
}

export type SiblingPortalPlan = {
  packageName: string
  absolutePath: string
  portalSpec: string
  previousSpec: string
  block: (typeof DEP_BLOCKS)[number]
}

function isAlreadyLocalSpec(spec: string): boolean {
  return (
    spec.startsWith('portal:') ||
    spec.startsWith('link:') ||
    spec.startsWith('workspace:') ||
    spec.startsWith('file:')
  )
}

function toPortalSpec(repoRoot: string, absolutePath: string): string {
  let rel = relative(repoRoot, absolutePath).replace(/\\/g, '/')
  if (!rel || rel === '.') return 'portal:.'
  if (!rel.startsWith('.')) rel = `./${rel}`
  return `portal:${rel}`
}

/**
 * Prefer manifest overrides/checkouts; always fall back to org-folder layout
 * even when there is no consumer-scopes.json (sibling git repos).
 */
export function resolveSiblingForInstall(
  repoRoot: string,
  packageName: string,
  manifest: ConsumerScopesManifest | null,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  if (manifest && isRegistryOnly(manifest, env)) return null

  if (manifest) {
    const viaManifest = resolveSiblingInstallPath(repoRoot, packageName, manifest, env)
    if (viaManifest) return viaManifest

    const parsed = parseScopedPackageName(packageName)
    if (parsed) {
      const scopeCfg = manifest.scopes[parsed.scope]
      if (scopeCfg && scopeSkipsSiblingInstall(scopeCfg)) {
        return null
      }
    }
  }

  return resolvePackageRootFromOrgLayout(repoRoot, packageName)
}

export function planSiblingPortals(
  repoRoot: string,
  pkg: PkgJson,
  options: {
    manifest?: ConsumerScopesManifest | null
    env?: NodeJS.ProcessEnv
  } = {},
): SiblingPortalPlan[] {
  const env = options.env ?? process.env
  const manifest =
    options.manifest === undefined
      ? loadConsumerScopesForRepo(repoRoot, env)
      : options.manifest

  if (manifest && isRegistryOnly(manifest, env)) return []

  const plans: SiblingPortalPlan[] = []
  const seen = new Set<string>()

  for (const block of DEP_BLOCKS) {
    const deps = pkg[block]
    if (!deps) continue
    for (const [packageName, previousSpec] of Object.entries(deps)) {
      if (!packageName.startsWith('@')) continue
      if (isAlreadyLocalSpec(previousSpec)) continue
      if (seen.has(packageName)) continue

      const absolutePath = resolveSiblingForInstall(repoRoot, packageName, manifest, env)
      if (!absolutePath) continue

      seen.add(packageName)
      plans.push({
        packageName,
        absolutePath,
        portalSpec: toPortalSpec(repoRoot, absolutePath),
        previousSpec,
        block,
      })
    }
  }

  return plans
}

export function applySiblingPortals(pkg: PkgJson, plans: SiblingPortalPlan[]): PkgJson {
  const next: PkgJson = {
    ...pkg,
    dependencies: pkg.dependencies ? { ...pkg.dependencies } : undefined,
    devDependencies: pkg.devDependencies ? { ...pkg.devDependencies } : undefined,
    optionalDependencies: pkg.optionalDependencies
      ? { ...pkg.optionalDependencies }
      : undefined,
    resolutions: pkg.resolutions ? { ...pkg.resolutions } : undefined,
  }

  for (const plan of plans) {
    for (const block of DEP_BLOCKS) {
      const deps = next[block]
      if (!deps || !(plan.packageName in deps)) continue
      if (isAlreadyLocalSpec(deps[plan.packageName]!)) continue
      deps[plan.packageName] = plan.portalSpec
    }
  }
  return next
}

export type FootholdInstallOptions = {
  repoRoot?: string
  yarnArgs?: string[]
  dryRun?: boolean
  env?: NodeJS.ProcessEnv
  quiet?: boolean
  /** Skip auth ensure (tests). */
  skipEnsure?: boolean
  ensureAuth?: () => { ok: boolean; token?: string | null; message?: string }
  runYarn?: (args: string[], cwd: string, env: NodeJS.ProcessEnv) => number
}

export type FootholdInstallResult = {
  status: number
  plans: SiblingPortalPlan[]
  restored: boolean
}

function defaultRunYarn(args: string[], cwd: string, env: NodeJS.ProcessEnv): number {
  return runYarnCli(args, cwd, env).status ?? 1
}

/**
 * Install with local sibling git checkouts as Yarn `portal:` for this run only.
 * Restores package.json afterward so committed manifests stay on semver.
 */
export function runFootholdInstall(
  options: FootholdInstallOptions = {},
): FootholdInstallResult {
  const repoRoot = resolve(options.repoRoot ?? process.cwd())
  const env = options.env ?? process.env
  const log = options.quiet
    ? () => {}
    : (msg: string) => {
        console.log(msg)
      }

  const pkgPath = resolve(repoRoot, 'package.json')
  if (!existsSync(pkgPath)) {
    throw new Error(`foothold install: no package.json in ${repoRoot}`)
  }

  if (options.dryRun) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as PkgJson
    const plans = planAllSiblingPortals(repoRoot, pkg, env)
    for (const plan of plans) {
      log(`foothold install: would portal ${plan.packageName} → ${plan.portalSpec}`)
    }
    if (plans.length === 0) log('foothold install: no sibling portals needed')
    return { status: 0, plans, restored: false }
  }

  const applied = runPortalsApply(repoRoot, env, {
    quiet: process.env.FOOTHOLD_PORTALS_VERBOSE !== '1',
  })
  const plans = applied.plans
  if (process.env.FOOTHOLD_PORTALS_VERBOSE === '1') {
    for (const plan of plans) {
      log(`foothold install: ${plan.packageName} ${plan.previousSpec} → ${plan.portalSpec}`)
    }
  } else if (plans.length > 0) {
    log(`foothold install: ${plans.length} sibling portal(s)`)
  }

  const restore = () => {
    runPortalsRestore(repoRoot, { quiet: options.quiet })
  }

  try {
    let yarnEnv: NodeJS.ProcessEnv = { ...env }
    if (!options.skipEnsure) {
      const ensured = options.ensureAuth
        ? options.ensureAuth()
        : ensureGitHubPackagesAuth(env)
      if (!ensured.ok) {
        restore()
        console.error(`❌ ${ensured.message ?? 'auth failed'}`)
        return { status: 1, plans, restored: false }
      }
      const token = (ensured.token ?? env.NODE_AUTH_TOKEN ?? '').trim()
      if (!token) {
        restore()
        console.error('❌ GitHub Packages token missing after ensure')
        return { status: 1, plans, restored: false }
      }
      Object.assign(yarnEnv, createEphemeralRegistryAuth(repoRoot, token).env)
    }

    const yarnArgs = options.yarnArgs?.length ? options.yarnArgs : ['install']
    const runYarn = options.runYarn ?? defaultRunYarn
    const status = runYarn(yarnArgs, repoRoot, yarnEnv)
    restore()

    runConsumerInstall({ repoRoot, env, quiet: options.quiet })

    return { status, plans, restored: true }
  } catch (err) {
    restore()
    throw err
  }
}

/** Declared scoped package names (for tests / doctor). */
export function listScopedDepsForInstall(repoRoot: string): string[] {
  return listDeclaredScopedDeps(repoRoot)
}
