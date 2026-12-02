// src/auth/token.ts
import { execSync } from "child_process";
import { existsSync, readFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";
function normalizeToken(token) {
  return token.replace(/\r/g, "").replace(/\n/g, "").trim();
}
function readTokenFromNpmrc() {
  const npmrc = join(homedir(), ".npmrc");
  if (!existsSync(npmrc)) return null;
  const lines = readFileSync(npmrc, "utf8").split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = lines[i].match(/^\/\/npm\.pkg\.github\.com\/:_authToken=(.+)$/);
    if (m?.[1] && !m[1].includes("${")) return normalizeToken(m[1]);
  }
  return null;
}
function readGhToken() {
  try {
    const out = execSync("gh auth token", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const t = normalizeToken(out);
    return t || null;
  } catch {
    return null;
  }
}
var CI_CANDIDATES = [
  "NODE_AUTH_TOKEN",
  "NPM_TOKEN",
  "GH_PAT",
  "PLATFORM_CI_GH_PAT",
  "PLATFORM_CI_NPM_TOKEN"
];
function readEnvCandidates(env) {
  for (const key of CI_CANDIDATES) {
    const raw = env[key];
    if (raw) {
      const t = normalizeToken(raw);
      if (t) return t;
    }
  }
  return null;
}
function isCiEnv(env) {
  return env.CI === "1" || env.CI === "true" || env.GITHUB_ACTIONS === "true";
}
function readGitHubPackagesToken(env = process.env) {
  const preferHome = env.FOOTHOLD_PREFER_HOMENPMRC === "1";
  if (preferHome) {
    const npmrc = readTokenFromNpmrc();
    if (npmrc) return npmrc;
  }
  const fromEnv = readEnvCandidates(env);
  if (fromEnv) return fromEnv;
  const gh = readGhToken();
  if (gh) return gh;
  if (!preferHome) {
    const npmrc = readTokenFromNpmrc();
    if (npmrc) return npmrc;
  }
  return null;
}
function readPublishGitHubPackagesToken(env = process.env) {
  if (isCiEnv(env)) {
    return readGitHubPackagesToken(env);
  }
  const preferHome = env.FOOTHOLD_PREFER_HOMENPMRC === "1";
  if (preferHome) {
    const npmrc = readTokenFromNpmrc();
    if (npmrc) return npmrc;
  }
  const gh = readGhToken();
  if (gh) return gh;
  const fromEnv = readEnvCandidates(env);
  if (fromEnv) return fromEnv;
  if (!preferHome) {
    const npmrc = readTokenFromNpmrc();
    if (npmrc) return npmrc;
  }
  return null;
}

// src/auth/ensure.ts
function ensureGitHubPackagesAuth(env = process.env) {
  const token = readGitHubPackagesToken(env);
  if (!token) {
    return {
      ok: false,
      token: null,
      exports: {},
      message: "No GitHub Packages token. Run: gh auth login -s read:packages (SSO per org) or set NODE_AUTH_TOKEN."
    };
  }
  const normalized = normalizeToken(token);
  return {
    ok: true,
    token: normalized,
    exports: {
      NODE_AUTH_TOKEN: normalized,
      NPM_TOKEN: normalized,
      GH_PAT: normalized
    }
  };
}
function applyEnsureToProcess(env = process.env) {
  const result = ensureGitHubPackagesAuth(env);
  if (result.ok && result.token) {
    env.NODE_AUTH_TOKEN = result.token;
    env.NPM_TOKEN = result.token;
    env.GH_PAT = result.token;
  }
  return result;
}

// src/registry/generate.ts
import { parse, stringify } from "yaml";
var NPM_AUTH_TOKEN_PLACEHOLDER = "${NODE_AUTH_TOKEN}";
var YARN_AUTH_TOKEN_PLACEHOLDER = "${NODE_AUTH_TOKEN:-}";
var DEFAULT_NPM_REGISTRY = "https://registry.npmjs.org/";
var GITHUB_PACKAGES = "https://npm.pkg.github.com";
function scopedRegistriesFromManifest(manifest) {
  const rows = [];
  for (const [scope, cfg] of Object.entries(manifest.scopes ?? {})) {
    if (!cfg.registry) continue;
    rows.push({ scope, registry: cfg.registry });
  }
  return rows.sort((a, b) => a.scope.localeCompare(b.scope));
}
function generateNpmrc(manifest) {
  const rows = scopedRegistriesFromManifest(manifest);
  const lines = [];
  for (const { scope, registry } of rows) {
    lines.push(`${scope}:registry=${registry}`);
  }
  const usesGithub = rows.some((r) => r.registry.startsWith(GITHUB_PACKAGES));
  if (usesGithub) {
    lines.push(`//npm.pkg.github.com/:_authToken=${NPM_AUTH_TOKEN_PLACEHOLDER}`);
  }
  lines.push(`registry=${DEFAULT_NPM_REGISTRY}`);
  return `${lines.join("\n")}
`;
}
function buildYarnNpmScopes(manifest) {
  const npmScopes = {};
  for (const { scope, registry } of scopedRegistriesFromManifest(manifest)) {
    const key = scope.startsWith("@") ? scope.slice(1) : scope;
    npmScopes[key] = {
      npmRegistryServer: registry,
      npmAuthToken: YARN_AUTH_TOKEN_PLACEHOLDER,
      npmAlwaysAuth: true
    };
  }
  return npmScopes;
}
function mergeYarnrcYaml(existingYaml, manifest) {
  const generated = buildYarnNpmScopes(manifest);
  const base = existingYaml && existingYaml.trim().length > 0 ? parse(existingYaml) : {};
  if (!base.npmScopes || typeof base.npmScopes !== "object") {
    base.npmScopes = {};
  }
  const npmScopes = base.npmScopes;
  for (const [key, entry] of Object.entries(generated)) {
    npmScopes[key] = entry;
  }
  const usesGithub = Object.values(generated).some(
    (e) => e.npmRegistryServer.startsWith(GITHUB_PACKAGES)
  );
  if (usesGithub) {
    if (!base.npmRegistries || typeof base.npmRegistries !== "object") {
      base.npmRegistries = {};
    }
    const registries = base.npmRegistries;
    registries[GITHUB_PACKAGES] = {
      ...registries[GITHUB_PACKAGES] ?? {},
      npmAuthToken: YARN_AUTH_TOKEN_PLACEHOLDER,
      npmAlwaysAuth: true
    };
  }
  return `${stringify(base)}`;
}
function applyLiteralToken(content, token) {
  return content.replace(/\$\{NODE_AUTH_TOKEN(?::-[^}]*)?\}/g, token).replace(/\$\{NPM_TOKEN(?::-[^}]*)?\}/g, token);
}

// src/config/consumer-scopes-path.ts
import { existsSync as existsSync2, readFileSync as readFileSync2 } from "fs";
import { homedir as homedir2 } from "os";
import { basename, dirname, join as join2, resolve } from "path";
function readConsumerInstallConfig(repoRoot) {
  const pkgPath = join2(repoRoot, "package.json");
  if (!existsSync2(pkgPath)) return {};
  return JSON.parse(readFileSync2(pkgPath, "utf8"));
}
function resolveRelative(repoRoot, rel) {
  return join2(repoRoot, rel);
}
function userConsumerScopesCandidates(env = process.env) {
  const home = env.HOME ?? env.USERPROFILE ?? homedir2();
  const xdg = env.XDG_CONFIG_HOME ?? join2(home, ".config");
  return [
    join2(xdg, "foothold", "consumer-scopes.json"),
    join2(home, ".foothold", "consumer-scopes.json")
  ];
}
function orgNamedConsumerScopesCandidates(repoRoot, env = process.env) {
  const home = env.HOME ?? env.USERPROFILE ?? homedir2();
  const xdg = env.XDG_CONFIG_HOME ?? join2(home, ".config");
  const configRoots = [join2(xdg, "foothold"), join2(home, ".foothold")];
  const out = [];
  let dir = resolve(repoRoot);
  for (let i = 0; i < 8; i++) {
    const parent = dirname(dir);
    if (parent === dir) break;
    const orgFolder = basename(parent);
    for (const root of configRoots) {
      out.push(join2(root, `consumer-scopes.${orgFolder}.json`));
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
      const candidate = join2(dir, rel);
      if (existsSync2(candidate)) found.push(candidate);
    }
  }
  return found;
}
function resolveConsumerScopesPath(repoRoot, env = process.env, explicit) {
  if (explicit) return explicit;
  const fromEnv = env.FOOTHOLD_SCOPES_PATH ?? env.CONSUMER_SCOPES_PATH;
  if (fromEnv && existsSync2(fromEnv)) {
    return fromEnv;
  }
  const pkg = readConsumerInstallConfig(repoRoot);
  const fromPkg = pkg.consumerInstall?.manifest ?? pkg.devRegistry?.manifest;
  if (fromPkg) {
    const abs = resolveRelative(repoRoot, fromPkg);
    if (existsSync2(abs)) return abs;
  }
  for (const path of deskConsumerScopesCandidates(repoRoot)) {
    if (existsSync2(path)) return path;
  }
  for (const path of orgNamedConsumerScopesCandidates(repoRoot, env)) {
    if (existsSync2(path)) return path;
  }
  for (const path of userConsumerScopesCandidates(env)) {
    if (existsSync2(path)) return path;
  }
  const repoCandidates = [
    join2(repoRoot, "consumer-scopes.json"),
    join2(repoRoot, "tooling/consumer-scopes.json"),
    join2(repoRoot, "config/consumer-scopes.json")
  ];
  for (const path of repoCandidates) {
    if (existsSync2(path)) return path;
  }
  return null;
}

// src/config/paths.ts
import { existsSync as existsSync3, readFileSync as readFileSync3 } from "fs";
import { homedir as homedir3 } from "os";
import { basename as basename2, dirname as dirname2, join as join3, resolve as resolve2 } from "path";
import { fileURLToPath } from "url";
function packageRootDir() {
  let dir = dirname2(fileURLToPath(import.meta.url));
  for (let i = 0; i < 4; i++) {
    if (existsSync3(join3(dir, "package.json"))) {
      const name = JSON.parse(readFileSync3(join3(dir, "package.json"), "utf8"));
      if (name.name === "foothold") {
        return dir;
      }
    }
    dir = join3(dir, "..");
  }
  return join3(dirname2(fileURLToPath(import.meta.url)), "../..");
}
function bundledExampleManifestPath() {
  return join3(packageRootDir(), "defaults/consumer-scopes.example.json");
}
function bundledExampleNpmrcPath() {
  return join3(packageRootDir(), "defaults/consumer.npmrc.example");
}
function bundledExampleYarnrcPath() {
  return join3(packageRootDir(), "defaults/consumer.yarnrc.example.yml");
}
function bundledExampleDependencyPolicyPath() {
  return join3(packageRootDir(), "defaults/dependency-policy.example.json");
}
function bundledExampleBrandScanPath() {
  return join3(packageRootDir(), "defaults/brand-scan.example.json");
}
function deskDependencyPolicyCandidates(repoRoot, maxLevels = 8) {
  const found = [];
  let dir = repoRoot;
  for (let i = 0; i < maxLevels; i++) {
    const parent = dirname2(dir);
    if (parent === dir) break;
    dir = parent;
    for (const rel of [
      ".github/foothold/dependency-policy.json",
      "foothold/dependency-policy.json"
    ]) {
      const candidate = join3(dir, rel);
      if (existsSync3(candidate)) found.push(candidate);
    }
  }
  return found;
}
function resolveOrgScanConfigPath(repoRoot, env = process.env, explicit) {
  if (explicit) return resolve2(repoRoot, explicit);
  const fromEnv = env.FOOTHOLD_SCAN_CONFIG;
  if (fromEnv && existsSync3(fromEnv)) return fromEnv;
  let dir = resolve2(repoRoot);
  for (let i = 0; i < 12; i++) {
    for (const rel of [".github/foothold/org-scan.json", "foothold/org-scan.json"]) {
      const candidate = join3(dir, rel);
      if (existsSync3(candidate)) return candidate;
    }
    const parent = dirname2(dir);
    if (parent === dir) break;
    dir = parent;
  }
  const repoCandidates = [
    join3(repoRoot, "org-scan.json"),
    join3(repoRoot, "tooling/org-scan.json")
  ];
  for (const path of repoCandidates) {
    if (existsSync3(path)) return path;
  }
  return null;
}
function orgNamedDependencyPolicyCandidates(repoRoot, env = process.env) {
  const home = env.HOME ?? env.USERPROFILE ?? homedir3();
  const xdg = env.XDG_CONFIG_HOME ?? join3(home, ".config");
  const configRoots = [join3(xdg, "foothold"), join3(home, ".foothold")];
  const out = [];
  let dir = resolve2(repoRoot);
  for (let i = 0; i < 8; i++) {
    const parent = dirname2(dir);
    if (parent === dir) break;
    const orgFolder = basename2(parent);
    for (const root of configRoots) {
      out.push(join3(root, `dependency-policy.${orgFolder}.json`));
    }
    dir = parent;
  }
  return out;
}
function resolveDependencyPolicyPath(repoRoot, env = process.env, explicit) {
  if (explicit) return explicit;
  const fromEnv = env.FOOTHOLD_DEPS_POLICY_PATH;
  if (fromEnv && existsSync3(fromEnv)) return fromEnv;
  for (const path of orgNamedDependencyPolicyCandidates(repoRoot, env)) {
    if (existsSync3(path)) return path;
  }
  for (const path of deskDependencyPolicyCandidates(repoRoot)) {
    return path;
  }
  const xdgHome = env.XDG_CONFIG_HOME ?? join3(env.HOME ?? homedir3(), ".config");
  const userCandidates = [
    join3(xdgHome, "foothold", "dependency-policy.json"),
    join3(env.HOME ?? homedir3(), ".foothold", "dependency-policy.json")
  ];
  for (const path of userCandidates) {
    if (existsSync3(path)) return path;
  }
  const repoCandidates = [
    join3(repoRoot, "dependency-policy.json"),
    join3(repoRoot, "tooling/dependency-policy.json"),
    join3(repoRoot, "config/dependency-policy.json")
  ];
  for (const path of repoCandidates) {
    if (existsSync3(path)) return path;
  }
  return null;
}
function resolveRelative2(repoRoot, rel) {
  return join3(repoRoot, rel);
}
function resolveNpmrcTemplatePath(repoRoot, env = process.env, explicit) {
  if (explicit && existsSync3(explicit)) return explicit;
  if (env.CONSUMER_NPMRC_TEMPLATE && existsSync3(env.CONSUMER_NPMRC_TEMPLATE)) {
    return env.CONSUMER_NPMRC_TEMPLATE;
  }
  const pkg = readConsumerInstallConfig(repoRoot);
  const fromPkg = pkg.consumerInstall?.npmrcTemplate ?? pkg.devRegistry?.npmrcTemplate;
  if (fromPkg) {
    const abs = resolveRelative2(repoRoot, fromPkg);
    if (existsSync3(abs)) return abs;
  }
  const candidates = [
    join3(repoRoot, "consumer.npmrc.template"),
    join3(repoRoot, ".npmrc.template"),
    join3(repoRoot, "tooling/consumer.npmrc.template")
  ];
  for (const path of candidates) {
    if (existsSync3(path)) return path;
  }
  return bundledExampleNpmrcPath();
}
function resolveYarnrcTemplatePath(repoRoot, env = process.env, explicit) {
  if (explicit && existsSync3(explicit)) return explicit;
  if (env.CONSUMER_YARNRC_TEMPLATE && existsSync3(env.CONSUMER_YARNRC_TEMPLATE)) {
    return env.CONSUMER_YARNRC_TEMPLATE;
  }
  const pkg = readConsumerInstallConfig(repoRoot);
  const fromPkg = pkg.consumerInstall?.yarnrcTemplate ?? pkg.devRegistry?.yarnrcTemplate;
  if (fromPkg) {
    const abs = resolveRelative2(repoRoot, fromPkg);
    if (existsSync3(abs)) return abs;
  }
  const candidates = [
    join3(repoRoot, "consumer.yarnrc.template.yml"),
    join3(repoRoot, "tooling/consumer.yarnrc.template.yml")
  ];
  for (const path of candidates) {
    if (existsSync3(path)) return path;
  }
  return bundledExampleYarnrcPath();
}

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
import { existsSync as existsSync4, readdirSync, readFileSync as readFileSync4 } from "fs";
import { basename as basename3, join as join4, resolve as resolve3 } from "path";
function parseScopedPackageName(packageName) {
  const match = packageName.match(/^@([^/]+)\/([^/]+)$/);
  if (!match) return null;
  return { scope: `@${match[1]}`, shortName: match[2] };
}
function consumerOrgFolderName(repoRoot) {
  return basename3(resolve3(repoRoot, ".."));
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
  let dir = resolve3(repoRoot);
  for (let i = 0; i < maxDepth; i++) {
    const parent = resolve3(dir, "..");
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
    const pkg = JSON.parse(readFileSync4(pkgPath, "utf8"));
    return typeof pkg.name === "string" ? pkg.name : null;
  } catch {
    return null;
  }
}
function resolveNamedPackageInCheckout(checkoutRoot, packageName) {
  if (packageJsonName(checkoutRoot) === packageName) return checkoutRoot;
  const parsed = parseScopedPackageName(packageName);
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
function resolvePackageRootFromOrgLayout(repoRoot, packageName) {
  const parsed = parseScopedPackageName(packageName);
  if (!parsed) return null;
  const scopeFolder = parsed.scope.slice(1);
  const { shortName } = parsed;
  const directSibling = resolveNamedPackageInCheckout(
    resolve3(repoRoot, "..", shortName),
    packageName
  );
  if (directSibling) return directSibling;
  const orgFolder = findOrgFolder(repoRoot, scopeFolder);
  if (orgFolder) {
    const hit = resolveNamedPackageInCheckout(join4(orgFolder, shortName), packageName);
    if (hit) return hit;
  }
  for (const orgBasename of orgFolderBasenames(scopeFolder)) {
    const crossOrg = resolve3(repoRoot, "../..", orgBasename, shortName);
    const hit = resolveNamedPackageInCheckout(crossOrg, packageName);
    if (hit) return hit;
  }
  return null;
}
function resolveRootFromEnv(env, key, defaultRel, repoRoot) {
  if (key && env[key]) return resolve3(env[key]);
  return resolve3(repoRoot, defaultRel);
}

// src/discovery/manifest.ts
import { existsSync as existsSync5, readFileSync as readFileSync5, readdirSync as readdirSync2 } from "fs";
import { join as join5 } from "path";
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
  const raw = JSON.parse(readFileSync5(path, "utf8"));
  return normalizeConsumerScopesManifest(raw);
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
  const pkgPath = join5(repoRoot, "package.json");
  if (!existsSync5(pkgPath)) return [];
  const pkg = JSON.parse(readFileSync5(pkgPath, "utf8"));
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
  const parsed = parseScopedPackageName(packageName);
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

// src/npmrc/templates.ts
import { existsSync as existsSync6, readFileSync as readFileSync6, writeFileSync } from "fs";
import { createHash } from "crypto";
import { join as join6 } from "path";
function registryBundleHash(npmrc, yarnrc) {
  const payload = `${npmrc.trimEnd()}
---
${yarnrc.trimEnd()}`;
  return createHash("sha256").update(payload).digest("hex").slice(0, 16);
}
function npmrcTemplateHash(content) {
  return createHash("sha256").update(content.trimEnd()).digest("hex").slice(0, 16);
}
function resolveRegistryBodies(repoRoot, npmrcTemplate) {
  const manifest = loadConsumerScopesForRepo(repoRoot);
  if (!manifest && !npmrcTemplate) {
    throw new Error(
      "consumer-scopes.json not found \u2014 add one or pass write --template <npmrc>"
    );
  }
  let npmrc;
  if (npmrcTemplate) {
    npmrc = readFileSync6(npmrcTemplate, "utf8");
  } else {
    npmrc = generateNpmrc(manifest);
  }
  const existingYarnrcPath = join6(repoRoot, ".yarnrc.yml");
  const existingYarnrc = existsSync6(existingYarnrcPath) ? readFileSync6(existingYarnrcPath, "utf8") : void 0;
  if (!manifest) {
    if (!existingYarnrc) {
      throw new Error(
        "yarnrc generation requires consumer-scopes.json (or an existing .yarnrc.yml)"
      );
    }
    return { npmrc, yarnrc: existingYarnrc };
  }
  const yarnrc = mergeYarnrcYaml(existingYarnrc, manifest);
  return { npmrc, yarnrc };
}
function writeConsumerRegistryFiles(options) {
  const npmrcPath = join6(options.repoRoot, ".npmrc");
  const yarnrcPath = join6(options.repoRoot, ".yarnrc.yml");
  const { npmrc: npmrcBody, yarnrc: yarnrcBody } = resolveRegistryBodies(
    options.repoRoot,
    options.npmrcTemplate
  );
  if (options.check) {
    if (!existsSync6(npmrcPath)) {
      throw new Error(`.npmrc missing at ${npmrcPath}`);
    }
    if (!existsSync6(yarnrcPath)) {
      throw new Error(`.yarnrc.yml missing at ${yarnrcPath}`);
    }
    const onDiskNpm = readFileSync6(npmrcPath, "utf8");
    const onDiskYarn = readFileSync6(yarnrcPath, "utf8");
    const expected = registryBundleHash(npmrcBody, yarnrcBody);
    const actual = registryBundleHash(onDiskNpm, onDiskYarn);
    if (expected !== actual && !onDiskNpm.includes("${NODE_AUTH_TOKEN}")) {
      throw new Error(
        `registry files drift: expected hash ${expected}, got ${actual}`
      );
    }
    return {
      wrote: false,
      npmrcPath,
      yarnrcPath,
      npmrc: npmrcBody,
      yarnrc: yarnrcBody
    };
  }
  let npmrc = npmrcBody;
  let yarnrc = yarnrcBody;
  if (options.literal && options.token) {
    npmrc = applyLiteralToken(npmrc, options.token);
    yarnrc = applyLiteralToken(yarnrc, options.token);
  }
  if (!options.dryRun) {
    writeFileSync(npmrcPath, npmrc, "utf8");
    writeFileSync(yarnrcPath, yarnrc, "utf8");
  }
  return {
    wrote: !options.dryRun,
    npmrcPath,
    yarnrcPath,
    npmrc,
    yarnrc
  };
}

// src/auth/ephemeral.ts
import { mkdtempSync, writeFileSync as writeFileSync2 } from "fs";
import { tmpdir } from "os";
import { isAbsolute, join as join7, resolve as resolve4 } from "path";
import { parse as parse2, stringify as stringify2 } from "yaml";
function absolutizeYarnPathInYarnrc(yarnrcBody, repoRoot) {
  const doc = parse2(yarnrcBody);
  if (!doc || typeof doc !== "object") return yarnrcBody;
  const yarnPath = doc.yarnPath;
  if (typeof yarnPath !== "string" || yarnPath.length === 0 || isAbsolute(yarnPath)) {
    return yarnrcBody;
  }
  doc.yarnPath = resolve4(repoRoot, yarnPath);
  return stringify2(doc);
}
function createEphemeralRegistryAuth(repoRoot, token) {
  const { npmrc: npmrcBody, yarnrc: yarnrcBody } = resolveRegistryBodies(repoRoot);
  const npmrc = applyLiteralToken(npmrcBody, token);
  const yarnrc = absolutizeYarnPathInYarnrc(applyLiteralToken(yarnrcBody, token), repoRoot);
  const dir = mkdtempSync(join7(tmpdir(), "foothold-auth-"));
  const npmrcPath = join7(dir, ".npmrc");
  const yarnrcPath = join7(dir, ".yarnrc.yml");
  writeFileSync2(npmrcPath, npmrc, "utf8");
  writeFileSync2(yarnrcPath, yarnrc, "utf8");
  return {
    dir,
    npmrcPath,
    yarnrcPath,
    env: {
      NODE_AUTH_TOKEN: token,
      NPM_TOKEN: token,
      GH_PAT: token,
      NPM_CONFIG_USERCONFIG: npmrcPath,
      YARN_RC_FILENAME: yarnrcPath
    }
  };
}

// src/auth/probe.ts
function probeToken(env) {
  const ci = env.CI === "1" || env.CI === "true" || env.GITHUB_ACTIONS === "true";
  return ci ? readGitHubPackagesToken(env) : readPublishGitHubPackagesToken(env);
}
async function probeGitHubPackages(repoRoot = process.cwd(), env = process.env) {
  const token = probeToken(env);
  const manifest = manifestOrEmpty(loadConsumerScopesForRepo(repoRoot, env));
  const probePackages = manifest.probePackages ?? [];
  if (!token) {
    return {
      ok: false,
      tokenPresent: false,
      packages: probePackages.map((name) => ({ name, status: "skip" })),
      message: "No GitHub Packages token \u2014 gh auth login -s read:packages or set NODE_AUTH_TOKEN"
    };
  }
  if (probePackages.length === 0) {
    return {
      ok: true,
      tokenPresent: true,
      packages: [],
      message: "Token present; add probePackages to consumer-scopes.json for HTTP checks"
    };
  }
  const normalized = normalizeToken(token);
  const packages = [];
  let okCount = 0;
  for (const name of probePackages) {
    const encoded = name.replace("/", "%2F");
    try {
      const res = await fetch(`https://npm.pkg.github.com/${encoded}`, {
        headers: {
          Authorization: `Bearer ${normalized}`,
          Accept: "application/vnd.npm.install-v1+json"
        }
      });
      packages.push({ name, status: res.status });
      if (res.status === 200 || res.status === 302) okCount++;
    } catch {
      packages.push({ name, status: 0 });
    }
  }
  return {
    ok: okCount > 0,
    tokenPresent: true,
    packages,
    message: okCount > 0 ? void 0 : "Token present but package probes failed (SSO or ACL?)"
  };
}

// src/install/consumer-install.ts
import {
  existsSync as existsSync7,
  lstatSync,
  mkdirSync,
  readFileSync as readFileSync7,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync
} from "fs";
import { dirname as dirname3, join as join8 } from "path";
function resolvePath(path) {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}
function sameSymlink(linkPath, targetDir) {
  try {
    if (!lstatSync(linkPath).isSymbolicLink()) return false;
    const current = resolvePath(dirname3(linkPath) + "/" + readlinkSync(linkPath));
    return current === resolvePath(targetDir);
  } catch {
    return false;
  }
}
function linkPackageDir(nodeModulesPkg, siblingDir, log) {
  mkdirSync(dirname3(nodeModulesPkg), { recursive: true });
  if (sameSymlink(nodeModulesPkg, siblingDir)) return;
  const stat = lstatSync(nodeModulesPkg, { throwIfNoEntry: false });
  if (stat?.isSymbolicLink()) {
    rmSync(nodeModulesPkg, { force: true });
  } else if (stat) {
    rmSync(nodeModulesPkg, { recursive: true, force: true });
  }
  symlinkSync(siblingDir, nodeModulesPkg, "dir");
  log(`consumer-install: ${nodeModulesPkg} \u2192 ${siblingDir}`);
}
function runConsumerInstall(options = {}) {
  const repoRoot = options.repoRoot ?? process.cwd();
  const env = options.env ?? process.env;
  const manifest = loadConsumerScopesForRepo(repoRoot, env, options.manifestPath);
  if (!manifest) {
    if (!options.quiet) {
      console.warn(
        "consumer-install: no consumer-scopes.json \u2014 add one or set CONSUMER_SCOPES_PATH (see defaults/consumer-scopes.example.json)"
      );
    }
    return;
  }
  if (!existsSync7(join8(repoRoot, "node_modules"))) {
    return;
  }
  const log = options.quiet ? () => {
  } : (msg) => {
    console.log(msg);
  };
  linkSelfPackageIfEnabled(repoRoot, manifest, log);
  if (isRegistryOnly(manifest, env)) {
    return;
  }
  const deps = listDeclaredScopedDeps(repoRoot);
  for (const packageName of deps) {
    const parts = packageName.split("/");
    const scopeDir = join8(repoRoot, "node_modules", parts[0]);
    const pkgDir = join8(scopeDir, parts[1]);
    const sibling = resolveSiblingInstallPath(repoRoot, packageName, manifest, env);
    if (!sibling) continue;
    linkPackageDir(pkgDir, sibling, log);
  }
  linkOptionalDedupePackages(repoRoot, manifest, env, log);
}
function linkSelfPackageIfEnabled(repoRoot, manifest, log) {
  if (!manifest.linkSelfPackage) return;
  const pkgPath = join8(repoRoot, "package.json");
  if (!existsSync7(pkgPath)) return;
  let name;
  try {
    const pkg = JSON.parse(readFileSync7(pkgPath, "utf8"));
    name = typeof pkg.name === "string" ? pkg.name : void 0;
  } catch {
    return;
  }
  if (!name || !name.startsWith("@") || !name.includes("/")) return;
  const [scope, short] = name.split("/");
  if (!scope || !short) return;
  const dest = join8(repoRoot, "node_modules", scope, short);
  linkPackageDir(dest, repoRoot, log);
}
function linkOptionalDedupePackages(repoRoot, manifest, env, log) {
  const dedupe = manifest.dedupePackages ?? [];
  for (const { fromDependency, intoNodeModulesPath } of dedupe) {
    const fromRoot = resolveSiblingInstallPath(repoRoot, fromDependency, manifest, env);
    if (!fromRoot) continue;
    const monorepoRoot = dirname3(dirname3(fromRoot));
    const source = join8(monorepoRoot, intoNodeModulesPath);
    const dest = join8(repoRoot, "node_modules", intoNodeModulesPath);
    if (!existsSync7(source)) continue;
    linkPackageDir(dest, source, log);
  }
}

// src/install/foothold-install.ts
import { existsSync as existsSync11, readFileSync as readFileSync10 } from "fs";
import { relative as relative2, resolve as resolve8 } from "path";

// src/install/ephemeral-portals.ts
import { existsSync as existsSync9, mkdirSync as mkdirSync2, readFileSync as readFileSync9, rmSync as rmSync2, writeFileSync as writeFileSync3 } from "fs";
import { join as join10, relative, resolve as resolve6 } from "path";

// src/install/foothold-self.ts
import { existsSync as existsSync8, readFileSync as readFileSync8 } from "fs";
import { join as join9, resolve as resolve5 } from "path";
function resolveFootholdSelfRoot(repoRoot, env = process.env) {
  const root = resolve5(repoRoot);
  const candidates = [];
  if (env.FOOTHOLD_ROOT) {
    candidates.push(resolve5(env.FOOTHOLD_ROOT));
  }
  candidates.push(
    join9(root, "../../westlane/foothold"),
    join9(root, "../../../westlane/foothold"),
    join9(root, "../foothold")
  );
  let dir = root;
  for (let i = 0; i < 10; i++) {
    candidates.push(join9(dir, "westlane/foothold"));
    const parent = resolve5(dir, "..");
    if (parent === dir) break;
    dir = parent;
  }
  const seen = /* @__PURE__ */ new Set();
  for (const candidate of candidates) {
    const key = resolve5(candidate);
    if (seen.has(key)) continue;
    seen.add(key);
    const pkgPath = join9(key, "package.json");
    if (!existsSync8(pkgPath)) continue;
    try {
      const name = JSON.parse(readFileSync8(pkgPath, "utf8"));
      if (name.name === "foothold") return key;
    } catch {
      continue;
    }
  }
  return null;
}

// src/install/ephemeral-portals.ts
var PORTALS_BACKUP_REL = ".foothold/package.json.bak";
var PORTALS_ACTIVE_REL = ".foothold/portals-active";
var FOOTHOLD_PKG = "foothold";
function backupPath(repoRoot) {
  return join10(repoRoot, PORTALS_BACKUP_REL);
}
function activePath(repoRoot) {
  return join10(repoRoot, PORTALS_ACTIVE_REL);
}
function toPortalSpec(repoRoot, absolutePath) {
  let rel = relative(repoRoot, absolutePath).replace(/\\/g, "/");
  if (!rel || rel === ".") return "portal:.";
  if (!rel.startsWith(".")) rel = `./${rel}`;
  return `portal:${rel}`;
}
function planAllSiblingPortals(repoRoot, pkg, env = process.env, manifest = loadConsumerScopesForRepo(
  repoRoot,
  env
)) {
  return augmentPlans(repoRoot, pkg, planSiblingPortals(repoRoot, pkg, { manifest, env }), env);
}
function augmentPlans(repoRoot, pkg, plans, env) {
  const spec = pkg.devDependencies?.[FOOTHOLD_PKG];
  if (!spec || spec.startsWith("portal:") || spec.startsWith("workspace:")) {
    return plans;
  }
  if (plans.some((p) => p.packageName === FOOTHOLD_PKG)) return plans;
  const footholdRoot = resolveFootholdSelfRoot(repoRoot, env);
  if (!footholdRoot) return plans;
  return [
    ...plans,
    {
      packageName: FOOTHOLD_PKG,
      absolutePath: footholdRoot,
      portalSpec: toPortalSpec(repoRoot, footholdRoot),
      previousSpec: spec,
      block: "devDependencies"
    }
  ];
}
function runPortalsApply(repoRoot, env = process.env, options = {}) {
  const root = resolve6(repoRoot);
  const pkgPath = join10(root, "package.json");
  if (!existsSync9(pkgPath)) {
    return { applied: false, plans: [], reason: "no package.json" };
  }
  const manifest = loadConsumerScopesForRepo(root, env);
  if (manifest && isRegistryOnly(manifest, env)) {
    return { applied: false, plans: [], reason: "registry-only" };
  }
  if (existsSync9(activePath(root))) {
    return { applied: false, plans: [], reason: "portals already active" };
  }
  const originalText = readFileSync9(pkgPath, "utf8");
  const pkg = JSON.parse(originalText);
  const plans = augmentPlans(
    root,
    pkg,
    planSiblingPortals(root, pkg, { manifest, env }),
    env
  );
  if (plans.length === 0) {
    return { applied: false, plans: [], reason: "no sibling portals" };
  }
  mkdirSync2(join10(root, ".foothold"), { recursive: true });
  writeFileSync3(backupPath(root), originalText, "utf8");
  const patched = applySiblingPortals(pkg, plans);
  writeFileSync3(pkgPath, `${JSON.stringify(patched, null, 2)}
`, "utf8");
  writeFileSync3(activePath(root), `${(/* @__PURE__ */ new Date()).toISOString()}
`, "utf8");
  if (!options.quiet) {
    console.log(`foothold portals-apply: ${plans.length} sibling package(s)`);
    if (process.env.FOOTHOLD_PORTALS_VERBOSE === "1") {
      for (const plan of plans) {
        console.log(`  ${plan.packageName} \u2192 ${plan.portalSpec}`);
      }
    }
  }
  return { applied: true, plans };
}
function runPortalsRestore(repoRoot, options = {}) {
  const root = resolve6(repoRoot);
  const bak = backupPath(root);
  const pkgPath = join10(root, "package.json");
  if (!existsSync9(bak)) {
    return { restored: false, reason: "no backup" };
  }
  writeFileSync3(pkgPath, readFileSync9(bak, "utf8"), "utf8");
  try {
    rmSync2(bak);
    if (existsSync9(activePath(root))) rmSync2(activePath(root));
  } catch {
  }
  if (!options.quiet) console.log("foothold portals-restore: package.json restored");
  return { restored: true };
}

// src/install/yarn-cli.ts
import { spawnSync } from "child_process";
import { existsSync as existsSync10, readdirSync as readdirSync3 } from "fs";
import { join as join11, resolve as resolve7 } from "path";
function resolveBerryCliPath(repoRoot) {
  const releases = join11(resolve7(repoRoot), ".yarn/releases");
  if (!existsSync10(releases)) return null;
  const release = readdirSync3(releases).find((f) => f.startsWith("yarn-") && f.endsWith(".cjs"));
  return release ? join11(releases, release) : null;
}
function runYarnCli(args, cwd, env) {
  const berry = resolveBerryCliPath(cwd);
  const yarnEnv = { ...env, YARN_IGNORE_PATH: "1" };
  if (berry) {
    return spawnSync(process.execPath, [berry, ...args], {
      cwd,
      env: yarnEnv,
      encoding: "utf8",
      stdio: "inherit",
      shell: false
    });
  }
  return spawnSync("yarn", args, {
    cwd,
    env: yarnEnv,
    encoding: "utf8",
    stdio: "inherit",
    shell: false
  });
}

// src/install/foothold-install.ts
var DEP_BLOCKS = ["dependencies", "devDependencies", "optionalDependencies", "resolutions"];
function isAlreadyLocalSpec(spec) {
  return spec.startsWith("portal:") || spec.startsWith("link:") || spec.startsWith("workspace:") || spec.startsWith("file:");
}
function toPortalSpec2(repoRoot, absolutePath) {
  let rel = relative2(repoRoot, absolutePath).replace(/\\/g, "/");
  if (!rel || rel === ".") return "portal:.";
  if (!rel.startsWith(".")) rel = `./${rel}`;
  return `portal:${rel}`;
}
function resolveSiblingForInstall(repoRoot, packageName, manifest, env = process.env) {
  if (manifest && isRegistryOnly(manifest, env)) return null;
  if (manifest) {
    const viaManifest = resolveSiblingInstallPath(repoRoot, packageName, manifest, env);
    if (viaManifest) return viaManifest;
    const parsed = parseScopedPackageName(packageName);
    if (parsed) {
      const scopeCfg = manifest.scopes[parsed.scope];
      if (scopeCfg && scopeSkipsSiblingInstall(scopeCfg)) {
        return null;
      }
    }
  }
  return resolvePackageRootFromOrgLayout(repoRoot, packageName);
}
function planSiblingPortals(repoRoot, pkg, options = {}) {
  const env = options.env ?? process.env;
  const manifest = options.manifest === void 0 ? loadConsumerScopesForRepo(repoRoot, env) : options.manifest;
  if (manifest && isRegistryOnly(manifest, env)) return [];
  const plans = [];
  const seen = /* @__PURE__ */ new Set();
  for (const block of DEP_BLOCKS) {
    const deps = pkg[block];
    if (!deps) continue;
    for (const [packageName, previousSpec] of Object.entries(deps)) {
      if (!packageName.startsWith("@")) continue;
      if (isAlreadyLocalSpec(previousSpec)) continue;
      if (seen.has(packageName)) continue;
      const absolutePath = resolveSiblingForInstall(repoRoot, packageName, manifest, env);
      if (!absolutePath) continue;
      seen.add(packageName);
      plans.push({
        packageName,
        absolutePath,
        portalSpec: toPortalSpec2(repoRoot, absolutePath),
        previousSpec,
        block
      });
    }
  }
  return plans;
}
function applySiblingPortals(pkg, plans) {
  const next = {
    ...pkg,
    dependencies: pkg.dependencies ? { ...pkg.dependencies } : void 0,
    devDependencies: pkg.devDependencies ? { ...pkg.devDependencies } : void 0,
    optionalDependencies: pkg.optionalDependencies ? { ...pkg.optionalDependencies } : void 0,
    resolutions: pkg.resolutions ? { ...pkg.resolutions } : void 0
  };
  for (const plan of plans) {
    for (const block of DEP_BLOCKS) {
      const deps = next[block];
      if (!deps || !(plan.packageName in deps)) continue;
      if (isAlreadyLocalSpec(deps[plan.packageName])) continue;
      deps[plan.packageName] = plan.portalSpec;
    }
  }
  return next;
}
function defaultRunYarn(args, cwd, env) {
  return runYarnCli(args, cwd, env).status ?? 1;
}
function runFootholdInstall(options = {}) {
  const repoRoot = resolve8(options.repoRoot ?? process.cwd());
  const env = options.env ?? process.env;
  const log = options.quiet ? () => {
  } : (msg) => {
    console.log(msg);
  };
  const pkgPath = resolve8(repoRoot, "package.json");
  if (!existsSync11(pkgPath)) {
    throw new Error(`foothold install: no package.json in ${repoRoot}`);
  }
  if (options.dryRun) {
    const pkg = JSON.parse(readFileSync10(pkgPath, "utf8"));
    const plans2 = planAllSiblingPortals(repoRoot, pkg, env);
    for (const plan of plans2) {
      log(`foothold install: would portal ${plan.packageName} \u2192 ${plan.portalSpec}`);
    }
    if (plans2.length === 0) log("foothold install: no sibling portals needed");
    return { status: 0, plans: plans2, restored: false };
  }
  const applied = runPortalsApply(repoRoot, env, {
    quiet: process.env.FOOTHOLD_PORTALS_VERBOSE !== "1"
  });
  const plans = applied.plans;
  if (process.env.FOOTHOLD_PORTALS_VERBOSE === "1") {
    for (const plan of plans) {
      log(`foothold install: ${plan.packageName} ${plan.previousSpec} \u2192 ${plan.portalSpec}`);
    }
  } else if (plans.length > 0) {
    log(`foothold install: ${plans.length} sibling portal(s)`);
  }
  const restore = () => {
    runPortalsRestore(repoRoot, { quiet: options.quiet });
  };
  try {
    let yarnEnv = { ...env };
    if (!options.skipEnsure) {
      const ensured = options.ensureAuth ? options.ensureAuth() : ensureGitHubPackagesAuth(env);
      if (!ensured.ok) {
        restore();
        console.error(`\u274C ${ensured.message ?? "auth failed"}`);
        return { status: 1, plans, restored: false };
      }
      const token = (ensured.token ?? env.NODE_AUTH_TOKEN ?? "").trim();
      if (!token) {
        restore();
        console.error("\u274C GitHub Packages token missing after ensure");
        return { status: 1, plans, restored: false };
      }
      Object.assign(yarnEnv, createEphemeralRegistryAuth(repoRoot, token).env);
    }
    const yarnArgs = options.yarnArgs?.length ? options.yarnArgs : ["install"];
    const runYarn = options.runYarn ?? defaultRunYarn;
    const status = runYarn(yarnArgs, repoRoot, yarnEnv);
    restore();
    runConsumerInstall({ repoRoot, env, quiet: options.quiet });
    return { status, plans, restored: true };
  } catch (err) {
    restore();
    throw err;
  }
}

// src/config/dependency-default.ts
var FOOTHOLD_DEPENDENCY_DEFAULT = ">=0.0.8";

// src/config/env-names.ts
function resolveAdoptConfigEnv(env = process.env) {
  return env.FOOTHOLD_ADOPT_CONFIG;
}
function resolveScanConfigEnv(env = process.env) {
  return env.FOOTHOLD_SCAN_CONFIG;
}
function resolveDepsPolicyEnv(env = process.env) {
  return env.FOOTHOLD_DEPS_POLICY_PATH;
}
function resolveBrandScanEnv(env = process.env) {
  return env.FOOTHOLD_BRAND_SCAN_PATH;
}

// src/scan/brand-config.ts
import { existsSync as existsSync12, readFileSync as readFileSync11 } from "fs";
import { dirname as dirname4, join as join12, resolve as resolve9 } from "path";
import { homedir as homedir4 } from "os";
function normalizeNeedles(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (trimmed.length < 2) continue;
    out.push(trimmed);
  }
  return [...new Set(out)];
}
function normalizePrefixes(raw) {
  if (!Array.isArray(raw)) return void 0;
  const out = raw.filter((item) => typeof item === "string").map((item) => item.trim().replace(/\\/g, "/")).filter(Boolean);
  return out.length > 0 ? out : void 0;
}
function loadBrandScanManifest(path) {
  const raw = JSON.parse(readFileSync11(path, "utf8"));
  return {
    needles: normalizeNeedles(raw.needles),
    include: normalizePrefixes(raw.include),
    exclude: normalizePrefixes(raw.exclude)
  };
}
function userBrandScanCandidates(env = process.env) {
  const home = env.HOME ?? env.USERPROFILE ?? homedir4();
  const xdg = env.XDG_CONFIG_HOME ?? join12(home, ".config");
  return [
    join12(xdg, "foothold", "brand-scan.json"),
    join12(home, ".foothold", "brand-scan.json")
  ];
}
function deskBrandScanCandidates(repoRoot, maxLevels = 8) {
  const found = [];
  let dir = repoRoot;
  for (let i = 0; i < maxLevels; i++) {
    const parent = dirname4(dir);
    if (parent === dir) break;
    dir = parent;
    for (const rel of [".github/foothold/brand-scan.json", "foothold/brand-scan.json"]) {
      const candidate = join12(dir, rel);
      if (existsSync12(candidate)) found.push(candidate);
    }
  }
  return found;
}
function resolveBrandScanPath(repoRoot, env = process.env, explicit) {
  if (explicit) {
    const abs = resolve9(repoRoot, explicit);
    return existsSync12(abs) ? abs : null;
  }
  const fromEnv = env.FOOTHOLD_BRAND_SCAN_PATH;
  if (fromEnv && existsSync12(fromEnv)) return fromEnv;
  for (const path of deskBrandScanCandidates(repoRoot)) {
    return path;
  }
  for (const path of userBrandScanCandidates(env)) {
    if (existsSync12(path)) return path;
  }
  return null;
}
function loadBrandScanForRepo(repoRoot, env = process.env, explicit) {
  const path = resolveBrandScanPath(repoRoot, env, explicit);
  if (!path) return null;
  const manifest = loadBrandScanManifest(path);
  if (manifest.needles.length === 0) return null;
  return manifest;
}
function pathMatchesBrandScan(relPath, manifest) {
  const path = relPath.replace(/\\/g, "/");
  if (manifest.exclude?.some((prefix) => path === prefix || path.startsWith(prefix))) {
    return false;
  }
  if (!manifest.include?.length) return true;
  return manifest.include.some((prefix) => path === prefix || path.startsWith(prefix));
}

// src/scan/leaks.ts
import { execSync as execSync2 } from "child_process";
import { existsSync as existsSync13, readdirSync as readdirSync4, readFileSync as readFileSync12, statSync } from "fs";
import { join as join13, relative as relative3 } from "path";

// src/scan/patterns.ts
var PLACEHOLDER = /^\$\{[A-Za-z0-9_]+(:-[^}]*)?\}$/;
function isGithubWorkflowFile(relPath) {
  const norm = relPath.replace(/\\/g, "/");
  return /\.github\/workflows\/[^/]+\.(ya?ml)$/i.test(norm);
}
function authTokenValue(raw) {
  return raw.replace(/^["']|["']$/g, "").trim();
}
function isPlaceholderToken(value) {
  const v = authTokenValue(value);
  if (!v) return true;
  if (PLACEHOLDER.test(v)) return true;
  if (v === "%s" || v.startsWith("%s")) return true;
  if (/^YOUR[_A-Z0-9]+$/i.test(v)) return true;
  if (/^<[^>]+>$/.test(v)) return true;
  if (/^(xxx+|\.\.\.|example|changeme)$/i.test(v)) return true;
  return v.startsWith("$") && !v.match(/gh[pousr]_|github_pat_|npm_/);
}
function isSecretDetectorContext(line) {
  return line.includes("=~") || line.includes("grep -E") || line.includes("guard-staged-secrets") || /\/\/npm\\\.pkg/.test(line) || // Detector / parser source: regex or replace templates, not committed secrets.
  /\.match\s*\(/.test(line) || /\.replace\s*\([^)]*:_authToken=/.test(line);
}
var LINE_RULES = [
  {
    id: "literal-npm-github-auth",
    message: "Literal npm.pkg.github.com _authToken (use ${NODE_AUTH_TOKEN} or ${NPM_TOKEN})",
    test(line) {
      if (isSecretDetectorContext(line)) return false;
      const m = line.match(/\/\/npm\.pkg\.github\.com\/:_authToken=(.+)$/);
      if (!m?.[1]) return false;
      return !isPlaceholderToken(m[1]);
    }
  },
  {
    id: "literal-auth-token",
    message: "Literal registry _authToken (use an env placeholder)",
    test(line) {
      if (line.includes("npm.pkg.github.com")) return false;
      if (isSecretDetectorContext(line)) return false;
      const m = line.match(/:_authToken=(.+)$/);
      if (!m?.[1]) return false;
      return !isPlaceholderToken(m[1]);
    }
  },
  {
    id: "literal-env-token",
    message: "Literal token env assignment (use ${VAR} in CI or keep secrets out of git)",
    test(line) {
      const trimmed = line.trim();
      if (trimmed.startsWith("#")) return false;
      const m = trimmed.match(/^(GH_PAT|NPM_TOKEN|GITHUB_TOKEN|NODE_AUTH_TOKEN)=(.+)$/);
      if (!m?.[2]) return false;
      const value = m[2].trim();
      if (!value || value === '""' || value === "''") return false;
      if (PLACEHOLDER.test(value)) return false;
      if (value.includes("$(") || value.includes("${")) return false;
      if (value.startsWith("$")) return false;
      return true;
    }
  },
  {
    id: "github-pat",
    message: "GitHub personal access token pattern (ghp_/gho_/github_pat_)",
    test(line) {
      if (line.includes("***")) return false;
      return /ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/.test(line);
    }
  },
  {
    id: "npm-access-token",
    message: "npm access token pattern (npm_)",
    test(line) {
      return /npm_[A-Za-z0-9]{20,}/.test(line);
    }
  }
];
var WORKFLOW_PACKAGE_TOKEN_RULES = [
  {
    id: "workflow-package-token-secret",
    message: "Do not wire GitHub Packages auth from repo secrets \u2014 use westlane/foothold install (github.token) or desk auth locally",
    test(line) {
      if (isSecretDetectorContext(line)) return false;
      if (/secrets\.(TF_PACKAGES|GH_PAT|NPM_TOKEN)/i.test(line)) return true;
      if (/TF_PACKAGES_TOKEN/i.test(line)) return true;
      if (/NODE_AUTH_TOKEN:\s*\$\{\{\s*secrets\./i.test(line)) return true;
      if (/YARN_NPM_AUTH_TOKEN:\s*\$\{\{\s*secrets\./i.test(line)) return true;
      if (/\btoken:\s*\$\{\{\s*secrets\./i.test(line)) return true;
      if (/(NODE_AUTH_TOKEN|YARN_NPM_AUTH_TOKEN|NPM_TOKEN):\s*\$\{\{\s*secrets\.GITHUB_TOKEN/i.test(line)) {
        return true;
      }
      return false;
    }
  }
];
var FORBIDDEN_COMMITTED_PATHS = [
  { pattern: /(^|\/)secrets\.env$/, message: "Do not commit secrets.env (use .example)" },
  { pattern: /(^|\/)secrets\.[^/]+\.env$/, message: "Do not commit secrets.*.env" },
  { pattern: /(^|\/)\.npmrc\.publish$/, message: "Do not commit .npmrc.publish" },
  { pattern: /(^|\/)[^/]*\.npmrc\.publish$/, message: "Do not commit *.npmrc.publish" },
  { pattern: /(^|\/)\.yarnrc\.local\.yml$/, message: "Do not commit .yarnrc.local.yml (use env auth)" }
];

// src/scan/leaks.ts
var MAX_FILE_BYTES = 512 * 1024;
var SKIP_TRACKED_PATH = [
  /\/\.yarn\/releases\//,
  /\/node_modules\//,
  /^dist\//,
  /^tests\//,
  /^src\/scan\//,
  /^src\/auth\/token\.ts$/,
  /\.(png|jpg|jpeg|gif|webp|ico|woff2?|ttf|eot|pdf|zip|tgz|gz)$/i
];
function snippet(line) {
  const trimmed = line.trim();
  if (trimmed.length <= 120) return trimmed;
  return `${trimmed.slice(0, 117)}...`;
}
function redactSnippet(line) {
  return snippet(line).replace(/ghp_[A-Za-z0-9]{8}[A-Za-z0-9]+/g, "ghp_***").replace(/gho_[A-Za-z0-9]{8}[A-Za-z0-9]+/g, "gho_***").replace(/github_pat_[A-Za-z0-9_]{8}[A-Za-z0-9_]+/g, "github_pat_***").replace(/npm_[A-Za-z0-9]{8}[A-Za-z0-9]+/g, "npm_***").replace(/(:_authToken=)([^$\s{][^\s]*)/g, "$1***");
}
function scanBrandNeedles(repoRoot, relPath, content, brandScan) {
  if (!pathMatchesBrandScan(relPath, brandScan)) return [];
  const findings = [];
  const lines = content.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lower = line.toLowerCase();
    for (const needle of brandScan.needles) {
      if (!lower.includes(needle.toLowerCase())) continue;
      findings.push({
        rule: "product-brand",
        repoRoot,
        path: relPath,
        line: i + 1,
        snippet: redactSnippet(line),
        message: "Product brand / org name (keep out of westlane-published sources; use placeholders)"
      });
      break;
    }
  }
  return findings;
}
function scanTextContent(repoRoot, relPath, content, brandScan) {
  const findings = [];
  const lines = content.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const rule of LINE_RULES) {
      if (rule.test(line)) {
        findings.push({
          rule: rule.id,
          repoRoot,
          path: relPath,
          line: i + 1,
          snippet: redactSnippet(line),
          message: rule.message
        });
      }
    }
    if (isGithubWorkflowFile(relPath)) {
      for (const rule of WORKFLOW_PACKAGE_TOKEN_RULES) {
        if (rule.test(line)) {
          findings.push({
            rule: rule.id,
            repoRoot,
            path: relPath,
            line: i + 1,
            snippet: redactSnippet(line),
            message: rule.message
          });
        }
      }
    }
  }
  if (brandScan) {
    findings.push(...scanBrandNeedles(repoRoot, relPath, content, brandScan));
  }
  return findings;
}
function gitLsFiles(repoRoot) {
  try {
    const out = execSync2("git ls-files -z", {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    });
    return out.split("\0").filter(Boolean);
  } catch {
    return [];
  }
}
function gitStagedPaths(repoRoot) {
  try {
    const out = execSync2("git diff --cached --name-only --diff-filter=ACM -z", {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    });
    return out.split("\0").filter(Boolean);
  } catch {
    return [];
  }
}
function gitStagedAddedLines(repoRoot) {
  const rows = [];
  try {
    const diff = execSync2("git diff --cached --diff-filter=ACM -U0", {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    });
    let currentPath = "";
    for (const raw of diff.split("\n")) {
      if (raw.startsWith("+++ b/")) {
        currentPath = raw.slice("+++ b/".length);
        continue;
      }
      if (!raw.startsWith("+") || raw.startsWith("+++")) continue;
      if (!currentPath) continue;
      const content = raw.slice(1);
      rows.push({ path: currentPath, line: 0, content });
    }
  } catch {
    return [];
  }
  return rows;
}
function scanRepoForLeaks(options) {
  const repoRoot = options.repoRoot;
  const findings = [];
  let filesScanned = 0;
  const brandScan = options.brandScan === void 0 ? loadBrandScanForRepo(repoRoot, options.env ?? process.env) : options.brandScan;
  if (options.staged) {
    const stagedPaths = gitStagedPaths(repoRoot);
    for (const rel of stagedPaths) {
      for (const rule of FORBIDDEN_COMMITTED_PATHS) {
        if (rule.pattern.test(rel)) {
          findings.push({
            rule: "forbidden-path",
            repoRoot,
            path: rel,
            line: 0,
            snippet: rel,
            message: rule.message
          });
          break;
        }
      }
    }
    const added = gitStagedAddedLines(repoRoot);
    for (const row of added) {
      findings.push(...scanTextContent(repoRoot, row.path, row.content, brandScan));
    }
    filesScanned = Math.max(stagedPaths.length, added.length);
    return { repoRoot, findings, filesScanned };
  }
  const paths = options.paths?.length ? options.paths : gitLsFiles(repoRoot);
  if (paths.length === 0) {
    const fallback = [".npmrc", "consumer.npmrc.template", ".yarnrc.yml", ".env", ".env.example"];
    for (const name of fallback) {
      const abs = join13(repoRoot, name);
      if (existsSync13(abs)) paths.push(name);
    }
  }
  for (const rel of paths) {
    if (SKIP_TRACKED_PATH.some((re) => re.test(rel))) continue;
    let forbidden = false;
    for (const rule of FORBIDDEN_COMMITTED_PATHS) {
      if (rule.pattern.test(rel)) {
        forbidden = true;
        findings.push({
          rule: "forbidden-path",
          repoRoot,
          path: rel,
          line: 0,
          snippet: rel,
          message: rule.message
        });
        break;
      }
    }
    if (forbidden) continue;
    const abs = join13(repoRoot, rel);
    if (!existsSync13(abs)) continue;
    let size = 0;
    try {
      size = statSync(abs).size;
    } catch {
      continue;
    }
    if (size > MAX_FILE_BYTES) continue;
    let content;
    try {
      content = readFileSync12(abs, "utf8");
    } catch {
      continue;
    }
    if (content.includes("\0")) continue;
    filesScanned++;
    findings.push(...scanTextContent(repoRoot, rel, content, brandScan));
  }
  return { repoRoot, findings, filesScanned };
}
function discoverGitRepos(parentDir, depth = 1) {
  const roots = [];
  if (existsSync13(join13(parentDir, ".git"))) {
    roots.push(parentDir);
  }
  const walk = (dir, remaining) => {
    if (remaining < 0) return;
    let entries;
    try {
      entries = readdirSync4(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith(".") && d.name !== "node_modules").map((d) => d.name);
    } catch {
      return;
    }
    for (const name of entries) {
      const child = join13(dir, name);
      if (existsSync13(join13(child, ".git"))) {
        roots.push(child);
      } else if (remaining > 0) {
        walk(child, remaining - 1);
      }
    }
  };
  walk(parentDir, depth);
  return [...new Set(roots)].sort();
}
function scanManyRepos(repoRoots, options = {}) {
  return repoRoots.map(
    (repoRoot) => scanRepoForLeaks({
      repoRoot,
      staged: options.staged,
      brandScan: options.brandScan,
      env: options.env
    })
  );
}
function scanWorkflowPackageTokenPolicy(repoRoot) {
  const workflowsDir = join13(repoRoot, ".github/workflows");
  if (!existsSync13(workflowsDir)) {
    return [];
  }
  const findings = [];
  for (const name of readdirSync4(workflowsDir)) {
    if (!/\.ya?ml$/i.test(name)) continue;
    const rel = `.github/workflows/${name}`;
    const content = readFileSync12(join13(workflowsDir, name), "utf8");
    findings.push(...scanTextContent(repoRoot, rel, content, null));
  }
  return findings.filter((f) => f.rule === "workflow-package-token-secret");
}
function formatScanReport(summaries) {
  const lines = [];
  let total = 0;
  for (const s of summaries) {
    if (s.findings.length === 0) continue;
    const label = relative3(process.cwd(), s.repoRoot) || s.repoRoot;
    lines.push(`
${label}`);
    for (const f of s.findings) {
      total++;
      const loc = f.line > 0 ? `${f.path}:${f.line}` : f.path;
      lines.push(`  [${f.rule}] ${loc} \u2014 ${f.message}`);
      lines.push(`    ${f.snippet}`);
    }
  }
  if (total === 0) {
    return `\u2705 No token or brand findings (${summaries.length} repo(s), ${summaries.reduce((n, s) => n + s.filesScanned, 0)} file(s))`;
  }
  return `\u274C ${total} finding(s)${lines.join("\n")}`;
}

// src/scan/config.ts
import { existsSync as existsSync14, readFileSync as readFileSync13 } from "fs";
import { dirname as dirname5, resolve as resolve10 } from "path";
function loadOrgScanConfig(path) {
  const raw = JSON.parse(readFileSync13(path, "utf8"));
  if (!Array.isArray(raw.roots) || raw.roots.length === 0) {
    throw new Error('scan config requires non-empty "roots" array');
  }
  return raw;
}
function resolveRootsFromConfig(configPath) {
  const config = loadOrgScanConfig(configPath);
  const base = dirname5(resolve10(configPath));
  const depth = config.depth ?? 2;
  const repoRoots = /* @__PURE__ */ new Set();
  for (const root of config.roots) {
    const abs = root.startsWith("~") ? resolve10(process.env.HOME ?? "", root.slice(1)) : resolve10(base, root);
    if (!existsSync14(abs)) {
      console.warn(`scan config: skipping missing root ${abs}`);
      continue;
    }
    for (const repo of discoverGitRepos(abs, depth)) {
      repoRoots.add(repo);
    }
  }
  return { depth, repoRoots: [...repoRoots].sort() };
}

// src/config/desk.ts
import { existsSync as existsSync15 } from "fs";
import { dirname as dirname6, join as join14, resolve as resolve11 } from "path";
var DESK_MARKERS = [
  "consumer-scopes.json",
  "org-scan.json",
  "dependency-policy.json"
];
function findDeskFootholdDir(repoRoot, maxLevels = 12) {
  let dir = resolve11(repoRoot);
  for (let i = 0; i < maxLevels; i++) {
    for (const rel of [".github/foothold", "foothold"]) {
      const desk = join14(dir, rel);
      if (DESK_MARKERS.some((name) => existsSync15(join14(desk, name)))) {
        return desk;
      }
    }
    const parent = dirname6(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}
function resolveDeskRepoRoots(anchor, options = {}) {
  if (options.orgScanConfigPath) {
    const { repoRoots } = resolveRootsFromConfig(options.orgScanConfigPath);
    return { repoRoots, orgScanConfigPath: options.orgScanConfigPath };
  }
  if (options.parent) {
    const depth = options.depth ?? 1;
    const parent = resolve11(anchor, options.parent);
    return {
      repoRoots: discoverGitRepos(parent, depth),
      orgScanConfigPath: null
    };
  }
  const discovered = resolveOrgScanConfigPath(anchor, process.env);
  if (discovered) {
    const { repoRoots } = resolveRootsFromConfig(discovered);
    return { repoRoots, orgScanConfigPath: discovered };
  }
  const desk = findDeskFootholdDir(anchor);
  if (desk) {
    const parent = dirname6(desk);
    const repoRoots = discoverGitRepos(parent, 1);
    if (repoRoots.length > 0) {
      return { repoRoots, orgScanConfigPath: null };
    }
  }
  return { repoRoots: [resolve11(anchor)], orgScanConfigPath: null };
}
var SHADOW_PATHS = [
  "consumer-scopes.json",
  "tooling/consumer-scopes.json",
  "config/consumer-scopes.json",
  "dependency-policy.json",
  "tooling/dependency-policy.json",
  "org-scan.json"
];
function auditRepoConfigShadowing(repoRoot) {
  const deskDir = findDeskFootholdDir(repoRoot);
  const warnings = [];
  if (!deskDir) {
    return { repoRoot, deskDir: null, warnings };
  }
  for (const rel of SHADOW_PATHS) {
    if (existsSync15(join14(repoRoot, rel))) {
      warnings.push(`redundant ${rel} \u2014 desk SSoT: ${deskDir}`);
    }
  }
  const pkg = readConsumerInstallConfig(repoRoot);
  if (pkg.consumerInstall?.manifest) {
    warnings.push(
      "remove package.json consumerInstall.manifest (scopes resolve via desk walk-up)"
    );
  }
  if (pkg.devRegistry?.manifest) {
    warnings.push("remove package.json devRegistry (retired \u2014 use foothold write + desk scopes)");
  }
  return { repoRoot, deskDir, warnings };
}
function formatConfigShadowReport(reports) {
  const withWarnings = reports.filter((r) => r.warnings.length > 0);
  if (withWarnings.length === 0) {
    return `\u2705 No per-repo config shadows (${reports.length} repo(s); desk walk-up is enough)`;
  }
  const lines = ["Per-repo foothold files override desk policy \u2014 remove them:"];
  for (const r of withWarnings) {
    lines.push(`
${r.repoRoot}`);
    for (const w of r.warnings) lines.push(`  \u2022 ${w}`);
  }
  lines.push(`
\u2014 ${withWarnings.length} repo(s) with redundant config`);
  return lines.join("\n");
}

// src/config/audit.ts
import { resolve as resolve12 } from "path";
function runConfigAudit(options) {
  const anchor = resolve12(options.cwd);
  const scanPath = options.scanConfigPath ? resolve12(anchor, options.scanConfigPath) : void 0;
  const { repoRoots, orgScanConfigPath } = resolveDeskRepoRoots(anchor, {
    orgScanConfigPath: scanPath,
    parent: options.parent ? resolve12(anchor, options.parent) : void 0,
    depth: options.depth
  });
  const repos = repoRoots.map((repoRoot) => auditRepoConfigShadowing(repoRoot));
  return { orgScanConfigPath, repos };
}

// src/deps/policy.ts
import { readFileSync as readFileSync14 } from "fs";
function loadDependencyPolicyManifest(path) {
  return JSON.parse(readFileSync14(path, "utf8"));
}
function loadDependencyPolicyForRepo(repoRoot, env = process.env, explicitPath) {
  const path = resolveDependencyPolicyPath(repoRoot, env, explicitPath);
  if (!path) return { path: null, manifest: null };
  return { path, manifest: loadDependencyPolicyManifest(path) };
}
function exampleDependencyPolicyPath() {
  return bundledExampleDependencyPolicyPath();
}

// src/bootstrap/yarnrc.ts
import { existsSync as existsSync18, readFileSync as readFileSync15, writeFileSync as writeFileSync5 } from "fs";
import { join as join16 } from "path";
import { parse as parse3, stringify as stringify3 } from "yaml";

// src/bootstrap/copy.ts
import { copyFileSync, existsSync as existsSync17, mkdirSync as mkdirSync3 } from "fs";
import { join as join15 } from "path";
var BOOTSTRAP_FILES = ["resolve-cli.mjs", "run.mjs", "yarn-wrap.cjs"];
var FOOTHOLD_YARN_PATH = "scripts/foothold/yarn-wrap.cjs";
var FOOTHOLD_BOOTSTRAP_INSTALL = "node scripts/foothold/yarn-wrap.cjs install";
var FOOTHOLD_BOOTSTRAP_POSTINSTALL = "node scripts/foothold/run.mjs consumer-install && node scripts/foothold/run.mjs portals-restore";
function bundledBootstrapDir() {
  return join15(packageRootDir(), "bootstrap");
}
function copyBootstrapScripts(repoRoot) {
  const destDir = join15(repoRoot, "scripts", "foothold");
  const srcDir = bundledBootstrapDir();
  mkdirSync3(destDir, { recursive: true });
  const created = [];
  for (const name of BOOTSTRAP_FILES) {
    const src = join15(srcDir, name);
    const dest = join15(destDir, name);
    if (!existsSync17(src)) {
      throw new Error(`foothold bootstrap missing: ${src}`);
    }
    copyFileSync(src, dest);
    created.push(dest);
  }
  return created;
}

// src/bootstrap/yarnrc.ts
function ensureFootholdYarnPath(repoRoot) {
  const yarnrcPath = join16(repoRoot, ".yarnrc.yml");
  if (!existsSync18(yarnrcPath)) {
    return { updated: false };
  }
  const raw = readFileSync15(yarnrcPath, "utf8");
  const doc = raw.trim() ? parse3(raw) : {};
  if (doc.yarnPath === FOOTHOLD_YARN_PATH) {
    return { updated: false };
  }
  doc.yarnPath = FOOTHOLD_YARN_PATH;
  writeFileSync5(yarnrcPath, `${stringify3(doc)}`, "utf8");
  return { updated: true };
}

// src/types/dependency-policy.ts
var POLICY_BLOCKS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "resolutions",
  "overrides"
];

// src/deps/consumer-npm-resolutions.ts
import { existsSync as existsSync19, readFileSync as readFileSync16, writeFileSync as writeFileSync6 } from "fs";
import { join as join17 } from "path";
var DEFAULT_RELATIVE_PATH = join17("scripts", "consumer-npm-resolutions.json");
function consumerNpmResolutionsPath(repoRoot) {
  return join17(repoRoot, DEFAULT_RELATIVE_PATH);
}
function alignConsumerNpmResolutionsFile(repoRoot, policy, options = {}) {
  const pins = policy.consumerNpmResolutions;
  if (!pins || Object.keys(pins).length === 0) return [];
  const filePath = consumerNpmResolutionsPath(repoRoot);
  if (!existsSync19(filePath)) return [];
  const before = JSON.parse(readFileSync16(filePath, "utf8"));
  const after = { ...before };
  const changes = [];
  for (const [pkg, spec] of Object.entries(pins)) {
    const next = spec.startsWith("npm:") ? spec : `npm:${spec}`;
    if (after[pkg] === next) continue;
    changes.push({
      file: filePath,
      block: "resolutions",
      package: pkg,
      before: after[pkg] ?? "(missing)",
      after: next
    });
    after[pkg] = next;
  }
  if (options.write && changes.length > 0) {
    writeFileSync6(filePath, `${JSON.stringify(after, null, 2)}
`);
  }
  return changes;
}

// src/deps/align.ts
import { existsSync as existsSync20, readFileSync as readFileSync17, readdirSync as readdirSync5, writeFileSync as writeFileSync7 } from "fs";
import { join as join18, relative as relative4, resolve as resolve13 } from "path";
function workspaceGlobRoots(repoRoot, pkg) {
  const patterns = [];
  if (Array.isArray(pkg.workspaces)) patterns.push(...pkg.workspaces);
  else if (pkg.workspaces?.packages) patterns.push(...pkg.workspaces.packages);
  const roots = /* @__PURE__ */ new Set();
  for (const pattern of patterns) {
    if (!pattern.includes("*")) {
      roots.add(resolve13(repoRoot, pattern));
      continue;
    }
    const base = pattern.split("*")[0]?.replace(/\/$/, "") ?? "";
    const parent = resolve13(repoRoot, base || ".");
    if (!existsSync20(parent)) continue;
    for (const entry of readdirSync5(parent, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const hit = join18(parent, entry.name, "package.json");
      if (existsSync20(hit)) roots.add(join18(parent, entry.name));
    }
  }
  if (roots.size === 0 && existsSync20(join18(repoRoot, "packages"))) {
    for (const entry of readdirSync5(join18(repoRoot, "packages"), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const hit = join18(repoRoot, "packages", entry.name, "package.json");
      if (existsSync20(hit)) roots.add(join18(repoRoot, "packages", entry.name));
    }
  }
  return [...roots];
}
function listPackageJsonPaths(repoRoot, options = {}) {
  const rootPkg = join18(repoRoot, "package.json");
  if (!existsSync20(rootPkg)) return [];
  const paths = [rootPkg];
  if (!options.includeWorkspaces) return paths;
  let pkg = {};
  try {
    pkg = JSON.parse(readFileSync17(rootPkg, "utf8"));
  } catch {
    return paths;
  }
  for (const dir of workspaceGlobRoots(repoRoot, pkg)) {
    const pkgPath = join18(dir, "package.json");
    if (existsSync20(pkgPath) && !paths.includes(pkgPath)) paths.push(pkgPath);
  }
  return paths;
}
function blockAlwaysMerges(block) {
  return block === "resolutions" || block === "overrides";
}
function planAlignPackageJson(pkgPath, policy) {
  const onlyIfPresent = policy.onlyIfPresent !== false;
  const pkg = JSON.parse(readFileSync17(pkgPath, "utf8"));
  const changes = [];
  const file = pkgPath;
  for (const block of POLICY_BLOCKS) {
    const desired = policy[block];
    if (!desired || Object.keys(desired).length === 0) continue;
    const currentBlock = pkg[block] ?? {};
    for (const [name, after] of Object.entries(desired)) {
      if (!blockAlwaysMerges(block) && onlyIfPresent && currentBlock[name] === void 0) {
        continue;
      }
      const before = currentBlock[name];
      if (before === after) continue;
      if (!blockAlwaysMerges(block) && onlyIfPresent && before === void 0) {
        continue;
      }
      changes.push({ file, block, package: name, before: before ?? "(missing)", after });
    }
  }
  return changes;
}
function applyAlignPackageJson(pkgPath, policy, changes) {
  if (changes.length === 0) return;
  const pkg = JSON.parse(readFileSync17(pkgPath, "utf8"));
  const relChanges = changes.filter((c) => c.file === pkgPath);
  for (const change of relChanges) {
    const block = change.block;
    const record = { ...pkg[block] ?? {} };
    record[change.package] = change.after;
    pkg[block] = record;
  }
  writeFileSync7(pkgPath, `${JSON.stringify(pkg, null, 2)}
`, "utf8");
}
function alignRepo(repoRoot, policy, options = {}) {
  const pkgPaths = listPackageJsonPaths(repoRoot, {
    includeWorkspaces: options.includeWorkspaces
  });
  if (pkgPaths.length === 0) {
    return {
      repoRoot,
      status: "skipped",
      reason: "no package.json",
      changes: []
    };
  }
  const changes = [];
  const byFile = /* @__PURE__ */ new Map();
  for (const pkgPath of pkgPaths) {
    const planned = planAlignPackageJson(pkgPath, policy);
    if (planned.length === 0) continue;
    byFile.set(pkgPath, planned);
    changes.push(...planned);
  }
  if (options.write) {
    for (const [pkgPath, fileChanges] of byFile) {
      applyAlignPackageJson(pkgPath, policy, fileChanges);
    }
  }
  const consumerPinChanges = alignConsumerNpmResolutionsFile(repoRoot, policy, {
    write: options.write
  });
  changes.push(...consumerPinChanges);
  return {
    repoRoot,
    status: "ok",
    changes
  };
}
function alignManyRepos(repoRoots, policy, options = {}) {
  const repos = [];
  for (const repoRoot of repoRoots) {
    try {
      repos.push(alignRepo(repoRoot, policy, options));
    } catch (err) {
      repos.push({
        repoRoot,
        status: "error",
        reason: err instanceof Error ? err.message : String(err),
        changes: []
      });
    }
  }
  return {
    policyPath: options.policyPath ?? null,
    repos
  };
}
function formatDepAlignReport(report, dryRun) {
  const lines = [];
  lines.push(
    dryRun ? "foothold deps sync (dry-run \u2014 pass --write to apply)" : "foothold deps sync (applied)"
  );
  if (report.policyPath) lines.push(`policy: ${report.policyPath}`);
  else lines.push("policy: (none \u2014 set desk .github/foothold/dependency-policy.json)");
  let total = 0;
  for (const repo of report.repos) {
    if (repo.status === "skipped") {
      lines.push(`\u23ED  ${repo.repoRoot} \u2014 ${repo.reason ?? "skipped"}`);
      continue;
    }
    if (repo.status === "error") {
      lines.push(`\u274C ${repo.repoRoot} \u2014 ${repo.reason ?? "error"}`);
      continue;
    }
    if (repo.changes.length === 0) {
      lines.push(`\u2705 ${repo.repoRoot} \u2014 already aligned`);
      continue;
    }
    total += repo.changes.length;
    const relRoot = repo.repoRoot;
    lines.push(`\u{1F4E6} ${relRoot} (${repo.changes.length} change${repo.changes.length === 1 ? "" : "s"})`);
    for (const c of repo.changes) {
      const relFile = c.file === join18(repo.repoRoot, "package.json") ? "package.json" : relative4(repo.repoRoot, c.file);
      lines.push(`   ${relFile} [${c.block}] ${c.package}: ${c.before} \u2192 ${c.after}`);
    }
  }
  lines.push(`\u2014 ${total} change(s) across ${report.repos.length} repo(s)`);
  return lines.join("\n");
}

// src/deps/sync.ts
import { existsSync as existsSync21 } from "fs";
import { resolve as resolve14 } from "path";
function resolveDepsSyncRepos(options) {
  const { repoRoots } = resolveDeskRepoRoots(options.cwd, {
    orgScanConfigPath: options.scanConfigPath,
    parent: options.parent,
    depth: options.depth
  });
  return repoRoots;
}
function runDepsSync(options) {
  const anchor = resolve14(options.cwd);
  const explicitPolicy = options.policyPath ? resolve14(anchor, options.policyPath) : void 0;
  const explicitScanConfig = options.scanConfigPath ? resolve14(anchor, options.scanConfigPath) : void 0;
  const { path: policyPath, manifest } = loadDependencyPolicyForRepo(
    anchor,
    process.env,
    explicitPolicy
  );
  if (explicitPolicy && !existsSync21(explicitPolicy)) {
    throw new Error(`policy file missing: ${explicitPolicy}`);
  }
  const policy = explicitPolicy != null ? loadDependencyPolicyManifest(explicitPolicy) : manifest;
  const resolvedPolicyPath = explicitPolicy ?? policyPath;
  if (!policy || !resolvedPolicyPath) {
    throw new Error(
      "dependency policy not found \u2014 add desk .github/foothold/dependency-policy.json or set FOOTHOLD_DEPS_POLICY_PATH"
    );
  }
  const repoRoots = resolveDepsSyncRepos({
    ...options,
    scanConfigPath: explicitScanConfig,
    parent: options.parent ? resolve14(anchor, options.parent) : void 0
  });
  return alignManyRepos(repoRoots, policy, {
    includeWorkspaces: options.includeWorkspaces,
    write: options.write,
    policyPath: resolvedPolicyPath
  });
}

// src/graph/discover.ts
import { existsSync as existsSync22, readFileSync as readFileSync18 } from "fs";
import { join as join19, resolve as resolve15 } from "path";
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
  const root = resolve15(repoRoot);
  for (const rel of CONSUMER_GRAPH_CANDIDATES) {
    const path = join19(root, rel);
    if (existsSync22(path)) return path;
  }
  return null;
}
function loadConsumerGraphManifest(path) {
  return JSON.parse(readFileSync18(path, "utf8"));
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
  const root = resolve15(repoRoot);
  const repoGraphPath = resolveConsumerGraphPath(root);
  const repoGraph = explicitRepoGraph ?? (repoGraphPath ? loadConsumerGraphManifest(repoGraphPath) : null);
  const deskGraph = deskPolicy?.graph ?? null;
  const pkgPath = join19(root, "package.json");
  let pkgScripts = {};
  if (existsSync22(pkgPath)) {
    const pkg = JSON.parse(readFileSync18(pkgPath, "utf8"));
    pkgScripts = pkg.scripts ?? {};
  }
  const browserEntries = mergeStringLists(
    deskGraph?.browserEntries,
    repoGraph?.browserEntries
  ).map((e) => resolve15(root, e));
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
      packageRoots[name] = resolve15(root, rel);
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
  const knipConfig = knipConfigRel ? resolve15(root, knipConfigRel) : null;
  const scriptNames = mergeStringLists(
    deskGraph?.scripts,
    repoGraph?.scripts,
    deskGraph?.scripts == null && repoGraph?.scripts == null ? [...DEFAULT_GRAPH_SCRIPTS] : void 0
  );
  const depCruise = mergeStringLists(
    typeof deskGraph?.dependencyCruiserConfig === "string" ? [deskGraph.dependencyCruiserConfig] : deskGraph?.dependencyCruiserConfig,
    typeof repoGraph?.dependencyCruiserConfig === "string" ? [repoGraph.dependencyCruiserConfig] : repoGraph?.dependencyCruiserConfig,
    ...DEFAULT_DEPCRUISE_CONFIGS.map((c) => existsSync22(join19(root, c)) ? [c] : void 0)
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
    knipConfig: knipConfig && existsSync22(knipConfig) ? knipConfig : null,
    scripts: scriptNames.filter((name) => pkgScripts[name] != null),
    knip: knipMode(repoGraph, deskGraph),
    dependencyCruiserConfig: depCruise.filter((c) => existsSync22(join19(root, c)))
  };
}

// src/graph/browser-source-graph.ts
import { existsSync as existsSync25, readFileSync as readFileSync22 } from "fs";
import { dirname as dirname9, join as join22, resolve as resolve18 } from "path";

// src/vite/resolver/portaled-package-root.ts
import { existsSync as existsSync23, readFileSync as readFileSync19, realpathSync as realpathSync2 } from "fs";
import { basename as basename4, dirname as dirname7, resolve as resolve16 } from "path";

// src/vite/resolver/package-export-resolve.ts
import { readFileSync as readFileSync20 } from "fs";
import { join as join20 } from "path";
function readExports(packageRoot) {
  const pkg = JSON.parse(readFileSync20(join20(packageRoot, "package.json"), "utf8"));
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
  return join20(packageRoot, rel.replace(/^\.\//, ""));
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

// src/vite/resolver/consumer-peer-resolve.ts
import { existsSync as existsSync24, readFileSync as readFileSync21 } from "fs";
import { createRequire } from "module";
import { dirname as dirname8, join as join21, resolve as resolve17, sep } from "path";
import { fileURLToPath as fileURLToPath2, pathToFileURL } from "url";

// src/graph/browser-source-graph.ts
var IMPORT_EXPORT_RE = /^\s*(?:import|export)(?!\s+type\b)\s+(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/gm;
var TYPE_ONLY_RE = /^\s*(?:import|export)\s+type\b/;
var DEFAULT_OPTIONS = {
  preferBrowser: true
};
function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}
function resolveExistingModulePath(candidate) {
  if (existsSync25(candidate)) return candidate;
  const tries = [
    `${candidate}.ts`,
    `${candidate}.tsx`,
    `${candidate}.js`,
    `${candidate}.mjs`,
    join22(candidate, "index.ts"),
    join22(candidate, "index.tsx"),
    join22(candidate, "index.js"),
    join22(candidate, "index.browser.ts")
  ];
  for (const path of tries) {
    if (existsSync25(path)) return path;
  }
  return null;
}
function resolveRelativeImport(fromFile, spec) {
  if (!spec.startsWith(".")) return null;
  const target = resolve18(dirname9(fromFile), spec);
  return resolveExistingModulePath(target);
}
function findPackageJson(fromFile) {
  let dir = dirname9(fromFile);
  for (let i = 0; i < 24; i++) {
    const candidate = join22(dir, "package.json");
    if (existsSync25(candidate)) return candidate;
    const parent = dirname9(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}
function pickImportTarget(target) {
  if (typeof target === "string" && target.startsWith("./")) return target;
  if (!target || typeof target !== "object") return void 0;
  const map = target;
  for (const condition of ["browser", "import", "default"]) {
    const value = map[condition];
    if (typeof value === "string" && value.startsWith("./")) return value;
  }
  return void 0;
}
function resolvePackageImport(fromFile, specifier) {
  if (!specifier.startsWith("#")) return null;
  const pkgPath = findPackageJson(fromFile);
  if (!pkgPath) return null;
  const manifest = JSON.parse(readFileSync22(pkgPath, "utf8"));
  const importsMap = manifest.imports;
  if (!importsMap) return null;
  const pkgDir = dirname9(pkgPath);
  const mapToAbs = (mapped) => {
    const rel = mapped.startsWith("./") ? mapped.slice(2) : mapped;
    const abs = join22(pkgDir, rel);
    return resolveExistingModulePath(abs);
  };
  if (importsMap[specifier]) {
    const mapped = pickImportTarget(importsMap[specifier]);
    if (mapped) return mapToAbs(mapped);
  }
  for (const [key, value] of Object.entries(importsMap)) {
    if (!key.includes("*")) continue;
    const prefix = key.slice(0, key.indexOf("*"));
    const suffix = key.slice(key.indexOf("*") + 1);
    if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) continue;
    const tail = specifier.slice(prefix.length, specifier.length - suffix.length);
    const mappedTemplate = pickImportTarget(value);
    if (!mappedTemplate) continue;
    const mapped = mappedTemplate.replace("*", tail);
    const abs = mapToAbs(mapped);
    if (abs) return abs;
  }
  return null;
}
function packageNameFromSpecifier(specifier) {
  if (specifier.startsWith("@")) {
    const slash2 = specifier.indexOf("/");
    if (slash2 === -1) return specifier;
    const scopedSlash = specifier.indexOf("/", slash2 + 1);
    if (scopedSlash === -1) return specifier;
    return specifier.slice(0, scopedSlash);
  }
  const slash = specifier.indexOf("/");
  return slash === -1 ? specifier : specifier.slice(0, slash);
}
function findInstalledPackageRoot(fromFile, packageName) {
  let dir = dirname9(fromFile);
  for (let i = 0; i < 32; i++) {
    const candidate = join22(dir, "node_modules", packageName, "package.json");
    if (existsSync25(candidate)) return dirname9(candidate);
    const parent = dirname9(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}
function resolveScopedPackageImport(fromFile, specifier, options) {
  if (specifier.startsWith(".") || specifier.startsWith("#") || specifier.startsWith("node:")) {
    return null;
  }
  const packageName = packageNameFromSpecifier(specifier);
  if (!packageName) return null;
  const packageRoot = options.packageRoots?.[packageName] ?? findInstalledPackageRoot(fromFile, packageName);
  if (!packageRoot) return null;
  const preferBrowser = options.preferBrowser ?? DEFAULT_OPTIONS.preferBrowser;
  const preferBrowserRootOnly = options.preferBrowserRootOnly ?? true;
  const fsPath = resolvePackageExport(
    {
      packageName,
      packageRoot,
      resolve: {
        preferBrowser,
        preferBrowserRootOnly,
        preferBuilt: false
      }
    },
    specifier
  );
  if (!fsPath) return null;
  return resolveExistingModulePath(fsPath);
}
function browserSiblingPath(filePath) {
  const normalized = filePath.replace(/\\/g, "/");
  if (normalized.endsWith(".browser.ts") || normalized.endsWith(".browser.tsx")) {
    return null;
  }
  if (normalized.includes(".node.")) {
    const twin = filePath.replace(".node.", ".browser.");
    return existsSync25(twin) ? twin : null;
  }
  if (normalized.endsWith("/index.ts") || normalized.endsWith("/index.tsx")) {
    const twin = filePath.replace(/index\.tsx?$/, "index.browser.ts");
    return existsSync25(twin) ? twin : null;
  }
  if (normalized.endsWith(".ts") || normalized.endsWith(".tsx")) {
    const twin = filePath.replace(/\.tsx?$/, ".browser.ts");
    return existsSync25(twin) ? twin : null;
  }
  return null;
}
function collectRuntimeSpecs(filePath) {
  const text = stripComments(readFileSync22(filePath, "utf8"));
  const specs = [];
  for (const line of text.split("\n")) {
    if (TYPE_ONLY_RE.test(line.trim())) continue;
    IMPORT_EXPORT_RE.lastIndex = 0;
    for (const match of line.matchAll(IMPORT_EXPORT_RE)) {
      specs.push(match[1]);
    }
  }
  return specs;
}
function visitFile(filePath, violations, seen, options) {
  if (seen.has(filePath)) return;
  seen.add(filePath);
  for (const spec of collectRuntimeSpecs(filePath)) {
    if (spec.startsWith("node:")) {
      violations.push({
        file: filePath,
        spec,
        reason: "node built-in import in browser entry graph"
      });
      continue;
    }
    let resolved = null;
    if (spec.startsWith(".")) {
      resolved = resolveRelativeImport(filePath, spec);
    } else if (spec.startsWith("#")) {
      resolved = resolvePackageImport(filePath, spec);
    } else {
      resolved = resolveScopedPackageImport(filePath, spec, options);
    }
    if (!resolved) continue;
    if (spec.includes(".node.") || resolved.replace(/\\/g, "/").includes(".node.")) {
      const twin2 = browserSiblingPath(resolved);
      if (!twin2) {
        violations.push({
          file: filePath,
          spec,
          resolved,
          reason: "static .node.ts import without .browser.ts swap"
        });
        continue;
      }
    }
    const twin = browserSiblingPath(resolved);
    if (twin) {
      const twinAbs = resolve18(twin);
      const resolvedAbs = resolve18(resolved);
      const importerAbs = resolve18(filePath);
      if (twinAbs === importerAbs) {
        visitFile(resolved, violations, seen, options);
        continue;
      }
      if (twinAbs !== resolvedAbs) {
        violations.push({
          file: filePath,
          spec,
          resolved,
          reason: `browser sibling exists (${twin}) \u2014 import the .browser.ts variant`
        });
        continue;
      }
    }
    visitFile(resolved, violations, seen, options);
  }
}
function checkBrowserSourceGraph(entryPaths, options = {}) {
  const violations = [];
  const opts = { ...DEFAULT_OPTIONS, ...options };
  for (const entry of entryPaths) {
    const abs = resolve18(entry);
    if (!existsSync25(abs)) {
      violations.push({
        file: abs,
        spec: entry,
        reason: "entry file not found"
      });
      continue;
    }
    visitFile(abs, violations, /* @__PURE__ */ new Set(), opts);
  }
  return violations;
}
function formatBrowserGraphViolations(violations) {
  return violations.map((v) => {
    const where = v.resolved ? ` \u2192 ${v.resolved}` : "";
    return `  - ${v.file}: ${v.spec}${where} (${v.reason})`;
  }).join("\n");
}

// src/graph/check.ts
import { existsSync as existsSync27, readFileSync as readFileSync24 } from "fs";
import { join as join24, resolve as resolve20 } from "path";
import { spawnSync as spawnSync2 } from "child_process";

// src/graph/typecheck-parity.ts
import { existsSync as existsSync26, readFileSync as readFileSync23, readdirSync as readdirSync6 } from "fs";
import { join as join23, resolve as resolve19 } from "path";
var DEFAULT_VITEST_CONFIGS = [
  "conf/vitest.config.ts",
  "vitest.config.ts",
  "config/vitest.config.ts"
];
var DEFAULT_TSCONFIG_BASE = [
  "conf/tsconfig.base.json",
  "tsconfig.base.json",
  "config/tsconfig.base.json"
];
var SCOPED_PKG_RE = /^@[\w.-]+\/[\w.-]+/;
function isRegistryOnlyConsumerEnv(env = process.env) {
  if (env.CONSUMER_REGISTRY_ONLY === "1") return true;
  if (env.GITHUB_ACTIONS === "true") return true;
  return false;
}
function normalizePackageSpecifier(spec) {
  const bare = spec.replace(/\/\*$/, "").trim();
  if (!SCOPED_PKG_RE.test(bare)) return null;
  return bare;
}
function mergePolicy(manifest) {
  const policy = manifest?.typecheckParity ?? {};
  return {
    enabled: policy.enabled ?? true,
    redundantTsconfigPaths: policy.redundantTsconfigPaths ?? "warn",
    requireNodeModules: policy.requireNodeModules ?? true,
    vitestAliasOnly: policy.vitestAliasOnly ?? [],
    vitestConfig: policy.vitestConfig,
    tsconfig: policy.tsconfig
  };
}
function resolveConfigFiles(repoRoot, rels, defaults) {
  const candidates = rels?.length ? rels : [...defaults];
  return candidates.map((rel) => resolve19(repoRoot, rel)).filter((path) => existsSync26(path));
}
function readTsconfigPathKeys(repoRoot, tsconfigFiles) {
  const files = resolveConfigFiles(repoRoot, tsconfigFiles, DEFAULT_TSCONFIG_BASE);
  const keys = /* @__PURE__ */ new Set();
  for (const file of files) {
    let json;
    try {
      json = JSON.parse(readFileSync23(file, "utf8"));
    } catch {
      continue;
    }
    const paths = json.compilerOptions?.paths ?? {};
    for (const key of Object.keys(paths)) {
      const normalized = normalizePackageSpecifier(key);
      if (normalized) keys.add(normalized);
    }
  }
  return [...keys].sort();
}
function extractVitestScopedPackages(repoRoot, vitestFiles) {
  const files = resolveConfigFiles(repoRoot, vitestFiles, DEFAULT_VITEST_CONFIGS);
  const found = /* @__PURE__ */ new Set();
  const patterns = [
    /find:\s*['"](@[^'"]+)['"]/g,
    /find:\s*\/(\^@[^/]+)\\\/[^/]+\//g,
    /['"](@[\w.-]+\/[\w.-]+)['"]\s*:/g,
    /['"](@[\w.-]+\/[\w.-]+)['"]/g
  ];
  for (const file of files) {
    const text = readFileSync23(file, "utf8");
    for (const re of patterns) {
      re.lastIndex = 0;
      let match;
      while ((match = re.exec(text)) !== null) {
        const pkg = normalizePackageSpecifier(match[1]);
        if (pkg) found.add(pkg);
      }
    }
  }
  return [...found].sort();
}
function workspacePackageNames(repoRoot) {
  const names = /* @__PURE__ */ new Set();
  const pkgPath = join23(repoRoot, "package.json");
  if (!existsSync26(pkgPath)) return names;
  const pkg = JSON.parse(readFileSync23(pkgPath, "utf8"));
  const patterns = Array.isArray(pkg.workspaces) ? pkg.workspaces : pkg.workspaces?.packages ?? [];
  for (const pattern of patterns) {
    const base = pattern.replace(/\/?\*$/, "").replace(/\/\*\*$/, "");
    const abs = join23(repoRoot, base);
    if (!existsSync26(abs)) continue;
    let entries = [];
    try {
      entries = readdirSync6(abs, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => join23(abs, d.name));
    } catch {
      continue;
    }
    if (entries.length === 0 && existsSync26(join23(abs, "package.json"))) {
      entries = [abs];
    }
    for (const dir of entries) {
      const child = join23(dir, "package.json");
      if (!existsSync26(child)) continue;
      try {
        const childPkg = JSON.parse(readFileSync23(child, "utf8"));
        if (childPkg.name) names.add(childPkg.name);
      } catch {
      }
    }
  }
  return names;
}
function nodeModulesPackageExists(repoRoot, packageName) {
  const [scope, name] = packageName.split("/");
  if (!scope?.startsWith("@") || !name) return false;
  return existsSync26(join23(repoRoot, "node_modules", scope, name));
}
function checkTypecheckInstallParity(repoRoot, graphCfg, manifest) {
  const root = resolve19(repoRoot);
  const graphPath = resolveConsumerGraphPath(root);
  const loaded = manifest ?? (graphPath ? loadConsumerGraphManifest(graphPath) : null);
  const policy = mergePolicy(loaded);
  const vitestPackages = extractVitestScopedPackages(root, policy.vitestConfig);
  const tsconfigPackages = readTsconfigPathKeys(root, policy.tsconfig);
  const violations = [];
  const warnings = [];
  if (!policy.enabled) {
    return { ok: true, vitestPackages, tsconfigPackages, violations, warnings };
  }
  const packageRoots = graphCfg.packageRoots;
  const workspaceNames = workspacePackageNames(root);
  const vitestAliasOnly = new Set(policy.vitestAliasOnly);
  const required = /* @__PURE__ */ new Set([
    ...vitestPackages,
    ...Object.keys(packageRoots)
  ]);
  for (const pkg of required) {
    if (workspaceNames.has(pkg)) continue;
    const rootPath = packageRoots[pkg];
    if (rootPath) {
      if (!existsSync26(rootPath) && !isRegistryOnlyConsumerEnv()) {
        violations.push({
          code: "package-root-path-missing",
          package: pkg,
          detail: `consumer-graph packageRoots points at missing path ${rootPath}`
        });
      }
      if (policy.requireNodeModules && !vitestAliasOnly.has(pkg) && !nodeModulesPackageExists(root, pkg)) {
        violations.push({
          code: "package-root-missing",
          package: pkg,
          detail: "not in node_modules \u2014 run foothold consumer-install (avoid tsconfig path shims)"
        });
      }
      if (policy.redundantTsconfigPaths !== "ignore" && tsconfigPackages.includes(pkg)) {
        warnings.push({
          code: "redundant-tsconfig-path",
          package: pkg,
          detail: "tsconfig paths duplicates consumer-graph packageRoots; remove paths and rely on install"
        });
      }
      continue;
    }
    if (vitestPackages.includes(pkg)) {
      violations.push({
        code: "vitest-alias-unwired",
        package: pkg,
        detail: "Vitest resolves this package but consumer-graph packageRoots has no entry (and it is not a workspace package)"
      });
    }
  }
  const ok = violations.length === 0 && (policy.redundantTsconfigPaths === "fail" ? warnings.length === 0 : true);
  return { ok, vitestPackages, tsconfigPackages, violations, warnings };
}
function formatTypecheckParityViolations(report) {
  const lines = [];
  for (const v of report.violations) {
    lines.push(`${v.package}: ${v.detail}`);
  }
  for (const w of report.warnings) {
    lines.push(`warn ${w.package}: ${w.detail}`);
  }
  return lines.join("\n");
}
function formatTypecheckParityStep(report) {
  if (report.violations.length === 0 && report.warnings.length === 0) {
    const count = report.vitestPackages.length;
    return count > 0 ? `${count} vitest package(s) wired` : "no vitest scoped aliases";
  }
  return formatTypecheckParityViolations(report).slice(0, 500);
}

// src/graph/check.ts
function defaultRunCommand(command, args, options) {
  return spawnSync2(command, args, {
    cwd: options.cwd,
    env: options.env,
    encoding: "utf8",
    shell: false
  });
}
function step(name, status, ok, detail) {
  return { step: name, ok, status, detail };
}
function runKnip(repoRoot, knip, knipConfig, run, env) {
  if (knip === "never") {
    return step("knip", "skipped", true, "disabled by policy");
  }
  const pkgPath = join24(repoRoot, "package.json");
  if (!existsSync27(pkgPath)) {
    return step("knip", "skipped", true, "no package.json");
  }
  const pkg = JSON.parse(readFileSync24(pkgPath, "utf8"));
  const scripts = pkg.scripts ?? {};
  const cmd = scripts["audit:redundancy"] ? "audit:redundancy" : scripts.knip ? "knip" : null;
  if (!cmd && !knipConfig) {
    return step("knip", "skipped", true, "no knip script");
  }
  const args = cmd != null ? knipConfig ? ["run", cmd, "--", "--config", knipConfig] : ["run", cmd] : ["knip", "--config", knipConfig];
  const result = run("yarn", args, { cwd: repoRoot, env });
  const ok = result.status === 0;
  return step(
    `yarn ${cmd}`,
    ok ? "ok" : "failed",
    ok,
    ok ? "ok" : (result.stderr || result.stdout || "knip failed").trim().slice(0, 400)
  );
}
function runGraphCheck(repoRoot, options = {}) {
  const root = resolve20(repoRoot);
  const env = options.env ?? process.env;
  const run = options.run ?? defaultRunCommand;
  const policy = options.policyGraph ?? loadDependencyPolicyForRepo(root, env).manifest;
  const repoGraphPath = resolveConsumerGraphPath(root);
  const repoGraph = options.repoGraph ?? (repoGraphPath ? loadConsumerGraphManifest(repoGraphPath) : null);
  const cfg = resolveGraphConfigForRepo(root, policy, repoGraph);
  const steps = [];
  if (!cfg.optedIn) {
    steps.push(step("graph", "skipped", true, "no consumer-graph.json or graph scripts"));
    return { repoRoot: root, optedIn: false, steps, ok: true };
  }
  if (cfg.browserEntries.length > 0) {
    const violations = checkBrowserSourceGraph(cfg.browserEntries, {
      preferBrowser: cfg.preferBrowser,
      preferBrowserRootOnly: cfg.preferBrowserRootOnly,
      packageRoots: cfg.packageRoots
    });
    const ok = violations.length === 0;
    steps.push(
      step(
        "browser-source-graph",
        ok ? "ok" : "failed",
        ok,
        ok ? `${cfg.browserEntries.length} entry file(s)` : formatBrowserGraphViolations(violations).slice(0, 500)
      )
    );
    if (!ok) {
      return { repoRoot: root, optedIn: true, steps, ok: false };
    }
  } else {
    steps.push(step("browser-source-graph", "skipped", true, "no browserEntries"));
  }
  const typecheckParity = checkTypecheckInstallParity(root, cfg, repoGraph);
  const typecheckEnabled = repoGraph?.typecheckParity?.enabled !== false;
  if (typecheckEnabled && repoGraphPath) {
    const parityOk = typecheckParity.ok && (repoGraph?.typecheckParity?.redundantTsconfigPaths === "fail" ? typecheckParity.warnings.length === 0 : true);
    steps.push(
      step(
        "typecheck-install-parity",
        parityOk ? "ok" : "failed",
        parityOk,
        formatTypecheckParityStep(typecheckParity)
      )
    );
    if (!parityOk) {
      return { repoRoot: root, optedIn: true, steps, ok: false };
    }
  } else {
    steps.push(step("typecheck-install-parity", "skipped", true, "no consumer-graph.json"));
  }
  for (const script of cfg.scripts) {
    const result = run("yarn", ["run", script], { cwd: root, env });
    const ok = result.status === 0;
    steps.push(
      step(
        `yarn ${script}`,
        ok ? "ok" : "failed",
        ok,
        ok ? "ok" : (result.stderr || result.stdout || "script failed").trim().slice(0, 400)
      )
    );
    if (!ok) {
      return { repoRoot: root, optedIn: true, steps, ok: false };
    }
  }
  const knipStep = runKnip(root, cfg.knip, cfg.knipConfig, run, env);
  steps.push(knipStep);
  if (!knipStep.ok) {
    return { repoRoot: root, optedIn: true, steps, ok: false };
  }
  for (const configRel of cfg.dependencyCruiserConfig) {
    const configAbs = join24(root, configRel);
    if (!existsSync27(configAbs)) continue;
    const hasScript = existsSync27(join24(root, "package.json"));
    const pkg = hasScript ? JSON.parse(readFileSync24(join24(root, "package.json"), "utf8")) : { scripts: {} };
    if (pkg.scripts?.["check:deps"]) {
      continue;
    }
    const result = run(
      "yarn",
      ["exec", "dependency-cruiser", "--config", configRel, "."],
      { cwd: root, env }
    );
    const ok = result.status === 0;
    steps.push(
      step(
        `dependency-cruiser (${configRel})`,
        ok ? "ok" : "failed",
        ok,
        ok ? "ok" : (result.stderr || result.stdout || "depcruise failed").trim().slice(0, 400)
      )
    );
    if (!ok) {
      return { repoRoot: root, optedIn: true, steps, ok: false };
    }
  }
  return { repoRoot: root, optedIn: true, steps, ok: steps.every((s) => s.ok) };
}
function formatGraphCheckReport(report) {
  const lines = [`graph: ${report.repoRoot}`, `opted-in: ${report.optedIn}`];
  for (const s of report.steps) {
    const mark = s.status === "skipped" ? "\u23ED" : s.ok ? "\u2705" : "\u274C";
    lines.push(`${mark} ${s.step}${s.detail ? `: ${s.detail}` : ""}`);
  }
  lines.push(report.ok ? "\u2705 graph ok" : "\u274C graph failed");
  return lines.join("\n");
}
function runGraphSync(options) {
  const anchor = resolve20(options.cwd);
  const explicitPolicy = options.policyPath ? resolve20(anchor, options.policyPath) : void 0;
  const { path: policyPath, manifest } = loadDependencyPolicyForRepo(
    anchor,
    process.env,
    explicitPolicy
  );
  const repoRoots = resolveDepsSyncRepos({ ...options, cwd: anchor });
  const repos = [];
  for (const repoRoot of repoRoots) {
    try {
      const report = runGraphCheck(repoRoot, { policyGraph: manifest });
      repos.push({
        ...report,
        status: report.optedIn ? report.ok ? "ok" : "error" : "skipped"
      });
    } catch (err) {
      repos.push({
        repoRoot,
        optedIn: false,
        steps: [],
        ok: false,
        status: "error",
        reason: err instanceof Error ? err.message : String(err)
      });
    }
  }
  return { policyPath, repos };
}
function formatGraphSyncReport(report) {
  const lines = [`graph sync (${report.repos.length} repo(s))`];
  if (report.policyPath) lines.push(`policy: ${report.policyPath}`);
  for (const repo of report.repos) {
    lines.push(`
${formatGraphCheckReport(repo)}`);
    if (repo.reason) lines.push(`error: ${repo.reason}`);
  }
  const failed = report.repos.some((r) => r.status === "error");
  lines.push(failed ? "\n\u274C graph sync failed" : "\n\u2705 graph sync ok");
  return lines.join("\n");
}

// src/adopt/config.ts
import { existsSync as existsSync28, readFileSync as readFileSync25 } from "fs";
import { dirname as dirname11, resolve as resolve21 } from "path";
function expandPath(raw, baseDir) {
  if (raw.startsWith("~/")) {
    return resolve21(process.env.HOME ?? "", raw.slice(2));
  }
  if (raw.startsWith("~")) {
    return resolve21(process.env.HOME ?? "", raw.slice(1));
  }
  return resolve21(baseDir, raw);
}
function loadAdoptConfig(path) {
  const raw = JSON.parse(readFileSync25(path, "utf8"));
  if (!Array.isArray(raw.parents) || raw.parents.length === 0) {
    throw new Error('adopt config requires non-empty "parents" array');
  }
  return raw;
}
function resolveAdoptConfig(configPath) {
  const config = loadAdoptConfig(configPath);
  const base = dirname11(resolve21(configPath));
  const parents = [];
  for (const parent of config.parents) {
    parents.push(resolveAdoptParent(parent, base));
  }
  return {
    depth: config.depth ?? 2,
    dependency: config.dependency ?? FOOTHOLD_DEPENDENCY_DEFAULT,
    parents
  };
}
function resolveAdoptParent(parent, baseDir) {
  const root = expandPath(parent.root, baseDir);
  const scopesPath = parent.scopes ? expandPath(parent.scopes, baseDir) : void 0;
  return { root, scopesPath };
}
function findParentForRepo(repoRoot, parents) {
  const abs = resolve21(repoRoot);
  const matches = parents.filter((p) => abs === p.root || abs.startsWith(`${p.root}/`)).sort((a, b) => b.root.length - a.root.length);
  return matches[0];
}
function assertScopesFile(scopesPath) {
  if (!scopesPath) return void 0;
  if (!existsSync28(scopesPath)) {
    throw new Error(`adopt scopes file not found: ${scopesPath}`);
  }
  return scopesPath;
}

// src/adopt/adopt-consumer.ts
import { copyFileSync as copyFileSync2, existsSync as existsSync29, readFileSync as readFileSync26, writeFileSync as writeFileSync8 } from "fs";
import { basename as basename6, dirname as dirname12, join as join25, relative as relative5, resolve as resolve22 } from "path";
var PACKAGE_NAME = "foothold";
var RETIRED_SCRIPT_NAMES = ["registry:ensure", "deps:install"];
var RETIRED_INSTALL_SCRIPTS = {
  postinstall: "foothold consumer-install",
  "install:deps": "node ./node_modules/foothold/dist/cli.js install"
};
var SKIP_REPO_NAMES = /* @__PURE__ */ new Set(["foothold", "node_modules"]);
var RETIRED_DEP_NAMES = ["@westlane/dev-registry"];
function stripLegacyConsumerInstall(postinstall) {
  return postinstall?.replace(/\s*&&\s*foothold\s+consumer-install\b/g, "").replace(/^\s*foothold\s+consumer-install\s*$/, "").replace(/\s*&&\s*consumer-install\b/g, "").replace(/^\s*consumer-install\s*$/, "").trim() ?? "";
}
function resolveDependency(repoRoot, dependency, portalRoot) {
  if (!dependency.startsWith("portal:")) return dependency;
  const target = portalRoot ?? packageRootDir();
  const rel = relative5(repoRoot, resolve22(target)).replace(/\\/g, "/");
  if (!rel || rel === ".") return "portal:.";
  return rel.startsWith("..") ? `portal:${rel}` : `portal:./${rel}`;
}
function patchPackageJson(pkgPath, dependency, dryRun) {
  const pkg = JSON.parse(readFileSync26(pkgPath, "utf8"));
  const repoName = basename6(resolve22(pkgPath, ".."));
  if (SKIP_REPO_NAMES.has(repoName) || pkg.name === PACKAGE_NAME) {
    return { changed: false, reason: "foothold package" };
  }
  let changed = false;
  pkg.devDependencies ??= {};
  for (const retired of RETIRED_DEP_NAMES) {
    if (pkg.devDependencies[retired]) {
      delete pkg.devDependencies[retired];
      changed = true;
    }
  }
  if (pkg.devDependencies[PACKAGE_NAME] !== dependency) {
    pkg.devDependencies[PACKAGE_NAME] = dependency;
    changed = true;
  }
  pkg.scripts ??= {};
  if (pkg.scripts.postinstall !== FOOTHOLD_BOOTSTRAP_POSTINSTALL) {
    const withoutLegacy = stripLegacyConsumerInstall(pkg.scripts.postinstall);
    pkg.scripts.postinstall = withoutLegacy ? `${withoutLegacy} && ${FOOTHOLD_BOOTSTRAP_POSTINSTALL}` : FOOTHOLD_BOOTSTRAP_POSTINSTALL;
    changed = true;
  }
  if (pkg.scripts["install:deps"] !== FOOTHOLD_BOOTSTRAP_INSTALL) {
    pkg.scripts["install:deps"] = FOOTHOLD_BOOTSTRAP_INSTALL;
    changed = true;
  }
  for (const name of RETIRED_SCRIPT_NAMES) {
    if (pkg.scripts[name] !== void 0) {
      delete pkg.scripts[name];
      changed = true;
    }
  }
  for (const [name, legacy] of Object.entries(RETIRED_INSTALL_SCRIPTS)) {
    if (legacy && pkg.scripts[name] === legacy) {
      delete pkg.scripts[name];
      changed = true;
    }
  }
  if (pkg.consumerInstall) {
    delete pkg.consumerInstall;
    changed = true;
  }
  if (pkg.devRegistry !== void 0) {
    delete pkg.devRegistry;
    changed = true;
  }
  if (!changed) {
    return { changed: false, reason: "already adopted" };
  }
  if (!dryRun) {
    writeFileSync8(pkgPath, `${JSON.stringify(pkg, null, 2)}
`, "utf8");
    const repoDir = dirname12(pkgPath);
    copyBootstrapScripts(repoDir);
    ensureFootholdYarnPath(repoDir);
  }
  return { changed: true };
}
function adoptConsumerRepo(repoRoot, options) {
  const root = resolve22(repoRoot);
  const name = basename6(root);
  if (SKIP_REPO_NAMES.has(name)) {
    return { repoRoot: root, status: "skipped", reason: "excluded name" };
  }
  const pkgPath = join25(root, "package.json");
  if (!existsSync29(pkgPath)) {
    return { repoRoot: root, status: "skipped", reason: "no package.json" };
  }
  const parent = findParentForRepo(root, options.parents);
  if (!parent) {
    return { repoRoot: root, status: "skipped", reason: "not under a configured parent" };
  }
  const scopesDest = join25(root, "consumer-scopes.json");
  const copyScopes = options.copyScopes === true || options.forceScopes === true;
  if (copyScopes && (!existsSync29(scopesDest) || options.forceScopes)) {
    let scopesSrc;
    try {
      scopesSrc = assertScopesFile(parent.scopesPath);
    } catch (err) {
      return {
        repoRoot: root,
        status: "error",
        reason: err instanceof Error ? err.message : String(err)
      };
    }
    if (!scopesSrc) {
      return {
        repoRoot: root,
        status: "error",
        reason: "no scopes template for parent (set parents[].scopes in adopt config)"
      };
    }
    if (!options.dryRun) {
      copyFileSync2(scopesSrc, scopesDest);
    }
  }
  const dependency = resolveDependency(root, options.dependency, options.portalRoot);
  const { changed, reason } = patchPackageJson(
    pkgPath,
    dependency,
    options.dryRun ?? false
  );
  if (!changed) {
    return { repoRoot: root, status: "skipped", reason: reason ?? "unchanged" };
  }
  return { repoRoot: root, status: "adopted" };
}
function adoptFromResolvedConfig(config, options) {
  const repos = /* @__PURE__ */ new Set();
  for (const parent of config.parents) {
    if (!existsSync29(parent.root)) {
      console.warn(`adopt: skipping missing parent ${parent.root}`);
      continue;
    }
    for (const r of discoverGitRepos(parent.root, config.depth)) {
      repos.add(r);
    }
  }
  return [...repos].sort().map(
    (repoRoot) => adoptConsumerRepo(repoRoot, {
      dependency: config.dependency,
      parents: config.parents,
      dryRun: options.dryRun,
      forceScopes: options.forceScopes,
      portalRoot: options.portalRoot
    })
  );
}

// src/workspace/load.ts
import { existsSync as existsSync30, readFileSync as readFileSync27 } from "fs";
import { join as join26 } from "path";
function resolveConsumerWorkspacePath(repoRoot, env = process.env, explicit) {
  if (explicit) return explicit;
  if (env.CONSUMER_WORKSPACE_PATH && existsSync30(env.CONSUMER_WORKSPACE_PATH)) {
    return env.CONSUMER_WORKSPACE_PATH;
  }
  const pkg = readConsumerInstallConfig(repoRoot);
  const fromPkg = pkg.consumerInstall?.workspace;
  if (fromPkg) {
    const abs = join26(repoRoot, fromPkg);
    if (existsSync30(abs)) return abs;
  }
  const candidates = [
    join26(repoRoot, "consumer-workspace.json"),
    join26(repoRoot, "tooling/consumer-workspace.json"),
    join26(repoRoot, "config/consumer-workspace.json")
  ];
  for (const path of candidates) {
    if (existsSync30(path)) return path;
  }
  return null;
}
function loadConsumerWorkspaceManifest(path) {
  return JSON.parse(readFileSync27(path, "utf8"));
}
function deriveCheckoutsFromScopes(manifest) {
  const byId = /* @__PURE__ */ new Map();
  for (const [scope, cfg] of Object.entries(manifest.scopes)) {
    if (cfg.deskRoot) {
      byId.set(cfg.deskRoot.id, {
        id: cfg.deskRoot.id,
        path: cfg.deskRoot.defaultRoot,
        marker: cfg.deskRoot.marker ?? "package.json",
        required: true,
        rootEnv: cfg.deskRoot.rootEnv
      });
    }
    for (const checkout of mergeScopeCheckoutRoots(cfg)) {
      byId.set(checkout.id, {
        id: checkout.id,
        path: checkout.defaultRoot,
        marker: checkout.marker ?? "package.json",
        required: true,
        rootEnv: checkout.rootEnv
      });
    }
    for (const [shortName, pkg] of Object.entries(cfg.packages ?? {})) {
      if (!pkg.defaultRoot) continue;
      const id = `${scope}/${shortName}`;
      byId.set(id, {
        id,
        path: pkg.defaultRoot,
        marker: pkg.marker ?? "package.json",
        required: true,
        rootEnv: pkg.rootEnv
      });
    }
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}
function resolveWorkspaceForRepo(repoRoot, env = process.env, explicitWorkspacePath) {
  const workspacePath = resolveConsumerWorkspacePath(
    repoRoot,
    env,
    explicitWorkspacePath
  );
  const scopes = loadConsumerScopesForRepo(repoRoot, env);
  const derived = scopes ? deriveCheckoutsFromScopes(scopes) : [];
  if (workspacePath) {
    const file = loadConsumerWorkspaceManifest(workspacePath);
    const byId = new Map(derived.map((c) => [c.id, c]));
    for (const c of file.checkouts) {
      byId.set(c.id, { ...byId.get(c.id), ...c });
    }
    return {
      workspacePath,
      derivedFromScopes: derived.length > 0 && file.checkouts.length === 0,
      manifest: {
        checkouts: [...byId.values()].sort((a, b) => a.id.localeCompare(b.id)),
        runtime: file.runtime,
        prove: file.prove
      }
    };
  }
  if (derived.length === 0) return null;
  return {
    workspacePath: null,
    derivedFromScopes: true,
    manifest: { checkouts: derived }
  };
}

// src/workspace/semver-lite.ts
function parseVersion(raw) {
  const cleaned = raw.trim().replace(/^v/i, "").split("-")[0] ?? "";
  const parts = cleaned.split(".").map((p) => Number.parseInt(p, 10));
  if (parts.length === 0 || parts.some((n) => !Number.isFinite(n))) return null;
  while (parts.length < 3) parts.push(0);
  return parts.slice(0, 3);
}
function cmp(a, b) {
  for (let i = 0; i < 3; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}
function satisfiesVersion(actualRaw, rangeRaw) {
  const range = rangeRaw.trim();
  const actual = parseVersion(actualRaw.includes("@") ? actualRaw.split("@").pop() : actualRaw);
  if (!actual) return false;
  if (range.startsWith(">=")) {
    const min = parseVersion(range.slice(2));
    return min != null && cmp(actual, min) >= 0;
  }
  if (range.startsWith("^")) {
    const base = parseVersion(range.slice(1));
    if (!base) return false;
    if (cmp(actual, base) < 0) return false;
    const nextMajor = [base[0] + 1, 0, 0];
    return cmp(actual, nextMajor) < 0;
  }
  const expected = parseVersion(range.includes("@") ? range.split("@").pop() : range);
  if (!expected) return false;
  if (/^\d+$/.test(range.trim().replace(/^v/i, ""))) {
    return actual[0] === expected[0];
  }
  return cmp(actual, expected) === 0;
}

// src/workspace/runtime.ts
import { existsSync as existsSync31, readFileSync as readFileSync28 } from "fs";
import { join as join27 } from "path";
function readPackageRuntimeHints(repoRoot) {
  const pkgPath = join27(repoRoot, "package.json");
  if (!existsSync31(pkgPath)) return {};
  const pkg = JSON.parse(readFileSync28(pkgPath, "utf8"));
  const out = {};
  if (pkg.engines?.node) out.node = pkg.engines.node;
  if (pkg.packageManager) out.packageManager = pkg.packageManager;
  return out;
}
function mergeRuntimeConfig(fromWorkspace, fromPackage) {
  const merged = {
    ...fromPackage,
    ...fromWorkspace
  };
  if (!merged.node && !merged.packageManager && !merged.os && !merged.arch) {
    return null;
  }
  return merged;
}
function probeRuntime(run, cwd, env) {
  const yarn = run("yarn", ["--version"], { cwd, env });
  const yarnVersion = yarn.status === 0 ? (yarn.stdout || "").trim().split("\n").pop() || null : null;
  return {
    nodeVersion: process.versions.node,
    yarnVersion,
    platform: process.platform,
    arch: process.arch
  };
}
function matchesList(actual, expected) {
  if (expected == null) return null;
  const list = Array.isArray(expected) ? expected : [expected];
  const ok = list.includes(actual);
  return {
    ok,
    detail: ok ? `${actual}` : `got ${actual}, expected ${list.join(" | ")}`
  };
}
function checkRuntime(config, probe) {
  const steps = [];
  if (config.node) {
    const ok = satisfiesVersion(probe.nodeVersion, config.node);
    steps.push({
      step: "runtime node",
      ok,
      detail: ok ? `${probe.nodeVersion} satisfies ${config.node}` : `${probe.nodeVersion} does not satisfy ${config.node}`
    });
  }
  if (config.packageManager) {
    const expected = config.packageManager;
    const name = expected.split("@")[0] ?? "yarn";
    if (name !== "yarn") {
      steps.push({
        step: "runtime packageManager",
        ok: false,
        detail: `only yarn is checked today (got ${expected})`
      });
    } else if (!probe.yarnVersion) {
      steps.push({
        step: "runtime packageManager",
        ok: false,
        detail: `yarn not available; expected ${expected}`
      });
    } else {
      const ok = satisfiesVersion(probe.yarnVersion, expected);
      steps.push({
        step: "runtime packageManager",
        ok,
        detail: ok ? `yarn@${probe.yarnVersion} satisfies ${expected}` : `yarn@${probe.yarnVersion} does not satisfy ${expected}`
      });
    }
  }
  const os = matchesList(probe.platform, config.os);
  if (os) {
    steps.push({ step: "runtime os", ok: os.ok, detail: os.detail });
  }
  const arch = matchesList(probe.arch, config.arch);
  if (arch) {
    steps.push({ step: "runtime arch", ok: arch.ok, detail: arch.detail });
  }
  return steps;
}

// src/workspace/doctor.ts
import { spawnSync as spawnSync3 } from "child_process";
import { existsSync as existsSync32, mkdirSync as mkdirSync4 } from "fs";
import { dirname as dirname13, resolve as resolve23 } from "path";
function defaultRunCommand2(command, args, options) {
  return spawnSync3(command, args, {
    cwd: options.cwd,
    env: options.env,
    encoding: "utf8",
    shell: false
  });
}
function absoluteCheckoutPath(repoRoot, checkout, env) {
  return resolveRootFromEnv(env, checkout.rootEnv, checkout.path, repoRoot);
}
function inspectCheckout(repoRoot, checkout, env = process.env) {
  const absolutePath = absoluteCheckoutPath(repoRoot, checkout, env);
  const required = checkout.required !== false;
  const marker = checkout.marker ?? "package.json";
  if (!existsSync32(absolutePath)) {
    return {
      id: checkout.id,
      path: checkout.path,
      absolutePath,
      status: "missing",
      required,
      repo: checkout.repo,
      ref: checkout.ref,
      marker,
      message: `missing checkout at ${checkout.path}`
    };
  }
  const markerPath = resolve23(absolutePath, marker);
  if (!existsSync32(markerPath)) {
    return {
      id: checkout.id,
      path: checkout.path,
      absolutePath,
      status: "marker-missing",
      required,
      repo: checkout.repo,
      ref: checkout.ref,
      marker,
      message: `checkout present but marker missing: ${marker}`
    };
  }
  return {
    id: checkout.id,
    path: checkout.path,
    absolutePath,
    status: "ok",
    required,
    repo: checkout.repo,
    ref: checkout.ref,
    marker,
    message: "ok"
  };
}
function cloneCheckout(repoRoot, checkout, env, run = defaultRunCommand2) {
  if (!checkout.repo) {
    return {
      ok: false,
      detail: `${checkout.id}: no repo URL (add repo to consumer-workspace.json)`
    };
  }
  const absolutePath = absoluteCheckoutPath(repoRoot, checkout, env);
  if (existsSync32(absolutePath)) {
    return { ok: true, detail: `${checkout.id}: already present` };
  }
  mkdirSync4(dirname13(absolutePath), { recursive: true });
  const args = ["clone"];
  if (checkout.ref) {
    args.push("--branch", checkout.ref, "--single-branch");
  }
  args.push(checkout.repo, absolutePath);
  const result = run("git", args, { cwd: repoRoot, env });
  if (result.status !== 0) {
    const err = (result.stderr || result.stdout || "").trim();
    return {
      ok: false,
      detail: `${checkout.id}: git clone failed${err ? `: ${err}` : ""}`
    };
  }
  return { ok: true, detail: `${checkout.id}: cloned \u2192 ${checkout.path}` };
}
async function runProveSteps(repoRoot, prove, env, run) {
  const steps = [];
  const ensureOn = prove.ensure !== false;
  const writeOn = prove.writeCheck !== false;
  const probeOn = prove.probe !== false;
  if (ensureOn) {
    const result = applyEnsureToProcess(env);
    steps.push({
      step: "ensure",
      ok: result.ok,
      detail: result.ok ? "token ok" : result.message
    });
    if (!result.ok) return steps;
  }
  if (writeOn) {
    try {
      writeConsumerRegistryFiles({ repoRoot, check: true });
      steps.push({ step: "write --check", ok: true, detail: "registry files match" });
    } catch (err) {
      steps.push({
        step: "write --check",
        ok: false,
        detail: err instanceof Error ? err.message : String(err)
      });
      return steps;
    }
  }
  if (probeOn) {
    const probe = await probeGitHubPackages(repoRoot, env);
    steps.push({
      step: "probe",
      ok: probe.ok,
      detail: probe.message ?? (probe.ok ? "ok" : "probe failed")
    });
    if (!probe.ok) return steps;
  }
  const deskPolicy = loadDependencyPolicyForRepo(repoRoot, env).manifest;
  const graphProve = prove.graph === true || prove.graph !== false && deskPolicy?.graph?.proveDefault === true;
  if (graphProve) {
    const graph = runGraphCheck(repoRoot, { policyGraph: deskPolicy, run, env });
    steps.push({
      step: "graph",
      ok: graph.ok,
      detail: graph.ok ? graph.optedIn ? "ok" : "skipped (opt in with consumer-graph.json)" : graph.steps.find((s) => !s.ok)?.detail ?? "graph failed"
    });
    if (!graph.ok) return steps;
  }
  if (prove.install) {
    const install = run("yarn", ["install"], { cwd: repoRoot, env });
    steps.push({
      step: "yarn install",
      ok: install.status === 0,
      detail: install.status === 0 ? "ok" : (install.stderr || install.stdout || "install failed").trim()
    });
    if (install.status !== 0) return steps;
  }
  for (const script of prove.scripts ?? []) {
    const runResult = run("yarn", ["run", script], { cwd: repoRoot, env });
    steps.push({
      step: `yarn ${script}`,
      ok: runResult.status === 0,
      detail: runResult.status === 0 ? "ok" : (runResult.stderr || runResult.stdout || "script failed").trim().slice(0, 500)
    });
    if (runResult.status !== 0) return steps;
  }
  return steps;
}
async function runDoctor(options = {}) {
  const repoRoot = resolve23(options.repoRoot ?? process.cwd());
  const env = { ...options.env ?? process.env };
  const run = options.runCommand ?? defaultRunCommand2;
  const resolved = resolveWorkspaceForRepo(repoRoot, env, options.workspacePath);
  if (!resolved) {
    return {
      repoRoot,
      workspacePath: null,
      derivedFromScopes: false,
      checkouts: [],
      cloned: [],
      runtime: [],
      prove: [],
      ok: false
    };
  }
  const runtimeCfg = mergeRuntimeConfig(
    resolved.manifest.runtime,
    readPackageRuntimeHints(repoRoot)
  );
  const runtime = runtimeCfg ? checkRuntime(runtimeCfg, probeRuntime(run, repoRoot, env)) : [];
  const runtimeOk = runtime.every((r) => r.ok);
  const cloned = [];
  let checkouts = resolved.manifest.checkouts.map(
    (c) => inspectCheckout(repoRoot, c, env)
  );
  if (options.clone) {
    for (const checkout of resolved.manifest.checkouts) {
      const report = checkouts.find((c) => c.id === checkout.id);
      if (report?.status !== "missing") continue;
      const result = cloneCheckout(repoRoot, checkout, env, run);
      if (result.ok && result.detail.includes("cloned")) {
        cloned.push(checkout.id);
      }
      if (!result.ok) {
        report.message = result.detail;
        continue;
      }
    }
    checkouts = resolved.manifest.checkouts.map((c) => inspectCheckout(repoRoot, c, env));
  }
  const layoutOk = checkouts.every((c) => c.status === "ok" || !c.required);
  let prove = [];
  if (options.prove) {
    const proveCfg = resolved.manifest.prove ?? {
      ensure: true,
      writeCheck: true,
      probe: true
    };
    prove = await runProveSteps(repoRoot, proveCfg, env, run);
  }
  const proveOk = prove.every((p) => p.ok);
  const ok = runtimeOk && layoutOk && (!options.prove || proveOk);
  return {
    repoRoot,
    workspacePath: resolved.workspacePath,
    derivedFromScopes: resolved.derivedFromScopes,
    checkouts,
    cloned,
    runtime,
    prove,
    ok
  };
}
function formatDoctorReport(report) {
  const lines = [];
  const source = report.workspacePath ? report.workspacePath : report.derivedFromScopes ? "derived from consumer-scopes.json" : "no workspace or scopes";
  lines.push(`doctor: ${report.repoRoot}`);
  lines.push(`source: ${source}`);
  if (report.checkouts.length === 0) {
    lines.push("no checkouts configured (add consumer-workspace.json or sibling roots in consumer-scopes.json)");
  }
  for (const step2 of report.runtime) {
    lines.push(
      `${step2.ok ? "\u2705" : "\u274C"} ${step2.step}${step2.detail ? `: ${step2.detail}` : ""}`
    );
  }
  for (const c of report.checkouts) {
    const mark = c.status === "ok" ? "\u2705" : c.required ? "\u274C" : "\u26A0\uFE0F";
    lines.push(`${mark} ${c.id} (${c.path}): ${c.message}`);
  }
  for (const id of report.cloned) {
    lines.push(`\u{1F4E5} cloned ${id}`);
  }
  for (const step2 of report.prove) {
    lines.push(`${step2.ok ? "\u2705" : "\u274C"} prove ${step2.step}${step2.detail ? `: ${step2.detail}` : ""}`);
  }
  lines.push(report.ok ? "\u2705 doctor ok" : "\u274C doctor failed");
  return lines.join("\n");
}

// src/workspace/desk.ts
import { spawnSync as spawnSync4 } from "child_process";
import { existsSync as existsSync33, mkdirSync as mkdirSync5, readFileSync as readFileSync29 } from "fs";
import { dirname as dirname14, join as join28, resolve as resolve24 } from "path";
import { parse as parseYaml } from "yaml";
function defaultRun(command, args, options) {
  return spawnSync4(command, args, {
    cwd: options.cwd,
    env: options.env,
    encoding: "utf8",
    shell: false
  });
}
function resolveDeskReposPath(deskRoot, env = process.env, explicit) {
  if (explicit) return resolve24(explicit);
  if (env.DESK_REPOS_PATH && existsSync33(env.DESK_REPOS_PATH)) {
    return env.DESK_REPOS_PATH;
  }
  const candidates = [
    join28(deskRoot, "desk.repos.yaml"),
    join28(deskRoot, "desk.repos.yml"),
    join28(deskRoot, ".desk.repos.yaml")
  ];
  for (const path of candidates) {
    if (existsSync33(path)) return path;
  }
  return null;
}
function loadDeskReposFile(path) {
  const raw = parseYaml(readFileSync29(path, "utf8"));
  if (!raw || typeof raw !== "object" || !raw.repositories) {
    throw new Error(`desk file missing repositories: map (${path})`);
  }
  return raw;
}
function listDeskRepos(file) {
  return Object.entries(file.repositories).map(([path, entry]) => ({ path, entry })).sort((a, b) => a.path.localeCompare(b.path));
}
function inspectDeskRepo(deskRoot, relPath, entry) {
  const absolutePath = resolve24(deskRoot, relPath);
  if (entry.type && entry.type !== "git") {
    return {
      path: relPath,
      absolutePath,
      status: "wrong-type",
      url: entry.url,
      version: entry.version,
      message: `unsupported type ${entry.type} (only git)`
    };
  }
  if (!existsSync33(absolutePath)) {
    return {
      path: relPath,
      absolutePath,
      status: "missing",
      url: entry.url,
      version: entry.version,
      message: "missing"
    };
  }
  if (!existsSync33(join28(absolutePath, ".git"))) {
    return {
      path: relPath,
      absolutePath,
      status: "not-git",
      url: entry.url,
      version: entry.version,
      message: "path exists but is not a git checkout"
    };
  }
  return {
    path: relPath,
    absolutePath,
    status: "ok",
    url: entry.url,
    version: entry.version,
    message: "ok"
  };
}
function cloneGit(absolutePath, entry, env, run) {
  mkdirSync5(dirname14(absolutePath), { recursive: true });
  const args = ["clone"];
  if (entry.version) {
    args.push("--branch", entry.version, "--single-branch");
  }
  args.push(entry.url, absolutePath);
  const result = run("git", args, { cwd: dirname14(absolutePath), env });
  if (result.status !== 0) {
    return {
      ok: false,
      detail: (result.stderr || result.stdout || "git clone failed").trim()
    };
  }
  return { ok: true, detail: "cloned" };
}
function updateGit(absolutePath, entry, env, run) {
  if (!entry.version) {
    return { ok: true, detail: "present (no version pin)" };
  }
  const fetch2 = run("git", ["fetch", "--all", "--tags"], {
    cwd: absolutePath,
    env
  });
  if (fetch2.status !== 0) {
    return {
      ok: false,
      detail: (fetch2.stderr || fetch2.stdout || "git fetch failed").trim()
    };
  }
  const co = run("git", ["checkout", entry.version], {
    cwd: absolutePath,
    env
  });
  if (co.status !== 0) {
    return {
      ok: false,
      detail: (co.stderr || co.stdout || "git checkout failed").trim()
    };
  }
  return { ok: true, detail: `checked out ${entry.version}` };
}
function syncDesk(options = {}) {
  const deskRoot = resolve24(options.deskRoot ?? process.cwd());
  const env = options.env ?? process.env;
  const run = options.runCommand ?? defaultRun;
  const doClone = options.clone !== false;
  const deskFile = resolveDeskReposPath(deskRoot, env, options.deskFile);
  if (!deskFile) {
    throw new Error(
      "No desk.repos.yaml found (pass --file, set DESK_REPOS_PATH, or add desk.repos.yaml)"
    );
  }
  const file = loadDeskReposFile(deskFile);
  const cloned = [];
  const updated = [];
  const repos = [];
  for (const { path: relPath, entry } of listDeskRepos(file)) {
    let report = inspectDeskRepo(deskRoot, relPath, entry);
    if (report.status === "wrong-type") {
      repos.push(report);
      continue;
    }
    if (report.status === "missing" && doClone && !options.dryRun) {
      const result = cloneGit(report.absolutePath, entry, env, run);
      if (!result.ok) {
        repos.push({ ...report, message: result.detail });
        continue;
      }
      cloned.push(relPath);
      report = inspectDeskRepo(deskRoot, relPath, entry);
      report = { ...report, message: result.detail };
    } else if (report.status === "missing" && options.dryRun) {
      report = { ...report, message: `would clone ${entry.url}` };
    } else if (report.status === "ok" && options.update && entry.version && !options.dryRun) {
      const result = updateGit(report.absolutePath, entry, env, run);
      if (!result.ok) {
        repos.push({ ...report, status: "error", message: result.detail });
        continue;
      }
      updated.push(relPath);
      report = { ...report, message: result.detail };
    } else if (report.status === "ok" && options.update && options.dryRun) {
      report = {
        ...report,
        message: entry.version ? `would checkout ${entry.version}` : "present"
      };
    }
    repos.push(report);
  }
  const ok = options.dryRun ? repos.every((r) => r.status === "ok" || r.status === "missing") : repos.every((r) => r.status === "ok");
  return {
    deskRoot,
    deskFile,
    repos,
    cloned,
    updated,
    ok
  };
}
function formatDeskSyncReport(report) {
  const lines = [
    `desk: ${report.deskRoot}`,
    `file: ${report.deskFile}`
  ];
  for (const r of report.repos) {
    const mark = r.status === "ok" ? "\u2705" : r.status === "missing" ? "\u274C" : "\u26A0\uFE0F";
    lines.push(`${mark} ${r.path}: ${r.message}`);
  }
  for (const p of report.cloned) lines.push(`\u{1F4E5} cloned ${p}`);
  for (const p of report.updated) lines.push(`\u{1F504} updated ${p}`);
  lines.push(report.ok ? "\u2705 desk ok" : "\u274C desk failed");
  return lines.join("\n");
}
function deskToCheckouts(desk, consumerRelPath) {
  const consumerParts = consumerRelPath.split("/").filter(Boolean);
  return listDeskRepos(desk).map(({ path: repoPath, entry }) => {
    const repoParts = repoPath.split("/").filter(Boolean);
    const up = consumerParts.map(() => "..").join("/") || ".";
    let rel;
    if (up === ".") {
      rel = repoPath;
    } else if (consumerParts.length >= 1 && repoParts.length >= 1 && consumerParts[0] === repoParts[0]) {
      const fromOrg = consumerParts.slice(1);
      const toOrg = repoParts.slice(1);
      const upInOrg = fromOrg.map(() => "..").join("/") || ".";
      rel = upInOrg === "." ? toOrg.join("/") : `${upInOrg}/${toOrg.join("/")}`;
    } else {
      rel = `${up}/${repoPath}`;
    }
    return {
      id: repoPath,
      path: rel.replace(/\\/g, "/"),
      repo: entry.url,
      ref: entry.version,
      marker: "package.json"
    };
  });
}

// src/auth/probe-write.ts
import { execSync as execSync3 } from "child_process";
var DEFAULT_REGISTRY = "https://npm.pkg.github.com";
async function probeGitHubPackagesWrite(token, registry = DEFAULT_REGISTRY, env = process.env) {
  const normalized = normalizeToken(token);
  const ghWrite = readGhWritePackagesHint(env);
  if (ghWrite === false) {
    return {
      ok: false,
      message: "GitHub CLI token lacks write:packages \u2014 run: gh auth refresh -h github.com -s write:packages,read:packages"
    };
  }
  try {
    const res = await fetch(`${registry}/-/whoami`, {
      headers: {
        Authorization: `Bearer ${normalized}`,
        Accept: "application/json"
      }
    });
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        message: "GitHub Packages rejected token (401/403). Use a PAT or gh auth with write:packages and authorize SSO for the org."
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        message: `GitHub Packages whoami failed: HTTP ${res.status}`
      };
    }
    const body = await res.json();
    const username = typeof body.username === "string" ? body.username : void 0;
    if (!username) {
      return { ok: false, message: "GitHub Packages whoami returned no username" };
    }
    return { ok: true, username };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : String(err)
    };
  }
}
function readGhWritePackagesHint(env) {
  if (env.FOOTHOLD_SKIP_GH_WRITE_SCOPE_CHECK === "1") return null;
  try {
    const out = execSync3("gh auth status 2>&1", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"]
    });
    const combined = out.toLowerCase();
    if (combined.includes("write:packages")) return true;
    if (combined.includes("read:packages")) return false;
    return null;
  } catch {
    return null;
  }
}

// src/publish/discover.ts
import { readFileSync as readFileSync30 } from "fs";
import { dirname as dirname15, join as join29 } from "path";
function discoverPublishableWorkspaces(repoRoot) {
  const paths = listPackageJsonPaths(repoRoot, { includeWorkspaces: true });
  const rootPkg = join29(repoRoot, "package.json");
  const out = [];
  for (const pkgPath of paths) {
    if (pkgPath === rootPkg) continue;
    let pkg;
    try {
      pkg = JSON.parse(readFileSync30(pkgPath, "utf8"));
    } catch {
      continue;
    }
    const registry = pkg.publishConfig?.registry?.trim();
    if (!registry || !pkg.name || !pkg.version) continue;
    const access = pkg.publishConfig?.access === "public" ? "public" : "restricted";
    out.push({
      name: pkg.name,
      dir: dirname15(pkgPath),
      version: pkg.version,
      registry,
      access,
      private: pkg.private === true
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// src/publish/manifest.ts
import { existsSync as existsSync34, readFileSync as readFileSync31 } from "fs";
import { join as join30 } from "path";
var DEFAULT_PATHS = [
  ".github/foothold/publish.json",
  "config/foothold/publish.json"
];
function loadFootholdPublishManifest(repoRoot) {
  for (const rel of DEFAULT_PATHS) {
    const abs = join30(repoRoot, rel);
    if (!existsSync34(abs)) continue;
    try {
      return JSON.parse(readFileSync31(abs, "utf8"));
    } catch {
      return {};
    }
  }
  return {};
}

// src/publish/order.ts
import { readFileSync as readFileSync32 } from "fs";
import { join as join31 } from "path";
function workspaceDependencyNames(pkgPath, workspaceNames) {
  try {
    const j = JSON.parse(readFileSync32(pkgPath, "utf8"));
    const merged = {
      ...j.dependencies,
      ...j.devDependencies,
      ...j.peerDependencies,
      ...j.optionalDependencies
    };
    const out = [];
    for (const name of Object.keys(merged ?? {})) {
      if (workspaceNames.has(name)) out.push(name);
    }
    return out;
  } catch {
    return [];
  }
}
function orderPublishableWorkspaces(packages, explicitOrder) {
  const byName = new Map(packages.map((p) => [p.name, p]));
  if (explicitOrder?.length) {
    const ordered = [];
    const seen = /* @__PURE__ */ new Set();
    for (const name of explicitOrder) {
      const hit = byName.get(name);
      if (hit) {
        ordered.push(hit);
        seen.add(name);
      }
    }
    for (const pkg of packages) {
      if (!seen.has(pkg.name)) ordered.push(pkg);
    }
    return ordered;
  }
  const names = new Set(packages.map((p) => p.name));
  const remaining = /* @__PURE__ */ new Map();
  const dependents = /* @__PURE__ */ new Map();
  for (const pkg of packages) {
    const deps = workspaceDependencyNames(join31(pkg.dir, "package.json"), names);
    remaining.set(pkg.name, deps.length);
    for (const dep of deps) {
      const list = dependents.get(dep) ?? [];
      list.push(pkg.name);
      dependents.set(dep, list);
    }
  }
  const queue = packages.filter((p) => (remaining.get(p.name) ?? 0) === 0).map((p) => p.name).sort();
  const sorted = [];
  while (queue.length > 0) {
    const current = queue.shift();
    sorted.push(current);
    for (const child of dependents.get(current) ?? []) {
      const next = (remaining.get(child) ?? 0) - 1;
      remaining.set(child, next);
      if (next === 0) {
        queue.push(child);
        queue.sort();
      }
    }
  }
  if (sorted.length !== packages.length) {
    return [...packages].sort((a, b) => a.name.localeCompare(b.name));
  }
  return sorted.map((name) => byName.get(name));
}

// src/publish/workspace.ts
import { spawnSync as spawnSync6 } from "child_process";
import { readFileSync as readFileSync33, writeFileSync as writeFileSync9 } from "fs";
import { join as join32 } from "path";

// src/publish/assert-private.ts
import { spawnSync as spawnSync5 } from "child_process";
function assertAnonymousCannotViewPackage(options) {
  const spec = options.distTag && options.distTag !== "latest" ? `${options.name}@${options.distTag}` : `${options.name}@${options.version}`;
  const env = { ...process.env };
  delete env.NPM_CONFIG_USERCONFIG;
  delete env.npm_config_userconfig;
  delete env.NODE_AUTH_TOKEN;
  delete env.NPM_TOKEN;
  delete env.GH_PAT;
  env.NPM_CONFIG_USERCONFIG = "/dev/null";
  const r = spawnSync5(
    "npm",
    ["--userconfig=/dev/null", "view", spec, "version", "--registry", options.registry],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env }
  );
  if (r.status === 0) {
    return {
      ok: false,
      message: `${spec} is visible without auth on ${options.registry}`
    };
  }
  return { ok: true };
}

// src/publish/workspace.ts
function filterPackages(packages, manifestPackages) {
  if (!manifestPackages?.length) return packages;
  const allow = new Set(manifestPackages);
  return packages.filter((p) => allow.has(p.name));
}
function withUnprivateForPublish(pkgDir, fn) {
  const pkgPath = join32(pkgDir, "package.json");
  const original = readFileSync33(pkgPath, "utf8");
  const parsed = JSON.parse(original);
  let touched = false;
  try {
    if (parsed.private === true) {
      parsed.private = false;
      touched = true;
    }
    if (touched) {
      writeFileSync9(pkgPath, `${JSON.stringify(parsed, null, 2)}
`, "utf8");
    }
    return fn();
  } finally {
    if (touched) writeFileSync9(pkgPath, original, "utf8");
  }
}
function publishOneWorkspace(pkg, env, distTag, dryRun) {
  const access = pkg.access === "public" ? "public" : "restricted";
  const args = ["npm", "publish", "--access", access];
  if (distTag && distTag !== "latest") {
    args.push("--tag", distTag);
  }
  if (dryRun) {
    console.log(`[dry-run] ${pkg.name}@${pkg.version} \u2192 ${pkg.registry} (${distTag})`);
    return 0;
  }
  return withUnprivateForPublish(pkg.dir, () => {
    const r = spawnSync6("yarn", args, {
      cwd: pkg.dir,
      stdio: "inherit",
      shell: false,
      env: { ...env, NPM_CONFIG_REGISTRY: pkg.registry }
    });
    return r.status ?? 1;
  });
}
function runWorkspacePublish(options) {
  const manifest = loadFootholdPublishManifest(options.repoRoot);
  const distTag = options.distTag ?? "latest";
  const discovered = discoverPublishableWorkspaces(options.repoRoot);
  if (discovered.length === 0) {
    return {
      status: 1,
      message: "No publishable workspaces (need publishConfig.registry on workspace package.json)."
    };
  }
  const filtered = filterPackages(discovered, manifest.packages);
  const ordered = orderPublishableWorkspaces(filtered, manifest.order);
  if (manifest.build && !options.dryRun) {
    console.log(`\u25B6 ${manifest.build}`);
    const build = spawnSync6(manifest.build, {
      cwd: options.repoRoot,
      shell: true,
      stdio: "inherit",
      env: options.env
    });
    if ((build.status ?? 1) !== 0) {
      return { status: build.status ?? 1, message: `Pre-publish build failed: ${manifest.build}` };
    }
  }
  console.log(`\u25B6 publish ${ordered.length} workspace package(s) (tag: ${distTag})`);
  for (const pkg of ordered) {
    console.log(`
\u{1F680} ${pkg.name}@${pkg.version}`);
    const code = publishOneWorkspace(pkg, options.env, distTag, options.dryRun === true);
    if (code !== 0) {
      return { status: code, message: `Publish failed: ${pkg.name}@${pkg.version}` };
    }
    console.log(`   \u2705 ${pkg.name}@${pkg.version}`);
  }
  const assertPrivate = manifest.assertPrivate !== false;
  if (assertPrivate && !options.dryRun) {
    console.log("\n\u{1F512} Asserting packages are not anonymously installable...");
    for (const pkg of ordered) {
      const check = assertAnonymousCannotViewPackage({
        registry: pkg.registry,
        name: pkg.name,
        version: pkg.version,
        distTag
      });
      if (!check.ok) {
        return { status: 1, message: check.message };
      }
      console.log(`   \u2705 anonymous blocked: ${pkg.name}@${pkg.version}`);
    }
  }
  return { status: 0, packages: ordered.map((p) => p.name) };
}

// src/publish/run.ts
var USAGE = "Usage: foothold publish --confirm [--tag dist-tag] [--dry-run]  (workspace packages with publishConfig.registry)";
async function runPublish(options) {
  if (!options.confirm) {
    return {
      status: 1,
      message: `Refusing registry publish without --confirm. ${USAGE}`
    };
  }
  const tokenRaw = readPublishGitHubPackagesToken(process.env);
  if (!tokenRaw) {
    return {
      status: 1,
      message: "No GitHub Packages token. Run: gh auth login -s write:packages,read:packages (SSO per org) or set NODE_AUTH_TOKEN in CI."
    };
  }
  const token = normalizeToken(tokenRaw);
  process.env.NODE_AUTH_TOKEN = token;
  process.env.NPM_TOKEN = token;
  process.env.GH_PAT = token;
  if (!options.skipWriteProbe) {
    const writeProbe = await probeGitHubPackagesWrite(token);
    if (!writeProbe.ok) {
      return {
        status: 1,
        message: writeProbe.message ?? "GitHub Packages publish auth probe failed"
      };
    }
    console.log(`\u2705 publish auth ok (${writeProbe.username})`);
  }
  if (!options.skipProbe) {
    const readProbe = await probeGitHubPackages(options.repoRoot, process.env);
    if (!readProbe.ok) {
      console.warn(
        `\u26A0\uFE0F  ${readProbe.message ?? "GitHub Packages read probe failed"} \u2014 continuing after publish whoami ok`
      );
    }
  }
  const childEnv = { ...process.env, FOOTHOLD_PUBLISH: "1" };
  try {
    Object.assign(childEnv, createEphemeralRegistryAuth(options.repoRoot, token).env);
  } catch (err) {
    return {
      status: 1,
      message: `registry auth: ${err instanceof Error ? err.message : String(err)}`
    };
  }
  const ws = runWorkspacePublish({
    repoRoot: options.repoRoot,
    env: childEnv,
    distTag: options.distTag,
    dryRun: options.dryRun
  });
  return { status: ws.status, message: ws.message };
}

export {
  normalizeToken,
  readGitHubPackagesToken,
  readPublishGitHubPackagesToken,
  ensureGitHubPackagesAuth,
  applyEnsureToProcess,
  scopedRegistriesFromManifest,
  generateNpmrc,
  mergeYarnrcYaml,
  userConsumerScopesCandidates,
  deskConsumerScopesCandidates,
  resolveConsumerScopesPath,
  packageRootDir,
  bundledExampleManifestPath,
  bundledExampleDependencyPolicyPath,
  bundledExampleBrandScanPath,
  deskDependencyPolicyCandidates,
  resolveOrgScanConfigPath,
  orgNamedDependencyPolicyCandidates,
  resolveDependencyPolicyPath,
  resolveNpmrcTemplatePath,
  resolveYarnrcTemplatePath,
  mergeScopeCheckoutRoots,
  scopeHasLocalInstallHints,
  normalizeConsumerScopesManifest,
  parseScopedPackageName,
  consumerOrgFolderName,
  findOrgFolder,
  resolveNamedPackageInCheckout,
  resolvePackageRootFromOrgLayout,
  loadConsumerScopesManifest,
  loadConsumerScopesForRepo,
  defaultManifestPath,
  listDeclaredScopedDeps,
  resolveSiblingInstallPath,
  isRegistryOnly,
  scopePatternFromManifest,
  manifestOrEmpty,
  registryBundleHash,
  npmrcTemplateHash,
  writeConsumerRegistryFiles,
  createEphemeralRegistryAuth,
  probeGitHubPackages,
  runConsumerInstall,
  resolveSiblingForInstall,
  planSiblingPortals,
  applySiblingPortals,
  runFootholdInstall,
  runPortalsApply,
  runPortalsRestore,
  FOOTHOLD_DEPENDENCY_DEFAULT,
  resolveAdoptConfigEnv,
  resolveScanConfigEnv,
  resolveDepsPolicyEnv,
  resolveBrandScanEnv,
  loadBrandScanManifest,
  resolveBrandScanPath,
  loadBrandScanForRepo,
  scanTextContent,
  scanRepoForLeaks,
  discoverGitRepos,
  scanManyRepos,
  scanWorkflowPackageTokenPolicy,
  formatScanReport,
  loadOrgScanConfig,
  resolveRootsFromConfig,
  findDeskFootholdDir,
  resolveDeskRepoRoots,
  auditRepoConfigShadowing,
  formatConfigShadowReport,
  runConfigAudit,
  loadDependencyPolicyManifest,
  loadDependencyPolicyForRepo,
  exampleDependencyPolicyPath,
  ensureFootholdYarnPath,
  FOOTHOLD_BOOTSTRAP_INSTALL,
  FOOTHOLD_BOOTSTRAP_POSTINSTALL,
  copyBootstrapScripts,
  POLICY_BLOCKS,
  alignConsumerNpmResolutionsFile,
  listPackageJsonPaths,
  planAlignPackageJson,
  applyAlignPackageJson,
  alignRepo,
  alignManyRepos,
  formatDepAlignReport,
  runDepsSync,
  DEFAULT_GRAPH_SCRIPTS,
  resolveConsumerGraphPath,
  loadConsumerGraphManifest,
  resolveGraphConfigForRepo,
  checkBrowserSourceGraph,
  formatBrowserGraphViolations,
  runGraphCheck,
  formatGraphCheckReport,
  runGraphSync,
  formatGraphSyncReport,
  loadAdoptConfig,
  resolveAdoptConfig,
  resolveAdoptParent,
  findParentForRepo,
  adoptConsumerRepo,
  adoptFromResolvedConfig,
  resolveConsumerWorkspacePath,
  loadConsumerWorkspaceManifest,
  deriveCheckoutsFromScopes,
  resolveWorkspaceForRepo,
  satisfiesVersion,
  readPackageRuntimeHints,
  mergeRuntimeConfig,
  checkRuntime,
  inspectCheckout,
  cloneCheckout,
  runDoctor,
  formatDoctorReport,
  resolveDeskReposPath,
  loadDeskReposFile,
  inspectDeskRepo,
  syncDesk,
  formatDeskSyncReport,
  deskToCheckouts,
  probeGitHubPackagesWrite,
  discoverPublishableWorkspaces,
  loadFootholdPublishManifest,
  orderPublishableWorkspaces,
  runWorkspacePublish,
  runPublish
};
