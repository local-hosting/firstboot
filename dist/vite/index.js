import {
  listDeclaredScopedDeps,
  loadConsumerGraphManifest,
  loadConsumerScopesForRepo,
  manifestOrEmpty,
  resolveConsumerGraphPath,
  resolveConsumerScopesPath,
  resolveGraphConfigForRepo,
  resolveSiblingInstallPath,
  scopePatternFromManifest
} from "../chunk-AS75UQMR.js";

// src/vite/manifest-resolve.ts
import { createConsumerPortalResolve } from "@westlane/vite-resolver";
import { existsSync } from "fs";
import { join } from "path";
function createConsumerResolveFromManifest(options) {
  const manifest = manifestOrEmpty(
    loadConsumerScopesForRepo(options.repoRoot, process.env, options.manifestPath)
  );
  const deps = listDeclaredScopedDeps(options.repoRoot);
  const pattern = options.scopePattern ?? scopePatternFromManifest(manifest) ?? /^@[^/]+\/[^/]+$/u;
  const graphExtras = options.extraTargets ?? [];
  const seenFromGraph = new Set(graphExtras.map((t) => t.packageName));
  const extraTargets = [...graphExtras];
  for (const packageName of deps) {
    if (!pattern.test(packageName)) continue;
    if (seenFromGraph.has(packageName)) continue;
    const sibling = resolveSiblingInstallPath(options.repoRoot, packageName, manifest);
    const resolve = options.resolveByPackage?.[packageName];
    if (sibling) {
      extraTargets.push({ packageName, packageRoot: sibling, resolve });
      continue;
    }
    const nm = join(options.repoRoot, "node_modules", packageName, "package.json");
    if (existsSync(nm)) {
      extraTargets.push({
        packageName,
        packageRoot: join(options.repoRoot, "node_modules", packageName),
        resolve
      });
    }
  }
  return createConsumerPortalResolve(options.repoRoot, {
    scopePattern: pattern,
    portaledInstallsOnly: false,
    extraTargets,
    resolveByPackage: options.resolveByPackage,
    skipSpecifiers: options.skipSpecifiers,
    name: options.name ?? "consumer-manifest-resolve"
  });
}

// src/vite/consumer-graph-resolve.ts
function mergeResolveByPackage(fromGraph, extra) {
  if (!extra) return fromGraph;
  return { ...fromGraph, ...extra };
}
function listConsumerGraphPinnedPackages(repoRoot, graphManifestPath) {
  const graphPath = graphManifestPath ?? resolveConsumerGraphPath(repoRoot) ?? void 0;
  const explicitGraph = graphPath ? loadConsumerGraphManifest(graphPath) : null;
  const graphCfg = resolveGraphConfigForRepo(repoRoot, null, explicitGraph);
  return Object.keys(graphCfg.packageRoots);
}
function createConsumerResolveFromConsumerGraph(options) {
  const graphPath = options.graphManifestPath ?? resolveConsumerGraphPath(options.repoRoot) ?? void 0;
  const explicitGraph = graphPath ? loadConsumerGraphManifest(graphPath) : null;
  const graphCfg = resolveGraphConfigForRepo(options.repoRoot, null, explicitGraph);
  const resolveByPackage = mergeResolveByPackage(
    graphCfg.resolveByPackage,
    options.resolveByPackage
  );
  const extraTargets = Object.entries(graphCfg.packageRoots).map(([packageName, packageRoot]) => ({
    packageName,
    packageRoot,
    resolve: resolveByPackage?.[packageName]
  }));
  return createConsumerResolveFromManifest({
    repoRoot: options.repoRoot,
    scopePattern: options.scopePattern,
    resolveByPackage,
    extraTargets,
    skipSpecifiers: options.skipSpecifiers,
    name: options.name
  });
}

// src/vite/index.ts
function resolveManifestPathForRepo(repoRoot) {
  return resolveConsumerScopesPath(repoRoot);
}
export {
  createConsumerResolveFromConsumerGraph,
  createConsumerResolveFromManifest,
  listConsumerGraphPinnedPackages,
  resolveManifestPathForRepo
};
