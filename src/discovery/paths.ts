import { existsSync, readdirSync, readFileSync } from 'node:fs'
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

/** npm scope without `@` (e.g. `my-org`); on disk org buckets may use either basename. */
export function orgFolderBasenames(scopeFolder: string): string[] {
  const bare = scopeFolder.startsWith('@') ? scopeFolder.slice(1) : scopeFolder
  return [bare, `@${bare}`]
}

export function matchesOrgFolderBasename(parentBasename: string, scopeFolder: string): boolean {
  if (parentBasename === scopeFolder) return true
  return parentBasename === `@${scopeFolder}`
}

/** Walk parents until a folder named like the npm scope (`my-org` or `@my-org`). */
export function findOrgFolder(
  repoRoot: string,
  scopeFolder: string,
  maxDepth = 6,
): string | null {
  let dir = resolve(repoRoot)
  for (let i = 0; i < maxDepth; i++) {
    const parent = resolve(dir, '..')
    if (matchesOrgFolderBasename(basename(parent), scopeFolder)) return parent
    if (parent === dir) break
    dir = parent
  }
  return null
}

function packageJsonName(dir: string): string | null {
  const pkgPath = join(dir, 'package.json')
  if (!existsSync(pkgPath)) return null
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { name?: string }
    return typeof pkg.name === 'string' ? pkg.name : null
  } catch {
    return null
  }
}

/**
 * Prefer the checkout root when its name matches; else `packages/<shortName>`
 * or any `packages/*` whose package.json name matches (workspace roots ≠ publish name).
 */
export function resolveNamedPackageInCheckout(
  checkoutRoot: string,
  packageName: string,
): string | null {
  if (packageJsonName(checkoutRoot) === packageName) return checkoutRoot

  const parsed = parseScopedPackageName(packageName)
  const packagesDir = join(checkoutRoot, 'packages')
  if (!existsSync(packagesDir)) return null

  if (parsed) {
    const byShort = join(packagesDir, parsed.shortName)
    if (packageJsonName(byShort) === packageName) return byShort
  }

  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const abs = join(packagesDir, entry.name)
    if (packageJsonName(abs) === packageName) return abs
  }
  return null
}

/**
 * Sibling checkout without portal metadata (org-folder layout):
 * - direct neighbor → `../shortName` (desk + CI checkouts into a shared parent)
 * - org folder named like the npm scope → `{org}/{shortName}` (walk-up; `{org}` = `my-org` or `@my-org`)
 * - cross-org → `../../{scope}/shortName` (same org basename variants)
 * Requires package.json `name` to match (skips workspace roots that only host packages/).
 */
export function resolvePackageRootFromOrgLayout(
  repoRoot: string,
  packageName: string,
): string | null {
  const parsed = parseScopedPackageName(packageName)
  if (!parsed) return null

  const scopeFolder = parsed.scope.slice(1)
  const { shortName } = parsed

  // CI org-folder layout: GITHUB_WORKSPACE parent is the repo name, not the npm scope.
  const directSibling = resolveNamedPackageInCheckout(
    resolve(repoRoot, '..', shortName),
    packageName,
  )
  if (directSibling) return directSibling

  const orgFolder = findOrgFolder(repoRoot, scopeFolder)
  if (orgFolder) {
    const hit = resolveNamedPackageInCheckout(join(orgFolder, shortName), packageName)
    if (hit) return hit
  }

  // Cross-org: ../../{scope}/{shortName} (scope folder may be `my-org` or `@my-org`)
  for (const orgBasename of orgFolderBasenames(scopeFolder)) {
    const crossOrg = resolve(repoRoot, '../..', orgBasename, shortName)
    const hit = resolveNamedPackageInCheckout(crossOrg, packageName)
    if (hit) return hit
  }
  return null
}

export function resolveRootFromEnv(env: NodeJS.ProcessEnv, key: string | undefined, defaultRel: string, repoRoot: string): string {
  if (key && env[key]) return resolve(env[key]!)
  return resolve(repoRoot, defaultRel)
}