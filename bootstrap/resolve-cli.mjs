import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

function unique(paths) {
  const out = []
  const seen = new Set()
  for (const p of paths) {
    if (!p) continue
    const key = resolve(p)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(key)
  }
  return out
}

/** @param {string} repoRoot */
export function resolveFootholdCliPath(repoRoot) {
  const root = resolve(repoRoot)
  const selfDir = dirname(fileURLToPath(import.meta.url))
  const packageRoot = resolve(selfDir, '..')

  const candidates = unique([
    join(root, 'node_modules/foothold/dist/cli.js'),
    process.env.FOOTHOLD_ROOT
      ? join(resolve(process.env.FOOTHOLD_ROOT), 'dist/cli.js')
      : '',
    join(root, '../../westlane/foothold/dist/cli.js'),
    join(root, '../../../westlane/foothold/dist/cli.js'),
    join(root, '../foothold/dist/cli.js'),
    join(packageRoot, 'dist/cli.js'),
  ])

  let dir = root
  for (let i = 0; i < 12; i++) {
    candidates.push(join(dir, 'node_modules/foothold/dist/cli.js'))
    candidates.push(join(dir, 'westlane/foothold/dist/cli.js'))
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }

  for (const cli of candidates) {
    if (existsSync(cli)) return cli
  }
  return null
}