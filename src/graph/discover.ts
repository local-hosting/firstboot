import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type {
  ConsumerGraphManifest,
  DependencyGraphPolicy,
} from '../types/graph-policy.js'
import type { DependencyPolicyManifest } from '../types/dependency-policy.js'

export const DEFAULT_GRAPH_SCRIPTS = [
  'check:deps',
  'check:browser-graph',
  'deps:layers',
] as const

const CONSUMER_GRAPH_CANDIDATES = [
  'consumer-graph.json',
  'tooling/consumer-graph.json',
  '.github/foothold/consumer-graph.json',
  'config/consumer-graph.json',
] as const

const DEFAULT_DEPCRUISE_CONFIGS = [
  'config/dependency-cruiser.mjs',
  'config/dependency-cruiser.cjs',
  'tooling/dependency-cruiser.mjs',
] as const

export function resolveConsumerGraphPath(repoRoot: string): string | null {
  const root = resolve(repoRoot)
  for (const rel of CONSUMER_GRAPH_CANDIDATES) {
    const path = join(root, rel)
    if (existsSync(path)) return path
  }
  return null
}

export function loadConsumerGraphManifest(path: string): ConsumerGraphManifest {
  return JSON.parse(readFileSync(path, 'utf8')) as ConsumerGraphManifest
}

export type ResolvedGraphConfig = {
  optedIn: boolean
  browserEntries: string[]
  preferBrowser: boolean
  preferBrowserRootOnly: boolean
  resolveByPackage: Record<string, import('../types/graph-policy.js').ConsumerPackageResolvePolicy>
  packageRoots: Record<string, string>
  knipConfig: string | null
  scripts: string[]
  knip: boolean | 'if-present' | 'never'
  dependencyCruiserConfig: string[]
  dependencyCruiserPaths: string[]
}

function mergeStringLists(...lists: (string[] | undefined)[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const list of lists) {
    if (!list) continue
    for (const item of list) {
      if (seen.has(item)) continue
      seen.add(item)
      out.push(item)
    }
  }
  return out
}

function knipMode(
  repo?: ConsumerGraphManifest | null,
  desk?: DependencyGraphPolicy | null,
): boolean | 'if-present' | 'never' {
  if (repo?.knip != null) return repo.knip
  if (desk?.knip != null) return desk.knip
  return 'if-present'
}

export function resolveGraphConfigForRepo(
  repoRoot: string,
  deskPolicy: DependencyPolicyManifest | null,
  explicitRepoGraph?: ConsumerGraphManifest | null,
): ResolvedGraphConfig {
  const root = resolve(repoRoot)
  const repoGraphPath = resolveConsumerGraphPath(root)
  const repoGraph =
    explicitRepoGraph ??
    (repoGraphPath ? loadConsumerGraphManifest(repoGraphPath) : null)
  const deskGraph = deskPolicy?.graph ?? null

  const pkgPath = join(root, 'package.json')
  let pkgScripts: Record<string, string> = {}
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
      scripts?: Record<string, string>
    }
    pkgScripts = pkg.scripts ?? {}
  }

  const browserEntries = mergeStringLists(
    deskGraph?.browserEntries,
    repoGraph?.browserEntries,
  ).map((e) => resolve(root, e))

  const preferBrowser = repoGraph?.preferBrowser ?? deskGraph?.preferBrowser ?? true
  const preferBrowserRootOnly =
    repoGraph?.preferBrowserRootOnly ?? deskGraph?.preferBrowserRootOnly ?? true

  const resolveByPackage: ResolvedGraphConfig['resolveByPackage'] = {
    ...(deskGraph?.resolveByPackage ?? {}),
    ...(repoGraph?.resolveByPackage ?? {}),
  }

  const packageRoots: Record<string, string> = {}
  const mergeRoots = (map?: Record<string, string>) => {
    if (!map) return
    for (const [name, rel] of Object.entries(map)) {
      packageRoots[name] = resolve(root, rel)
    }
  }
  mergeRoots(deskGraph?.packageRoots)
  mergeRoots(repoGraph?.packageRoots)

  if (preferBrowser) {
    for (const packageName of Object.keys(packageRoots)) {
      if (resolveByPackage[packageName] != null) continue
      resolveByPackage[packageName] = {
        preferBrowser: true,
        preferBrowserRootOnly,
      }
    }
  }

  const knipConfigRel = repoGraph?.knipConfig ?? deskGraph?.knipConfig ?? null
  const knipConfig = knipConfigRel ? resolve(root, knipConfigRel) : null

  const scriptNames = mergeStringLists(
    deskGraph?.scripts,
    repoGraph?.scripts,
    deskGraph?.scripts == null && repoGraph?.scripts == null
      ? [...DEFAULT_GRAPH_SCRIPTS]
      : undefined,
  )

  const depCruise = mergeStringLists(
    typeof deskGraph?.dependencyCruiserConfig === 'string'
      ? [deskGraph.dependencyCruiserConfig]
      : deskGraph?.dependencyCruiserConfig,
    typeof repoGraph?.dependencyCruiserConfig === 'string'
      ? [repoGraph.dependencyCruiserConfig]
      : repoGraph?.dependencyCruiserConfig,
    ...DEFAULT_DEPCRUISE_CONFIGS.map((c) => (existsSync(join(root, c)) ? [c] : undefined)),
  )
  const dependencyCruiserConfig = depCruise.filter((c) => existsSync(join(root, c)))

  const depCruisePathsMerged = mergeStringLists(
    deskGraph?.dependencyCruiserPaths,
    repoGraph?.dependencyCruiserPaths,
  )
  const dependencyCruiserPaths =
    depCruisePathsMerged.length > 0
      ? depCruisePathsMerged
      : dependencyCruiserConfig.length > 0
        ? ['.']
        : []

  const hasCheckGraphScript = Boolean(pkgScripts['check:graph']?.includes('foothold graph'))
  const optedIn =
    browserEntries.length > 0 ||
    repoGraphPath != null ||
    hasCheckGraphScript ||
    scriptNames.some((name) => pkgScripts[name] != null) ||
    dependencyCruiserConfig.length > 0

  const runnableScripts = scriptNames.filter((name) => pkgScripts[name] != null)
  const scripts =
    dependencyCruiserConfig.length > 0
      ? runnableScripts.filter((name) => name !== 'check:deps')
      : runnableScripts

  return {
    optedIn,
    browserEntries,
    preferBrowser,
    preferBrowserRootOnly,
    resolveByPackage,
    packageRoots,
    knipConfig: knipConfig && existsSync(knipConfig) ? knipConfig : null,
    scripts,
    knip: knipMode(repoGraph, deskGraph),
    dependencyCruiserConfig,
    dependencyCruiserPaths,
  }
}