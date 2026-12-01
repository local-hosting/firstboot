import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import { packageRootDir } from '../config/paths.js'
import { discoverGitRepos } from '../scan/leaks.js'
import {
  assertScopesFile,
  findParentForRepo,
  type ResolvedAdoptConfig,
  type ResolvedAdoptParent,
} from './config.js'

const SKIP_REPO_NAMES = new Set(['firstboot', 'dev-registry', 'node_modules'])

export type AdoptResult = {
  repoRoot: string
  status: 'adopted' | 'skipped' | 'error'
  reason?: string
}

export type AdoptOptions = {
  dependency: string
  parents: ResolvedAdoptParent[]
  dryRun?: boolean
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
  manifestPath: string | undefined,
  dryRun: boolean,
): { changed: boolean; reason?: string } {
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
    name?: string
    scripts?: Record<string, string>
    devDependencies?: Record<string, string>
    consumerInstall?: { manifest?: string }
  }

  const folder = basename(resolve(pkgPath, '..'))
  if (folder === 'firstboot' || folder === 'dev-registry') {
    return { changed: false, reason: 'firstboot package' }
  }

  let changed = false
  pkg.devDependencies ??= {}
  // Drop retired package id when adopting.
  if (pkg.devDependencies['@westlane/dev-registry']) {
    delete pkg.devDependencies['@westlane/dev-registry']
    changed = true
  }
  if (pkg.devDependencies['firstboot'] !== dependency) {
    pkg.devDependencies['firstboot'] = dependency
    changed = true
  }

  pkg.scripts ??= {}
  if (!pkg.scripts.postinstall?.includes('consumer-install')) {
    pkg.scripts.postinstall = pkg.scripts.postinstall
      ? `${pkg.scripts.postinstall} && consumer-install`
      : 'consumer-install'
    changed = true
  }
  if (!pkg.scripts['registry:ensure']) {
    pkg.scripts['registry:ensure'] = 'firstboot ensure'
    changed = true
  }

  pkg.consumerInstall ??= {}
  const manifest = manifestPath ?? 'consumer-scopes.json'
  if (pkg.consumerInstall.manifest !== manifest) {
    pkg.consumerInstall.manifest = manifest
    changed = true
  }

  if (!changed) {
    return { changed: false, reason: 'already adopted' }
  }

  if (!dryRun) {
    writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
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

  const toolingScopes = join(root, 'tooling/consumer-scopes.json')
  const manifestPath = existsSync(toolingScopes)
    ? 'tooling/consumer-scopes.json'
    : undefined

  if (!manifestPath && (!existsSync(scopesDest) || options.forceScopes)) {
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
    manifestPath,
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
