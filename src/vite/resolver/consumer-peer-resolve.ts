import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { Plugin } from 'vite'

import { resolvePackageExport, type PackageExportResolveTarget } from './package-export-resolve.js'

export type ConsumerPeerResolvePluginOptions = {
  /** Consumer repo root (hoisted `node_modules` for `yarn install`). */
  consumerRoot: string
  /**
   * Manifest whose `dependencies` / `devDependencies` define peer packages
   * (e.g. canvas `app/package.json`, not the monorepo root).
   */
  dependencyManifest: string
  /** Sibling portal checkouts and similar roots Vitest may inline-transform. */
  portaledPackageRoots: readonly string[]
  /** Skip pinning these package names (Vitest / test toolchain). */
  excludePackageNames?: readonly string[]
  name?: string
}

function npmPackageName(specifier: string): string {
  return specifier.startsWith('@')
    ? specifier.split('/').slice(0, 2).join('/')
    : (specifier.split('/')[0] ?? specifier)
}

function readConsumerDependencyNames(manifestPath: string): Set<string> {
  const pkg = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
  }
  return new Set([
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}),
  ])
}

function importerUnderPortaledRoot(importer: string, portaledRoots: readonly string[]): boolean {
  const normalizedImporter = resolve(importer)
  return portaledRoots.some((root) => {
    const normalizedRoot = resolve(root)
    return (
      normalizedImporter === normalizedRoot ||
      normalizedImporter.startsWith(`${normalizedRoot}${sep}`)
    )
  })
}

const DEFAULT_EXCLUDE = ['vitest', '@vitest/runner', '@vitest/utils', '@vitest/expect'] as const

/**
 * Pin peers using the consumer install's export map. `import.meta.resolve` often fails when
 * this plugin runs from a portaled vite-resolver checkout (resolution stays under that package).
 */
function resolveConsumerPackageRoot(
  packageName: string,
  consumerRoot: string,
  requireFromConsumer: ReturnType<typeof createRequire>,
): string | undefined {
  try {
    let dir = dirname(requireFromConsumer.resolve(packageName))
    while (dir !== dirname(dir)) {
      const pkgJsonPath = join(dir, 'package.json')
      if (existsSync(pkgJsonPath)) {
        const pkg = JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as { name?: string }
        if (pkg.name === packageName) return dir
      }
      dir = dirname(dir)
    }
  } catch {
    // fall through to hoisted node_modules layout
  }
  const hoisted = join(consumerRoot, 'node_modules', packageName)
  return existsSync(join(hoisted, 'package.json')) ? hoisted : undefined
}

function resolvePeerFromConsumerInstall(
  source: string,
  consumerRoot: string,
  requireFromConsumer: ReturnType<typeof createRequire>,
): string | undefined {
  const packageName = npmPackageName(source)
  const packageRoot = resolveConsumerPackageRoot(packageName, consumerRoot, requireFromConsumer)
  if (!packageRoot) return undefined

  const target: PackageExportResolveTarget = {
    packageName,
    packageRoot,
    resolve: { preferBuilt: true },
  }
  const fromExports = resolvePackageExport(target, source)
  if (fromExports) return fromExports

  try {
    return requireFromConsumer.resolve(source)
  } catch {
    return undefined
  }
}

/**
 * When Vitest inlines portaled workspace packages, bare imports resolve from the portal
 * checkout instead of the consumer install. Pin Vue and declared app peers to the consumer root.
 */
export function consumerPeerResolvePlugin(
  options: ConsumerPeerResolvePluginOptions,
): Plugin {
  const {
    consumerRoot,
    dependencyManifest,
    portaledPackageRoots,
    excludePackageNames = DEFAULT_EXCLUDE,
    name = 'consumer-peer-resolve',
  } = options
  const consumerPkgJson = resolve(consumerRoot, 'package.json')
  const requireFromConsumer = createRequire(consumerPkgJson)
  const consumerResolveParent = pathToFileURL(consumerPkgJson)
  const consumerDependencies = readConsumerDependencyNames(dependencyManifest)
  const exclude = new Set(excludePackageNames)
  const normalizedPortaledRoots = portaledPackageRoots.map((root) => resolve(root))

  return {
    name,
    enforce: 'pre',
    async resolveId(source, importer) {
      const packageName = npmPackageName(source)
      if (exclude.has(packageName)) {
        return undefined
      }

      const pinVue = source === 'vue' || source.startsWith('@vue/')
      const portaledImporter =
        importer != null && importerUnderPortaledRoot(importer, normalizedPortaledRoots)

      if (!pinVue && !portaledImporter) {
        return undefined
      }
      if (!pinVue && !consumerDependencies.has(packageName)) {
        return undefined
      }

      try {
        const resolved = await import.meta.resolve(source, consumerResolveParent)
        return fileURLToPath(resolved)
      } catch {
        return resolvePeerFromConsumerInstall(source, consumerRoot, requireFromConsumer)
      }
    },
  }
}