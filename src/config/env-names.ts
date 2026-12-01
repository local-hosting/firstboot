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
