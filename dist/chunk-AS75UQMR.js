// src/config/paths.ts
import { existsSync, readFileSync } from "fs";
import { homedir } from "os";
import { basename, dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
function packageRootDir() {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 4; i++) {
    if (existsSync(join(dir, "package.json"))) {
      const name = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
      if (name.name === "foothold") {
        return dir;
      }
    }
    dir = join(dir, "..");
  }
  return join(dirname(fileURLToPath(import.meta.url)), "../..");
}
function bundledExampleManifestPath() {
  return join(packageRootDir(), "defaults/consumer-scopes.example.json");
}
function bundledExampleNpmrcPath() {
  return join(packageRootDir(), "defaults/consumer.npmrc.example");
}
function bundledExampleYarnrcPath() {
  return join(packageRootDir(), "defaults/consumer.yarnrc.example.yml");
}
function bundledExampleDependencyPolicyPath() {
  return join(packageRootDir(), "defaults/dependency-policy.example.json");
}
function bundledExampleBrandScanPath() {
  return join(packageRootDir(), "defaults/brand-scan.example.json");
}
function deskDependencyPolicyCandidates(repoRoot, maxLevels = 8) {
  const found = [];
  let dir = repoRoot;
  for (let i = 0; i < maxLevels; i++) {
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
    for (const rel of [
      ".github/foothold/dependency-policy.json",
      "foothold/dependency-policy.json"
    ]) {
      const candidate = join(dir, rel);
      if (existsSync(candidate)) found.push(candidate);
    }
  }
  return found;
}
function resolveOrgScanConfigPath(repoRoot, env = process.env, explicit) {
  if (explicit) return resolve(repoRoot, explicit);
  const fromEnv = env.FOOTHOLD_SCAN_CONFIG;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  let dir = resolve(repoRoot);
  for (let i = 0; i < 12; i++) {
    for (const rel of [".github/foothold/org-scan.json", "foothold/org-scan.json"]) {
      const candidate = join(dir, rel);
      if (existsSync(candidate)) return candidate;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  const repoCandidates = [
    join(repoRoot, "org-scan.json"),
    join(repoRoot, "tooling/org-scan.json")
  ];
  for (const path of repoCandidates) {
    if (existsSync(path)) return path;
  }
  return null;
}
function orgNamedDependencyPolicyCandidates(repoRoot, env = process.env) {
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
      out.push(join(root, `dependency-policy.${orgFolder}.json`));
    }
    dir = parent;
  }
  return out;
}
function resolveDependencyPolicyPath(repoRoot, env = process.env, explicit) {
  if (explicit) return explicit;
  const fromEnv = env.FOOTHOLD_DEPS_POLICY_PATH;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  for (const path of orgNamedDependencyPolicyCandidates(repoRoot, env)) {
    if (existsSync(path)) return path;
  }
  for (const path of deskDependencyPolicyCandidates(repoRoot)) {
    return path;
  }
  const xdgHome = env.XDG_CONFIG_HOME ?? join(env.HOME ?? homedir(), ".config");
  const userCandidates = [
    join(xdgHome, "foothold", "dependency-policy.json"),
    join(env.HOME ?? homedir(), ".foothold", "dependency-policy.json")
  ];
  for (const path of userCandidates) {
    if (existsSync(path)) return path;
  }
  const repoCandidates = [
    join(repoRoot, "dependency-policy.json"),
    join(repoRoot, "tooling/dependency-policy.json"),
    join(repoRoot, "config/dependency-policy.json")
  ];
  for (const path of repoCandidates) {
    if (existsSync(path)) return path;
  }
  return null;
}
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
function resolveNpmrcTemplatePath(repoRoot, env = process.env, explicit) {
  if (explicit && existsSync(explicit)) return explicit;
  if (env.CONSUMER_NPMRC_TEMPLATE && existsSync(env.CONSUMER_NPMRC_TEMPLATE)) {
    return env.CONSUMER_NPMRC_TEMPLATE;
  }
  const pkg = readConsumerInstallConfig(repoRoot);
  const fromPkg = pkg.consumerInstall?.npmrcTemplate ?? pkg.devRegistry?.npmrcTemplate;
  if (fromPkg) {
    const abs = resolveRelative(repoRoot, fromPkg);
    if (existsSync(abs)) return abs;
  }
  const candidates = [
    join(repoRoot, "consumer.npmrc.template"),
    join(repoRoot, ".npmrc.template"),
    join(repoRoot, "tooling/consumer.npmrc.template")
  ];
  for (const path of candidates) {
    if (existsSync(path)) return path;
  }
  return bundledExampleNpmrcPath();
}
function resolveYarnrcTemplatePath(repoRoot, env = process.env, explicit) {
  if (explicit && existsSync(explicit)) return explicit;
  if (env.CONSUMER_YARNRC_TEMPLATE && existsSync(env.CONSUMER_YARNRC_TEMPLATE)) {
    return env.CONSUMER_YARNRC_TEMPLATE;
  }
  const pkg = readConsumerInstallConfig(repoRoot);
  const fromPkg = pkg.consumerInstall?.yarnrcTemplate ?? pkg.devRegistry?.yarnrcTemplate;
  if (fromPkg) {
    const abs = resolveRelative(repoRoot, fromPkg);
    if (existsSync(abs)) return abs;
  }
  const candidates = [
    join(repoRoot, "consumer.yarnrc.template.yml"),
    join(repoRoot, "tooling/consumer.yarnrc.template.yml")
  ];
  for (const path of candidates) {
    if (existsSync(path)) return path;
  }
  return bundledExampleYarnrcPath();
}

// src/discovery/paths.ts
import { existsSync as existsSync2, readdirSync, readFileSync as readFileSync2 } from "fs";
import { basename as basename2, join as join2, resolve as resolve2 } from "path";
function parseScopedPackageName(packageName) {
  const match = packageName.match(/^@([^/]+)\/([^/]+)$/);
  if (!match) return null;
  return { scope: `@${match[1]}`, shortName: match[2] };
}
function consumerOrgFolderName(repoRoot) {
  return basename2(resolve2(repoRoot, ".."));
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
import { existsSync as existsSync3, readFileSync as readFileSync3, readdirSync as readdirSync2 } from "fs";
import { join as join3 } from "path";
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
function defaultManifestPath() {
  return bundledExampleManifestPath();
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
function isRegistryOnly(manifest, env) {
  for (const key of manifest.registryOnlyEnv ?? []) {
    if (key === "GITHUB_ACTIONS" && env.GITHUB_ACTIONS === "true") return true;
    if (env[key] === "1" || env[key] === "true") return true;
  }
  return false;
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

// src/graph/discover.ts
import { existsSync as existsSync4, readFileSync as readFileSync4 } from "fs";
import { join as join4, resolve as resolve3 } from "path";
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
    const path = join4(root, rel);
    if (existsSync4(path)) return path;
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
  const pkgPath = join4(root, "package.json");
  let pkgScripts = {};
  if (existsSync4(pkgPath)) {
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
    ...DEFAULT_DEPCRUISE_CONFIGS.map((c) => existsSync4(join4(root, c)) ? [c] : void 0)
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
    knipConfig: knipConfig && existsSync4(knipConfig) ? knipConfig : null,
    scripts: scriptNames.filter((name) => pkgScripts[name] != null),
    knip: knipMode(repoGraph, deskGraph),
    dependencyCruiserConfig: depCruise.filter((c) => existsSync4(join4(root, c)))
  };
}

export {
  packageRootDir,
  bundledExampleManifestPath,
  bundledExampleDependencyPolicyPath,
  bundledExampleBrandScanPath,
  deskDependencyPolicyCandidates,
  resolveOrgScanConfigPath,
  orgNamedDependencyPolicyCandidates,
  resolveDependencyPolicyPath,
  readConsumerInstallConfig,
  userConsumerScopesCandidates,
  deskConsumerScopesCandidates,
  resolveConsumerScopesPath,
  resolveNpmrcTemplatePath,
  resolveYarnrcTemplatePath,
  parseScopedPackageName,
  consumerOrgFolderName,
  findOrgFolder,
  resolveNamedPackageInCheckout,
  resolvePackageRootFromOrgLayout,
  resolveRootFromEnv,
  scopeSkipsSiblingInstall,
  loadConsumerScopesManifest,
  loadConsumerScopesForRepo,
  defaultManifestPath,
  listDeclaredScopedDeps,
  resolveSiblingInstallPath,
  isRegistryOnly,
  scopePatternFromManifest,
  manifestOrEmpty,
  DEFAULT_GRAPH_SCRIPTS,
  resolveConsumerGraphPath,
  loadConsumerGraphManifest,
  resolveGraphConfigForRepo
};
