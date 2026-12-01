import * as _westlane_vite_resolver from '@westlane/vite-resolver';
import { CreateConsumerPortalResolveOptions } from '@westlane/vite-resolver';

type CreateConsumerResolveFromManifestOptions = {
    manifestPath?: string;
    repoRoot: string;
    scopePattern?: RegExp;
    resolveByPackage?: CreateConsumerPortalResolveOptions['resolveByPackage'];
    skipSpecifiers?: CreateConsumerPortalResolveOptions['skipSpecifiers'];
    name?: string;
};
declare function createConsumerResolveFromManifest(options: CreateConsumerResolveFromManifestOptions): {
    targets: _westlane_vite_resolver.PackageExportResolveTarget[];
    vitePlugin: ReturnType<typeof _westlane_vite_resolver.packageExportResolvePlugin>;
    esbuildPlugin: ReturnType<typeof _westlane_vite_resolver.packageExportEsbuildResolvePlugin>;
};
declare function resolveManifestPathForRepo(repoRoot: string): string | null;

export { type CreateConsumerResolveFromManifestOptions, createConsumerResolveFromManifest, resolveManifestPathForRepo };
