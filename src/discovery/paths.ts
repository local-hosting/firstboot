import { existsSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'

export function parseScopedPackageName(
  packageName: string,
): { scope: string; shortName: string } | null {
  const match = packageName.match(/^@([^/]+)\/([^/]+)$/)
  if (!match) return null
  return { scope: `@${match[1]}`, shortName: match[2] }
}

export function consumerOrgFolderName(repoRoot: string): string {
  return basename(resolve(repoRoot, '..'))
}

/** Sibling checkout without portal metadata (org-folder layout). */
export function resolvePackageRootFromOrgLayout(
  repoRoot: string,
  packageName: string,
): string | null {
  const parsed = parseScopedPackageName(packageName)
  if (!parsed) return null

  const scopeFolder = parsed.scope.slice(1)
  const { shortName } = parsed
  const sameOrg = resolve(repoRoot, '..', shortName)
  if (consumerOrgFolderName(repoRoot) === scopeFolder && existsSync(join(sameOrg, 'package.json'))) {
    return sameOrg
  }

  const crossOrg = resolve(repoRoot, '../..', scopeFolder, shortName)
  if (existsSync(join(crossOrg, 'package.json'))) {
    return crossOrg
  }

  const nested = join(crossOrg, 'packages', shortName)
  if (existsSync(join(nested, 'package.json'))) {
    return nested
  }

  return null
}

export function resolveRootFromEnv(env: NodeJS.ProcessEnv, key: string | undefined, defaultRel: string, repoRoot: string): string {
  if (key && env[key]) return resolve(env[key]!)
  return resolve(repoRoot, defaultRel)
}