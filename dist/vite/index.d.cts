import { Plugin as Plugin$1 } from 'esbuild';
import { Plugin, UserConfig } from 'vite';

type PackageExportEntry = string | {
    browser?: string;
    development?: string;
    source?: string;
    import?: string;
    default?: string;
    types?: string;
    require?: string;
};
type ResolvePackageExportOptions = {
    preferBrowser?: boolean;
    /** When set with `preferBrowser`, only the package root (exact name) uses the browser condition. */
    preferBrowserRootOnly?: boolean;
    preferDevelopment?: boolean;
    /** @deprecated Default resolution already prefers `source` when present. */
    preferSource?: boolean;
    /** Prefer `import` / `default` over `source` (e.g. when validating published dist). */
    preferBuilt?: boolean;
};
type PackageExportResolveTarget = {
    packageName: string;
    packageRoot: string;
    resolve?: ResolvePackageExportOptions;
};
type PackageExportResolvePluginOptions = {
    skipSpecifiers?: ReadonlySet<string>;
    name?: string;
};
declare function pickPackageExportTarget(entry: PackageExportEntry, options?: ResolvePackageExportOptions): string | null;
declare function resolvePackageExport(target: PackageExportResolveTarget, specifier: string, skipSpecifiers?: ReadonlySet<string>): string | null;
declare function packageExportResolvePlugin(targets: PackageExportResolveTarget[], options?: PackageExportResolvePluginOptions): Plugin;
declare function packageExportEsbuildResolvePlugin(targets: PackageExportResolveTarget[], options?: PackageExportResolvePluginOptions): Plugin$1;

type ListPortaledPackagesOptions = {
    /** Match scoped package names from root package.json (default: any @my-org/pkg). */
    scopePattern?: RegExp;
    /** Only deps/resolutions declared as Yarn `portal:` or `link:` (skip registry `npm:` / semver). */
    portaledInstallsOnly?: boolean;
};
/** `@my-org/pkg` — sibling checkouts often sit under directories named like the scope (`my-org/`, `other/`). */
declare function parseScopedPackageName(packageName: string): {
    scope: string;
    shortName: string;
} | null;
/** Parent folder of the consuming repo (e.g. `…/my-org/my-app` → `my-org`). */
declare function consumerOrgFolderName(repoRoot: string): string;
/**
 * Sibling checkout without Yarn metadata:
 * - same org folder as consumer → `../shortName`
 * - other org → `../../{scope}/shortName`
 */
declare function resolvePackageRootFromOrgLayout(repoRoot: string, packageName: string): string | null;
/** Top-level install + realpath (follows Yarn `portal:` / `link:`). */
declare function resolvePackageRootFromNodeModules(repoRoot: string, packageName: string): string | null;
declare function resolvePortaledPackageRoot(repoRoot: string, packageName: string): string | null;
declare function listPortaledScopedPackageNames(repoRoot: string, options?: ListPortaledPackagesOptions): string[];

type DiscoverPortaledPackageTargetsOptions = ListPortaledPackagesOptions & {
    /** Per-package export condition preferences. */
    resolveByPackage?: Record<string, ResolvePackageExportOptions>;
    /** Extra explicit targets (e.g. manual roots when not in package.json). */
    extraTargets?: PackageExportResolveTarget[];
};
/** Build Vite plugin targets from consumer root package.json + org-folder layout. */
declare function discoverPortaledPackageExportTargets(repoRoot: string, options?: DiscoverPortaledPackageTargetsOptions): PackageExportResolveTarget[];
/** Package root from {@link discoverPortaledPackageExportTargets} / {@link createConsumerPortalResolve} targets. */
declare function packageRootFromTargets(targets: PackageExportResolveTarget[], packageName: string): string | null;
declare function assertPackageRootFromTargets(targets: PackageExportResolveTarget[], packageName: string): string;

type OptimizeDeps = NonNullable<UserConfig['optimizeDeps']>;
/** Merge extra `optimizeDeps.esbuildOptions.plugins` (e.g. portal export-map resolve). */
declare function withOptimizeDepsEsbuildPlugins(optimizeDeps: OptimizeDeps, ...plugins: Plugin$1[]): OptimizeDeps;

type ConsumerPeerResolvePluginOptions = {
    /** Consumer repo root (hoisted `node_modules` for `yarn install`). */
    consumerRoot: string;
    /**
     * Manifest whose `dependencies` / `devDependencies` define peer packages
     * (e.g. canvas `app/package.json`, not the monorepo root).
     */
    dependencyManifest: string;
    /** Sibling portal checkouts and similar roots Vitest may inline-transform. */
    portaledPackageRoots: readonly string[];
    /** Skip pinning these package names (Vitest / test toolchain). */
    excludePackageNames?: readonly string[];
    name?: string;
};
/**
 * When Vitest inlines portaled workspace packages, bare imports resolve from the portal
 * checkout instead of the consumer install. Pin Vue and declared app peers to the consumer root.
 */
declare function consumerPeerResolvePlugin(options: ConsumerPeerResolvePluginOptions): Plugin;

type CreateConsumerPortalResolveOptions = DiscoverPortaledPackageTargetsOptions & PackageExportResolvePluginOptions;
/** Vite + esbuild plugins and targets from one consumer repo root. */
declare function createConsumerPortalResolve(repoRoot: string, options?: CreateConsumerPortalResolveOptions): {
    targets: PackageExportResolveTarget[];
    vitePlugin: ReturnType<typeof packageExportResolvePlugin>;
    esbuildPlugin: ReturnType<typeof packageExportEsbuildResolvePlugin>;
};

type CreateConsumerResolveFromManifestOptions = {
    manifestPath?: string;
    repoRoot: string;
    scopePattern?: RegExp;
    resolveByPackage?: CreateConsumerPortalResolveOptions['resolveByPackage'];
    skipSpecifiers?: CreateConsumerPortalResolveOptions['skipSpecifiers'];
    extraTargets?: PackageExportResolveTarget[];
    name?: string;
};
declare function createConsumerResolveFromManifest(options: CreateConsumerResolveFromManifestOptions): {
    targets: PackageExportResolveTarget[];
    vitePlugin: ReturnType<typeof packageExportResolvePlugin>;
    esbuildPlugin: ReturnType<typeof packageExportEsbuildResolvePlugin>;
};

type CreateConsumerResolveFromConsumerGraphOptions = {
    repoRoot: string;
    graphManifestPath?: string;
    scopePattern?: RegExp;
    resolveByPackage?: CreateConsumerPortalResolveOptions['resolveByPackage'];
    skipSpecifiers?: CreateConsumerResolveFromManifestOptions['skipSpecifiers'];
    name?: string;
};
/** Package names pinned in `consumer-graph.json` `packageRoots` (skip consumer peer `preferBuilt`). */
declare function listConsumerGraphPinnedPackages(repoRoot: string, graphManifestPath?: string): string[];
declare function createConsumerResolveFromConsumerGraph(options: CreateConsumerResolveFromConsumerGraphOptions): {
    targets: PackageExportResolveTarget[];
    vitePlugin: ReturnType<typeof packageExportResolvePlugin>;
    esbuildPlugin: ReturnType<typeof packageExportEsbuildResolvePlugin>;
};

declare function resolveManifestPathForRepo(repoRoot: string): string | null;

export { type ConsumerPeerResolvePluginOptions, type CreateConsumerPortalResolveOptions, type CreateConsumerResolveFromConsumerGraphOptions, type CreateConsumerResolveFromManifestOptions, type DiscoverPortaledPackageTargetsOptions, type ListPortaledPackagesOptions, type PackageExportEntry, type PackageExportResolvePluginOptions, type PackageExportResolveTarget, type ResolvePackageExportOptions, assertPackageRootFromTargets, consumerOrgFolderName, consumerPeerResolvePlugin, createConsumerPortalResolve, createConsumerResolveFromConsumerGraph, createConsumerResolveFromManifest, discoverPortaledPackageExportTargets, listConsumerGraphPinnedPackages, listPortaledScopedPackageNames, packageExportEsbuildResolvePlugin, packageExportResolvePlugin, packageRootFromTargets, parseScopedPackageName, pickPackageExportTarget, resolveManifestPathForRepo, resolvePackageExport, resolvePackageRootFromNodeModules, resolvePackageRootFromOrgLayout, resolvePortaledPackageRoot, withOptimizeDepsEsbuildPlugins };
