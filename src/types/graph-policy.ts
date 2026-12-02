/** Desk / repo policy for import-graph guardrails (complements semver `deps sync`). */

import type { ResolvePackageExportOptions } from '../vite/resolver/index.js'

export type ConsumerPackageResolvePolicy = Pick<
  ResolvePackageExportOptions,
  'preferBrowser' | 'preferDevelopment' | 'preferBrowserRootOnly'
>

export type DependencyGraphPolicy = {
  _doc?: string
  /**
   * When true, `foothold doctor --prove` runs graph check unless prove.graph is false.
   * Default false — opt in at desk or per consumer-workspace.
   */
  proveDefault?: boolean
  /** Default browser entry paths (repo `consumer-graph.json` merges/overrides). */
  browserEntries?: string[]
  /** Resolve scoped imports with package.json `browser` conditions (default true). */
  preferBrowser?: boolean
  /** When true (default), only package roots use `browser` export conditions, not subpaths. */
  preferBrowserRootOnly?: boolean
  /** Vite portal export-map overrides per package (also used by `foothold/vite`). */
  resolveByPackage?: Record<string, ConsumerPackageResolvePolicy>
  /** Portal sibling roots: package name → path relative to repo root. */
  packageRoots?: Record<string, string>
  /** Relative path to knip config when `yarn knip` has no script args. */
  knipConfig?: string
  /**
   * package.json script names to run in order when present.
   * Defaults to foothold `DEFAULT_GRAPH_SCRIPTS` when omitted.
   */
  scripts?: string[]
  /**
   * Run `yarn knip` or `yarn audit:redundancy` when declared. Default `if-present`.
   */
  knip?: boolean | 'if-present' | 'never'
  /**
   * Relative paths to dependency-cruiser configs (repo or desk).
   */
  dependencyCruiserConfig?: string | string[]
  /** Repo roots passed to dependency-cruiser after `--config` (default `.`). */
  dependencyCruiserPaths?: string[]
}

export type TypecheckParityPolicy = {
  /** Run install vs Vitest/tsconfig parity step in `foothold graph check`. Default true when graph manifest exists. */
  enabled?: boolean
  /** Vitest config paths relative to repo root (default: conf/vitest.config.ts, vitest.config.ts). */
  vitestConfig?: string[]
  /** tsconfig.base paths for `compilerOptions.paths` scan (default: conf/tsconfig.base.json, …). */
  tsconfig?: string[]
  /**
   * When a package is in `packageRoots` and also in tsconfig `paths`, emit warn or fail.
   * Default `warn` (prefer consumer-install over path shims).
   */
  redundantTsconfigPaths?: 'warn' | 'fail' | 'ignore'
  /** When true (default), packageRoots entries must exist under node_modules after consumer-install. */
  requireNodeModules?: boolean
  /** Vitest alias package names that may use packageRoots only (no matching node_modules name). */
  vitestAliasOnly?: string[]
}

export type ConsumerGraphManifest = {
  _doc?: string
  browserEntries?: string[]
  preferBrowser?: boolean
  preferBrowserRootOnly?: boolean
  resolveByPackage?: Record<string, ConsumerPackageResolvePolicy>
  packageRoots?: Record<string, string>
  knipConfig?: string
  scripts?: string[]
  knip?: boolean | 'if-present' | 'never'
  dependencyCruiserConfig?: string | string[]
  dependencyCruiserPaths?: string[]
  typecheckParity?: TypecheckParityPolicy
}

export type GraphCheckStepStatus = 'ok' | 'skipped' | 'failed'

export type GraphCheckStep = {
  step: string
  ok: boolean
  status: GraphCheckStepStatus
  detail?: string
}

export type GraphCheckReport = {
  repoRoot: string
  optedIn: boolean
  steps: GraphCheckStep[]
  ok: boolean
}

export type GraphSyncRepoReport = GraphCheckReport & {
  status: 'ok' | 'skipped' | 'error'
  reason?: string
}

export type GraphSyncReport = {
  policyPath: string | null
  repos: GraphSyncRepoReport[]
}