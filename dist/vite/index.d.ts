import * as _westlane_vite_resolver from '@westlane/vite-resolver';
import { CreateConsumerPortalResolveOptions, PackageExportResolveTarget } from '@westlane/vite-resolver';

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
    vitePlugin: ReturnType<typeof _westlane_vite_resolver.packageExportResolvePlugin>;
    esbuildPlugin: ReturnType<typeof _westlane_vite_resolver.packageExportEsbuildResolvePlugin>;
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
    targets: _westlane_vite_resolver.PackageExportResolveTarget[];
    vitePlugin: ReturnType<typeof _westlane_vite_resolver.packageExportResolvePlugin>;
    esbuildPlugin: ReturnType<typeof _westlane_vite_resolver.packageExportEsbuildResolvePlugin>;
};

declare function resolveManifestPathForRepo(repoRoot: string): string | null;

export { type CreateConsumerResolveFromConsumerGraphOptions, type CreateConsumerResolveFromManifestOptions, createConsumerResolveFromConsumerGraph, createConsumerResolveFromManifest, listConsumerGraphPinnedPackages, resolveManifestPathForRepo };
