export type ConsumerScopesManifest = {
  registryOnlyEnv?: string[]
  /** Optional npm packages to HTTP-probe after auth (repo manifest only). */
  probePackages?: string[]
  /**
   * Symlink `node_modules/<package.json.name>` → repo root so Node/Vitest can resolve
   * the consumer’s own `exports` (Yarn does not self-link the workspace root).
   * Runs even when `registryOnlyEnv` skips sibling portals.
   */
  linkSelfPackage?: boolean
  /** Optional extra symlinks (e.g. dedupe a transitive under node_modules/). */
  dedupePackages?: { fromDependency: string; intoNodeModulesPath: string }[]
  scopes: Record<string, ScopeConfig>
  _doc?: string
}

export type ScopeConfig = {
  registry?: string
  /** When false, never portal packages in this scope (registry / npm install only). */
  siblingInstall?: boolean
  /**
   * Local checkout roots: one directory on disk that hosts one or more npm packages
   * (workspace `packages/*` layout — e.g. a platform monorepo).
   */
  checkouts?: CheckoutRootConfig[]
  /**
   * Multi-repo desk anchor (sibling git repos under one org folder). Does not scan
   * `packages/*`; sibling packages resolve via org-folder layout after package overrides.
   */
  deskRoot?: DeskRootConfig
  /** @deprecated Alias for `checkouts` — still accepted when loading JSON. */
  monorepos?: CheckoutRootConfig[]
  packages?: Record<string, PackageOverrideConfig>
}

/** One resolved directory tree used for local package linking and doctor checkouts. */
export type CheckoutRootConfig = {
  id: string
  rootEnv?: string
  defaultRoot: string
  marker?: string
  /**
   * Scan `{root}/packages/*` for publishable package.json names (workspace monorepo).
   * @deprecated Prefer `discoverUnderPackages` in new manifests.
   */
  discoverPackages?: boolean
  /** When true, map packages under `{root}/packages/*`. */
  discoverUnderPackages?: boolean
  packages?: Record<string, string>
  /** Default `packages-monorepo`. */
  layout?: 'packages-monorepo' | 'sibling-repos'
}

/** Desk-level root for many sibling repositories (one git repo per package). */
export type DeskRootConfig = {
  id: string
  rootEnv?: string
  defaultRoot: string
  marker?: string
}

export type PackageOverrideConfig = {
  registry?: string
  /** When false, never portal this package (registry / `yarn install` only). */
  siblingInstall?: boolean
  rootEnv?: string
  defaultRoot?: string
  installPath?: string
  marker?: string
  requireBuilt?: string
  skipEnv?: string
}

/** @deprecated Use `CheckoutRootConfig`. */
export type MonorepoConfig = CheckoutRootConfig