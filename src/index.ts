export type {
  ConsumerScopesManifest,
  MonorepoConfig,
  PackageOverrideConfig,
  ScopeConfig,
} from './types/consumer-scopes.js'
export {
  deskConsumerScopesCandidates,
  resolveConsumerScopesPath,
  resolveNpmrcTemplatePath,
  resolveYarnrcTemplatePath,
  bundledExampleManifestPath,
  userConsumerScopesCandidates,
} from './config/paths.js'
export { applyEnsureToProcess, ensureGitHubPackagesAuth } from './auth/ensure.js'
export {
  createEphemeralRegistryAuth,
  type EphemeralRegistryAuth,
} from './auth/ephemeral.js'
export { probeGitHubPackages, type ProbeResult } from './auth/probe.js'
export { normalizeToken, readGitHubPackagesToken } from './auth/token.js'
export {
  resolveAdoptConfigEnv,
  resolveScanConfigEnv,
} from './config/env-names.js'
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
export {
  discoverGitRepos,
  formatScanReport,
  scanManyRepos,
  scanRepoForLeaks,
  scanTextContent,
} from './scan/leaks.js'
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