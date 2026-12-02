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
  const pkg = readConsumerInstallConfig(repoRoot);
  const fromPkg = pkg.consumerInstall?.manifest ?? pkg.devRegistry?.manifest;
  if (fromPkg) {
    const abs = resolveRelative(repoRoot, fromPkg);
    if (existsSync(abs)) return abs;
  }
  for (const path of deskConsumerScopesCandidates(repoRoot)) {
    if (existsSync(path)) return path;
  }
  for (const path of orgNamedConsumerScopesCandidates(repoRoot, env)) {
    if (existsSync(path)) return path;
  }
  for (const path of userConsumerScopesCandidates(env)) {
    if (existsSync(path)) return path;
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

// src/vite/resolver/portaled-package-root.ts
import { existsSync as existsSync2, readFileSync as readFileSync2, realpathSync } from "fs";
import { basename as basename2, dirname as dirname2, resolve as resolve2 } from "path";
function isPortaledInstallSpecifier(specifier) {
  if (!specifier) return false;
  return specifier.startsWith("portal:") || specifier.startsWith("link:");
}
function parseScopedPackageName(packageName) {
  const match = packageName.match(/^@([^/]+)\/([^/]+)$/);
  if (!match) return null;
  return { scope: match[1], shortName: match[2] };
}
function consumerOrgFolderName(repoRoot) {
  return basename2(resolve2(repoRoot, ".."));
}
function resolvePackageRootFromOrgLayout(repoRoot, packageName) {
  const parsed = parseScopedPackageName(packageName);
  if (!parsed) return null;
  const { scope, shortName } = parsed;
  const sameOrg = resolve2(repoRoot, "..", shortName);
  if (consumerOrgFolderName(repoRoot) === scope && existsSync2(resolve2(sameOrg, "package.json"))) {
    return sameOrg;
  }
  const crossOrg = resolve2(repoRoot, "../..", scope, shortName);
  if (existsSync2(resolve2(crossOrg, "package.json"))) {
    return crossOrg;
  }
  const nested = resolve2(crossOrg, "packages", shortName);
  if (existsSync2(resolve2(nested, "package.json"))) {
    return nested;
  }
  return null;
}
function resolvePackageRootFromNodeModules(repoRoot, packageName) {
  const pkgJson = resolve2(repoRoot, "node_modules", packageName, "package.json");
  if (!existsSync2(pkgJson)) return null;
  try {
    return dirname2(realpathSync(pkgJson));
  } catch {
    return dirname2(pkgJson);
  }
}
function resolvePortaledPackageRoot(repoRoot, packageName) {
  return resolvePackageRootFromNodeModules(repoRoot, packageName) ?? resolvePackageRootFromOrgLayout(repoRoot, packageName);
}
var DEFAULT_SCOPE_PATTERN = /^@[^/]+\/[^/]+$/u;
function listPortaledScopedPackageNames(repoRoot, options = {}) {
  const pattern = options.scopePattern ?? DEFAULT_SCOPE_PATTERN;
  const names = /* @__PURE__ */ new Set();
  const rootPkgPath = resolve2(repoRoot, "package.json");
  if (!existsSync2(rootPkgPath)) return [];
  const rootPkg = JSON.parse(readFileSync2(rootPkgPath, "utf8"));
  const portaledOnly = options.portaledInstallsOnly === true;
  for (const [key, specifier] of Object.entries(rootPkg.resolutions ?? {})) {
    if (!pattern.test(key)) continue;
    if (portaledOnly && !isPortaledInstallSpecifier(specifier)) continue;
    names.add(key);
  }
  for (const block of [rootPkg.dependencies, rootPkg.devDependencies]) {
    for (const [key, specifier] of Object.entries(block ?? {})) {
      if (!pattern.test(key)) continue;
      if (portaledOnly && !isPortaledInstallSpecifier(specifier)) continue;
      names.add(key);
    }
  }
  return [...names].sort();
}

// src/vite/resolver/package-export-resolve.ts
import { readFileSync as readFileSync3 } from "fs";
import { join as join2 } from "path";
function readExports(packageRoot) {
  const pkg = JSON.parse(readFileSync3(join2(packageRoot, "package.json"), "utf8"));
  return pkg.exports ?? {};
}
function pickPackageExportTarget(entry, options = {}) {
  if (typeof entry === "string") return entry;
  if (options.preferBrowser && entry.browser) {
    if (typeof entry.browser === "string") return entry.browser;
    return pickPackageExportTarget(entry.browser, { ...options, preferBrowser: false });
  }
  if (options.preferDevelopment && entry.development) {
    if (typeof entry.development === "string") return entry.development;
    return pickPackageExportTarget(entry.development, { ...options, preferDevelopment: false });
  }
  if (options.preferSource && entry.source) return entry.source;
  if (options.preferBuilt) {
    for (const key of ["import", "default", "require", "types", "source"]) {
      const candidate = entry[key];
      if (candidate === void 0) continue;
      if (typeof candidate === "string") return candidate;
      const nested = pickPackageExportTarget(candidate, { ...options, preferBuilt: true });
      if (nested) return nested;
    }
    return null;
  }
  if (entry.source) return entry.source;
  if (entry.development) return entry.development;
  for (const key of ["import", "default", "require", "types"]) {
    const candidate = entry[key];
    if (candidate === void 0) continue;
    if (typeof candidate === "string") return candidate;
    const nested = pickPackageExportTarget(candidate, options);
    if (nested) return nested;
  }
  return null;
}
function exportMapKey(packageName, specifier) {
  if (specifier === packageName) return ".";
  if (!specifier.startsWith(`${packageName}/`)) return null;
  return `.${specifier.slice(packageName.length)}`;
}
function substituteExportMapStar(template, suffix) {
  return template.includes("*") ? template.replace(/\*/g, suffix) : template;
}
function expandWildcardExportEntry(entry, suffix) {
  if (typeof entry === "string") {
    return substituteExportMapStar(entry, suffix);
  }
  const expanded = {};
  for (const [key, value] of Object.entries(entry)) {
    if (typeof value === "string") {
      expanded[key] = substituteExportMapStar(value, suffix);
    }
  }
  return expanded;
}
var PACKAGE_EXPORT_CONDITIONS = /* @__PURE__ */ new Set([
  "import",
  "require",
  "default",
  "types",
  "browser",
  "development",
  "source",
  "node",
  "module"
]);
function isRootExportConditionsMap(exports) {
  const keys = Object.keys(exports);
  if (keys.length === 0) return false;
  return keys.every((key) => PACKAGE_EXPORT_CONDITIONS.has(key) || key.endsWith("/*"));
}
function lookupExportEntry(exports, subpathKey) {
  const direct = exports[subpathKey];
  if (direct !== void 0) return direct;
  if (subpathKey === "." && isRootExportConditionsMap(exports)) {
    return exports;
  }
  for (const [pattern, entry] of Object.entries(exports)) {
    if (!pattern.endsWith("/*")) continue;
    const prefix = pattern.slice(0, -1);
    if (!subpathKey.startsWith(prefix)) continue;
    const suffix = subpathKey.slice(prefix.length);
    if (!suffix || suffix.includes("/")) continue;
    return expandWildcardExportEntry(entry, suffix);
  }
  return void 0;
}
function resolveExportEntryToFilesystem(packageRoot, exports, entry, resolveOptions, depth = 0) {
  if (depth > 16) return null;
  const rel = pickPackageExportTarget(entry, resolveOptions);
  if (!rel || typeof rel !== "string") return null;
  let redirected = exports[rel];
  if (redirected === void 0 && rel.startsWith("./") && !/\.[cm]?[tj]sx?$/i.test(rel)) {
    redirected = lookupExportEntry(exports, rel);
  }
  if (redirected !== void 0) {
    return resolveExportEntryToFilesystem(packageRoot, exports, redirected, resolveOptions, depth + 1);
  }
  return join2(packageRoot, rel.replace(/^\.\//, ""));
}
function resolvePackageExport(target, specifier, skipSpecifiers) {
  if (skipSpecifiers?.has(specifier)) return null;
  const subpathKey = exportMapKey(target.packageName, specifier);
  if (!subpathKey) return null;
  const exports = readExports(target.packageRoot);
  const entry = lookupExportEntry(exports, subpathKey);
  if (!entry) return null;
  let resolveOptions = target.resolve ?? {};
  if (resolveOptions.preferBrowserRootOnly && resolveOptions.preferBrowser && subpathKey !== ".") {
    const hasBrowserExport = typeof entry === "object" && entry !== null && !Array.isArray(entry) && entry.browser != null;
    const { preferBrowserRootOnly: _drop, ...rest } = resolveOptions;
    resolveOptions = {
      ...rest,
      preferBrowser: hasBrowserExport
    };
  }
  return resolveExportEntryToFilesystem(target.packageRoot, exports, entry, resolveOptions);
}
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function packageExportResolvePlugin(targets, options = {}) {
  const skip = options.skipSpecifiers;
  const byPrefix = [...targets].sort((a, b) => b.packageName.length - a.packageName.length);
  return {
    name: options.name ?? "vite-resolver-package-exports",
    enforce: "pre",
    resolveId(source) {
      for (const target of byPrefix) {
        const resolved = resolvePackageExport(target, source, skip);
        if (resolved) return resolved;
      }
      return null;
    }
  };
}
function packageExportEsbuildResolvePlugin(targets, options = {}) {
  const skip = options.skipSpecifiers;
  const patterns = targets.map((t) => `^${escapeRegExp(t.packageName)}(\\/|$)`);
  const combined = new RegExp(patterns.join("|"));
  return {
    name: options.name ?? "vite-resolver-package-exports-esbuild",
    setup(build) {
      build.onResolve({ filter: combined }, (args) => {
        for (const target of targets) {
          const path = resolvePackageExport(target, args.path, skip);
          if (path) return { path };
        }
        return null;
      });
    }
  };
}

// src/vite/resolver/discover.ts
function discoverPortaledPackageExportTargets(repoRoot, options = {}) {
  const targets = [...options.extraTargets ?? []];
  const pinnedPackages = new Set(targets.map((t) => t.packageName));
  for (const packageName of listPortaledScopedPackageNames(repoRoot, options)) {
    if (pinnedPackages.has(packageName)) continue;
    const packageRoot = resolvePortaledPackageRoot(repoRoot, packageName);
    if (!packageRoot) continue;
    targets.push({
      packageName,
      packageRoot,
      resolve: options.resolveByPackage?.[packageName]
    });
  }
  return targets.sort((a, b) => b.packageName.length - a.packageName.length);
}
function packageRootFromTargets(targets, packageName) {
  return targets.find((t) => t.packageName === packageName)?.packageRoot ?? null;
}
function assertPackageRootFromTargets(targets, packageName) {
  const root = packageRootFromTargets(targets, packageName);
  if (!root) {
    throw new Error(
      `Missing ${packageName} in consumer install graph \u2014 declare portal/link on the root package.json.`
    );
  }
  return root;
}

// src/vite/resolver/optimize-deps.ts
function withOptimizeDepsEsbuildPlugins(optimizeDeps, ...plugins) {
  if (plugins.length === 0) {
    return optimizeDeps;
  }
  return {
    ...optimizeDeps,
    esbuildOptions: {
      ...optimizeDeps.esbuildOptions,
      plugins: [...optimizeDeps.esbuildOptions?.plugins ?? [], ...plugins]
    }
  };
}

// src/vite/resolver/consumer-peer-resolve.ts
import { existsSync as existsSync3, readFileSync as readFileSync4 } from "fs";
import { createRequire } from "module";
import { dirname as dirname3, join as join3, resolve as resolve3, sep } from "path";
import { fileURLToPath as fileURLToPath2, pathToFileURL } from "url";
function npmPackageName(specifier) {
  return specifier.startsWith("@") ? specifier.split("/").slice(0, 2).join("/") : specifier.split("/")[0] ?? specifier;
}
function readConsumerDependencyNames(manifestPath) {
  const pkg = JSON.parse(readFileSync4(manifestPath, "utf8"));
  return /* @__PURE__ */ new Set([
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {})
  ]);
}
function importerUnderPortaledRoot(importer, portaledRoots) {
  const normalizedImporter = resolve3(importer);
  return portaledRoots.some((root) => {
    const normalizedRoot = resolve3(root);
    return normalizedImporter === normalizedRoot || normalizedImporter.startsWith(`${normalizedRoot}${sep}`);
  });
}
var DEFAULT_EXCLUDE = ["vitest", "@vitest/runner", "@vitest/utils", "@vitest/expect"];
function resolveConsumerPackageRoot(packageName, consumerRoot, requireFromConsumer) {
  try {
    let dir = dirname3(requireFromConsumer.resolve(packageName));
    while (dir !== dirname3(dir)) {
      const pkgJsonPath = join3(dir, "package.json");
      if (existsSync3(pkgJsonPath)) {
        const pkg = JSON.parse(readFileSync4(pkgJsonPath, "utf8"));
        if (pkg.name === packageName) return dir;
      }
      dir = dirname3(dir);
    }
  } catch {
  }
  const hoisted = join3(consumerRoot, "node_modules", packageName);
  return existsSync3(join3(hoisted, "package.json")) ? hoisted : void 0;
}
function resolvePeerFromConsumerInstall(source, consumerRoot, requireFromConsumer) {
  const packageName = npmPackageName(source);
  const packageRoot = resolveConsumerPackageRoot(packageName, consumerRoot, requireFromConsumer);
  if (!packageRoot) return void 0;
  const target = {
    packageName,
    packageRoot,
    resolve: { preferBuilt: true }
  };
  const fromExports = resolvePackageExport(target, source);
  if (fromExports) return fromExports;
  try {
    return requireFromConsumer.resolve(source);
  } catch {
    return void 0;
  }
}
function consumerPeerResolvePlugin(options) {
  const {
    consumerRoot,
    dependencyManifest,
    portaledPackageRoots,
    excludePackageNames = DEFAULT_EXCLUDE,
    name = "consumer-peer-resolve"
  } = options;
  const consumerPkgJson = resolve3(consumerRoot, "package.json");
  const requireFromConsumer = createRequire(consumerPkgJson);
  const consumerResolveParent = pathToFileURL(consumerPkgJson);
  const consumerDependencies = readConsumerDependencyNames(dependencyManifest);
  const exclude = new Set(excludePackageNames);
  const normalizedPortaledRoots = portaledPackageRoots.map((root) => resolve3(root));
  return {
    name,
    enforce: "pre",
    async resolveId(source, importer) {
      const packageName = npmPackageName(source);
      if (exclude.has(packageName)) {
        return void 0;
      }
      const pinVue = source === "vue" || source.startsWith("@vue/");
      const portaledImporter = importer != null && importerUnderPortaledRoot(importer, normalizedPortaledRoots);
      if (!pinVue && !portaledImporter) {
        return void 0;
      }
      if (!pinVue && !consumerDependencies.has(packageName)) {
        return void 0;
      }
      try {
        const resolved = await import.meta.resolve(source, consumerResolveParent);
        return fileURLToPath2(resolved);
      } catch {
        return resolvePeerFromConsumerInstall(source, consumerRoot, requireFromConsumer);
      }
    }
  };
}

// src/vite/resolver/index.ts
function createConsumerPortalResolve(repoRoot, options = {}) {
  const { skipSpecifiers, name, ...discover } = options;
  const targets = discoverPortaledPackageExportTargets(repoRoot, discover);
  return {
    targets,
    vitePlugin: packageExportResolvePlugin(targets, { skipSpecifiers, name }),
    esbuildPlugin: packageExportEsbuildResolvePlugin(targets, {
      skipSpecifiers,
      name: name ? `${name}-esbuild` : void 0
    })
  };
}

// src/vite/manifest-resolve.ts
import { existsSync as existsSync6 } from "fs";
import { join as join6 } from "path";

// src/discovery/manifest.ts
import { existsSync as existsSync5, readFileSync as readFileSync6, readdirSync as readdirSync2 } from "fs";
import { join as join5 } from "path";

// src/discovery/normalize-scopes.ts
function assertNoRetiredKeys(scopeKey, scope) {
  if (scope.monorepos !== void 0) {
    throw new Error(
      `consumer-scopes: scope ${scopeKey} still uses "monorepos" \u2014 rename to "checkouts"`
    );
  }
  for (const entry of scope.checkouts ?? []) {
    if ("discoverPackages" in entry && entry.discoverPackages !== void 0) {
      throw new Error(
        `consumer-scopes: checkout "${entry.id}" still uses "discoverPackages" \u2014 rename to "discoverUnderPackages"`
      );
    }
  }
}
function mergeScopeCheckoutRoots(scope) {
  return [...scope.checkouts ?? []];
}
function scopeHasLocalInstallHints(scope) {
  if (scope.deskRoot) return true;
  if ((scope.checkouts?.length ?? 0) > 0) return true;
  if (scope.packages !== void 0 && Object.keys(scope.packages).length > 0) return true;
  return false;
}
function normalizeScopeConfig(scopeKey, scope) {
  assertNoRetiredKeys(scopeKey, scope);
  const checkouts = mergeScopeCheckoutRoots(scope);
  const { checkouts: _drop, ...rest } = scope;
  return {
    ...rest,
    ...checkouts.length > 0 ? { checkouts } : {}
  };
}
function normalizeConsumerScopesManifest(raw) {
  const scopes = {};
  for (const [scope, cfg] of Object.entries(raw.scopes ?? {})) {
    scopes[scope] = normalizeScopeConfig(scope, cfg);
  }
  return {
    registryOnlyEnv: raw.registryOnlyEnv,
    probePackages: raw.probePackages,
    linkSelfPackage: raw.linkSelfPackage,
    dedupePackages: raw.dedupePackages,
    scopes,
    _doc: raw._doc
  };
}
function checkoutDiscoversUnderPackages(cfg) {
  return cfg.discoverUnderPackages === true;
}

// src/discovery/paths.ts
import { existsSync as existsSync4, readdirSync, readFileSync as readFileSync5 } from "fs";
import { basename as basename3, join as join4, resolve as resolve4 } from "path";
function parseScopedPackageName2(packageName) {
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
  let dir = resolve4(repoRoot);
  for (let i = 0; i < maxDepth; i++) {
    const parent = resolve4(dir, "..");
    if (matchesOrgFolderBasename(basename3(parent), scopeFolder)) return parent;
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}
function packageJsonName(dir) {
  const pkgPath = join4(dir, "package.json");
  if (!existsSync4(pkgPath)) return null;
  try {
    const pkg = JSON.parse(readFileSync5(pkgPath, "utf8"));
    return typeof pkg.name === "string" ? pkg.name : null;
  } catch {
    return null;
  }
}
function resolveNamedPackageInCheckout(checkoutRoot, packageName) {
  if (packageJsonName(checkoutRoot) === packageName) return checkoutRoot;
  const parsed = parseScopedPackageName2(packageName);
  const packagesDir = join4(checkoutRoot, "packages");
  if (!existsSync4(packagesDir)) return null;
  if (parsed) {
    const byShort = join4(packagesDir, parsed.shortName);
    if (packageJsonName(byShort) === packageName) return byShort;
  }
  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const abs = join4(packagesDir, entry.name);
    if (packageJsonName(abs) === packageName) return abs;
  }
  return null;
}
function resolvePackageRootFromOrgLayout2(repoRoot, packageName) {
  const parsed = parseScopedPackageName2(packageName);
  if (!parsed) return null;
  const scopeFolder = parsed.scope.slice(1);
  const { shortName } = parsed;
  const directSibling = resolveNamedPackageInCheckout(
    resolve4(repoRoot, "..", shortName),
    packageName
  );
  if (directSibling) return directSibling;
  const orgFolder = findOrgFolder(repoRoot, scopeFolder);
  if (orgFolder) {
    const hit = resolveNamedPackageInCheckout(join4(orgFolder, shortName), packageName);
    if (hit) return hit;
  }
  for (const orgBasename of orgFolderBasenames(scopeFolder)) {
    const crossOrg = resolve4(repoRoot, "../..", orgBasename, shortName);
    const hit = resolveNamedPackageInCheckout(crossOrg, packageName);
    if (hit) return hit;
  }
  return null;
}
function resolveRootFromEnv(env, key, defaultRel, repoRoot) {
  if (key && env[key]) return resolve4(env[key]);
  return resolve4(repoRoot, defaultRel);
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
  if (scopeHasLocalInstallHints(scopeCfg)) return false;
  return scopeRegistryIsPublicNpm(scopeCfg.registry);
}
function loadConsumerScopesManifest(path) {
  const raw = JSON.parse(readFileSync6(path, "utf8"));
  return normalizeConsumerScopesManifest(raw);
}
function loadConsumerScopesForRepo(repoRoot, env = process.env, explicitPath) {
  const path = resolveConsumerScopesPath(repoRoot, env, explicitPath);
  if (!path) return null;
  return loadConsumerScopesManifest(path);
}
function listDeclaredScopedDeps(repoRoot) {
  const pkgPath = join5(repoRoot, "package.json");
  if (!existsSync5(pkgPath)) return [];
  const pkg = JSON.parse(readFileSync6(pkgPath, "utf8"));
  const names = /* @__PURE__ */ new Set();
  for (const block of [pkg.dependencies, pkg.devDependencies, pkg.optionalDependencies]) {
    if (!block) continue;
    for (const name of Object.keys(block)) {
      if (name.startsWith("@")) names.add(name);
    }
  }
  const resolutions = pkg.resolutions ?? {};
  for (const [name, locator] of Object.entries(resolutions)) {
    if (!name.startsWith("@")) continue;
    if (typeof locator === "string" && (locator.startsWith("portal:") || locator.startsWith("link:"))) {
      names.add(name);
    }
  }
  return [...names].sort();
}
function discoverMonorepoPackages(monorepoRoot) {
  const packagesDir = join5(monorepoRoot, "packages");
  if (!existsSync5(packagesDir)) return {};
  const map = {};
  for (const entry of readdirSync2(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const rel = join5("packages", entry.name);
    if (existsSync5(join5(monorepoRoot, rel, "package.json"))) {
      map[entry.name] = rel;
    }
  }
  return map;
}
function checkoutRootDir(repoRoot, checkout, env) {
  const root = resolveRootFromEnv(env, checkout.rootEnv, checkout.defaultRoot, repoRoot);
  const marker = checkout.marker ?? "package.json";
  if (!existsSync5(join5(root, marker))) return null;
  return root;
}
function resolveFromCheckoutRoot(repoRoot, checkout, shortName, env) {
  const root = checkoutRootDir(repoRoot, checkout, env);
  if (!root) return null;
  const packages = checkout.packages ?? (checkoutDiscoversUnderPackages(checkout) ? discoverMonorepoPackages(root) : {});
  const rel = packages[shortName];
  if (!rel) return null;
  const abs = join5(root, rel);
  if (!existsSync5(join5(abs, "package.json"))) return null;
  return abs;
}
function resolvePackageOverride(repoRoot, cfg, env) {
  if (cfg.skipEnv && env[cfg.skipEnv] === "1") return null;
  if (!cfg.defaultRoot) return null;
  const root = resolveRootFromEnv(env, cfg.rootEnv, cfg.defaultRoot, repoRoot);
  const installPath = cfg.installPath ?? ".";
  const abs = join5(root, installPath);
  const marker = cfg.marker ?? "package.json";
  if (!existsSync5(join5(abs, marker))) return null;
  if (cfg.requireBuilt && !existsSync5(join5(abs, cfg.requireBuilt))) return null;
  return abs;
}
function resolveSiblingInstallPath(repoRoot, packageName, manifest, env = process.env) {
  const parsed = parseScopedPackageName2(packageName);
  if (!parsed) return null;
  const scopeCfg = manifest.scopes[parsed.scope];
  if (!scopeCfg) return null;
  const overrideCfg = scopeCfg.packages?.[parsed.shortName];
  if (overrideCfg?.siblingInstall === false) {
    return null;
  }
  if (overrideCfg?.skipEnv && env[overrideCfg.skipEnv] === "1") {
    return null;
  }
  if (overrideCfg) {
    const fromOverride = resolvePackageOverride(repoRoot, overrideCfg, env);
    if (fromOverride) return fromOverride;
  }
  for (const checkout of mergeScopeCheckoutRoots(scopeCfg)) {
    const path = resolveFromCheckoutRoot(repoRoot, checkout, parsed.shortName, env);
    if (path) return path;
  }
  if (scopeSkipsSiblingInstall(scopeCfg)) {
    return null;
  }
  return resolvePackageRootFromOrgLayout2(repoRoot, packageName);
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
    const resolve6 = options.resolveByPackage?.[packageName];
    if (sibling) {
      extraTargets.push({ packageName, packageRoot: sibling, resolve: resolve6 });
      continue;
    }
    const nm = join6(options.repoRoot, "node_modules", packageName, "package.json");
    if (existsSync6(nm)) {
      extraTargets.push({
        packageName,
        packageRoot: join6(options.repoRoot, "node_modules", packageName),
        resolve: resolve6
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
import { existsSync as existsSync7, readFileSync as readFileSync7 } from "fs";
import { join as join7, resolve as resolve5 } from "path";
var DEFAULT_GRAPH_SCRIPTS = [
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
  const root = resolve5(repoRoot);
  for (const rel of CONSUMER_GRAPH_CANDIDATES) {
    const path = join7(root, rel);
    if (existsSync7(path)) return path;
  }
  return null;
}
function loadConsumerGraphManifest(path) {
  return JSON.parse(readFileSync7(path, "utf8"));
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
  const root = resolve5(repoRoot);
  const repoGraphPath = resolveConsumerGraphPath(root);
  const repoGraph = explicitRepoGraph ?? (repoGraphPath ? loadConsumerGraphManifest(repoGraphPath) : null);
  const deskGraph = deskPolicy?.graph ?? null;
  const pkgPath = join7(root, "package.json");
  let pkgScripts = {};
  if (existsSync7(pkgPath)) {
    const pkg = JSON.parse(readFileSync7(pkgPath, "utf8"));
    pkgScripts = pkg.scripts ?? {};
  }
  const browserEntries = mergeStringLists(
    deskGraph?.browserEntries,
    repoGraph?.browserEntries
  ).map((e) => resolve5(root, e));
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
      packageRoots[name] = resolve5(root, rel);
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
  const knipConfig = knipConfigRel ? resolve5(root, knipConfigRel) : null;
  const scriptNames = mergeStringLists(
    deskGraph?.scripts,
    repoGraph?.scripts,
    deskGraph?.scripts == null && repoGraph?.scripts == null ? [...DEFAULT_GRAPH_SCRIPTS] : void 0
  );
  const depCruise = mergeStringLists(
    typeof deskGraph?.dependencyCruiserConfig === "string" ? [deskGraph.dependencyCruiserConfig] : deskGraph?.dependencyCruiserConfig,
    typeof repoGraph?.dependencyCruiserConfig === "string" ? [repoGraph.dependencyCruiserConfig] : repoGraph?.dependencyCruiserConfig,
    ...DEFAULT_DEPCRUISE_CONFIGS.map((c) => existsSync7(join7(root, c)) ? [c] : void 0)
  );
  const dependencyCruiserConfig = depCruise.filter((c) => existsSync7(join7(root, c)));
  const depCruisePathsMerged = mergeStringLists(
    deskGraph?.dependencyCruiserPaths,
    repoGraph?.dependencyCruiserPaths
  );
  const dependencyCruiserPaths = depCruisePathsMerged.length > 0 ? depCruisePathsMerged : dependencyCruiserConfig.length > 0 ? ["."] : [];
  const hasCheckGraphScript = Boolean(pkgScripts["check:graph"]?.includes("foothold graph"));
  const optedIn = browserEntries.length > 0 || repoGraphPath != null || hasCheckGraphScript || scriptNames.some((name) => pkgScripts[name] != null) || dependencyCruiserConfig.length > 0;
  const runnableScripts = scriptNames.filter((name) => pkgScripts[name] != null);
  const scripts = dependencyCruiserConfig.length > 0 ? runnableScripts.filter((name) => name !== "check:deps") : runnableScripts;
  return {
    optedIn,
    browserEntries,
    preferBrowser,
    preferBrowserRootOnly,
    resolveByPackage,
    packageRoots,
    knipConfig: knipConfig && existsSync7(knipConfig) ? knipConfig : null,
    scripts,
    knip: knipMode(repoGraph, deskGraph),
    dependencyCruiserConfig,
    dependencyCruiserPaths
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
  assertPackageRootFromTargets,
  consumerOrgFolderName,
  consumerPeerResolvePlugin,
  createConsumerPortalResolve,
  createConsumerResolveFromConsumerGraph,
  createConsumerResolveFromManifest,
  discoverPortaledPackageExportTargets,
  listConsumerGraphPinnedPackages,
  listPortaledScopedPackageNames,
  packageExportEsbuildResolvePlugin,
  packageExportResolvePlugin,
  packageRootFromTargets,
  parseScopedPackageName,
  pickPackageExportTarget,
  resolveManifestPathForRepo,
  resolvePackageExport,
  resolvePackageRootFromNodeModules,
  resolvePackageRootFromOrgLayout,
  resolvePortaledPackageRoot,
  withOptimizeDepsEsbuildPlugins
};
