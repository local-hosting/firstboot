import type { CreateConsumerPortalResolveOptions } from '@westlane/vite-resolver'
import {
  loadConsumerGraphManifest,
  resolveConsumerGraphPath,
  resolveGraphConfigForRepo,
} from '../graph/discover.js'
import type { ConsumerPackageResolvePolicy } from '../types/graph-policy.js'
import {
  createConsumerResolveFromManifest,
  type CreateConsumerResolveFromManifestOptions,
} from './manifest-resolve.js'

export type CreateConsumerResolveFromConsumerGraphOptions = {
  repoRoot: string
  graphManifestPath?: string
  scopePattern?: RegExp
  resolveByPackage?: CreateConsumerPortalResolveOptions['resolveByPackage']
  skipSpecifiers?: CreateConsumerResolveFromManifestOptions['skipSpecifiers']
  name?: string
}

function mergeResolveByPackage(
  fromGraph: Record<string, ConsumerPackageResolvePolicy>,
  extra?: CreateConsumerPortalResolveOptions['resolveByPackage'],
): CreateConsumerPortalResolveOptions['resolveByPackage'] {
  if (!extra) return fromGraph
  return { ...fromGraph, ...extra }
}

/** Package names pinned in `consumer-graph.json` `packageRoots` (skip consumer peer `preferBuilt`). */
export function listConsumerGraphPinnedPackages(
  repoRoot: string,
  graphManifestPath?: string,
): string[] {
  const graphPath = graphManifestPath ?? resolveConsumerGraphPath(repoRoot) ?? undefined
  const explicitGraph = graphPath ? loadConsumerGraphManifest(graphPath) : null
  const graphCfg = resolveGraphConfigForRepo(repoRoot, null, explicitGraph)
  return Object.keys(graphCfg.packageRoots)
}

export function createConsumerResolveFromConsumerGraph(
  options: CreateConsumerResolveFromConsumerGraphOptions,
) {
  const graphPath =
    options.graphManifestPath ?? resolveConsumerGraphPath(options.repoRoot) ?? undefined
  const explicitGraph = graphPath ? loadConsumerGraphManifest(graphPath) : null
  const graphCfg = resolveGraphConfigForRepo(options.repoRoot, null, explicitGraph)
  const resolveByPackage = mergeResolveByPackage(
    graphCfg.resolveByPackage,
    options.resolveByPackage,
  )
  const extraTargets = Object.entries(graphCfg.packageRoots).map(([packageName, packageRoot]) => ({
    packageName,
    packageRoot,
    resolve: resolveByPackage?.[packageName],
  }))
  return createConsumerResolveFromManifest({
    repoRoot: options.repoRoot,
    scopePattern: options.scopePattern,
    resolveByPackage,
    extraTargets,
    skipSpecifiers: options.skipSpecifiers,
    name: options.name,
  })
}