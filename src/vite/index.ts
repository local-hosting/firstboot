import { resolveConsumerScopesPath } from '../config/paths.js'

export {
  createConsumerResolveFromManifest,
  type CreateConsumerResolveFromManifestOptions,
} from './manifest-resolve.js'

export {
  createConsumerResolveFromConsumerGraph,
  listConsumerGraphPinnedPackages,
  type CreateConsumerResolveFromConsumerGraphOptions,
} from './consumer-graph-resolve.js'

export function resolveManifestPathForRepo(repoRoot: string): string | null {
  return resolveConsumerScopesPath(repoRoot)
}