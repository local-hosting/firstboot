import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readConsumerInstallConfig } from '../config/paths.js'
import { loadConsumerScopesForRepo } from '../discovery/manifest.js'
import { mergeScopeCheckoutRoots } from '../discovery/normalize-scopes.js'
import type { ConsumerScopesManifest } from '../types/consumer-scopes.js'
import type {
  ConsumerWorkspaceManifest,
  WorkspaceCheckout,
} from '../types/workspace.js'

export function bundledExampleWorkspacePath(packageRoot: string): string {
  return join(packageRoot, 'defaults/consumer-workspace.example.json')
}

export function resolveConsumerWorkspacePath(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  explicit?: string,
): string | null {
  if (explicit) return explicit
  if (env.CONSUMER_WORKSPACE_PATH && existsSync(env.CONSUMER_WORKSPACE_PATH)) {
    return env.CONSUMER_WORKSPACE_PATH
  }

  const pkg = readConsumerInstallConfig(repoRoot)
  const fromPkg = pkg.consumerInstall?.workspace
  if (fromPkg) {
    const abs = join(repoRoot, fromPkg)
    if (existsSync(abs)) return abs
  }

  const candidates = [
    join(repoRoot, 'consumer-workspace.json'),
    join(repoRoot, 'tooling/consumer-workspace.json'),
    join(repoRoot, 'config/consumer-workspace.json'),
  ]
  for (const path of candidates) {
    if (existsSync(path)) return path
  }
  return null
}

export function loadConsumerWorkspaceManifest(path: string): ConsumerWorkspaceManifest {
  return JSON.parse(readFileSync(path, 'utf8')) as ConsumerWorkspaceManifest
}

/** Sibling paths implied by consumer-scopes (no clone URLs). */
export function deriveCheckoutsFromScopes(
  manifest: ConsumerScopesManifest,
): WorkspaceCheckout[] {
  const byId = new Map<string, WorkspaceCheckout>()

  for (const [scope, cfg] of Object.entries(manifest.scopes)) {
    if (cfg.deskRoot) {
      byId.set(cfg.deskRoot.id, {
        id: cfg.deskRoot.id,
        path: cfg.deskRoot.defaultRoot,
        marker: cfg.deskRoot.marker ?? 'package.json',
        required: true,
        rootEnv: cfg.deskRoot.rootEnv,
      })
    }
    for (const checkout of mergeScopeCheckoutRoots(cfg)) {
      byId.set(checkout.id, {
        id: checkout.id,
        path: checkout.defaultRoot,
        marker: checkout.marker ?? 'package.json',
        required: true,
        rootEnv: checkout.rootEnv,
      })
    }
    for (const [shortName, pkg] of Object.entries(cfg.packages ?? {})) {
      if (!pkg.defaultRoot) continue
      const id = `${scope}/${shortName}`
      byId.set(id, {
        id,
        path: pkg.defaultRoot,
        marker: pkg.marker ?? 'package.json',
        required: true,
        rootEnv: pkg.rootEnv,
      })
    }
  }

  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id))
}

export type ResolvedWorkspace = {
  workspacePath: string | null
  derivedFromScopes: boolean
  manifest: ConsumerWorkspaceManifest
}

/**
 * Prefer consumer-workspace.json; else derive checkouts from consumer-scopes.
 * Explicit checkouts merge over derived rows with the same id.
 */
export function resolveWorkspaceForRepo(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  explicitWorkspacePath?: string,
): ResolvedWorkspace | null {
  const workspacePath = resolveConsumerWorkspacePath(
    repoRoot,
    env,
    explicitWorkspacePath,
  )
  const scopes = loadConsumerScopesForRepo(repoRoot, env)
  const derived = scopes ? deriveCheckoutsFromScopes(scopes) : []

  if (workspacePath) {
    const file = loadConsumerWorkspaceManifest(workspacePath)
    const byId = new Map(derived.map((c) => [c.id, c]))
    for (const c of file.checkouts) {
      byId.set(c.id, { ...byId.get(c.id), ...c })
    }
    return {
      workspacePath,
      derivedFromScopes: derived.length > 0 && file.checkouts.length === 0,
      manifest: {
        checkouts: [...byId.values()].sort((a, b) => a.id.localeCompare(b.id)),
        runtime: file.runtime,
        prove: file.prove,
      },
    }
  }

  if (derived.length === 0) return null

  return {
    workspacePath: null,
    derivedFromScopes: true,
    manifest: { checkouts: derived },
  }
}
