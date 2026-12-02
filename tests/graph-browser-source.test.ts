import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { checkBrowserSourceGraph } from '../src/graph/browser-source-graph.js'

function writePkg(pkgDir: string, exports: Record<string, unknown>, files: Record<string, string>) {
  mkdirSync(pkgDir, { recursive: true })
  writeFileSync(
    join(pkgDir, 'package.json'),
    JSON.stringify({ name: '@my-org/pkg', version: '1.0.0', type: 'module', exports }, null, 2),
  )
  for (const [rel, body] of Object.entries(files)) {
    const abs = join(pkgDir, rel)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, body)
  }
}

describe('browser source graph', () => {
  it('flags node: imports reachable from an entry', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-graph-'))
    const src = join(root, 'src')
    mkdirSync(src, { recursive: true })
    writeFileSync(
      join(src, 'entry.browser.ts'),
      `import { readFileSync } from 'node:fs'\nexport const x = 1\n`,
    )
    const violations = checkBrowserSourceGraph([join(src, 'entry.browser.ts')])
    expect(violations.length).toBeGreaterThan(0)
    expect(violations[0]?.reason).toContain('node built-in')
  })

  it('passes a clean relative import tree', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-graph-'))
    const src = join(root, 'src')
    mkdirSync(src, { recursive: true })
    writeFileSync(join(src, 'util.ts'), `export const ok = true\n`)
    writeFileSync(join(src, 'entry.browser.ts'), `import { ok } from './util.js'\nexport { ok }\n`)
    const violations = checkBrowserSourceGraph([join(src, 'entry.browser.ts')])
    expect(violations).toEqual([])
  })

  it('follows package exports browser condition for scoped imports', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-graph-'))
    const src = join(root, 'src')
    const pkgDir = join(root, 'node_modules', '@my-org', 'pkg')
    mkdirSync(src, { recursive: true })
    writePkg(
      pkgDir,
      {
        '.': {
          browser: './browser.js',
          import: './index.js',
        },
      },
      {
        'browser.js': `export const safe = true\n`,
        'index.js': `export * from './crosswalk.js'\n`,
        'crosswalk.js': `import { dirname } from 'node:path'\nexport const x = dirname\n`,
      },
    )
    writeFileSync(
      join(src, 'main.ts'),
      `import { safe } from '@my-org/pkg'\nexport { safe }\n`,
    )
    const violations = checkBrowserSourceGraph([join(src, 'main.ts')], { preferBrowser: true })
    expect(violations).toEqual([])
  })

  it('flags node built-ins when default graph is used and browser is off', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-graph-'))
    const src = join(root, 'src')
    const pkgDir = join(root, 'node_modules', '@my-org', 'pkg')
    mkdirSync(src, { recursive: true })
    writePkg(
      pkgDir,
      {
        '.': {
          browser: './browser.js',
          import: './index.js',
        },
      },
      {
        'browser.js': `export const safe = true\n`,
        'index.js': `export * from './crosswalk.js'\n`,
        'crosswalk.js': `import { dirname } from 'node:path'\nexport const x = dirname\n`,
      },
    )
    writeFileSync(join(src, 'main.ts'), `import { x } from '@my-org/pkg'\nexport { x }\n`)
    const violations = checkBrowserSourceGraph([join(src, 'main.ts')], { preferBrowser: false })
    expect(violations.some((v) => v.reason.includes('node built-in'))).toBe(true)
  })

  it('uses packageRoots for portal siblings without node_modules', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-graph-'))
    const src = join(root, 'src')
    const sibling = join(root, 'packages', 'pkg')
    mkdirSync(src, { recursive: true })
    writePkg(
      sibling,
      {
        '.': {
          browser: './browser.js',
          import: './index.js',
        },
      },
      {
        'browser.js': `export const ok = 1\n`,
        'index.js': `import 'node:fs'\nexport const bad = 1\n`,
      },
    )
    writeFileSync(join(src, 'main.ts'), `import { ok } from '@my-org/pkg'\nexport { ok }\n`)
    const violations = checkBrowserSourceGraph([join(src, 'main.ts')], {
      preferBrowser: true,
      packageRoots: { '@my-org/pkg': sibling },
    })
    expect(violations).toEqual([])
  })
})