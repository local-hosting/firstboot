import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PublishableWorkspace } from '../types/publish.js'

function workspaceDependencyNames(pkgPath: string, workspaceNames: Set<string>): string[] {
  try {
    const j = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
      dependencies?: Record<string, string>
      devDependencies?: Record<string, string>
      peerDependencies?: Record<string, string>
      optionalDependencies?: Record<string, string>
    }
    const merged = {
      ...j.dependencies,
      ...j.devDependencies,
      ...j.peerDependencies,
      ...j.optionalDependencies,
    }
    const out: string[] = []
    for (const name of Object.keys(merged ?? {})) {
      if (workspaceNames.has(name)) out.push(name)
    }
    return out
  } catch {
    return []
  }
}

/** Topological order — workspace dependencies before dependents. */
export function orderPublishableWorkspaces(
  packages: PublishableWorkspace[],
  explicitOrder?: string[],
): PublishableWorkspace[] {
  const byName = new Map(packages.map((p) => [p.name, p]))

  if (explicitOrder?.length) {
    const ordered: PublishableWorkspace[] = []
    const seen = new Set<string>()
    for (const name of explicitOrder) {
      const hit = byName.get(name)
      if (hit) {
        ordered.push(hit)
        seen.add(name)
      }
    }
    for (const pkg of packages) {
      if (!seen.has(pkg.name)) ordered.push(pkg)
    }
    return ordered
  }

  const names = new Set(packages.map((p) => p.name))
  const remaining = new Map<string, number>()
  const dependents = new Map<string, string[]>()

  for (const pkg of packages) {
    const deps = workspaceDependencyNames(join(pkg.dir, 'package.json'), names)
    remaining.set(pkg.name, deps.length)
    for (const dep of deps) {
      const list = dependents.get(dep) ?? []
      list.push(pkg.name)
      dependents.set(dep, list)
    }
  }

  const queue = packages
    .filter((p) => (remaining.get(p.name) ?? 0) === 0)
    .map((p) => p.name)
    .sort()
  const sorted: string[] = []

  while (queue.length > 0) {
    const current = queue.shift()!
    sorted.push(current)
    for (const child of dependents.get(current) ?? []) {
      const next = (remaining.get(child) ?? 0) - 1
      remaining.set(child, next)
      if (next === 0) {
        queue.push(child)
        queue.sort()
      }
    }
  }

  if (sorted.length !== packages.length) {
    return [...packages].sort((a, b) => a.name.localeCompare(b.name))
  }

  return sorted.map((name) => byName.get(name)!)
}