import type { BrandScanManifest } from './brand-scan.js'

export type LeakRuleId =
  | 'literal-npm-github-auth'
  | 'literal-auth-token'
  | 'github-pat'
  | 'npm-access-token'
  | 'literal-env-token'
  | 'workflow-package-token-secret'
  | 'forbidden-path'
  | 'product-brand'

export type LeakFinding = {
  rule: LeakRuleId
  repoRoot: string
  path: string
  line: number
  snippet: string
  message: string
}

export type LeakScanOptions = {
  repoRoot: string
  staged?: boolean
  /** When set, only these paths relative to repoRoot (from `git ls-files`). */
  paths?: string[]
  /** Loaded from desk/user brand-scan.json; omit to skip brand rules. */
  brandScan?: BrandScanManifest | null
  env?: NodeJS.ProcessEnv
}

export type LeakScanSummary = {
  repoRoot: string
  findings: LeakFinding[]
  filesScanned: number
}