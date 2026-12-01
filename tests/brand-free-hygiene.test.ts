import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { packageRootDir } from '../src/config/paths.js'
import { findUnexpectedScopeSlugs } from './lib/placeholder-scopes.js'

const SKIP_REL = new Set(['tests/lib/placeholder-scopes.ts', 'tests/brand-free-hygiene.test.ts'])

function walkSourceFiles(dir: string, root: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name)
    const rel = relative(root, abs).replace(/\\/g, '/')
    if (rel.startsWith('dist/') || rel.includes('/node_modules/')) continue
    const st = statSync(abs)
    if (st.isDirectory()) {
      walkSourceFiles(abs, root, out)
      continue
    }
    if (!/\.(ts|tsx|mjs|json|yaml|yml)$/.test(name)) continue
    if (SKIP_REL.has(rel)) continue
    out.push(rel)
  }
}

describe('brand-free hygiene', () => {
  it('src/ and tests/ use allowlisted placeholder scopes only', () => {
    const root = packageRootDir()
    const files: string[] = []
    for (const top of ['src', 'tests'] as const) {
      const dir = join(root, top)
      if (existsSync(dir)) walkSourceFiles(dir, root, files)
    }

    for (const rel of files) {
      const text = readFileSync(join(root, rel), 'utf8')
      const unexpected = findUnexpectedScopeSlugs(text)
      expect(unexpected, `${rel} uses non-placeholder scopes: ${unexpected.join(', ')}`).toEqual([])
    }
  })

})