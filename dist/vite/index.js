// src/config/paths.ts
import { existsSync, readFileSync } from "fs";
import { homedir } from "os";
import { basename, dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
function readConsumerInstallConfig(repoRoot) {
  const pkgPath = join(repoRoot, "package.json");
  if (!existsSync(pkgPath)) return {};
  return JSON.parse(readFileSync(pkgPath, "utf8"));
}
function resolveRelative(repoRoot, rel) {
  return join(repoRoot, rel);
}
function userConsumerScopesCandidates(env = process.env) {
  const home = env.HOME ?? env.USERPROFILE ?? homedir();
  const xdg = env.XDG_CONFIG_HOME ?? join(home, ".config");
  return [
    join(xdg, "foothold", "consumer-scopes.json"),
    join(home, ".foothold", "consumer-scopes.json")
  ];
}
function orgNamedConsumerScopesCandidates(repoRoot, env = process.env) {
  const home = env.HOME ?? env.USERPROFILE ?? homedir();
  const xdg = env.XDG_CONFIG_HOME ?? join(home, ".config");
  const configRoots = [join(xdg, "foothold"), join(home, ".foothold")];
  const out = [];
  let dir = resolve(repoRoot);
  for (let i = 0; i < 8; i++) {
    const parent = dirname(dir);
    if (parent === dir) break;
    const orgFolder = basename(parent);
    for (const root of configRoots) {
      out.push(join(root, `consumer-scopes.${orgFolder}.json`));
    }
    dir = parent;
  }
  return out;
}
function deskConsumerScopesCandidates(repoRoot, maxLevels = 8) {
  const found = [];
  let dir = repoRoot;
  for (let i = 0; i < maxLevels; i++) {
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
    for (const rel of [".github/foothold/consumer-scopes.json", "foothold/consumer-scopes.json"]) {
      const candidate = join(dir, rel);
      if (existsSync(candidate)) found.push(candidate);
    }
  }
  return found;
}
function resolveConsumerScopesPath(repoRoot, env = process.env, explicit) {
  if (explicit) return explicit;
  const fromEnv = env.FOOTHOLD_SCOPES_PATH ?? env.CONSUMER_SCOPES_PATH;
  if (fromEnv && existsSync(fromEnv)) {
    return fromEnv;
  }
  for (const path of orgNamedConsumerScopesCandidates(repoRoot, env)) {
    if (existsSync(path)) return path;
  }
  for (const path of deskConsumerScopesCandidates(repoRoot)) {
    return path;
  }
  for (const path of userConsumerScopesCandidates(env)) {
    if (existsSync(path)) return path;
  }
  const pkg = readConsumerInstallConfig(repoRoot);
  const fromPkg = pkg.consumerInstall?.manifest ?? pkg.devRegistry?.manifest;
  if (fromPkg) {
    const abs = resolveRelative(repoRoot, fromPkg);
    if (existsSync(abs)) return abs;
  }
  const repoCandidates = [
    join(repoRoot, "consumer-scopes.json"),
    join(repoRoot, "tooling/consumer-scopes.json"),
    join(repoRoot, "config/consumer-scopes.json")
  ];
  for (const path of repoCandidates) {
    if (existsSync(path)) return path;
  }
  return null;
}

// src/vite/manifest-resolve.ts
import { createConsumerPortalResolve } from "@westlane/vite-resolver";
import { existsSync as existsSync4 } from "fs";
import { join as join4 } from "path";

// src/discovery/manifest.ts
import { existsSync as existsSync3, readFileSync as readFileSync3, readdirSync as readdirSync2 } from "fs";
import { join as join3 } from "path";

// src/discovery/paths.ts
import { existsSync as existsSync2, readdirSync, readFileSync as readFileSync2 } from "fs";
import { basename as basename2, join as join2, resolve as resolve2 } from "path";
function parseScopedPackageName(packageName) {
  const match = packageName.match(/^@([^/]+)\/([^/]+)$/);
  if (!match) return null;
  return { scope: `@${match[1]}`, shortName: match[2] };
}
function orgFolderBasenames(scopeFolder) {
  const bare = scopeFolder.startsWith("@") ? scopeFolder.slice(1) : scopeFolder;
  return [bare, `@${bare}`];
}
function matchesOrgFolderBasename(parentBasename, scopeFolder) {
  if (parentBasename === scopeFolder) return true;
  return parentBasename === `@${scopeFolder}`;
}
function findOrgFolder(repoRoot, scopeFolder, maxDepth = 6) {
  let dir = resolve2(repoRoot);
  for (let i = 0; i < maxDepth; i++) {
    const parent = resolve2(dir, "..");
    if (matchesOrgFolderBasename(basename2(parent), scopeFolder)) return parent;
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}
function packageJsonName(dir) {
  const pkgPath = join2(dir, "package.json");
  if (!existsSync2(pkgPath)) return null;
  try {
    const pkg = JSON.parse(readFileSync2(pkgPath, "utf8"));
    return typeof pkg.name === "string" ? pkg.name : null;
  } catch {
    return null;
  }
}
function resolveNamedPackageInCheckout(checkoutRoot, packageName) {
  if (packageJsonName(checkoutRoot) === packageName) return checkoutRoot;
  const parsed = parseScopedPackageName(packageName);
  const packagesDir = join2(checkoutRoot, "packages");
  if (!existsSync2(packagesDir)) return null;
  if (parsed) {
    const byShort = join2(packagesDir, parsed.shortName);
    if (packageJsonName(byShort) === packageName) return byShort;
  }
  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const abs = join2(packagesDir, entry.name);
    if (packageJsonName(abs) === packageName) return abs;
  }
  return null;
}
function resolvePackageRootFromOrgLayout(repoRoot, packageName) {
  const parsed = parseScopedPackageName(packageName);
  if (!parsed) return null;
  const scopeFolder = parsed.scope.slice(1);
  const { shortName } = parsed;
  const directSibling = resolveNamedPackageInCheckout(
    resolve2(repoRoot, "..", shortName),
    packageName
  );
  if (directSibling) return directSibling;
  const orgFolder = findOrgFolder(repoRoot, scopeFolder);
  if (orgFolder) {
    const hit = resolveNamedPackageInCheckout(join2(orgFolder, shortName), packageName);
    if (hit) return hit;
  }
  for (const orgBasename of orgFolderBasenames(scopeFolder)) {
    const crossOrg = resolve2(repoRoot, "../..", orgBasename, shortName);
    const hit = resolveNamedPackageInCheckout(crossOrg, packageName);
    if (hit) return hit;
  }
  return null;
}
function resolveRootFromEnv(env, key, defaultRel, repoRoot) {
  if (key && env[key]) return resolve2(env[key]);
  return resolve2(repoRoot, defaultRel);
}

// src/discovery/manifest.ts
var EMPTY_MANIFEST = { scopes: {} };
var PUBLIC_NPM_REGISTRIES = /* @__PURE__ */ new Set([
  "https://registry.npmjs.org",
  "https://registry.npmjs.com"
]);
function scopeRegistryIsPublicNpm(registry) {
  if (!registry) return false;
  const norm = registry.trim().replace(/\/+$/, "");
  return PUBLIC_NPM_REGISTRIES.has(norm);
}
function scopeSkipsSiblingInstall(scopeCfg) {
  if (scopeCfg.siblingInstall === false) return true;
  const hasMonorepos = (scopeCfg.monorepos?.length ?? 0) > 0;
  const hasOverrides = scopeCfg.packages !== void 0 && Object.keys(scopeCfg.packages).length > 0;
  if (hasMonorepos || hasOverrides) return false;
  return scopeRegistryIsPublicNpm(scopeCfg.registry);
}
function loadConsumerScopesManifest(path) {
  return JSON.parse(readFileSync3(path, "utf8"));
}
function loadConsumerScopesForRepo(repoRoot, env = process.env, explicitPath) {
  const path = resolveConsumerScopesPath(repoRoot, env, explicitPath);
  if (!path) return null;
  return loadConsumerScopesManifest(path);
}
function listDeclaredScopedDeps(repoRoot) {
  const pkgPath = join3(repoRoot, "package.json");
  if (!existsSync3(pkgPath)) return [];
  const pkg = JSON.parse(readFileSync3(pkgPath, "utf8"));
  const names = /* @__PURE__ */ new Set();
  for (const block of [pkg.dependencies, pkg.devDependencies, pkg.optionalDependencies]) {
    if (!block) continue;
    for (const name of Object.keys(block)) {
      if (name.startsWith("@")) names.add(name);
    }
  }
  return [...names].sort();
}
function discoverMonorepoPackages(monorepoRoot2) {
  const packagesDir = join3(monorepoRoot2, "packages");
  if (!existsSync3(packagesDir)) return {};
  const map = {};
  for (const entry of readdirSync2(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const rel = join3("packages", entry.name);
    if (existsSync3(join3(monorepoRoot2, rel, "package.json"))) {
      map[entry.name] = rel;
    }
  }
  return map;
}
function monorepoRoot(repoRoot, mono, env) {
  const root = resolveRootFromEnv(env, mono.rootEnv, mono.defaultRoot, repoRoot);
  const marker = mono.marker ?? "package.json";
  if (!existsSync3(join3(root, marker))) return null;
  return root;
}
function resolveFromMonorepo(repoRoot, mono, shortName, env) {
  const root = monorepoRoot(repoRoot, mono, env);
  if (!root) return null;
  const packages = mono.packages ?? (mono.discoverPackages ? discoverMonorepoPackages(root) : {});
  const rel = packages[shortName];
  if (!rel) return null;
  const abs = join3(root, rel);
  if (!existsSync3(join3(abs, "package.json"))) return null;
  return abs;
}
function resolvePackageOverride(repoRoot, cfg, env) {
  if (cfg.skipEnv && env[cfg.skipEnv] === "1") return null;
  if (!cfg.defaultRoot) return null;
  const root = resolveRootFromEnv(env, cfg.rootEnv, cfg.defaultRoot, repoRoot);
  const installPath = cfg.installPath ?? ".";
  const abs = join3(root, installPath);
  const marker = cfg.marker ?? "package.json";
  if (!existsSync3(join3(abs, marker))) return null;
  if (cfg.requireBuilt && !existsSync3(join3(abs, cfg.requireBuilt))) return null;
  return abs;
}
function resolveSiblingInstallPath(repoRoot, packageName, manifest, env = process.env) {
  const parsed = parseScopedPackageName(packageName);
  if (!parsed) return null;
  const scopeCfg = manifest.scopes[parsed.scope];
  if (!scopeCfg) return null;
  const override = scopeCfg.packages?.[parsed.shortName];
  if (override) {
    return resolvePackageOverride(repoRoot, override, env);
  }
  for (const mono of scopeCfg.monorepos ?? []) {
    const path = resolveFromMonorepo(repoRoot, mono, parsed.shortName, env);
    if (path) return path;
  }
  if (scopeSkipsSiblingInstall(scopeCfg)) {
    return null;
  }
  return resolvePackageRootFromOrgLayout(repoRoot, packageName);
}
function scopePatternFromManifest(manifest) {
  const scopes = Object.keys(manifest.scopes);
  if (scopes.length === 0) return null;
  const inner = scopes.map((s) => s.replace(/^@/, "")).join("|");
  return new RegExp(`^@(?:${inner})/[^/]+$`, "u");
}
function manifestOrEmpty(manifest) {
  return manifest ?? EMPTY_MANIFEST;
}

// src/vite/manifest-resolve.ts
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
    const resolve4 = options.resolveByPackage?.[packageName];
    if (sibling) {
      extraTargets.push({ packageName, packageRoot: sibling, resolve: resolve4 });
      continue;
    }
    const nm = join4(options.repoRoot, "node_modules", packageName, "package.json");
    if (existsSync4(nm)) {
      extraTargets.push({
        packageName,
        packageRoot: join4(options.repoRoot, "node_modules", packageName),
        resolve: resolve4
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

// src/graph/discover.ts
import { existsSync as existsSync5, readFileSync as readFileSync4 } from "fs";
import { join as join5, resolve as resolve3 } from "path";
var DEFAULT_GRAPH_SCRIPTS = [
  "check:graph",
  "check:deps",
  "check:browser-graph",
  "deps:layers"
];
var CONSUMER_GRAPH_CANDIDATES = [
  "consumer-graph.json",
  "tooling/consumer-graph.json",
  ".github/foothold/consumer-graph.json",
  "config/consumer-graph.json"
];
var DEFAULT_DEPCRUISE_CONFIGS = [
  "config/dependency-cruiser.mjs",
  "config/dependency-cruiser.cjs",
  "tooling/dependency-cruiser.mjs"
];
function resolveConsumerGraphPath(repoRoot) {
  const root = resolve3(repoRoot);
  for (const rel of CONSUMER_GRAPH_CANDIDATES) {
    const path = join5(root, rel);
    if (existsSync5(path)) return path;
  }
  return null;
}
function loadConsumerGraphManifest(path) {
  return JSON.parse(readFileSync4(path, "utf8"));
}
function mergeStringLists(...lists) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const list of lists) {
    if (!list) continue;
    for (const item of list) {
      if (seen.has(item)) continue;
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}
function knipMode(repo, desk) {
  if (repo?.knip != null) return repo.knip;
  if (desk?.knip != null) return desk.knip;
  return "if-present";
}
function resolveGraphConfigForRepo(repoRoot, deskPolicy, explicitRepoGraph) {
  const root = resolve3(repoRoot);
  const repoGraphPath = resolveConsumerGraphPath(root);
  const repoGraph = explicitRepoGraph ?? (repoGraphPath ? loadConsumerGraphManifest(repoGraphPath) : null);
  const deskGraph = deskPolicy?.graph ?? null;
  const pkgPath = join5(root, "package.json");
  let pkgScripts = {};
  if (existsSync5(pkgPath)) {
    const pkg = JSON.parse(readFileSync4(pkgPath, "utf8"));
    pkgScripts = pkg.scripts ?? {};
  }
  const browserEntries = mergeStringLists(
    deskGraph?.browserEntries,
    repoGraph?.browserEntries
  ).map((e) => resolve3(root, e));
  const preferBrowser = repoGraph?.preferBrowser ?? deskGraph?.preferBrowser ?? true;
  const preferBrowserRootOnly = repoGraph?.preferBrowserRootOnly ?? deskGraph?.preferBrowserRootOnly ?? true;
  const resolveByPackage = {
    ...deskGraph?.resolveByPackage ?? {},
    ...repoGraph?.resolveByPackage ?? {}
  };
  const packageRoots = {};
  const mergeRoots = (map) => {
    if (!map) return;
    for (const [name, rel] of Object.entries(map)) {
      packageRoots[name] = resolve3(root, rel);
    }
  };
  mergeRoots(deskGraph?.packageRoots);
  mergeRoots(repoGraph?.packageRoots);
  if (preferBrowser) {
    for (const packageName of Object.keys(packageRoots)) {
      if (resolveByPackage[packageName] != null) continue;
      resolveByPackage[packageName] = {
        preferBrowser: true,
        preferBrowserRootOnly
      };
    }
  }
  const knipConfigRel = repoGraph?.knipConfig ?? deskGraph?.knipConfig ?? null;
  const knipConfig = knipConfigRel ? resolve3(root, knipConfigRel) : null;
  const scriptNames = mergeStringLists(
    deskGraph?.scripts,
    repoGraph?.scripts,
    deskGraph?.scripts == null && repoGraph?.scripts == null ? [...DEFAULT_GRAPH_SCRIPTS] : void 0
  );
  const depCruise = mergeStringLists(
    typeof deskGraph?.dependencyCruiserConfig === "string" ? [deskGraph.dependencyCruiserConfig] : deskGraph?.dependencyCruiserConfig,
    typeof repoGraph?.dependencyCruiserConfig === "string" ? [repoGraph.dependencyCruiserConfig] : repoGraph?.dependencyCruiserConfig,
    ...DEFAULT_DEPCRUISE_CONFIGS.map((c) => existsSync5(join5(root, c)) ? [c] : void 0)
  );
  const hasCheckGraphScript = Boolean(pkgScripts["check:graph"]?.includes("foothold graph"));
  const optedIn = browserEntries.length > 0 || repoGraphPath != null || hasCheckGraphScript || scriptNames.some((name) => pkgScripts[name] != null) || depCruise.length > 0;
  return {
    optedIn,
    browserEntries,
    preferBrowser,
    preferBrowserRootOnly,
    resolveByPackage,
    packageRoots,
    knipConfig: knipConfig && existsSync5(knipConfig) ? knipConfig : null,
    scripts: scriptNames.filter((name) => pkgScripts[name] != null),
    knip: knipMode(repoGraph, deskGraph),
    dependencyCruiserConfig: depCruise.filter((c) => existsSync5(join5(root, c)))
  };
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
