import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export function resolveFootholdSelfRoot(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const root = resolve(repoRoot)
  const candidates: string[] = []
  if (env.FOOTHOLD_ROOT) {
    candidates.push(resolve(env.FOOTHOLD_ROOT))
  }
  candidates.push(
    join(root, '../../westlane/foothold'),
    join(root, '../../../westlane/foothold'),
    join(root, '../foothold'),
  )

  let dir = root
  for (let i = 0; i < 10; i++) {
    candidates.push(join(dir, 'westlane/foothold'))
    const parent = resolve(dir, '..')
    if (parent === dir) break
    dir = parent
  }

  const seen = new Set<string>()
  for (const candidate of candidates) {
    const key = resolve(candidate)
    if (seen.has(key)) continue
    seen.add(key)
    const pkgPath = join(key, 'package.json')
    if (!existsSync(pkgPath)) continue
    try {
      const name = JSON.parse(readFileSync(pkgPath, 'utf8')) as { name?: string }
      if (name.name === 'foothold') return key
    } catch {
      continue
    }
  }
  return null
}