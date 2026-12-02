export {
  consumerOrgFolderName,
  listPortaledScopedPackageNames,
  parseScopedPackageName,
  resolvePackageRootFromNodeModules,
  resolvePackageRootFromOrgLayout,
  resolvePortaledPackageRoot,
  type ListPortaledPackagesOptions,
} from './portaled-package-root.js'

export {
  packageExportEsbuildResolvePlugin,
  packageExportResolvePlugin,
  pickPackageExportTarget,
  resolvePackageExport,
  type PackageExportEntry,
  type PackageExportResolvePluginOptions,
  type PackageExportResolveTarget,
  type ResolvePackageExportOptions,
} from './package-export-resolve.js'

export {
  assertPackageRootFromTargets,
  discoverPortaledPackageExportTargets,
  packageRootFromTargets,
  type DiscoverPortaledPackageTargetsOptions,
} from './discover.js'

export { withOptimizeDepsEsbuildPlugins } from './optimize-deps.js'

export {
  consumerPeerResolvePlugin,
  type ConsumerPeerResolvePluginOptions,
} from './consumer-peer-resolve.js'

import type { PackageExportResolvePluginOptions } from './package-export-resolve.js'
import type { DiscoverPortaledPackageTargetsOptions } from './discover.js'
import {
  discoverPortaledPackageExportTargets,
} from './discover.js'
import {
  packageExportEsbuildResolvePlugin,
  packageExportResolvePlugin,
  type PackageExportResolveTarget,
} from './package-export-resolve.js'

export type CreateConsumerPortalResolveOptions = DiscoverPortaledPackageTargetsOptions &
  PackageExportResolvePluginOptions

/** Vite + esbuild plugins and targets from one consumer repo root. */
export function createConsumerPortalResolve(
  repoRoot: string,
  options: CreateConsumerPortalResolveOptions = {},
): {
  targets: PackageExportResolveTarget[]
  vitePlugin: ReturnType<typeof packageExportResolvePlugin>
  esbuildPlugin: ReturnType<typeof packageExportEsbuildResolvePlugin>
} {
  const { skipSpecifiers, name, ...discover } = options
  const targets = discoverPortaledPackageExportTargets(repoRoot, discover)
  return {
    targets,
    vitePlugin: packageExportResolvePlugin(targets, { skipSpecifiers, name }),
    esbuildPlugin: packageExportEsbuildResolvePlugin(targets, {
      skipSpecifiers,
      name: name ? `${name}-esbuild` : undefined,
    }),
  }
}