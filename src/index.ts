export type {
  CheckoutRootConfig,
  ConsumerScopesManifest,
  DeskRootConfig,
  PackageOverrideConfig,
  ScopeConfig,
} from './types/consumer-scopes.js'
export { formatConfigShadowReport, runConfigAudit } from './config/audit.js'
export type { ConfigAuditReport } from './config/audit.js'
export {
  auditRepoConfigShadowing,
  findDeskFootholdDir,
  resolveDeskRepoRoots,
} from './config/desk.js'
export type { ConfigShadowReport } from './config/desk.js'
export {
  bundledExampleDependencyPolicyPath,
  bundledExampleManifestPath,
  deskConsumerScopesCandidates,
  deskDependencyPolicyCandidates,
  orgNamedDependencyPolicyCandidates,
  resolveConsumerScopesPath,
  resolveDependencyPolicyPath,
  resolveNpmrcTemplatePath,
  resolveOrgScanConfigPath,
  resolveYarnrcTemplatePath,
  userConsumerScopesCandidates,
} from './config/paths.js'
export { applyEnsureToProcess, ensureGitHubPackagesAuth } from './auth/ensure.js'
export {
  createEphemeralRegistryAuth,
  type EphemeralRegistryAuth,
} from './auth/ephemeral.js'
export { probeGitHubPackages, type ProbeResult } from './auth/probe.js'
export { probeGitHubPackagesWrite, type ProbeWriteResult } from './auth/probe-write.js'
export { runPublish, type PublishRunOptions, type PublishRunResult } from './publish/run.js'
export { discoverPublishableWorkspaces } from './publish/discover.js'
export { orderPublishableWorkspaces } from './publish/order.js'
export { runWorkspacePublish, type WorkspacePublishOptions, type WorkspacePublishResult } from './publish/workspace.js'
export { loadFootholdPublishManifest } from './publish/manifest.js'
export type { FootholdPublishManifest, PublishableWorkspace } from './types/publish.js'
export {
  normalizeToken,
  readGitHubPackagesToken,
  readPublishGitHubPackagesToken,
} from './auth/token.js'
export {
  resolveAdoptConfigEnv,
  resolveDepsPolicyEnv,
  resolveScanConfigEnv,
} from './config/env-names.js'
export {
  alignManyRepos,
  alignRepo,
  formatDepAlignReport,
  listPackageJsonPaths,
  planAlignPackageJson,
  applyAlignPackageJson,
} from './deps/align.js'
export {
  exampleDependencyPolicyPath,
  loadDependencyPolicyForRepo,
  loadDependencyPolicyManifest,
} from './deps/policy.js'
export { alignConsumerNpmResolutionsFile } from './deps/consumer-npm-resolutions.js'
export { runDepsSync, type DepsSyncOptions } from './deps/sync.js'
export {
  checkBrowserSourceGraph,
  formatBrowserGraphViolations,
  type BrowserGraphCheckOptions,
  type BrowserGraphViolation,
} from './graph/browser-source-graph.js'
export {
  DEFAULT_GRAPH_SCRIPTS,
  loadConsumerGraphManifest,
  resolveConsumerGraphPath,
  resolveGraphConfigForRepo,
} from './graph/discover.js'
export {
  formatGraphCheckReport,
  formatGraphSyncReport,
  runGraphCheck,
  runGraphSync,
  type GraphCheckOptions,
} from './graph/check.js'
export type {
  ConsumerGraphManifest,
  DependencyGraphPolicy,
  GraphCheckReport,
  GraphCheckStep,
  GraphSyncReport,
} from './types/graph-policy.js'
export type {
  DepAlignChange,
  DepAlignReport,
  DepAlignRepoReport,
  DependencyPolicyManifest,
  PolicyBlock,
} from './types/dependency-policy.js'
export { POLICY_BLOCKS } from './types/dependency-policy.js'
export {
  consumerOrgFolderName,
  findOrgFolder,
  parseScopedPackageName,
  resolveNamedPackageInCheckout,
  resolvePackageRootFromOrgLayout,
} from './discovery/paths.js'
export {
  defaultManifestPath,
  isRegistryOnly,
  listDeclaredScopedDeps,
  loadConsumerScopesForRepo,
  loadConsumerScopesManifest,
  manifestOrEmpty,
  resolveSiblingInstallPath,
  scopePatternFromManifest,
} from './discovery/manifest.js'
export {
  mergeScopeCheckoutRoots,
  normalizeConsumerScopesManifest,
  scopeHasLocalInstallHints,
} from './discovery/normalize-scopes.js'
export { runConsumerInstall, type ConsumerInstallOptions } from './install/consumer-install.js'
export {
  applySiblingPortals,
  planSiblingPortals,
  resolveSiblingForInstall,
  runFootholdInstall,
  type FootholdInstallOptions,
  type FootholdInstallResult,
  type SiblingPortalPlan,
} from './install/foothold-install.js'
export type { LeakFinding, LeakRuleId, LeakScanSummary } from './types/leak-scan.js'
export type { BrandScanManifest } from './types/brand-scan.js'
export {
  discoverGitRepos,
  formatScanReport,
  scanManyRepos,
  scanRepoForLeaks,
  scanTextContent,
  scanWorkflowPackageTokenPolicy,
} from './scan/leaks.js'
export {
  loadBrandScanForRepo,
  loadBrandScanManifest,
  resolveBrandScanPath,
} from './scan/brand-config.js'
export { loadOrgScanConfig, resolveRootsFromConfig } from './scan/config.js'
export type { OrgScanConfig } from './types/scan-config.js'
export type { AdoptConfig, AdoptParentConfig } from './types/adopt-config.js'
export {
  loadAdoptConfig,
  resolveAdoptConfig,
  findParentForRepo,
} from './adopt/config.js'
export {
  adoptConsumerRepo,
  adoptFromResolvedConfig,
  type AdoptResult,
  type AdoptOptions,
} from './adopt/adopt-consumer.js'
export {
  generateNpmrc,
  mergeYarnrcYaml,
  scopedRegistriesFromManifest,
} from './registry/generate.js'
export {
  npmrcTemplateHash,
  registryBundleHash,
  writeConsumerRegistryFiles,
  type WriteRegistryOptions,
  type WriteRegistryResult,
} from './npmrc/templates.js'
export type {
  CheckoutReport,
  ConsumerWorkspaceManifest,
  DoctorReport,
  ProveStepResult,
  WorkspaceCheckout,
  WorkspaceProveConfig,
  WorkspaceRuntimeConfig,
} from './types/workspace.js'
export type {
  DeskRepoEntry,
  DeskRepoReport,
  DeskReposFile,
  DeskSyncReport,
} from './types/desk.js'
export {
  deriveCheckoutsFromScopes,
  loadConsumerWorkspaceManifest,
  resolveConsumerWorkspacePath,
  resolveWorkspaceForRepo,
} from './workspace/load.js'
export {
  cloneCheckout,
  formatDoctorReport,
  inspectCheckout,
  runDoctor,
  type DoctorOptions,
} from './workspace/doctor.js'
export {
  deskToCheckouts,
  formatDeskSyncReport,
  inspectDeskRepo,
  loadDeskReposFile,
  resolveDeskReposPath,
  syncDesk,
  type DeskSyncOptions,
} from './workspace/desk.js'
export {
  checkRuntime,
  mergeRuntimeConfig,
  readPackageRuntimeHints,
} from './workspace/runtime.js'
export { satisfiesVersion } from './workspace/semver-lite.js'