import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import {
  createConsumerResolveFromConsumerGraph,
  listConsumerGraphPinnedPackages,
} from '../src/vite/consumer-graph-resolve.js'

describe('createConsumerResolveFromConsumerGraph', () => {
  it('lists packageRoots keys for consumer peer exclusions', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-vite-cg-pin-'))
    const configDir = join(root, 'config')
    mkdirSync(configDir, { recursive: true })
    writeFileSync(
      join(configDir, 'consumer-graph.json'),
      JSON.stringify({
        packageRoots: {
          '@my-org/pkg': 'packages/pkg',
          '@other/twin': '../other/twin',
        },
      }),
    )
    expect(
      listConsumerGraphPinnedPackages(root, join(configDir, 'consumer-graph.json')).sort(),
    ).toEqual(['@my-org/pkg', '@other/twin'].sort())
  })

  it('reads resolveByPackage from config/consumer-graph.json', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-vite-cg-'))
    const configDir = join(root, 'config')
    mkdirSync(configDir, { recursive: true })
    const pkgDir = join(root, 'packages', 'pkg')
    mkdirSync(pkgDir, { recursive: true })
    writeFileSync(
      join(pkgDir, 'package.json'),
      JSON.stringify({
        name: '@my-org/pkg',
        version: '1.0.0',
        exports: { '.': { browser: './browser.js', import: './index.js' } },
      }),
    )
    writeFileSync(join(pkgDir, 'browser.js'), 'export const ok = true\n')
    writeFileSync(
      join(configDir, 'consumer-graph.json'),
      JSON.stringify({
        resolveByPackage: {
          '@my-org/pkg': { preferBrowser: true, preferBrowserRootOnly: true },
        },
        packageRoots: {
          '@my-org/pkg': 'packages/pkg',
        },
      }),
    )
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'neutral-app',
        version: '0.0.0',
        dependencies: { '@my-org/pkg': '1.0.0' },
      }),
    )
    const { targets } = createConsumerResolveFromConsumerGraph({
      repoRoot: root,
      graphManifestPath: join(configDir, 'consumer-graph.json'),
      scopePattern: /^@my-org\//u,
    })
    const row = targets.find((t) => t.packageName === '@my-org/pkg')
    expect(row?.resolve?.preferBrowser).toBe(true)
    expect(row?.resolve?.preferBrowserRootOnly).toBe(true)
  })
})