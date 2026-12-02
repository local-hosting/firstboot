import { SpawnSyncReturns } from 'node:child_process';

type ConsumerScopesManifest = {
    registryOnlyEnv?: string[];
    /** Optional npm packages to HTTP-probe after auth (repo manifest only). */
    probePackages?: string[];
    /**
     * Symlink `node_modules/<package.json.name>` → repo root so Node/Vitest can resolve
     * the consumer’s own `exports` (Yarn does not self-link the workspace root).
     * Runs even when `registryOnlyEnv` skips sibling portals.
     */
    linkSelfPackage?: boolean;
    /** Optional extra symlinks (e.g. dedupe a transitive under node_modules/). */
    dedupePackages?: {
        fromDependency: string;
        intoNodeModulesPath: string;
    }[];
    scopes: Record<string, ScopeConfig>;
    _doc?: string;
};
type ScopeConfig = {
    registry?: string;
    /** When false, never portal packages in this scope (registry / npm install only). */
    siblingInstall?: boolean;
    /**
     * Local checkout roots: one directory on disk that hosts one or more npm packages
     * (workspace `packages/*` layout — e.g. a platform monorepo).
     */
    checkouts?: CheckoutRootConfig[];
    /**
     * Multi-repo desk anchor (sibling git repos under one org folder). Does not scan
     * `packages/*`; sibling packages resolve via org-folder layout after package overrides.
     */
    deskRoot?: DeskRootConfig;
    packages?: Record<string, PackageOverrideConfig>;
};
/** One resolved directory tree used for local package linking and doctor checkouts. */
type CheckoutRootConfig = {
    id: string;
    rootEnv?: string;
    defaultRoot: string;
    marker?: string;
    /** When true, map packages under `{root}/packages/*`. */
    discoverUnderPackages?: boolean;
    packages?: Record<string, string>;
    /** Default `packages-monorepo`. */
    layout?: 'packages-monorepo' | 'sibling-repos';
};
/** Desk-level root for many sibling repositories (one git repo per package). */
type DeskRootConfig = {
    id: string;
    rootEnv?: string;
    defaultRoot: string;
    marker?: string;
};
type PackageOverrideConfig = {
    registry?: string;
    /** When false, never portal this package (registry / `yarn install` only). */
    siblingInstall?: boolean;
    rootEnv?: string;
    defaultRoot?: string;
    installPath?: string;
    marker?: string;
    requireBuilt?: string;
    skipEnv?: string;
};

/** Directory containing desk foothold policy (`.github/foothold` or `foothold/`). */
declare function findDeskFootholdDir(repoRoot: string, maxLevels?: number): string | null;
declare function resolveDeskRepoRoots(anchor: string, options?: {
    orgScanConfigPath?: string | null;
    parent?: string;
    depth?: number;
}): {
    repoRoots: string[];
    orgScanConfigPath: string | null;
};
type ConfigShadowReport = {
    repoRoot: string;
    deskDir: string | null;
    warnings: string[];
};
declare function auditRepoConfigShadowing(repoRoot: string): ConfigShadowReport;
declare function formatConfigShadowReport(reports: ConfigShadowReport[]): string;

type ConfigAuditReport = {
    orgScanConfigPath: string | null;
    repos: ReturnType<typeof auditRepoConfigShadowing>[];
};
declare function runConfigAudit(options: {
    cwd: string;
    scanConfigPath?: string;
    parent?: string;
    depth?: number;
}): ConfigAuditReport;

/** User / desk-level scopes (one file for many sibling repos). */
declare function userConsumerScopesCandidates(env?: NodeJS.ProcessEnv): string[];
/** Walk parents for `<desk>/.github/foothold/` or `<desk>/foothold/` scopes. */
declare function deskConsumerScopesCandidates(repoRoot: string, maxLevels?: number): string[];
/** Resolve scopes: explicit → env → org-folder profile → desk walk-up → XDG → package.json → repo file. */
declare function resolveConsumerScopesPath(repoRoot: string, env?: NodeJS.ProcessEnv, explicit?: string): string | null;

declare function bundledExampleManifestPath(): string;
declare function bundledExampleDependencyPolicyPath(): string;
/** Walk parents for desk `dependency-policy.json` (sibling to consumer-scopes). */
declare function deskDependencyPolicyCandidates(repoRoot: string, maxLevels?: number): string[];
/** Resolve policy: explicit → env → desk walk-up → XDG → repo `dependency-policy.json`. */
/** Org-wide scan roots file (desk `.github/foothold/org-scan.json`). */
declare function resolveOrgScanConfigPath(repoRoot: string, env?: NodeJS.ProcessEnv, explicit?: string): string | null;
declare function orgNamedDependencyPolicyCandidates(repoRoot: string, env?: NodeJS.ProcessEnv): string[];
declare function resolveDependencyPolicyPath(repoRoot: string, env?: NodeJS.ProcessEnv, explicit?: string): string | null;
declare function resolveNpmrcTemplatePath(repoRoot: string, env?: NodeJS.ProcessEnv, explicit?: string): string;
declare function resolveYarnrcTemplatePath(repoRoot: string, env?: NodeJS.ProcessEnv, explicit?: string): string;

type EnsureResult = {
    ok: boolean;
    token: string | null;
    exports: Record<string, string>;
    message?: string;
};
declare function ensureGitHubPackagesAuth(env?: NodeJS.ProcessEnv): EnsureResult;
declare function applyEnsureToProcess(env?: NodeJS.ProcessEnv): EnsureResult;

type EphemeralRegistryAuth = {
    dir: string;
    npmrcPath: string;
    yarnrcPath: string;
    env: Record<string, string>;
};
/**
 * Materialize literal registry auth into a temp dir (does not mutate the repo).
 * Sets NPM_CONFIG_USERCONFIG + YARN_RC_FILENAME for the child process.
 */
declare function createEphemeralRegistryAuth(repoRoot: string, token: string): EphemeralRegistryAuth;

type ProbeResult = {
    ok: boolean;
    tokenPresent: boolean;
    packages: {
        name: string;
        status: number | 'skip';
    }[];
    message?: string;
};
declare function probeGitHubPackages(repoRoot?: string, env?: NodeJS.ProcessEnv): Promise<ProbeResult>;

type ProbeWriteResult = {
    ok: boolean;
    username?: string;
    message?: string;
};
/** npm whoami at GitHub Packages — fails fast on unknown / invalid tokens before publish. */
declare function probeGitHubPackagesWrite(token: string, registry?: string, env?: NodeJS.ProcessEnv): Promise<ProbeWriteResult>;

type PublishRunOptions = {
    repoRoot: string;
    confirm: boolean;
    distTag?: string;
    dryRun?: boolean;
    skipProbe?: boolean;
    skipWriteProbe?: boolean;
};
type PublishRunResult = {
    status: number;
    message?: string;
};
declare function runPublish(options: PublishRunOptions): Promise<PublishRunResult>;

/** Optional repo policy at `.github/foothold/publish.json`. */
type FootholdPublishManifest = {
    /** npm package names — publish in this order when set (still must exist in workspace). */
    order?: string[];
    /** Shell command run once before publishing (e.g. `yarn build:libs`). */
    build?: string;
    /** When true (default), anonymous registry GET must fail after publish. */
    assertPrivate?: boolean;
    /** Limit to these workspace package names; default = all with publishConfig.registry. */
    packages?: string[];
};
type PublishableWorkspace = {
    name: string;
    dir: string;
    version: string;
    registry: string;
    access: 'public' | 'restricted';
    private: boolean;
};

declare function discoverPublishableWorkspaces(repoRoot: string): PublishableWorkspace[];

/** Topological order — workspace dependencies before dependents. */
declare function orderPublishableWorkspaces(packages: PublishableWorkspace[], explicitOrder?: string[]): PublishableWorkspace[];

type WorkspacePublishOptions = {
    repoRoot: string;
    env: NodeJS.ProcessEnv;
    distTag?: string;
    dryRun?: boolean;
};
type WorkspacePublishResult = {
    status: number;
    message?: string;
    packages?: string[];
};
declare function runWorkspacePublish(options: WorkspacePublishOptions): WorkspacePublishResult;

declare function loadFootholdPublishManifest(repoRoot: string): FootholdPublishManifest;

declare function normalizeToken(token: string): string;
/** Resolve a GitHub Packages token. `FOOTHOLD_PREFER_HOMENPMRC=1` tries ~/.npmrc first. */
declare function readGitHubPackagesToken(env?: NodeJS.ProcessEnv): string | null;
/**
 * Token for `foothold publish`: interactive shells prefer `gh auth token` (SSO-aware)
 * over stale `NODE_AUTH_TOKEN` / `GH_PAT` left in the parent shell. CI keeps env-first.
 */
declare function readPublishGitHubPackagesToken(env?: NodeJS.ProcessEnv): string | null;

/** Canonical foothold env vars. */
declare function resolveAdoptConfigEnv(env?: NodeJS.ProcessEnv): string | undefined;
declare function resolveScanConfigEnv(env?: NodeJS.ProcessEnv): string | undefined;
declare function resolveDepsPolicyEnv(env?: NodeJS.ProcessEnv): string | undefined;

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

/** Desk / repo policy for import-graph guardrails (complements semver `deps sync`). */

type ConsumerPackageResolvePolicy = Pick<ResolvePackageExportOptions, 'preferBrowser' | 'preferDevelopment' | 'preferBrowserRootOnly'>;
type DependencyGraphPolicy = {
    _doc?: string;
    /**
     * When true, `foothold doctor --prove` runs graph check unless prove.graph is false.
     * Default false — opt in at desk or per consumer-workspace.
     */
    proveDefault?: boolean;
    /** Default browser entry paths (repo `consumer-graph.json` merges/overrides). */
    browserEntries?: string[];
    /** Resolve scoped imports with package.json `browser` conditions (default true). */
    preferBrowser?: boolean;
    /** When true (default), only package roots use `browser` export conditions, not subpaths. */
    preferBrowserRootOnly?: boolean;
    /** Vite portal export-map overrides per package (also used by `foothold/vite`). */
    resolveByPackage?: Record<string, ConsumerPackageResolvePolicy>;
    /** Portal sibling roots: package name → path relative to repo root. */
    packageRoots?: Record<string, string>;
    /** Relative path to knip config when `yarn knip` has no script args. */
    knipConfig?: string;
    /**
     * package.json script names to run in order when present.
     * Defaults to foothold `DEFAULT_GRAPH_SCRIPTS` when omitted.
     */
    scripts?: string[];
    /**
     * Run `yarn knip` or `yarn audit:redundancy` when declared. Default `if-present`.
     */
    knip?: boolean | 'if-present' | 'never';
    /**
     * Try `yarn run check:deps` / dependency-cruiser configs at these paths (relative to repo).
     */
    dependencyCruiserConfig?: string | string[];
};
type TypecheckParityPolicy = {
    /** Run install vs Vitest/tsconfig parity step in `foothold graph check`. Default true when graph manifest exists. */
    enabled?: boolean;
    /** Vitest config paths relative to repo root (default: conf/vitest.config.ts, vitest.config.ts). */
    vitestConfig?: string[];
    /** tsconfig.base paths for `compilerOptions.paths` scan (default: conf/tsconfig.base.json, …). */
    tsconfig?: string[];
    /**
     * When a package is in `packageRoots` and also in tsconfig `paths`, emit warn or fail.
     * Default `warn` (prefer consumer-install over path shims).
     */
    redundantTsconfigPaths?: 'warn' | 'fail' | 'ignore';
    /** When true (default), packageRoots entries must exist under node_modules after consumer-install. */
    requireNodeModules?: boolean;
    /** Vitest alias package names that may use packageRoots only (no matching node_modules name). */
    vitestAliasOnly?: string[];
};
type ConsumerGraphManifest = {
    _doc?: string;
    browserEntries?: string[];
    preferBrowser?: boolean;
    preferBrowserRootOnly?: boolean;
    resolveByPackage?: Record<string, ConsumerPackageResolvePolicy>;
    packageRoots?: Record<string, string>;
    knipConfig?: string;
    scripts?: string[];
    knip?: boolean | 'if-present' | 'never';
    dependencyCruiserConfig?: string | string[];
    typecheckParity?: TypecheckParityPolicy;
};
type GraphCheckStepStatus = 'ok' | 'skipped' | 'failed';
type GraphCheckStep = {
    step: string;
    ok: boolean;
    status: GraphCheckStepStatus;
    detail?: string;
};
type GraphCheckReport = {
    repoRoot: string;
    optedIn: boolean;
    steps: GraphCheckStep[];
    ok: boolean;
};
type GraphSyncRepoReport = GraphCheckReport & {
    status: 'ok' | 'skipped' | 'error';
    reason?: string;
};
type GraphSyncReport = {
    policyPath: string | null;
    repos: GraphSyncRepoReport[];
};

/** Desk-level semver ranges shared across product repos (Yarn resolutions + direct deps). */
declare const POLICY_BLOCKS: readonly ["dependencies", "devDependencies", "optionalDependencies", "resolutions", "overrides"];
type PolicyBlock = (typeof POLICY_BLOCKS)[number];
type DependencyPolicyManifest = {
    _doc?: string;
    /**
     * When true (default), only sync `dependencies` / `devDependencies` / `optionalDependencies`
     * keys that already exist in the target manifest. `resolutions` / `overrides` always merge.
     */
    onlyIfPresent?: boolean;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
    resolutions?: Record<string, string>;
    overrides?: Record<string, string>;
    /** CI `scripts/consumer-npm-resolutions.json` pins (merged when that file exists). */
    consumerNpmResolutions?: Record<string, string>;
    /** Import-graph guardrails — `foothold graph check` / doctor prove. */
    graph?: DependencyGraphPolicy;
};
type DepAlignChange = {
    file: string;
    block: PolicyBlock;
    package: string;
    before: string;
    after: string;
};
type DepAlignRepoReport = {
    repoRoot: string;
    status: 'ok' | 'skipped' | 'error';
    reason?: string;
    changes: DepAlignChange[];
};
type DepAlignReport = {
    policyPath: string | null;
    repos: DepAlignRepoReport[];
};

declare function listPackageJsonPaths(repoRoot: string, options?: {
    includeWorkspaces?: boolean;
}): string[];
declare function planAlignPackageJson(pkgPath: string, policy: DependencyPolicyManifest): DepAlignChange[];
declare function applyAlignPackageJson(pkgPath: string, policy: DependencyPolicyManifest, changes: DepAlignChange[]): void;
declare function alignRepo(repoRoot: string, policy: DependencyPolicyManifest, options?: {
    includeWorkspaces?: boolean;
    write?: boolean;
}): DepAlignRepoReport;
declare function alignManyRepos(repoRoots: string[], policy: DependencyPolicyManifest, options?: {
    includeWorkspaces?: boolean;
    write?: boolean;
    policyPath?: string | null;
}): DepAlignReport;
declare function formatDepAlignReport(report: DepAlignReport, dryRun: boolean): string;

declare function loadDependencyPolicyManifest(path: string): DependencyPolicyManifest;
declare function loadDependencyPolicyForRepo(repoRoot: string, env?: NodeJS.ProcessEnv, explicitPath?: string): {
    path: string | null;
    manifest: DependencyPolicyManifest | null;
};
declare function exampleDependencyPolicyPath(): string;

/** Merge desk `consumerNpmResolutions` into `scripts/consumer-npm-resolutions.json` when present. */
declare function alignConsumerNpmResolutionsFile(repoRoot: string, policy: DependencyPolicyManifest, options?: {
    write?: boolean;
}): DepAlignChange[];

type DepsSyncOptions = {
    cwd: string;
    policyPath?: string;
    scanConfigPath?: string;
    parent?: string;
    depth?: number;
    includeWorkspaces?: boolean;
    write?: boolean;
};
declare function runDepsSync(options: DepsSyncOptions): DepAlignReport;

type BrowserGraphViolation = {
    file: string;
    spec: string;
    resolved?: string;
    reason: string;
};
type BrowserGraphCheckOptions = {
    /** Match Vite consumer graphs — default true. */
    preferBrowser?: boolean;
    /** Only apply `preferBrowser` to exact package root specifiers (not subpaths). */
    preferBrowserRootOnly?: boolean;
    /** Portal / sibling package roots keyed by package name (absolute paths). */
    packageRoots?: Readonly<Record<string, string>>;
};
declare function checkBrowserSourceGraph(entryPaths: string[], options?: BrowserGraphCheckOptions): BrowserGraphViolation[];
declare function formatBrowserGraphViolations(violations: BrowserGraphViolation[]): string;

declare const DEFAULT_GRAPH_SCRIPTS: readonly ["check:deps", "check:browser-graph", "deps:layers"];
declare function resolveConsumerGraphPath(repoRoot: string): string | null;
declare function loadConsumerGraphManifest(path: string): ConsumerGraphManifest;
type ResolvedGraphConfig = {
    optedIn: boolean;
    browserEntries: string[];
    preferBrowser: boolean;
    preferBrowserRootOnly: boolean;
    resolveByPackage: Record<string, ConsumerPackageResolvePolicy>;
    packageRoots: Record<string, string>;
    knipConfig: string | null;
    scripts: string[];
    knip: boolean | 'if-present' | 'never';
    dependencyCruiserConfig: string[];
};
declare function resolveGraphConfigForRepo(repoRoot: string, deskPolicy: DependencyPolicyManifest | null, explicitRepoGraph?: ConsumerGraphManifest | null): ResolvedGraphConfig;

type RunCommand$1 = (command: string, args: string[], options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
}) => SpawnSyncReturns<string>;
type GraphCheckOptions = {
    policyGraph?: DependencyPolicyManifest | null;
    repoGraph?: ConsumerGraphManifest | null;
    run?: RunCommand$1;
    env?: NodeJS.ProcessEnv;
};
declare function runGraphCheck(repoRoot: string, options?: GraphCheckOptions): GraphCheckReport;
declare function formatGraphCheckReport(report: GraphCheckReport): string;
type GraphSyncOptions = DepsSyncOptions;
declare function runGraphSync(options: GraphSyncOptions): GraphSyncReport;
declare function formatGraphSyncReport(report: GraphSyncReport): string;

declare function parseScopedPackageName(packageName: string): {
    scope: string;
    shortName: string;
} | null;
declare function consumerOrgFolderName(repoRoot: string): string;
/** Walk parents until a folder named like the npm scope (`my-org` or `@my-org`). */
declare function findOrgFolder(repoRoot: string, scopeFolder: string, maxDepth?: number): string | null;
/**
 * Prefer the checkout root when its name matches; else `packages/<shortName>`
 * or any `packages/*` whose package.json name matches (workspace roots ≠ publish name).
 */
declare function resolveNamedPackageInCheckout(checkoutRoot: string, packageName: string): string | null;
/**
 * Sibling checkout without portal metadata (org-folder layout):
 * - direct neighbor → `../shortName` (desk + CI checkouts into a shared parent)
 * - org folder named like the npm scope → `{org}/{shortName}` (walk-up; `{org}` = `my-org` or `@my-org`)
 * - cross-org → `../../{scope}/shortName` (same org basename variants)
 * Requires package.json `name` to match (skips workspace roots that only host packages/).
 */
declare function resolvePackageRootFromOrgLayout(repoRoot: string, packageName: string): string | null;

declare function loadConsumerScopesManifest(path: string): ConsumerScopesManifest;
declare function loadConsumerScopesForRepo(repoRoot: string, env?: NodeJS.ProcessEnv, explicitPath?: string): ConsumerScopesManifest | null;
/** @deprecated Bundled example only — use loadConsumerScopesForRepo */
declare function defaultManifestPath(): string;
declare function listDeclaredScopedDeps(repoRoot: string): string[];
declare function resolveSiblingInstallPath(repoRoot: string, packageName: string, manifest: ConsumerScopesManifest, env?: NodeJS.ProcessEnv): string | null;
declare function isRegistryOnly(manifest: ConsumerScopesManifest, env: NodeJS.ProcessEnv): boolean;
declare function scopePatternFromManifest(manifest: ConsumerScopesManifest): RegExp | null;
declare function manifestOrEmpty(manifest: ConsumerScopesManifest | null): ConsumerScopesManifest;

declare function mergeScopeCheckoutRoots(scope: ScopeConfig): CheckoutRootConfig[];
declare function scopeHasLocalInstallHints(scope: ScopeConfig): boolean;
/** Validate and normalize parsed consumer-scopes JSON. */
declare function normalizeConsumerScopesManifest(raw: ConsumerScopesManifest): ConsumerScopesManifest;

type ConsumerInstallOptions = {
    repoRoot?: string;
    manifestPath?: string;
    env?: NodeJS.ProcessEnv;
    quiet?: boolean;
};
declare function runConsumerInstall(options?: ConsumerInstallOptions): void;

declare const DEP_BLOCKS: readonly ["dependencies", "devDependencies", "optionalDependencies", "resolutions"];
type PkgJson = {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
    resolutions?: Record<string, string>;
};
type SiblingPortalPlan = {
    packageName: string;
    absolutePath: string;
    portalSpec: string;
    previousSpec: string;
    block: (typeof DEP_BLOCKS)[number];
};
/**
 * Prefer manifest overrides/checkouts; always fall back to org-folder layout
 * even when there is no consumer-scopes.json (sibling git repos).
 */
declare function resolveSiblingForInstall(repoRoot: string, packageName: string, manifest: ConsumerScopesManifest | null, env?: NodeJS.ProcessEnv): string | null;
declare function planSiblingPortals(repoRoot: string, pkg: PkgJson, options?: {
    manifest?: ConsumerScopesManifest | null;
    env?: NodeJS.ProcessEnv;
}): SiblingPortalPlan[];
declare function applySiblingPortals(pkg: PkgJson, plans: SiblingPortalPlan[]): PkgJson;
type FootholdInstallOptions = {
    repoRoot?: string;
    yarnArgs?: string[];
    dryRun?: boolean;
    env?: NodeJS.ProcessEnv;
    quiet?: boolean;
    /** Skip auth ensure (tests). */
    skipEnsure?: boolean;
    ensureAuth?: () => {
        ok: boolean;
        token?: string | null;
        message?: string;
    };
    runYarn?: (args: string[], cwd: string, env: NodeJS.ProcessEnv) => number;
};
type FootholdInstallResult = {
    status: number;
    plans: SiblingPortalPlan[];
    restored: boolean;
};
/**
 * Install with local sibling git checkouts as Yarn `portal:` for this run only.
 * Restores package.json afterward so committed manifests stay on semver.
 */
declare function runFootholdInstall(options?: FootholdInstallOptions): FootholdInstallResult;

/** Desk / user brand inventory — never ship real product names inside the foothold package. */
type BrandScanManifest = {
    /** Case-insensitive substrings to flag in scanned text. */
    needles: string[];
    /**
     * Optional path prefixes relative to repo root (e.g. `src/`, `defaults/`).
     * When omitted or empty, all files already selected by the leak scan are checked.
     */
    include?: string[];
    /** Optional path prefixes to skip even when include matches. */
    exclude?: string[];
};

type LeakRuleId = 'literal-npm-github-auth' | 'literal-auth-token' | 'github-pat' | 'npm-access-token' | 'literal-env-token' | 'workflow-package-token-secret' | 'forbidden-path' | 'product-brand';
type LeakFinding = {
    rule: LeakRuleId;
    repoRoot: string;
    path: string;
    line: number;
    snippet: string;
    message: string;
};
type LeakScanOptions = {
    repoRoot: string;
    staged?: boolean;
    /** When set, only these paths relative to repoRoot (from `git ls-files`). */
    paths?: string[];
    /** Loaded from desk/user brand-scan.json; omit to skip brand rules. */
    brandScan?: BrandScanManifest | null;
    env?: NodeJS.ProcessEnv;
};
type LeakScanSummary = {
    repoRoot: string;
    findings: LeakFinding[];
    filesScanned: number;
};

declare function scanTextContent(repoRoot: string, relPath: string, content: string, brandScan?: BrandScanManifest | null): LeakFinding[];
declare function scanRepoForLeaks(options: LeakScanOptions): LeakScanSummary;
declare function discoverGitRepos(parentDir: string, depth?: number): string[];
declare function scanManyRepos(repoRoots: string[], options?: {
    staged?: boolean;
    brandScan?: BrandScanManifest | null;
    env?: NodeJS.ProcessEnv;
}): LeakScanSummary[];
declare function scanWorkflowPackageTokenPolicy(repoRoot: string): LeakFinding[];
declare function formatScanReport(summaries: LeakScanSummary[]): string;

declare function loadBrandScanManifest(path: string): BrandScanManifest;
/** Resolve brand scan: explicit → env → desk walk-up → XDG. Missing = brand rules off. */
declare function resolveBrandScanPath(repoRoot: string, env?: NodeJS.ProcessEnv, explicit?: string): string | null;
declare function loadBrandScanForRepo(repoRoot: string, env?: NodeJS.ProcessEnv, explicit?: string): BrandScanManifest | null;

type OrgScanConfig = {
    /** Default 2 — nested package trees under each root. */
    depth?: number;
    roots: string[];
};

declare function loadOrgScanConfig(path: string): OrgScanConfig;
declare function resolveRootsFromConfig(configPath: string): {
    depth: number;
    repoRoots: string[];
};

/** Local adopt policy — keep brand roots/scopes out of the published package. */
type AdoptParentConfig = {
    /** Absolute, ~/…, or path relative to the adopt config file. */
    root: string;
    /** Optional path to a consumer-scopes.json template to copy into each repo. */
    scopes?: string;
};
type AdoptConfig = {
    depth?: number;
    /**
     * Semver or Yarn protocol for npm `foothold` (repo: westlane/foothold).
     * Default `>=0.0.1`. Use `portal:…` only for local co-dev.
     */
    dependency?: string;
    parents: AdoptParentConfig[];
};

type ResolvedAdoptParent = {
    root: string;
    scopesPath?: string;
};
type ResolvedAdoptConfig = {
    depth: number;
    dependency: string;
    parents: ResolvedAdoptParent[];
};
declare function loadAdoptConfig(path: string): AdoptConfig;
declare function resolveAdoptConfig(configPath: string): ResolvedAdoptConfig;
declare function findParentForRepo(repoRoot: string, parents: ResolvedAdoptParent[]): ResolvedAdoptParent | undefined;

type AdoptResult = {
    repoRoot: string;
    status: 'adopted' | 'skipped' | 'error';
    reason?: string;
};
type AdoptOptions = {
    dependency: string;
    parents: ResolvedAdoptParent[];
    dryRun?: boolean;
    /** Opt-in: copy parent scopes into the repo as `consumer-scopes.json`. */
    copyScopes?: boolean;
    forceScopes?: boolean;
    /** When set with `portal:` dependency, resolve relative portal from this checkout. */
    portalRoot?: string;
};
declare function adoptConsumerRepo(repoRoot: string, options: AdoptOptions): AdoptResult;
declare function adoptFromResolvedConfig(config: ResolvedAdoptConfig, options: {
    dryRun?: boolean;
    forceScopes?: boolean;
    portalRoot?: string;
}): AdoptResult[];

type ScopedRegistry = {
    scope: string;
    registry: string;
};
declare function scopedRegistriesFromManifest(manifest: ConsumerScopesManifest): ScopedRegistry[];
declare function generateNpmrc(manifest: ConsumerScopesManifest): string;
declare function mergeYarnrcYaml(existingYaml: string | undefined, manifest: ConsumerScopesManifest): string;

declare function registryBundleHash(npmrc: string, yarnrc: string): string;
/** @deprecated use registryBundleHash */
declare function npmrcTemplateHash(content: string): string;
type WriteRegistryOptions = {
    repoRoot: string;
    literal?: boolean;
    dryRun?: boolean;
    check?: boolean;
    token?: string | null;
    /** Override: static npmrc file instead of generating from consumer-scopes.json */
    npmrcTemplate?: string;
};
type WriteRegistryResult = {
    wrote: boolean;
    npmrcPath: string;
    yarnrcPath: string;
    npmrc: string;
    yarnrc: string;
};
declare function writeConsumerRegistryFiles(options: WriteRegistryOptions): WriteRegistryResult;

type WorkspaceCheckout = {
    /** Stable id (often matches consumer-scopes checkout or deskRoot id). */
    id: string;
    /** Path relative to the consumer repo root. */
    path: string;
    /** Optional git remote for `doctor --clone`. */
    repo?: string;
    /** Optional branch/tag/commit for clone / checkout. */
    ref?: string;
    /** File that must exist under the checkout (relative to path). */
    marker?: string;
    /** When false, missing checkout is a warning only. Default true. */
    required?: boolean;
    /** Env var that overrides `path` (same as consumer-scopes rootEnv). */
    rootEnv?: string;
};
type WorkspaceProveConfig = {
    ensure?: boolean;
    writeCheck?: boolean;
    probe?: boolean;
    /** Run `foothold graph check` after probe (or desk policy graph.proveDefault). Default false. */
    graph?: boolean;
    /** Run `yarn install` (or npm) before scripts. Default false. */
    install?: boolean;
    /** package.json script names to run after checks. */
    scripts?: string[];
};
/**
 * Fail-closed pins for cross-machine doctor.
 * `node` / `packageManager` also fall back from package.json when omitted here.
 */
type WorkspaceRuntimeConfig = {
    /** e.g. `24`, `>=24.0.0`, `^24.0.0` */
    node?: string;
    /** Corepack style, e.g. `yarn@4.14.1` or `yarn@^4.14.0` */
    packageManager?: string;
    /** `darwin` | `linux` | `win32` (or list) */
    os?: NodeJS.Platform | NodeJS.Platform[];
    /** `arm64` | `x64` (or list) */
    arch?: string | string[];
};
type ConsumerWorkspaceManifest = {
    _doc?: string;
    checkouts: WorkspaceCheckout[];
    runtime?: WorkspaceRuntimeConfig;
    prove?: WorkspaceProveConfig;
};
type CheckoutStatus = 'ok' | 'missing' | 'marker-missing';
type CheckoutReport = {
    id: string;
    path: string;
    absolutePath: string;
    status: CheckoutStatus;
    required: boolean;
    repo?: string;
    ref?: string;
    marker?: string;
    message: string;
};
type ProveStepResult = {
    step: string;
    ok: boolean;
    detail?: string;
};
type DoctorReport = {
    repoRoot: string;
    workspacePath: string | null;
    derivedFromScopes: boolean;
    checkouts: CheckoutReport[];
    cloned: string[];
    runtime: ProveStepResult[];
    prove: ProveStepResult[];
    ok: boolean;
};

/** vcstool-compatible desk layout (https://github.com/dirk-thomas/vcstool). */
type DeskRepoEntry = {
    type: 'git' | string;
    url: string;
    /** Branch, tag, or commit (vcstool `version`). */
    version?: string;
};
type DeskReposFile = {
    repositories: Record<string, DeskRepoEntry>;
};
type DeskRepoStatus = 'ok' | 'missing' | 'not-git' | 'wrong-type' | 'error';
type DeskRepoReport = {
    path: string;
    absolutePath: string;
    status: DeskRepoStatus;
    url: string;
    version?: string;
    message: string;
};
type DeskSyncReport = {
    deskRoot: string;
    deskFile: string;
    repos: DeskRepoReport[];
    cloned: string[];
    updated: string[];
    ok: boolean;
};

declare function resolveConsumerWorkspacePath(repoRoot: string, env?: NodeJS.ProcessEnv, explicit?: string): string | null;
declare function loadConsumerWorkspaceManifest(path: string): ConsumerWorkspaceManifest;
/** Sibling paths implied by consumer-scopes (no clone URLs). */
declare function deriveCheckoutsFromScopes(manifest: ConsumerScopesManifest): WorkspaceCheckout[];
type ResolvedWorkspace = {
    workspacePath: string | null;
    derivedFromScopes: boolean;
    manifest: ConsumerWorkspaceManifest;
};
/**
 * Prefer consumer-workspace.json; else derive checkouts from consumer-scopes.
 * Explicit checkouts merge over derived rows with the same id.
 */
declare function resolveWorkspaceForRepo(repoRoot: string, env?: NodeJS.ProcessEnv, explicitWorkspacePath?: string): ResolvedWorkspace | null;

type RunCommand = (command: string, args: string[], options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
}) => SpawnSyncReturns<string>;
declare function inspectCheckout(repoRoot: string, checkout: WorkspaceCheckout, env?: NodeJS.ProcessEnv): CheckoutReport;
declare function cloneCheckout(repoRoot: string, checkout: WorkspaceCheckout, env: NodeJS.ProcessEnv, run?: RunCommand): {
    ok: boolean;
    detail: string;
};
type DoctorOptions = {
    repoRoot?: string;
    env?: NodeJS.ProcessEnv;
    clone?: boolean;
    prove?: boolean;
    workspacePath?: string;
    runCommand?: RunCommand;
};
declare function runDoctor(options?: DoctorOptions): Promise<DoctorReport>;
declare function formatDoctorReport(report: DoctorReport): string;

type DeskRunCommand = (command: string, args: string[], options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
}) => SpawnSyncReturns<string>;
declare function resolveDeskReposPath(deskRoot: string, env?: NodeJS.ProcessEnv, explicit?: string): string | null;
declare function loadDeskReposFile(path: string): DeskReposFile;
declare function inspectDeskRepo(deskRoot: string, relPath: string, entry: DeskRepoEntry): DeskRepoReport;
type DeskSyncOptions = {
    deskRoot?: string;
    deskFile?: string;
    env?: NodeJS.ProcessEnv;
    /** Clone missing repos. Default true. */
    clone?: boolean;
    /** Fetch + checkout version on existing clones. Default false. */
    update?: boolean;
    dryRun?: boolean;
    runCommand?: DeskRunCommand;
};
declare function syncDesk(options?: DeskSyncOptions): DeskSyncReport;
declare function formatDeskSyncReport(report: DeskSyncReport): string;
/** Map desk repos to consumer-workspace checkouts (paths relative to a consumer under the desk). */
declare function deskToCheckouts(desk: DeskReposFile, consumerRelPath: string): {
    id: string;
    path: string;
    repo: string;
    ref?: string;
    marker: string;
}[];

type RuntimeProbe = {
    nodeVersion: string;
    yarnVersion: string | null;
    platform: NodeJS.Platform;
    arch: string;
};
declare function readPackageRuntimeHints(repoRoot: string): WorkspaceRuntimeConfig;
/** Workspace `runtime` wins; fill gaps from package.json engines / packageManager. */
declare function mergeRuntimeConfig(fromWorkspace: WorkspaceRuntimeConfig | undefined, fromPackage: WorkspaceRuntimeConfig): WorkspaceRuntimeConfig | null;
declare function checkRuntime(config: WorkspaceRuntimeConfig, probe: RuntimeProbe): ProveStepResult[];

/**
 * Supports: `24`, `24.0.0`, `v24.1.0`, `>=24`, `>=24.0.0`, `^24.0.0`, `yarn@4.14.1` (strips name@).
 */
declare function satisfiesVersion(actualRaw: string, rangeRaw: string): boolean;

export { type AdoptConfig, type AdoptOptions, type AdoptParentConfig, type AdoptResult, type BrandScanManifest, type BrowserGraphCheckOptions, type BrowserGraphViolation, type CheckoutReport, type CheckoutRootConfig, type ConfigAuditReport, type ConfigShadowReport, type ConsumerGraphManifest, type ConsumerInstallOptions, type ConsumerScopesManifest, type ConsumerWorkspaceManifest, DEFAULT_GRAPH_SCRIPTS, type DepAlignChange, type DepAlignRepoReport, type DepAlignReport, type DependencyGraphPolicy, type DependencyPolicyManifest, type DepsSyncOptions, type DeskRepoEntry, type DeskRepoReport, type DeskReposFile, type DeskRootConfig, type DeskSyncOptions, type DeskSyncReport, type DoctorOptions, type DoctorReport, type EphemeralRegistryAuth, type FootholdInstallOptions, type FootholdInstallResult, type FootholdPublishManifest, type GraphCheckOptions, type GraphCheckReport, type GraphCheckStep, type GraphSyncReport, type LeakFinding, type LeakRuleId, type LeakScanSummary, type OrgScanConfig, POLICY_BLOCKS, type PackageOverrideConfig, type PolicyBlock, type ProbeResult, type ProbeWriteResult, type ProveStepResult, type PublishRunOptions, type PublishRunResult, type PublishableWorkspace, type ScopeConfig, type SiblingPortalPlan, type WorkspaceCheckout, type WorkspaceProveConfig, type WorkspacePublishOptions, type WorkspacePublishResult, type WorkspaceRuntimeConfig, type WriteRegistryOptions, type WriteRegistryResult, adoptConsumerRepo, adoptFromResolvedConfig, alignConsumerNpmResolutionsFile, alignManyRepos, alignRepo, applyAlignPackageJson, applyEnsureToProcess, applySiblingPortals, auditRepoConfigShadowing, bundledExampleDependencyPolicyPath, bundledExampleManifestPath, checkBrowserSourceGraph, checkRuntime, cloneCheckout, consumerOrgFolderName, createEphemeralRegistryAuth, defaultManifestPath, deriveCheckoutsFromScopes, deskConsumerScopesCandidates, deskDependencyPolicyCandidates, deskToCheckouts, discoverGitRepos, discoverPublishableWorkspaces, ensureGitHubPackagesAuth, exampleDependencyPolicyPath, findDeskFootholdDir, findOrgFolder, findParentForRepo, formatBrowserGraphViolations, formatConfigShadowReport, formatDepAlignReport, formatDeskSyncReport, formatDoctorReport, formatGraphCheckReport, formatGraphSyncReport, formatScanReport, generateNpmrc, inspectCheckout, inspectDeskRepo, isRegistryOnly, listDeclaredScopedDeps, listPackageJsonPaths, loadAdoptConfig, loadBrandScanForRepo, loadBrandScanManifest, loadConsumerGraphManifest, loadConsumerScopesForRepo, loadConsumerScopesManifest, loadConsumerWorkspaceManifest, loadDependencyPolicyForRepo, loadDependencyPolicyManifest, loadDeskReposFile, loadFootholdPublishManifest, loadOrgScanConfig, manifestOrEmpty, mergeRuntimeConfig, mergeScopeCheckoutRoots, mergeYarnrcYaml, normalizeConsumerScopesManifest, normalizeToken, npmrcTemplateHash, orderPublishableWorkspaces, orgNamedDependencyPolicyCandidates, parseScopedPackageName, planAlignPackageJson, planSiblingPortals, probeGitHubPackages, probeGitHubPackagesWrite, readGitHubPackagesToken, readPackageRuntimeHints, readPublishGitHubPackagesToken, registryBundleHash, resolveAdoptConfig, resolveAdoptConfigEnv, resolveBrandScanPath, resolveConsumerGraphPath, resolveConsumerScopesPath, resolveConsumerWorkspacePath, resolveDependencyPolicyPath, resolveDepsPolicyEnv, resolveDeskRepoRoots, resolveDeskReposPath, resolveGraphConfigForRepo, resolveNamedPackageInCheckout, resolveNpmrcTemplatePath, resolveOrgScanConfigPath, resolvePackageRootFromOrgLayout, resolveRootsFromConfig, resolveScanConfigEnv, resolveSiblingForInstall, resolveSiblingInstallPath, resolveWorkspaceForRepo, resolveYarnrcTemplatePath, runConfigAudit, runConsumerInstall, runDepsSync, runDoctor, runFootholdInstall, runGraphCheck, runGraphSync, runPublish, runWorkspacePublish, satisfiesVersion, scanManyRepos, scanRepoForLeaks, scanTextContent, scanWorkflowPackageTokenPolicy, scopeHasLocalInstallHints, scopePatternFromManifest, scopedRegistriesFromManifest, syncDesk, userConsumerScopesCandidates, writeConsumerRegistryFiles };
