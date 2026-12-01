import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import {
  loadConsumerScopesManifest,
  resolveSiblingInstallPath,
} from '../src/discovery/manifest.js'
import { bundledExampleManifestPath } from '../src/config/paths.js'

describe('resolveSiblingInstallPath', () => {
  it('links when repo consumer-scopes.json maps monorepo package', () => {
    const base = mkdtempSync(join(tmpdir(), 'dr-'))
    const consumer = join(base, 'my-org', 'app')
    const platform = join(base, 'my-org', 'platform-monorepo')
    mkdirSync(join(consumer, 'node_modules/@my-org'), { recursive: true })
    writeFileSync(
      join(consumer, 'package.json'),
      JSON.stringify({ dependencies: { '@my-org/core': '^0.1.0' } }),
    )
    mkdirSync(join(platform, 'packages/core'), { recursive: true })
    writeFileSync(
      join(platform, 'packages/core/package.json'),
      '{"name":"@my-org/core","version":"0.0.0"}',
    )

    const manifestPath = join(consumer, 'consumer-scopes.json')
    writeFileSync(
      manifestPath,
      JSON.stringify({
        scopes: {
          '@my-org': {
            monorepos: [
              {
                id: 'platform-monorepo',
                rootEnv: 'PLATFORM_MONOREPO_ROOT',
                defaultRoot: '../platform-monorepo',
                marker: 'packages/core/package.json',
                packages: { core: 'packages/core' },
              },
            ],
          },
        },
      }),
    )

    const manifest = loadConsumerScopesManifest(manifestPath)
    const path = resolveSiblingInstallPath(
      consumer,
      '@my-org/core',
      manifest,
      { PLATFORM_MONOREPO_ROOT: platform },
    )

    expect(path).toBe(join(platform, 'packages/core'))
  })

  it('example manifest has no real org package names in scopes', () => {
    const manifest = loadConsumerScopesManifest(bundledExampleManifestPath())
    expect(Object.keys(manifest.scopes)).toEqual(['@my-org'])
    expect(manifest.probePackages).toEqual([])
  })
})
