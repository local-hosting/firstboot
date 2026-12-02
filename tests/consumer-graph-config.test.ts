import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { resolveGraphConfigForRepo } from '../src/graph/discover.js'

describe('consumer-graph manifest fields', () => {
  it('merges preferBrowserRootOnly and resolveByPackage from repo graph', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-cg-'))
    writeFileSync(
      join(root, 'consumer-graph.json'),
      JSON.stringify({
        browserEntries: ['src/main.ts'],
        preferBrowser: true,
        preferBrowserRootOnly: false,
        resolveByPackage: {
          '@my-org/pkg': { preferBrowser: true, preferBrowserRootOnly: true },
        },
      }),
    )
    const cfg = resolveGraphConfigForRepo(root, null, null)
    expect(cfg.preferBrowserRootOnly).toBe(false)
    expect(cfg.resolveByPackage?.['@my-org/pkg']?.preferBrowserRootOnly).toBe(true)
  })

  it('fills resolveByPackage for packageRoots when preferBrowser and not overridden', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-cg-defaults-'))
    writeFileSync(
      join(root, 'consumer-graph.json'),
      JSON.stringify({
        preferBrowser: true,
        preferBrowserRootOnly: false,
        packageRoots: {
          '@my-org/locker': '../locker',
          '@my-org/twin': '../twin',
        },
        resolveByPackage: {
          '@my-org/twin': { preferBrowser: true, preferBrowserRootOnly: true },
        },
      }),
    )
    const cfg = resolveGraphConfigForRepo(root, null, null)
    expect(cfg.resolveByPackage['@my-org/locker']).toEqual({
      preferBrowser: true,
      preferBrowserRootOnly: false,
    })
    expect(cfg.resolveByPackage['@my-org/twin']?.preferBrowserRootOnly).toBe(true)
  })

  it('omits check:deps from runnable scripts when a depcruise config is present', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-cg-depcruise-scripts-'))
    const configDir = join(root, 'config')
    mkdirSync(configDir, { recursive: true })
    writeFileSync(join(configDir, 'dependency-cruiser.mjs'), 'export default { forbidden: [] }\n')
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'neutral-app',
        version: '0.0.0',
        scripts: {
          'check:deps': 'dependency-cruiser --config config/dependency-cruiser.mjs .',
          'deps:layers': 'dependency-cruise ledger --config .dependency-cruiser.cjs',
        },
      }),
    )
    writeFileSync(
      join(root, 'consumer-graph.json'),
      JSON.stringify({
        dependencyCruiserConfig: 'config/dependency-cruiser.mjs',
        dependencyCruiserPaths: ['pkg/core'],
      }),
    )
    const cfg = resolveGraphConfigForRepo(root, null, null)
    expect(cfg.dependencyCruiserConfig).toContain('config/dependency-cruiser.mjs')
    expect(cfg.dependencyCruiserPaths).toEqual(['pkg/core'])
    expect(cfg.scripts).not.toContain('check:deps')
    expect(cfg.scripts).toContain('deps:layers')
  })
})