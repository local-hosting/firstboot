export type ConsumerScopesManifest = {
  registryOnlyEnv?: string[]
  /** Optional npm packages to HTTP-probe after auth (repo manifest only). */
  probePackages?: string[]
  /** Optional extra symlinks (e.g. dedupe a transitive under node_modules/). */
  dedupePackages?: { fromDependency: string; intoNodeModulesPath: string }[]
  scopes: Record<string, ScopeConfig>
  _doc?: string
}

export type ScopeConfig = {
  registry?: string
  /** When false, never portal packages in this scope (registry / npm install only). */
  siblingInstall?: boolean
  monorepos?: MonorepoConfig[]
  packages?: Record<string, PackageOverrideConfig>
}

export type MonorepoConfig = {
  id: string
  rootEnv?: string
  defaultRoot: string
  marker?: string
  discoverPackages?: boolean
  packages?: Record<string, string>
}

export type PackageOverrideConfig = {
  registry?: string
  rootEnv?: string
  defaultRoot?: string
  installPath?: string
  marker?: string
  requireBuilt?: string
  skipEnv?: string
}