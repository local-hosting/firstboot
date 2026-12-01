import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { FOOTHOLD_DEPENDENCY_DEFAULT } from '../config/dependency-default.js'
import type { AdoptConfig, AdoptParentConfig } from '../types/adopt-config.js'

export type ResolvedAdoptParent = {
  root: string
  scopesPath?: string
}

export type ResolvedAdoptConfig = {
  depth: number
  dependency: string
  parents: ResolvedAdoptParent[]
}

function expandPath(raw: string, baseDir: string): string {
  if (raw.startsWith('~/')) {
    return resolve(process.env.HOME ?? '', raw.slice(2))
  }
  if (raw.startsWith('~')) {
    return resolve(process.env.HOME ?? '', raw.slice(1))
  }
  return resolve(baseDir, raw)
}

export function loadAdoptConfig(path: string): AdoptConfig {
  const raw = JSON.parse(readFileSync(path, 'utf8')) as AdoptConfig
  if (!Array.isArray(raw.parents) || raw.parents.length === 0) {
    throw new Error('adopt config requires non-empty "parents" array')
  }
  return raw
}

export function resolveAdoptConfig(configPath: string): ResolvedAdoptConfig {
  const config = loadAdoptConfig(configPath)
  const base = dirname(resolve(configPath))
  const parents: ResolvedAdoptParent[] = []

  for (const parent of config.parents) {
    parents.push(resolveAdoptParent(parent, base))
  }

  return {
    depth: config.depth ?? 2,
    dependency: config.dependency ?? FOOTHOLD_DEPENDENCY_DEFAULT,
    parents,
  }
}

export function resolveAdoptParent(
  parent: AdoptParentConfig,
  baseDir: string,
): ResolvedAdoptParent {
  const root = expandPath(parent.root, baseDir)
  const scopesPath = parent.scopes ? expandPath(parent.scopes, baseDir) : undefined
  return { root, scopesPath }
}

export function findParentForRepo(
  repoRoot: string,
  parents: ResolvedAdoptParent[],
): ResolvedAdoptParent | undefined {
  const abs = resolve(repoRoot)
  const matches = parents
    .filter((p) => abs === p.root || abs.startsWith(`${p.root}/`))
    .sort((a, b) => b.root.length - a.root.length)
  return matches[0]
}

export function assertScopesFile(scopesPath: string | undefined): string | undefined {
  if (!scopesPath) return undefined
  if (!existsSync(scopesPath)) {
    throw new Error(`adopt scopes file not found: ${scopesPath}`)
  }
  return scopesPath
}
