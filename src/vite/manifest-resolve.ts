import type { CreateConsumerPortalResolveOptions } from '@westlane/vite-resolver'
import { createConsumerPortalResolve } from '@westlane/vite-resolver'
import type { PackageExportResolveTarget } from '@westlane/vite-resolver'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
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
  extraTargets?: PackageExportResolveTarget[]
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

  const graphExtras = options.extraTargets ?? []
  const seenFromGraph = new Set(graphExtras.map((t) => t.packageName))
  const extraTargets: PackageExportResolveTarget[] = [...graphExtras]
  for (const packageName of deps) {
    if (!pattern.test(packageName)) continue
    if (seenFromGraph.has(packageName)) continue
    const sibling = resolveSiblingInstallPath(options.repoRoot, packageName, manifest)
    const resolve = options.resolveByPackage?.[packageName]
    if (sibling) {
      extraTargets.push({ packageName, packageRoot: sibling, resolve })
      continue
    }
    const nm = join(options.repoRoot, 'node_modules', packageName, 'package.json')
    if (existsSync(nm)) {
      extraTargets.push({
        packageName,
        packageRoot: join(options.repoRoot, 'node_modules', packageName),
        resolve,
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