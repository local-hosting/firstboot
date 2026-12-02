import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DepAlignChange, DependencyPolicyManifest } from '../types/dependency-policy.js'

const DEFAULT_RELATIVE_PATH = join('scripts', 'consumer-npm-resolutions.json')

function consumerNpmResolutionsPath(repoRoot: string): string {
  return join(repoRoot, DEFAULT_RELATIVE_PATH)
}

/** Merge desk `consumerNpmResolutions` into `scripts/consumer-npm-resolutions.json` when present. */
export function alignConsumerNpmResolutionsFile(
  repoRoot: string,
  policy: DependencyPolicyManifest,
  options: { write?: boolean } = {},
): DepAlignChange[] {
  const pins = policy.consumerNpmResolutions
  if (!pins || Object.keys(pins).length === 0) return []

  const filePath = consumerNpmResolutionsPath(repoRoot)
  if (!existsSync(filePath)) return []

  const before = JSON.parse(readFileSync(filePath, 'utf8')) as Record<string, string>
  const after: Record<string, string> = { ...before }
  const changes: DepAlignChange[] = []

  for (const [pkg, spec] of Object.entries(pins)) {
    const next = spec.startsWith('npm:') ? spec : `npm:${spec}`
    if (after[pkg] === next) continue
    changes.push({
      file: filePath,
      block: 'resolutions',
      package: pkg,
      before: after[pkg] ?? '(missing)',
      after: next,
    })
    after[pkg] = next
  }

  if (options.write && changes.length > 0) {
    writeFileSync(filePath, `${JSON.stringify(after, null, 2)}\n`)
  }

  return changes
}