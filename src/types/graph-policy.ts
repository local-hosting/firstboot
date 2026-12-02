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
   * Try `yarn run check:deps` / dependency-cruiser configs at these paths (relative to repo).
   */
  dependencyCruiserConfig?: string | string[]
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