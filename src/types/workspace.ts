export type WorkspaceCheckout = {
  /** Stable id (often matches consumer-scopes checkout or deskRoot id). */
  id: string
  /** Path relative to the consumer repo root. */
  path: string
  /** Optional git remote for `doctor --clone`. */
  repo?: string
  /** Optional branch/tag/commit for clone / checkout. */
  ref?: string
  /** File that must exist under the checkout (relative to path). */
  marker?: string
  /** When false, missing checkout is a warning only. Default true. */
  required?: boolean
  /** Env var that overrides `path` (same as consumer-scopes rootEnv). */
  rootEnv?: string
}

export type WorkspaceProveConfig = {
  ensure?: boolean
  writeCheck?: boolean
  probe?: boolean
  /** Run `foothold graph check` after probe (or desk policy graph.proveDefault). Default false. */
  graph?: boolean
  /** Run `yarn install` (or npm) before scripts. Default false. */
  install?: boolean
  /** package.json script names to run after checks. */
  scripts?: string[]
}

/**
 * Fail-closed pins for cross-machine doctor.
 * `node` / `packageManager` also fall back from package.json when omitted here.
 */
export type WorkspaceRuntimeConfig = {
  /** e.g. `24`, `>=24.0.0`, `^24.0.0` */
  node?: string
  /** Corepack style, e.g. `yarn@4.14.1` or `yarn@^4.14.0` */
  packageManager?: string
  /** `darwin` | `linux` | `win32` (or list) */
  os?: NodeJS.Platform | NodeJS.Platform[]
  /** `arm64` | `x64` (or list) */
  arch?: string | string[]
}

export type ConsumerWorkspaceManifest = {
  _doc?: string
  checkouts: WorkspaceCheckout[]
  runtime?: WorkspaceRuntimeConfig
  prove?: WorkspaceProveConfig
}

export type CheckoutStatus = 'ok' | 'missing' | 'marker-missing'

export type CheckoutReport = {
  id: string
  path: string
  absolutePath: string
  status: CheckoutStatus
  required: boolean
  repo?: string
  ref?: string
  marker?: string
  message: string
}

export type ProveStepResult = {
  step: string
  ok: boolean
  detail?: string
}

export type DoctorReport = {
  repoRoot: string
  workspacePath: string | null
  derivedFromScopes: boolean
  checkouts: CheckoutReport[]
  cloned: string[]
  runtime: ProveStepResult[]
  prove: ProveStepResult[]
  ok: boolean
}
