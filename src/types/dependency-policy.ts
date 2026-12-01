import type { DependencyGraphPolicy } from './graph-policy.js'

/** Desk-level semver ranges shared across product repos (Yarn resolutions + direct deps). */

export const POLICY_BLOCKS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'resolutions',
  'overrides',
] as const

export type PolicyBlock = (typeof POLICY_BLOCKS)[number]

export type DependencyPolicyManifest = {
  _doc?: string
  /**
   * When true (default), only sync `dependencies` / `devDependencies` / `optionalDependencies`
   * keys that already exist in the target manifest. `resolutions` / `overrides` always merge.
   */
  onlyIfPresent?: boolean
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
  resolutions?: Record<string, string>
  overrides?: Record<string, string>
  /** CI `scripts/consumer-npm-resolutions.json` pins (merged when that file exists). */
  consumerNpmResolutions?: Record<string, string>
  /** Import-graph guardrails — `foothold graph check` / doctor prove. */
  graph?: DependencyGraphPolicy
}

export type DepAlignChange = {
  file: string
  block: PolicyBlock
  package: string
  before: string
  after: string
}

export type DepAlignRepoReport = {
  repoRoot: string
  status: 'ok' | 'skipped' | 'error'
  reason?: string
  changes: DepAlignChange[]
}

export type DepAlignReport = {
  policyPath: string | null
  repos: DepAlignRepoReport[]
}