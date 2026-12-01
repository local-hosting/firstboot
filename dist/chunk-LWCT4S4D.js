import {
  bundledExampleDependencyPolicyPath,
  isRegistryOnly,
  listDeclaredScopedDeps,
  loadConsumerScopesForRepo,
  manifestOrEmpty,
  packageRootDir,
  parseScopedPackageName,
  readConsumerInstallConfig,
  resolveDependencyPolicyPath,
  resolveOrgScanConfigPath,
  resolvePackageRootFromOrgLayout,
  resolveRootFromEnv,
  resolveSiblingInstallPath,
  scopeSkipsSiblingInstall
} from "./chunk-2OMFA7HO.js";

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
function readGitHubPackagesToken(env = process.env) {
  const preferHome = env.FOOTHOLD_PREFER_HOMENPMRC === "1";
  if (preferHome) {
    const npmrc = readTokenFromNpmrc();
    if (npmrc) return npmrc;
  }
  for (const key of CI_CANDIDATES) {
    const raw = env[key];
    if (raw) {
      const t = normalizeToken(raw);
      if (t) return t;
    }
  }
  const gh = readGhToken();
  if (gh) return gh;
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

// src/npmrc/templates.ts
import { existsSync as existsSync2, readFileSync as readFileSync2, writeFileSync } from "fs";
import { createHash } from "crypto";
import { join as join2 } from "path";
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
    npmrc = readFileSync2(npmrcTemplate, "utf8");
  } else {
    npmrc = generateNpmrc(manifest);
  }
  const existingYarnrcPath = join2(repoRoot, ".yarnrc.yml");
  const existingYarnrc = existsSync2(existingYarnrcPath) ? readFileSync2(existingYarnrcPath, "utf8") : void 0;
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
  const npmrcPath = join2(options.repoRoot, ".npmrc");
  const yarnrcPath = join2(options.repoRoot, ".yarnrc.yml");
  const { npmrc: npmrcBody, yarnrc: yarnrcBody } = resolveRegistryBodies(
    options.repoRoot,
    options.npmrcTemplate
  );
  if (options.check) {
    if (!existsSync2(npmrcPath)) {
      throw new Error(`.npmrc missing at ${npmrcPath}`);
    }
    if (!existsSync2(yarnrcPath)) {
      throw new Error(`.yarnrc.yml missing at ${yarnrcPath}`);
    }
    const onDiskNpm = readFileSync2(npmrcPath, "utf8");
    const onDiskYarn = readFileSync2(yarnrcPath, "utf8");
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
import { isAbsolute, join as join3, resolve } from "path";
import { parse as parse2, stringify as stringify2 } from "yaml";
function absolutizeYarnPathInYarnrc(yarnrcBody, repoRoot) {
  const doc = parse2(yarnrcBody);
  if (!doc || typeof doc !== "object") return yarnrcBody;
  const yarnPath = doc.yarnPath;
  if (typeof yarnPath !== "string" || yarnPath.length === 0 || isAbsolute(yarnPath)) {
    return yarnrcBody;
  }
  doc.yarnPath = resolve(repoRoot, yarnPath);
  return stringify2(doc);
}
function createEphemeralRegistryAuth(repoRoot, token) {
  const { npmrc: npmrcBody, yarnrc: yarnrcBody } = resolveRegistryBodies(repoRoot);
  const npmrc = applyLiteralToken(npmrcBody, token);
  const yarnrc = absolutizeYarnPathInYarnrc(applyLiteralToken(yarnrcBody, token), repoRoot);
  const dir = mkdtempSync(join3(tmpdir(), "foothold-auth-"));
  const npmrcPath = join3(dir, ".npmrc");
  const yarnrcPath = join3(dir, ".yarnrc.yml");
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
async function probeGitHubPackages(repoRoot = process.cwd(), env = process.env) {
  const token = readGitHubPackagesToken(env);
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
  existsSync as existsSync3,
  lstatSync,
  mkdirSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync
} from "fs";
import { dirname, join as join4 } from "path";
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
    const current = resolvePath(dirname(linkPath) + "/" + readlinkSync(linkPath));
    return current === resolvePath(targetDir);
  } catch {
    return false;
  }
}
function linkPackageDir(nodeModulesPkg, siblingDir, log) {
  mkdirSync(dirname(nodeModulesPkg), { recursive: true });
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
  if (isRegistryOnly(manifest, env)) {
    return;
  }
  if (!existsSync3(join4(repoRoot, "node_modules"))) {
    return;
  }
  const log = options.quiet ? () => {
  } : (msg) => {
    console.log(msg);
  };
  const deps = listDeclaredScopedDeps(repoRoot);
  for (const packageName of deps) {
    const sibling = resolveSiblingInstallPath(repoRoot, packageName, manifest, env);
    if (!sibling) continue;
    const parts = packageName.split("/");
    const scopeDir = join4(repoRoot, "node_modules", parts[0]);
    const pkgDir = join4(scopeDir, parts[1]);
    linkPackageDir(pkgDir, sibling, log);
  }
  linkOptionalDedupePackages(repoRoot, manifest, env, log);
}
function linkOptionalDedupePackages(repoRoot, manifest, env, log) {
  const dedupe = manifest.dedupePackages ?? [];
  for (const { fromDependency, intoNodeModulesPath } of dedupe) {
    const fromRoot = resolveSiblingInstallPath(repoRoot, fromDependency, manifest, env);
    if (!fromRoot) continue;
    const monorepoRoot = dirname(dirname(fromRoot));
    const source = join4(monorepoRoot, intoNodeModulesPath);
    const dest = join4(repoRoot, "node_modules", intoNodeModulesPath);
    if (!existsSync3(source)) continue;
    linkPackageDir(dest, source, log);
  }
}

// src/install/foothold-install.ts
import { spawnSync } from "child_process";
import { existsSync as existsSync4, readFileSync as readFileSync3, writeFileSync as writeFileSync3 } from "fs";
import { relative, resolve as resolve2 } from "path";
var DEP_BLOCKS = ["dependencies", "devDependencies", "optionalDependencies", "resolutions"];
function isAlreadyLocalSpec(spec) {
  return spec.startsWith("portal:") || spec.startsWith("link:") || spec.startsWith("workspace:") || spec.startsWith("file:");
}
function toPortalSpec(repoRoot, absolutePath) {
  let rel = relative(repoRoot, absolutePath).replace(/\\/g, "/");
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
      if (seen.has(`${block}:${packageName}`)) continue;
      const absolutePath = resolveSiblingForInstall(repoRoot, packageName, manifest, env);
      if (!absolutePath) continue;
      seen.add(`${block}:${packageName}`);
      plans.push({
        packageName,
        absolutePath,
        portalSpec: toPortalSpec(repoRoot, absolutePath),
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
    const block = next[plan.block] ?? {};
    block[plan.packageName] = plan.portalSpec;
    next[plan.block] = block;
  }
  return next;
}
function defaultRunYarn(args, cwd, env) {
  const r = spawnSync("yarn", args, { cwd, env, stdio: "inherit", shell: false });
  return r.status ?? 1;
}
function runFootholdInstall(options = {}) {
  const repoRoot = resolve2(options.repoRoot ?? process.cwd());
  const env = options.env ?? process.env;
  const log = options.quiet ? () => {
  } : (msg) => {
    console.log(msg);
  };
  const pkgPath = resolve2(repoRoot, "package.json");
  if (!existsSync4(pkgPath)) {
    throw new Error(`foothold install: no package.json in ${repoRoot}`);
  }
  const originalText = readFileSync3(pkgPath, "utf8");
  const pkg = JSON.parse(originalText);
  const manifest = loadConsumerScopesForRepo(repoRoot, env);
  const plans = planSiblingPortals(repoRoot, pkg, { manifest, env });
  if (options.dryRun) {
    for (const plan of plans) {
      log(`foothold install: would portal ${plan.packageName} \u2192 ${plan.portalSpec}`);
    }
    if (plans.length === 0) log("foothold install: no sibling portals needed");
    return { status: 0, plans, restored: false };
  }
  let restored = false;
  const restore = () => {
    if (restored) return;
    writeFileSync3(pkgPath, originalText, "utf8");
    restored = true;
  };
  if (plans.length > 0) {
    const patched = applySiblingPortals(pkg, plans);
    writeFileSync3(pkgPath, `${JSON.stringify(patched, null, 2)}
`, "utf8");
    for (const plan of plans) {
      log(`foothold install: ${plan.packageName} ${plan.previousSpec} \u2192 ${plan.portalSpec}`);
    }
  }
  try {
    let yarnEnv = { ...env };
    if (!options.skipEnsure) {
      const ensured = options.ensureAuth ? options.ensureAuth() : ensureGitHubPackagesAuth(env);
      if (!ensured.ok) {
        restore();
        console.error(`\u274C ${ensured.message ?? "auth failed"}`);
        return { status: 1, plans, restored };
      }
      const token = (ensured.token ?? env.NODE_AUTH_TOKEN ?? "").trim();
      if (!token) {
        restore();
        console.error("\u274C GitHub Packages token missing after ensure");
        return { status: 1, plans, restored };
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
var FOOTHOLD_DEPENDENCY_DEFAULT = ">=0.0.7";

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
import { existsSync as existsSync5, readFileSync as readFileSync4 } from "fs";
import { dirname as dirname2, join as join5, resolve as resolve3 } from "path";
import { homedir as homedir2 } from "os";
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
  const raw = JSON.parse(readFileSync4(path, "utf8"));
  return {
    needles: normalizeNeedles(raw.needles),
    include: normalizePrefixes(raw.include),
    exclude: normalizePrefixes(raw.exclude)
  };
}
function userBrandScanCandidates(env = process.env) {
  const home = env.HOME ?? env.USERPROFILE ?? homedir2();
  const xdg = env.XDG_CONFIG_HOME ?? join5(home, ".config");
  return [
    join5(xdg, "foothold", "brand-scan.json"),
    join5(home, ".foothold", "brand-scan.json")
  ];
}
function deskBrandScanCandidates(repoRoot, maxLevels = 8) {
  const found = [];
  let dir = repoRoot;
  for (let i = 0; i < maxLevels; i++) {
    const parent = dirname2(dir);
    if (parent === dir) break;
    dir = parent;
    for (const rel of [".github/foothold/brand-scan.json", "foothold/brand-scan.json"]) {
      const candidate = join5(dir, rel);
      if (existsSync5(candidate)) found.push(candidate);
    }
  }
  return found;
}
function resolveBrandScanPath(repoRoot, env = process.env, explicit) {
  if (explicit) {
    const abs = resolve3(repoRoot, explicit);
    return existsSync5(abs) ? abs : null;
  }
  const fromEnv = env.FOOTHOLD_BRAND_SCAN_PATH;
  if (fromEnv && existsSync5(fromEnv)) return fromEnv;
  for (const path of deskBrandScanCandidates(repoRoot)) {
    return path;
  }
  for (const path of userBrandScanCandidates(env)) {
    if (existsSync5(path)) return path;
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
import { existsSync as existsSync6, readdirSync, readFileSync as readFileSync5, statSync } from "fs";
import { join as join6, relative as relative2 } from "path";

// src/scan/patterns.ts
var PLACEHOLDER = /^\$\{[A-Za-z0-9_]+(:-[^}]*)?\}$/;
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
      const abs = join6(repoRoot, name);
      if (existsSync6(abs)) paths.push(name);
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
    const abs = join6(repoRoot, rel);
    if (!existsSync6(abs)) continue;
    let size = 0;
    try {
      size = statSync(abs).size;
    } catch {
      continue;
    }
    if (size > MAX_FILE_BYTES) continue;
    let content;
    try {
      content = readFileSync5(abs, "utf8");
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
  if (existsSync6(join6(parentDir, ".git"))) {
    roots.push(parentDir);
  }
  const walk = (dir, remaining) => {
    if (remaining < 0) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith(".") && d.name !== "node_modules").map((d) => d.name);
    } catch {
      return;
    }
    for (const name of entries) {
      const child = join6(dir, name);
      if (existsSync6(join6(child, ".git"))) {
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
function formatScanReport(summaries) {
  const lines = [];
  let total = 0;
  for (const s of summaries) {
    if (s.findings.length === 0) continue;
    const label = relative2(process.cwd(), s.repoRoot) || s.repoRoot;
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
import { existsSync as existsSync7, readFileSync as readFileSync6 } from "fs";
import { dirname as dirname3, resolve as resolve4 } from "path";
function loadOrgScanConfig(path) {
  const raw = JSON.parse(readFileSync6(path, "utf8"));
  if (!Array.isArray(raw.roots) || raw.roots.length === 0) {
    throw new Error('scan config requires non-empty "roots" array');
  }
  return raw;
}
function resolveRootsFromConfig(configPath) {
  const config = loadOrgScanConfig(configPath);
  const base = dirname3(resolve4(configPath));
  const depth = config.depth ?? 2;
  const repoRoots = /* @__PURE__ */ new Set();
  for (const root of config.roots) {
    const abs = root.startsWith("~") ? resolve4(process.env.HOME ?? "", root.slice(1)) : resolve4(base, root);
    if (!existsSync7(abs)) {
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
import { existsSync as existsSync8 } from "fs";
import { dirname as dirname4, join as join7, resolve as resolve5 } from "path";
var DESK_MARKERS = [
  "consumer-scopes.json",
  "org-scan.json",
  "dependency-policy.json"
];
function findDeskFootholdDir(repoRoot, maxLevels = 12) {
  let dir = resolve5(repoRoot);
  for (let i = 0; i < maxLevels; i++) {
    for (const rel of [".github/foothold", "foothold"]) {
      const desk = join7(dir, rel);
      if (DESK_MARKERS.some((name) => existsSync8(join7(desk, name)))) {
        return desk;
      }
    }
    const parent = dirname4(dir);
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
    const parent = resolve5(anchor, options.parent);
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
    const parent = dirname4(desk);
    const repoRoots = discoverGitRepos(parent, 1);
    if (repoRoots.length > 0) {
      return { repoRoots, orgScanConfigPath: null };
    }
  }
  return { repoRoots: [resolve5(anchor)], orgScanConfigPath: null };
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
    if (existsSync8(join7(repoRoot, rel))) {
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
import { resolve as resolve6 } from "path";
function runConfigAudit(options) {
  const anchor = resolve6(options.cwd);
  const scanPath = options.scanConfigPath ? resolve6(anchor, options.scanConfigPath) : void 0;
  const { repoRoots, orgScanConfigPath } = resolveDeskRepoRoots(anchor, {
    orgScanConfigPath: scanPath,
    parent: options.parent ? resolve6(anchor, options.parent) : void 0,
    depth: options.depth
  });
  const repos = repoRoots.map((repoRoot) => auditRepoConfigShadowing(repoRoot));
  return { orgScanConfigPath, repos };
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
import { existsSync as existsSync9, readFileSync as readFileSync7, writeFileSync as writeFileSync4 } from "fs";
import { join as join8 } from "path";
var DEFAULT_RELATIVE_PATH = join8("scripts", "consumer-npm-resolutions.json");
function consumerNpmResolutionsPath(repoRoot) {
  return join8(repoRoot, DEFAULT_RELATIVE_PATH);
}
function alignConsumerNpmResolutionsFile(repoRoot, policy, options = {}) {
  const pins = policy.consumerNpmResolutions;
  if (!pins || Object.keys(pins).length === 0) return [];
  const filePath = consumerNpmResolutionsPath(repoRoot);
  if (!existsSync9(filePath)) return [];
  const before = JSON.parse(readFileSync7(filePath, "utf8"));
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
    writeFileSync4(filePath, `${JSON.stringify(after, null, 2)}
`);
  }
  return changes;
}

// src/deps/align.ts
import { existsSync as existsSync10, readFileSync as readFileSync8, readdirSync as readdirSync2, writeFileSync as writeFileSync5 } from "fs";
import { join as join9, relative as relative3, resolve as resolve7 } from "path";
function workspaceGlobRoots(repoRoot, pkg) {
  const patterns = [];
  if (Array.isArray(pkg.workspaces)) patterns.push(...pkg.workspaces);
  else if (pkg.workspaces?.packages) patterns.push(...pkg.workspaces.packages);
  const roots = /* @__PURE__ */ new Set();
  for (const pattern of patterns) {
    if (!pattern.includes("*")) {
      roots.add(resolve7(repoRoot, pattern));
      continue;
    }
    const base = pattern.split("*")[0]?.replace(/\/$/, "") ?? "";
    const parent = resolve7(repoRoot, base || ".");
    if (!existsSync10(parent)) continue;
    for (const entry of readdirSync2(parent, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const hit = join9(parent, entry.name, "package.json");
      if (existsSync10(hit)) roots.add(join9(parent, entry.name));
    }
  }
  if (roots.size === 0 && existsSync10(join9(repoRoot, "packages"))) {
    for (const entry of readdirSync2(join9(repoRoot, "packages"), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const hit = join9(repoRoot, "packages", entry.name, "package.json");
      if (existsSync10(hit)) roots.add(join9(repoRoot, "packages", entry.name));
    }
  }
  return [...roots];
}
function listPackageJsonPaths(repoRoot, options = {}) {
  const rootPkg = join9(repoRoot, "package.json");
  if (!existsSync10(rootPkg)) return [];
  const paths = [rootPkg];
  if (!options.includeWorkspaces) return paths;
  let pkg = {};
  try {
    pkg = JSON.parse(readFileSync8(rootPkg, "utf8"));
  } catch {
    return paths;
  }
  for (const dir of workspaceGlobRoots(repoRoot, pkg)) {
    const pkgPath = join9(dir, "package.json");
    if (existsSync10(pkgPath) && !paths.includes(pkgPath)) paths.push(pkgPath);
  }
  return paths;
}
function blockAlwaysMerges(block) {
  return block === "resolutions" || block === "overrides";
}
function planAlignPackageJson(pkgPath, policy) {
  const onlyIfPresent = policy.onlyIfPresent !== false;
  const pkg = JSON.parse(readFileSync8(pkgPath, "utf8"));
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
  const pkg = JSON.parse(readFileSync8(pkgPath, "utf8"));
  const relChanges = changes.filter((c) => c.file === pkgPath);
  for (const change of relChanges) {
    const block = change.block;
    const record = { ...pkg[block] ?? {} };
    record[change.package] = change.after;
    pkg[block] = record;
  }
  writeFileSync5(pkgPath, `${JSON.stringify(pkg, null, 2)}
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
      const relFile = c.file === join9(repo.repoRoot, "package.json") ? "package.json" : relative3(repo.repoRoot, c.file);
      lines.push(`   ${relFile} [${c.block}] ${c.package}: ${c.before} \u2192 ${c.after}`);
    }
  }
  lines.push(`\u2014 ${total} change(s) across ${report.repos.length} repo(s)`);
  return lines.join("\n");
}

// src/deps/policy.ts
import { readFileSync as readFileSync9 } from "fs";
function loadDependencyPolicyManifest(path) {
  return JSON.parse(readFileSync9(path, "utf8"));
}
function loadDependencyPolicyForRepo(repoRoot, env = process.env, explicitPath) {
  const path = resolveDependencyPolicyPath(repoRoot, env, explicitPath);
  if (!path) return { path: null, manifest: null };
  return { path, manifest: loadDependencyPolicyManifest(path) };
}
function exampleDependencyPolicyPath() {
  return bundledExampleDependencyPolicyPath();
}

// src/deps/sync.ts
import { existsSync as existsSync12 } from "fs";
import { resolve as resolve8 } from "path";
function resolveDepsSyncRepos(options) {
  const { repoRoots } = resolveDeskRepoRoots(options.cwd, {
    orgScanConfigPath: options.scanConfigPath,
    parent: options.parent,
    depth: options.depth
  });
  return repoRoots;
}
function runDepsSync(options) {
  const anchor = resolve8(options.cwd);
  const explicitPolicy = options.policyPath ? resolve8(anchor, options.policyPath) : void 0;
  const explicitScanConfig = options.scanConfigPath ? resolve8(anchor, options.scanConfigPath) : void 0;
  const { path: policyPath, manifest } = loadDependencyPolicyForRepo(
    anchor,
    process.env,
    explicitPolicy
  );
  if (explicitPolicy && !existsSync12(explicitPolicy)) {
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
    parent: options.parent ? resolve8(anchor, options.parent) : void 0
  });
  return alignManyRepos(repoRoots, policy, {
    includeWorkspaces: options.includeWorkspaces,
    write: options.write,
    policyPath: resolvedPolicyPath
  });
}

// src/adopt/config.ts
import { existsSync as existsSync13, readFileSync as readFileSync10 } from "fs";
import { dirname as dirname5, resolve as resolve9 } from "path";
function expandPath(raw, baseDir) {
  if (raw.startsWith("~/")) {
    return resolve9(process.env.HOME ?? "", raw.slice(2));
  }
  if (raw.startsWith("~")) {
    return resolve9(process.env.HOME ?? "", raw.slice(1));
  }
  return resolve9(baseDir, raw);
}
function loadAdoptConfig(path) {
  const raw = JSON.parse(readFileSync10(path, "utf8"));
  if (!Array.isArray(raw.parents) || raw.parents.length === 0) {
    throw new Error('adopt config requires non-empty "parents" array');
  }
  return raw;
}
function resolveAdoptConfig(configPath) {
  const config = loadAdoptConfig(configPath);
  const base = dirname5(resolve9(configPath));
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
  const abs = resolve9(repoRoot);
  const matches = parents.filter((p) => abs === p.root || abs.startsWith(`${p.root}/`)).sort((a, b) => b.root.length - a.root.length);
  return matches[0];
}
function assertScopesFile(scopesPath) {
  if (!scopesPath) return void 0;
  if (!existsSync13(scopesPath)) {
    throw new Error(`adopt scopes file not found: ${scopesPath}`);
  }
  return scopesPath;
}

// src/adopt/adopt-consumer.ts
import { copyFileSync, existsSync as existsSync14, readFileSync as readFileSync11, writeFileSync as writeFileSync6 } from "fs";
import { basename, join as join10, relative as relative4, resolve as resolve10 } from "path";
var PACKAGE_NAME = "foothold";
var POSTINSTALL = "foothold consumer-install";
var RETIRED_SCRIPT_NAMES = ["registry:ensure", "deps:install"];
var SKIP_REPO_NAMES = /* @__PURE__ */ new Set(["foothold", "node_modules"]);
var RETIRED_DEP_NAMES = ["@westlane/dev-registry"];
function stripLegacyConsumerInstall(postinstall) {
  return postinstall?.replace(/\s*&&\s*foothold\s+consumer-install\b/g, "").replace(/^\s*foothold\s+consumer-install\s*$/, "").replace(/\s*&&\s*consumer-install\b/g, "").replace(/^\s*consumer-install\s*$/, "").trim() ?? "";
}
function resolveDependency(repoRoot, dependency, portalRoot) {
  if (!dependency.startsWith("portal:")) return dependency;
  const target = portalRoot ?? packageRootDir();
  const rel = relative4(repoRoot, resolve10(target)).replace(/\\/g, "/");
  if (!rel || rel === ".") return "portal:.";
  return rel.startsWith("..") ? `portal:${rel}` : `portal:./${rel}`;
}
function patchPackageJson(pkgPath, dependency, dryRun) {
  const pkg = JSON.parse(readFileSync11(pkgPath, "utf8"));
  const repoName = basename(resolve10(pkgPath, ".."));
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
  if (!pkg.scripts.postinstall?.includes(POSTINSTALL)) {
    const withoutLegacy = stripLegacyConsumerInstall(pkg.scripts.postinstall);
    pkg.scripts.postinstall = withoutLegacy ? `${withoutLegacy} && ${POSTINSTALL}` : POSTINSTALL;
    changed = true;
  }
  for (const name of RETIRED_SCRIPT_NAMES) {
    if (pkg.scripts[name] !== void 0) {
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
    writeFileSync6(pkgPath, `${JSON.stringify(pkg, null, 2)}
`, "utf8");
  }
  return { changed: true };
}
function adoptConsumerRepo(repoRoot, options) {
  const root = resolve10(repoRoot);
  const name = basename(root);
  if (SKIP_REPO_NAMES.has(name)) {
    return { repoRoot: root, status: "skipped", reason: "excluded name" };
  }
  const pkgPath = join10(root, "package.json");
  if (!existsSync14(pkgPath)) {
    return { repoRoot: root, status: "skipped", reason: "no package.json" };
  }
  const parent = findParentForRepo(root, options.parents);
  if (!parent) {
    return { repoRoot: root, status: "skipped", reason: "not under a configured parent" };
  }
  const scopesDest = join10(root, "consumer-scopes.json");
  const copyScopes = options.copyScopes === true || options.forceScopes === true;
  if (copyScopes && (!existsSync14(scopesDest) || options.forceScopes)) {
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
      copyFileSync(scopesSrc, scopesDest);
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
    if (!existsSync14(parent.root)) {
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
import { existsSync as existsSync15, readFileSync as readFileSync12 } from "fs";
import { join as join11 } from "path";
function resolveConsumerWorkspacePath(repoRoot, env = process.env, explicit) {
  if (explicit) return explicit;
  if (env.CONSUMER_WORKSPACE_PATH && existsSync15(env.CONSUMER_WORKSPACE_PATH)) {
    return env.CONSUMER_WORKSPACE_PATH;
  }
  const pkg = readConsumerInstallConfig(repoRoot);
  const fromPkg = pkg.consumerInstall?.workspace;
  if (fromPkg) {
    const abs = join11(repoRoot, fromPkg);
    if (existsSync15(abs)) return abs;
  }
  const candidates = [
    join11(repoRoot, "consumer-workspace.json"),
    join11(repoRoot, "tooling/consumer-workspace.json"),
    join11(repoRoot, "config/consumer-workspace.json")
  ];
  for (const path of candidates) {
    if (existsSync15(path)) return path;
  }
  return null;
}
function loadConsumerWorkspaceManifest(path) {
  return JSON.parse(readFileSync12(path, "utf8"));
}
function deriveCheckoutsFromScopes(manifest) {
  const byId = /* @__PURE__ */ new Map();
  for (const [scope, cfg] of Object.entries(manifest.scopes)) {
    for (const mono of cfg.monorepos ?? []) {
      byId.set(mono.id, {
        id: mono.id,
        path: mono.defaultRoot,
        marker: mono.marker ?? "package.json",
        required: true,
        rootEnv: mono.rootEnv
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
import { existsSync as existsSync16, readFileSync as readFileSync13 } from "fs";
import { join as join12 } from "path";
function readPackageRuntimeHints(repoRoot) {
  const pkgPath = join12(repoRoot, "package.json");
  if (!existsSync16(pkgPath)) return {};
  const pkg = JSON.parse(readFileSync13(pkgPath, "utf8"));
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
import { spawnSync as spawnSync2 } from "child_process";
import { existsSync as existsSync17, mkdirSync as mkdirSync2 } from "fs";
import { dirname as dirname6, resolve as resolve11 } from "path";
function defaultRunCommand(command, args, options) {
  return spawnSync2(command, args, {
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
  if (!existsSync17(absolutePath)) {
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
  const markerPath = resolve11(absolutePath, marker);
  if (!existsSync17(markerPath)) {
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
function cloneCheckout(repoRoot, checkout, env, run = defaultRunCommand) {
  if (!checkout.repo) {
    return {
      ok: false,
      detail: `${checkout.id}: no repo URL (add repo to consumer-workspace.json)`
    };
  }
  const absolutePath = absoluteCheckoutPath(repoRoot, checkout, env);
  if (existsSync17(absolutePath)) {
    return { ok: true, detail: `${checkout.id}: already present` };
  }
  mkdirSync2(dirname6(absolutePath), { recursive: true });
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
  const repoRoot = resolve11(options.repoRoot ?? process.cwd());
  const env = { ...options.env ?? process.env };
  const run = options.runCommand ?? defaultRunCommand;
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
  for (const step of report.runtime) {
    lines.push(
      `${step.ok ? "\u2705" : "\u274C"} ${step.step}${step.detail ? `: ${step.detail}` : ""}`
    );
  }
  for (const c of report.checkouts) {
    const mark = c.status === "ok" ? "\u2705" : c.required ? "\u274C" : "\u26A0\uFE0F";
    lines.push(`${mark} ${c.id} (${c.path}): ${c.message}`);
  }
  for (const id of report.cloned) {
    lines.push(`\u{1F4E5} cloned ${id}`);
  }
  for (const step of report.prove) {
    lines.push(`${step.ok ? "\u2705" : "\u274C"} prove ${step.step}${step.detail ? `: ${step.detail}` : ""}`);
  }
  lines.push(report.ok ? "\u2705 doctor ok" : "\u274C doctor failed");
  return lines.join("\n");
}

// src/workspace/desk.ts
import { spawnSync as spawnSync3 } from "child_process";
import { existsSync as existsSync18, mkdirSync as mkdirSync3, readFileSync as readFileSync14 } from "fs";
import { dirname as dirname7, join as join13, resolve as resolve12 } from "path";
import { parse as parseYaml } from "yaml";
function defaultRun(command, args, options) {
  return spawnSync3(command, args, {
    cwd: options.cwd,
    env: options.env,
    encoding: "utf8",
    shell: false
  });
}
function resolveDeskReposPath(deskRoot, env = process.env, explicit) {
  if (explicit) return resolve12(explicit);
  if (env.DESK_REPOS_PATH && existsSync18(env.DESK_REPOS_PATH)) {
    return env.DESK_REPOS_PATH;
  }
  const candidates = [
    join13(deskRoot, "desk.repos.yaml"),
    join13(deskRoot, "desk.repos.yml"),
    join13(deskRoot, ".desk.repos.yaml")
  ];
  for (const path of candidates) {
    if (existsSync18(path)) return path;
  }
  return null;
}
function loadDeskReposFile(path) {
  const raw = parseYaml(readFileSync14(path, "utf8"));
  if (!raw || typeof raw !== "object" || !raw.repositories) {
    throw new Error(`desk file missing repositories: map (${path})`);
  }
  return raw;
}
function listDeskRepos(file) {
  return Object.entries(file.repositories).map(([path, entry]) => ({ path, entry })).sort((a, b) => a.path.localeCompare(b.path));
}
function inspectDeskRepo(deskRoot, relPath, entry) {
  const absolutePath = resolve12(deskRoot, relPath);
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
  if (!existsSync18(absolutePath)) {
    return {
      path: relPath,
      absolutePath,
      status: "missing",
      url: entry.url,
      version: entry.version,
      message: "missing"
    };
  }
  if (!existsSync18(join13(absolutePath, ".git"))) {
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
  mkdirSync3(dirname7(absolutePath), { recursive: true });
  const args = ["clone"];
  if (entry.version) {
    args.push("--branch", entry.version, "--single-branch");
  }
  args.push(entry.url, absolutePath);
  const result = run("git", args, { cwd: dirname7(absolutePath), env });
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
  const deskRoot = resolve12(options.deskRoot ?? process.cwd());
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

export {
  normalizeToken,
  readGitHubPackagesToken,
  ensureGitHubPackagesAuth,
  applyEnsureToProcess,
  scopedRegistriesFromManifest,
  generateNpmrc,
  mergeYarnrcYaml,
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
  formatScanReport,
  loadOrgScanConfig,
  resolveRootsFromConfig,
  findDeskFootholdDir,
  resolveDeskRepoRoots,
  auditRepoConfigShadowing,
  formatConfigShadowReport,
  runConfigAudit,
  POLICY_BLOCKS,
  alignConsumerNpmResolutionsFile,
  listPackageJsonPaths,
  planAlignPackageJson,
  applyAlignPackageJson,
  alignRepo,
  alignManyRepos,
  formatDepAlignReport,
  loadDependencyPolicyManifest,
  loadDependencyPolicyForRepo,
  exampleDependencyPolicyPath,
  runDepsSync,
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
  deskToCheckouts
};
