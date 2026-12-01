import { parse, stringify } from 'yaml'
import type { ConsumerScopesManifest } from '../types/consumer-scopes.js'

/** .npmrc — Yarn/npm leave this unsubstituted unless the env var is set. */
export const NPM_AUTH_TOKEN_PLACEHOLDER = '${NODE_AUTH_TOKEN}'
/**
 * .yarnrc.yml — Yarn 4 fails hard on unset `${VAR}`; `:-` keeps later
 * `yarn ci` / scripts runnable when NODE_AUTH_TOKEN is only needed for fetches.
 * Ephemeral install still replaces both forms via applyLiteralToken.
 */
export const YARN_AUTH_TOKEN_PLACEHOLDER = '${NODE_AUTH_TOKEN:-}'
const DEFAULT_NPM_REGISTRY = 'https://registry.npmjs.org/'
const GITHUB_PACKAGES = 'https://npm.pkg.github.com'

export type ScopedRegistry = {
  scope: string
  registry: string
}

export function scopedRegistriesFromManifest(
  manifest: ConsumerScopesManifest,
): ScopedRegistry[] {
  const rows: ScopedRegistry[] = []
  for (const [scope, cfg] of Object.entries(manifest.scopes ?? {})) {
    if (!cfg.registry) continue
    rows.push({ scope, registry: cfg.registry })
  }
  return rows.sort((a, b) => a.scope.localeCompare(b.scope))
}

export function generateNpmrc(manifest: ConsumerScopesManifest): string {
  const rows = scopedRegistriesFromManifest(manifest)
  const lines: string[] = []
  for (const { scope, registry } of rows) {
    lines.push(`${scope}:registry=${registry}`)
  }
  const usesGithub = rows.some((r) => r.registry.startsWith(GITHUB_PACKAGES))
  if (usesGithub) {
    lines.push(`//npm.pkg.github.com/:_authToken=${NPM_AUTH_TOKEN_PLACEHOLDER}`)
  }
  lines.push(`registry=${DEFAULT_NPM_REGISTRY}`)
  return `${lines.join('\n')}\n`
}

type YarnScopeEntry = {
  npmRegistryServer: string
  npmAuthToken: string
  npmAlwaysAuth: boolean
}

export function buildYarnNpmScopes(
  manifest: ConsumerScopesManifest,
): Record<string, YarnScopeEntry> {
  const npmScopes: Record<string, YarnScopeEntry> = {}
  for (const { scope, registry } of scopedRegistriesFromManifest(manifest)) {
    const key = scope.startsWith('@') ? scope.slice(1) : scope
    npmScopes[key] = {
      npmRegistryServer: registry,
      npmAuthToken: YARN_AUTH_TOKEN_PLACEHOLDER,
      npmAlwaysAuth: true,
    }
  }
  return npmScopes
}

export function mergeYarnrcYaml(
  existingYaml: string | undefined,
  manifest: ConsumerScopesManifest,
): string {
  const generated = buildYarnNpmScopes(manifest)
  const base =
    existingYaml && existingYaml.trim().length > 0
      ? (parse(existingYaml) as Record<string, unknown>)
      : {}
  if (!base.npmScopes || typeof base.npmScopes !== 'object') {
    base.npmScopes = {}
  }
  const npmScopes = base.npmScopes as Record<string, YarnScopeEntry>
  for (const [key, entry] of Object.entries(generated)) {
    npmScopes[key] = entry
  }

  // Yarn lock `__archiveUrl` fetches the host URL directly — npmScopes alone are not enough.
  const usesGithub = Object.values(generated).some((e) =>
    e.npmRegistryServer.startsWith(GITHUB_PACKAGES),
  )
  if (usesGithub) {
    if (!base.npmRegistries || typeof base.npmRegistries !== 'object') {
      base.npmRegistries = {}
    }
    const registries = base.npmRegistries as Record<string, Record<string, unknown>>
    // Always refresh placeholder so committed/strict `${NODE_AUTH_TOKEN}` does not stick.
    registries[GITHUB_PACKAGES] = {
      ...(registries[GITHUB_PACKAGES] ?? {}),
      npmAuthToken: YARN_AUTH_TOKEN_PLACEHOLDER,
      npmAlwaysAuth: true,
    }
  }

  return `${stringify(base)}`
}

/** Replace `${NODE_AUTH_TOKEN}` and bash-style `${NODE_AUTH_TOKEN:-}` / `${NPM_TOKEN:-…}`. */
export function applyLiteralToken(content: string, token: string): string {
  return content
    .replace(/\$\{NODE_AUTH_TOKEN(?::-[^}]*)?\}/g, token)
    .replace(/\$\{NPM_TOKEN(?::-[^}]*)?\}/g, token)
}