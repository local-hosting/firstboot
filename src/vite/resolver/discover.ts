import type { ResolvePackageExportOptions } from './package-export-resolve.js'
import type { PackageExportResolveTarget } from './package-export-resolve.js'
import {
  listPortaledScopedPackageNames,
  resolvePortaledPackageRoot,
  type ListPortaledPackagesOptions,
} from './portaled-package-root.js'

export type DiscoverPortaledPackageTargetsOptions = ListPortaledPackagesOptions & {
  /** Per-package export condition preferences. */
  resolveByPackage?: Record<string, ResolvePackageExportOptions>
  /** Extra explicit targets (e.g. manual roots when not in package.json). */
  extraTargets?: PackageExportResolveTarget[]
}

/** Build Vite plugin targets from consumer root package.json + org-folder layout. */
export function discoverPortaledPackageExportTargets(
  repoRoot: string,
  options: DiscoverPortaledPackageTargetsOptions = {},
): PackageExportResolveTarget[] {
  const targets: PackageExportResolveTarget[] = [...(options.extraTargets ?? [])]
  const pinnedPackages = new Set(targets.map((t) => t.packageName))

  for (const packageName of listPortaledScopedPackageNames(repoRoot, options)) {
    if (pinnedPackages.has(packageName)) continue
    const packageRoot = resolvePortaledPackageRoot(repoRoot, packageName)
    if (!packageRoot) continue
    targets.push({
      packageName,
      packageRoot,
      resolve: options.resolveByPackage?.[packageName],
    })
  }

  return targets.sort((a, b) => b.packageName.length - a.packageName.length)
}

/** Package root from {@link discoverPortaledPackageExportTargets} / {@link createConsumerPortalResolve} targets. */
export function packageRootFromTargets(
  targets: PackageExportResolveTarget[],
  packageName: string,
): string | null {
  return targets.find((t) => t.packageName === packageName)?.packageRoot ?? null
}

export function assertPackageRootFromTargets(
  targets: PackageExportResolveTarget[],
  packageName: string,
): string {
  const root = packageRootFromTargets(targets, packageName)
  if (!root) {
    throw new Error(
      `Missing ${packageName} in consumer install graph — declare portal/link on the root package.json.`,
    )
  }
  return root
}