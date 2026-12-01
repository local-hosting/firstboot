export type LeakRuleId =
  | 'literal-npm-github-auth'
  | 'literal-auth-token'
  | 'github-pat'
  | 'npm-access-token'
  | 'literal-env-token'
  | 'forbidden-path'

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
}

export type LeakScanSummary = {
  repoRoot: string
  findings: LeakFinding[]
  filesScanned: number
}