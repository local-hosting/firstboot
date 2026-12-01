/** Canonical foothold env vars. */

export function resolveAdoptConfigEnv(
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  return env.FOOTHOLD_ADOPT_CONFIG
}

export function resolveScanConfigEnv(
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  return env.FOOTHOLD_SCAN_CONFIG
}

export function resolveDepsPolicyEnv(
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  return env.FOOTHOLD_DEPS_POLICY_PATH
}

export function resolveBrandScanEnv(
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  return env.FOOTHOLD_BRAND_SCAN_PATH
}
