import type {
  CheckoutRootConfig,
  ConsumerScopesManifest,
  ScopeConfig,
} from '../types/consumer-scopes.js'

type RawScopeConfig = ScopeConfig & {
  /** Rejected — rename to `checkouts`. */
  monorepos?: unknown
  checkouts?: CheckoutRootConfig[]
}

function assertNoRetiredKeys(scopeKey: string, scope: RawScopeConfig): void {
  if (scope.monorepos !== undefined) {
    throw new Error(
      `consumer-scopes: scope ${scopeKey} still uses "monorepos" — rename to "checkouts"`,
    )
  }
  for (const entry of scope.checkouts ?? []) {
    if ('discoverPackages' in entry && (entry as { discoverPackages?: boolean }).discoverPackages !== undefined) {
      throw new Error(
        `consumer-scopes: checkout "${entry.id}" still uses "discoverPackages" — rename to "discoverUnderPackages"`,
      )
    }
  }
}

export function mergeScopeCheckoutRoots(scope: ScopeConfig): CheckoutRootConfig[] {
  return [...(scope.checkouts ?? [])]
}

export function scopeHasLocalInstallHints(scope: ScopeConfig): boolean {
  if (scope.deskRoot) return true
  if ((scope.checkouts?.length ?? 0) > 0) return true
  if (scope.packages !== undefined && Object.keys(scope.packages).length > 0) return true
  return false
}

function normalizeScopeConfig(scopeKey: string, scope: RawScopeConfig): ScopeConfig {
  assertNoRetiredKeys(scopeKey, scope)
  const checkouts = mergeScopeCheckoutRoots(scope)
  const { checkouts: _drop, ...rest } = scope
  return {
    ...rest,
    ...(checkouts.length > 0 ? { checkouts } : {}),
  }
}

/** Validate and normalize parsed consumer-scopes JSON. */
export function normalizeConsumerScopesManifest(
  raw: ConsumerScopesManifest,
): ConsumerScopesManifest {
  const scopes: Record<string, ScopeConfig> = {}
  for (const [scope, cfg] of Object.entries(raw.scopes ?? {})) {
    scopes[scope] = normalizeScopeConfig(scope, cfg as RawScopeConfig)
  }
  return {
    registryOnlyEnv: raw.registryOnlyEnv,
    probePackages: raw.probePackages,
    linkSelfPackage: raw.linkSelfPackage,
    dedupePackages: raw.dedupePackages,
    scopes,
    _doc: raw._doc,
  }
}

export function checkoutDiscoversUnderPackages(cfg: CheckoutRootConfig): boolean {
  return cfg.discoverUnderPackages === true
}
