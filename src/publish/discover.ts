import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { listPackageJsonPaths } from '../deps/align.js'
import type { PublishableWorkspace } from '../types/publish.js'

type PkgJson = {
  name?: string
  version?: string
  private?: boolean
  publishConfig?: { registry?: string; access?: 'public' | 'restricted' }
}

export function discoverPublishableWorkspaces(repoRoot: string): PublishableWorkspace[] {
  const paths = listPackageJsonPaths(repoRoot, { includeWorkspaces: true })
  const rootPkg = join(repoRoot, 'package.json')
  const out: PublishableWorkspace[] = []

  for (const pkgPath of paths) {
    if (pkgPath === rootPkg) continue
    let pkg: PkgJson
    try {
      pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as PkgJson
    } catch {
      continue
    }
    const registry = pkg.publishConfig?.registry?.trim()
    if (!registry || !pkg.name || !pkg.version) continue
    const access = pkg.publishConfig?.access === 'public' ? 'public' : 'restricted'
    out.push({
      name: pkg.name,
      dir: dirname(pkgPath),
      version: pkg.version,
      registry,
      access,
      private: pkg.private === true,
    })
  }

  return out.sort((a, b) => a.name.localeCompare(b.name))
}