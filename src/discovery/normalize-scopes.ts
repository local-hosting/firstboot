import type {
  CheckoutRootConfig,
  ConsumerScopesManifest,
  ScopeConfig,
} from '../types/consumer-scopes.js'

type RawScopeConfig = ScopeConfig & {
  monorepos?: CheckoutRootConfig[]
  checkouts?: CheckoutRootConfig[]
}

function checkoutWantsPackageDiscovery(cfg: CheckoutRootConfig): boolean {
  return cfg.discoverUnderPackages === true || cfg.discoverPackages === true
}

export function mergeScopeCheckoutRoots(scope: RawScopeConfig): CheckoutRootConfig[] {
  const byId = new Map<string, CheckoutRootConfig>()
  for (const entry of scope.checkouts ?? []) {
    byId.set(entry.id, entry)
  }
  for (const entry of scope.monorepos ?? []) {
    if (!byId.has(entry.id)) byId.set(entry.id, entry)
  }
  return [...byId.values()]
}

export function scopeHasLocalInstallHints(scope: ScopeConfig): boolean {
  if (scope.deskRoot) return true
  if ((scope.checkouts?.length ?? 0) > 0) return true
  if (scope.packages !== undefined && Object.keys(scope.packages).length > 0) return true
  return false
}

function normalizeScopeConfig(scope: RawScopeConfig): ScopeConfig {
  const checkouts = mergeScopeCheckoutRoots(scope)
  const { monorepos: _legacy, checkouts: _drop, ...rest } = scope
  return {
    ...rest,
    ...(checkouts.length > 0 ? { checkouts } : {}),
  }
}

/** Normalize parsed JSON (legacy `monorepos` → `checkouts`). */
export function normalizeConsumerScopesManifest(
  raw: ConsumerScopesManifest,
): ConsumerScopesManifest {
  const scopes: Record<string, ScopeConfig> = {}
  for (const [scope, cfg] of Object.entries(raw.scopes ?? {})) {
    scopes[scope] = normalizeScopeConfig(cfg as RawScopeConfig)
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
  return checkoutWantsPackageDiscovery(cfg)
}