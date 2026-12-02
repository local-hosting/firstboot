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
})