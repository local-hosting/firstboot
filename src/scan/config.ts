import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import type { OrgScanConfig } from '../types/scan-config.js'
import { discoverGitRepos } from './leaks.js'

export function loadOrgScanConfig(path: string): OrgScanConfig {
  const raw = JSON.parse(readFileSync(path, 'utf8')) as OrgScanConfig
  if (!Array.isArray(raw.roots) || raw.roots.length === 0) {
    throw new Error('scan config requires non-empty "roots" array')
  }
  return raw
}

export function resolveRootsFromConfig(configPath: string): { depth: number; repoRoots: string[] } {
  const config = loadOrgScanConfig(configPath)
  const base = dirname(resolve(configPath))
  const depth = config.depth ?? 2
  const repoRoots = new Set<string>()

  for (const root of config.roots) {
    const abs = root.startsWith('~')
      ? resolve(process.env.HOME ?? '', root.slice(1))
      : resolve(base, root)
    if (!existsSync(abs)) {
      console.warn(`scan config: skipping missing root ${abs}`)
      continue
    }
    for (const repo of discoverGitRepos(abs, depth)) {
      repoRoots.add(repo)
    }
  }

  return { depth, repoRoots: [...repoRoots].sort() }
}