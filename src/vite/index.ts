import type { CreateConsumerPortalResolveOptions } from '@westlane/vite-resolver'
import { createConsumerPortalResolve } from '@westlane/vite-resolver'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { resolveConsumerScopesPath } from '../config/paths.js'
import {
  loadConsumerScopesForRepo,
  manifestOrEmpty,
  resolveSiblingInstallPath,
  scopePatternFromManifest,
  listDeclaredScopedDeps,
} from '../discovery/manifest.js'

export type CreateConsumerResolveFromManifestOptions = {
  manifestPath?: string
  repoRoot: string
  scopePattern?: RegExp
  resolveByPackage?: CreateConsumerPortalResolveOptions['resolveByPackage']
  skipSpecifiers?: CreateConsumerPortalResolveOptions['skipSpecifiers']
  name?: string
}

export function createConsumerResolveFromManifest(
  options: CreateConsumerResolveFromManifestOptions,
) {
  const manifest = manifestOrEmpty(
    loadConsumerScopesForRepo(options.repoRoot, process.env, options.manifestPath),
  )
  const deps = listDeclaredScopedDeps(options.repoRoot)
  const pattern =
    options.scopePattern ??
    scopePatternFromManifest(manifest) ??
    /^@[^/]+\/[^/]+$/u

  const extraTargets: { packageName: string; packageRoot: string }[] = []
  for (const packageName of deps) {
    if (!pattern.test(packageName)) continue
    const sibling = resolveSiblingInstallPath(options.repoRoot, packageName, manifest)
    if (sibling) {
      extraTargets.push({ packageName, packageRoot: sibling })
      continue
    }
    const nm = join(options.repoRoot, 'node_modules', packageName, 'package.json')
    if (existsSync(nm)) {
      extraTargets.push({
        packageName,
        packageRoot: join(options.repoRoot, 'node_modules', packageName),
      })
    }
  }

  return createConsumerPortalResolve(options.repoRoot, {
    scopePattern: pattern,
    portaledInstallsOnly: false,
    extraTargets,
    resolveByPackage: options.resolveByPackage,
    skipSpecifiers: options.skipSpecifiers,
    name: options.name ?? 'consumer-manifest-resolve',
  })
}

export function resolveManifestPathForRepo(repoRoot: string): string | null {
  return resolveConsumerScopesPath(repoRoot)
}