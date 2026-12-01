import { resolve } from 'node:path'
import {
  auditRepoConfigShadowing,
  formatConfigShadowReport,
  resolveDeskRepoRoots,
} from './desk.js'

export type ConfigAuditReport = {
  orgScanConfigPath: string | null
  repos: ReturnType<typeof auditRepoConfigShadowing>[]
}

export function runConfigAudit(options: {
  cwd: string
  scanConfigPath?: string
  parent?: string
  depth?: number
}): ConfigAuditReport {
  const anchor = resolve(options.cwd)
  const scanPath = options.scanConfigPath
    ? resolve(anchor, options.scanConfigPath)
    : undefined

  const { repoRoots, orgScanConfigPath } = resolveDeskRepoRoots(anchor, {
    orgScanConfigPath: scanPath,
    parent: options.parent ? resolve(anchor, options.parent) : undefined,
    depth: options.depth,
  })

  const repos = repoRoots.map((repoRoot) => auditRepoConfigShadowing(repoRoot))
  return { orgScanConfigPath, repos }
}

export { formatConfigShadowReport }