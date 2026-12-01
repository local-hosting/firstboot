import {
  listDeclaredScopedDeps,
  loadConsumerScopesForRepo,
  manifestOrEmpty,
  resolveConsumerScopesPath,
  resolveSiblingInstallPath,
  scopePatternFromManifest
} from "../chunk-IJAKSXTB.js";

// src/vite/index.ts
import { createConsumerPortalResolve } from "@westlane/vite-resolver";
import { existsSync } from "fs";
import { join } from "path";
function createConsumerResolveFromManifest(options) {
  const manifest = manifestOrEmpty(
    loadConsumerScopesForRepo(options.repoRoot, process.env, options.manifestPath)
  );
  const deps = listDeclaredScopedDeps(options.repoRoot);
  const pattern = options.scopePattern ?? scopePatternFromManifest(manifest) ?? /^@[^/]+\/[^/]+$/u;
  const extraTargets = [];
  for (const packageName of deps) {
    if (!pattern.test(packageName)) continue;
    const sibling = resolveSiblingInstallPath(options.repoRoot, packageName, manifest);
    if (sibling) {
      extraTargets.push({ packageName, packageRoot: sibling });
      continue;
    }
    const nm = join(options.repoRoot, "node_modules", packageName, "package.json");
    if (existsSync(nm)) {
      extraTargets.push({
        packageName,
        packageRoot: join(options.repoRoot, "node_modules", packageName)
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
function resolveManifestPathForRepo(repoRoot) {
  return resolveConsumerScopesPath(repoRoot);
}
export {
  createConsumerResolveFromManifest,
  resolveManifestPathForRepo
};
