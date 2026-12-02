import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { packageRootDir } from '../src/config/paths.js'

const NEEDLE = '@westlane/vite-resolver'
const SKIP_REL = new Set(['tests/no-westlane-vite-resolver-needle.test.ts'])

function walk(dir: string, root: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name)
    const rel = relative(root, abs).replace(/\\/g, '/')
    if (rel.startsWith('dist/') || rel.includes('/node_modules/') || rel.startsWith('.git/')) {
      continue
    }
    const st = statSync(abs)
    if (st.isDirectory()) {
      walk(abs, root, out)
      continue
    }
    if (!/\.(ts|tsx|mjs|js|json|yml|yaml|md|sh)$/.test(name)) continue
    if (SKIP_REL.has(rel)) continue
    out.push(rel)
  }
}

describe('no @westlane/vite-resolver needle', () => {
  it('keeps the retired package id out of sources and package metadata', () => {
    const root = packageRootDir()
    const files: string[] = []
    for (const top of ['src', 'tests', '.github'] as const) {
      const dir = join(root, top)
      if (existsSync(dir)) walk(dir, root, files)
    }
    for (const name of ['package.json', 'README.md', 'AGENTS.md'] as const) {
      if (existsSync(join(root, name))) files.push(name)
    }

    const hits: string[] = []
    for (const rel of files) {
      const text = readFileSync(join(root, rel), 'utf8')
      if (text.includes(NEEDLE)) hits.push(rel)
    }
    expect(hits, `retire ${NEEDLE}; found in: ${hits.join(', ')}`).toEqual([])
  })
})
