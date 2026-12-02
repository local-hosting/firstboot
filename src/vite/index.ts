import { resolveConsumerScopesPath } from '../config/consumer-scopes-path.js'

export {
  createConsumerResolveFromManifest,
  type CreateConsumerResolveFromManifestOptions,
} from './manifest-resolve.js'

export {
  createConsumerResolveFromConsumerGraph,
  listConsumerGraphPinnedPackages,
  type CreateConsumerResolveFromConsumerGraphOptions,
} from './consumer-graph-resolve.js'

export function resolveManifestPathForRepo(repoRoot: string): string | null {
  return resolveConsumerScopesPath(repoRoot)
}

/** Low-level portal package.json exports resolve for Vite / Vitest. */
export {
  assertPackageRootFromTargets,
  consumerOrgFolderName,
  consumerPeerResolvePlugin,
  createConsumerPortalResolve,
  discoverPortaledPackageExportTargets,
  listPortaledScopedPackageNames,
  packageExportEsbuildResolvePlugin,
  packageExportResolvePlugin,
  packageRootFromTargets,
  parseScopedPackageName,
  pickPackageExportTarget,
  resolvePackageExport,
  resolvePackageRootFromNodeModules,
  resolvePackageRootFromOrgLayout,
  resolvePortaledPackageRoot,
  withOptimizeDepsEsbuildPlugins,
  type ConsumerPeerResolvePluginOptions,
  type CreateConsumerPortalResolveOptions,
  type DiscoverPortaledPackageTargetsOptions,
  type ListPortaledPackagesOptions,
  type PackageExportEntry,
  type PackageExportResolvePluginOptions,
  type PackageExportResolveTarget,
  type ResolvePackageExportOptions,
} from './resolver/index.js'
