import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import {
  copyBootstrapScripts,
  ensureFootholdYarnPath,
  FOOTHOLD_BOOTSTRAP_INSTALL,
  FOOTHOLD_BOOTSTRAP_POSTINSTALL,
} from '../bootstrap/copy.js'
import { packageRootDir } from '../config/paths.js'
import { discoverGitRepos } from '../scan/leaks.js'
import {
  assertScopesFile,
  findParentForRepo,
  type ResolvedAdoptConfig,
  type ResolvedAdoptParent,
} from './config.js'

const PACKAGE_NAME = 'foothold'
const RETIRED_SCRIPT_NAMES = ['registry:ensure', 'deps:install'] as const
const RETIRED_INSTALL_SCRIPTS: Record<string, string | undefined> = {
  postinstall: 'foothold consumer-install',
  'install:deps': 'node ./node_modules/foothold/dist/cli.js install',
}
const SKIP_REPO_NAMES = new Set(['foothold', 'node_modules'])
const RETIRED_DEP_NAMES = ['@westlane/dev-registry'] as const

function stripLegacyConsumerInstall(postinstall: string | undefined): string {
  return (
    postinstall
      ?.replace(/\s*&&\s*foothold\s+consumer-install\b/g, '')
      .replace(/^\s*foothold\s+consumer-install\s*$/, '')
      .replace(/\s*&&\s*consumer-install\b/g, '')
      .replace(/^\s*consumer-install\s*$/, '')
      .trim() ?? ''
  )
}

export type AdoptResult = {
  repoRoot: string
  status: 'adopted' | 'skipped' | 'error'
  reason?: string
}

export type AdoptOptions = {
  dependency: string
  parents: ResolvedAdoptParent[]
  dryRun?: boolean
  /** Opt-in: copy parent scopes into the repo as `consumer-scopes.json`. */
  copyScopes?: boolean
  forceScopes?: boolean
  /** When set with `portal:` dependency, resolve relative portal from this checkout. */
  portalRoot?: string
}

function resolveDependency(
  repoRoot: string,
  dependency: string,
  portalRoot: string | undefined,
): string {
  if (!dependency.startsWith('portal:')) return dependency
  const target = portalRoot ?? packageRootDir()
  const rel = relative(repoRoot, resolve(target)).replace(/\\/g, '/')
  if (!rel || rel === '.') return 'portal:.'
  return rel.startsWith('..') ? `portal:${rel}` : `portal:./${rel}`
}

function patchPackageJson(
  pkgPath: string,
  dependency: string,
  dryRun: boolean,
): { changed: boolean; reason?: string } {
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
    name?: string
    scripts?: Record<string, string>
    devDependencies?: Record<string, string>
    consumerInstall?: { manifest?: string }
    devRegistry?: unknown
  }

  const repoName = basename(resolve(pkgPath, '..'))
  if (SKIP_REPO_NAMES.has(repoName) || pkg.name === PACKAGE_NAME) {
    return { changed: false, reason: 'foothold package' }
  }

  let changed = false
  pkg.devDependencies ??= {}
  for (const retired of RETIRED_DEP_NAMES) {
    if (pkg.devDependencies[retired]) {
      delete pkg.devDependencies[retired]
      changed = true
    }
  }
  if (pkg.devDependencies[PACKAGE_NAME] !== dependency) {
    pkg.devDependencies[PACKAGE_NAME] = dependency
    changed = true
  }

  pkg.scripts ??= {}
  if (pkg.scripts.postinstall !== FOOTHOLD_BOOTSTRAP_POSTINSTALL) {
    const withoutLegacy = stripLegacyConsumerInstall(pkg.scripts.postinstall)
    pkg.scripts.postinstall = withoutLegacy
      ? `${withoutLegacy} && ${FOOTHOLD_BOOTSTRAP_POSTINSTALL}`
      : FOOTHOLD_BOOTSTRAP_POSTINSTALL
    changed = true
  }
  if (pkg.scripts['install:deps'] !== FOOTHOLD_BOOTSTRAP_INSTALL) {
    pkg.scripts['install:deps'] = FOOTHOLD_BOOTSTRAP_INSTALL
    changed = true
  }
  for (const name of RETIRED_SCRIPT_NAMES) {
    if (pkg.scripts[name] !== undefined) {
      delete pkg.scripts[name]
      changed = true
    }
  }
  for (const [name, legacy] of Object.entries(RETIRED_INSTALL_SCRIPTS)) {
    if (legacy && pkg.scripts[name] === legacy) {
      delete pkg.scripts[name]
      changed = true
    }
  }

  if (pkg.consumerInstall) {
    delete pkg.consumerInstall
    changed = true
  }
  if (pkg.devRegistry !== undefined) {
    delete pkg.devRegistry
    changed = true
  }

  if (!changed) {
    return { changed: false, reason: 'already adopted' }
  }

  if (!dryRun) {
    writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
    const repoDir = dirname(pkgPath)
    copyBootstrapScripts(repoDir)
    ensureFootholdYarnPath(repoDir)
  }
  return { changed: true }
}

export function adoptConsumerRepo(
  repoRoot: string,
  options: AdoptOptions,
): AdoptResult {
  const root = resolve(repoRoot)
  const name = basename(root)
  if (SKIP_REPO_NAMES.has(name)) {
    return { repoRoot: root, status: 'skipped', reason: 'excluded name' }
  }

  const pkgPath = join(root, 'package.json')
  if (!existsSync(pkgPath)) {
    return { repoRoot: root, status: 'skipped', reason: 'no package.json' }
  }

  const parent = findParentForRepo(root, options.parents)
  if (!parent) {
    return { repoRoot: root, status: 'skipped', reason: 'not under a configured parent' }
  }

  const scopesDest = join(root, 'consumer-scopes.json')
  const copyScopes = options.copyScopes === true || options.forceScopes === true

  if (copyScopes && (!existsSync(scopesDest) || options.forceScopes)) {
    let scopesSrc: string | undefined
    try {
      scopesSrc = assertScopesFile(parent.scopesPath)
    } catch (err) {
      return {
        repoRoot: root,
        status: 'error',
        reason: err instanceof Error ? err.message : String(err),
      }
    }
    if (!scopesSrc) {
      return {
        repoRoot: root,
        status: 'error',
        reason: 'no scopes template for parent (set parents[].scopes in adopt config)',
      }
    }
    if (!options.dryRun) {
      copyFileSync(scopesSrc, scopesDest)
    }
  }

  const dependency = resolveDependency(root, options.dependency, options.portalRoot)
  const { changed, reason } = patchPackageJson(
    pkgPath,
    dependency,
    options.dryRun ?? false,
  )
  if (!changed) {
    return { repoRoot: root, status: 'skipped', reason: reason ?? 'unchanged' }
  }

  return { repoRoot: root, status: 'adopted' }
}

export function adoptFromResolvedConfig(
  config: ResolvedAdoptConfig,
  options: { dryRun?: boolean; forceScopes?: boolean; portalRoot?: string },
): AdoptResult[] {
  const repos = new Set<string>()
  for (const parent of config.parents) {
    if (!existsSync(parent.root)) {
      console.warn(`adopt: skipping missing parent ${parent.root}`)
      continue
    }
    for (const r of discoverGitRepos(parent.root, config.depth)) {
      repos.add(r)
    }
  }

  return [...repos].sort().map((repoRoot) =>
    adoptConsumerRepo(repoRoot, {
      dependency: config.dependency,
      parents: config.parents,
      dryRun: options.dryRun,
      forceScopes: options.forceScopes,
      portalRoot: options.portalRoot,
    }),
  )
}
