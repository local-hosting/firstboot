import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import {
  loadConsumerScopesManifest,
  resolveSiblingInstallPath,
} from '../src/discovery/manifest.js'
import { resolvePackageRootFromOrgLayout } from '../src/discovery/paths.js'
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

  it('falls back to org-folder siblings when scope lists registry only', () => {
    const base = mkdtempSync(join(tmpdir(), 'dr-org-'))
    const consumer = join(base, 'my-org', 'composer')
    const airframe = join(base, 'my-org', 'airframe')
    mkdirSync(consumer, { recursive: true })
    mkdirSync(airframe, { recursive: true })
    writeFileSync(
      join(airframe, 'package.json'),
      JSON.stringify({ name: '@my-org/airframe', version: '0.1.0' }),
    )
    writeFileSync(
      join(consumer, 'package.json'),
      JSON.stringify({ dependencies: { '@my-org/airframe': '^0.1.0' } }),
    )
    writeFileSync(
      join(consumer, 'consumer-scopes.json'),
      JSON.stringify({
        scopes: {
          '@my-org': { registry: 'https://npm.pkg.github.com' },
        },
      }),
    )

    const manifest = loadConsumerScopesManifest(join(consumer, 'consumer-scopes.json'))
    expect(resolveSiblingInstallPath(consumer, '@my-org/airframe', manifest, {})).toBe(
      airframe,
    )
  })

  it('example manifest documents registry-only and monorepo scopes', () => {
    const manifest = loadConsumerScopesManifest(bundledExampleManifestPath())
    expect(Object.keys(manifest.scopes).sort()).toEqual(['@my-org', '@platform'])
    expect(manifest.probePackages).toEqual([])
  })
})

describe('resolvePackageRootFromOrgLayout', () => {
  it('skips workspace roots and resolves packages/<shortName> by package name', () => {
    const base = mkdtempSync(join(tmpdir(), 'dr-nested-'))
    const consumer = join(base, 'my-org', 'composer')
    const platform = join(base, 'my-org', 'platform')
    mkdirSync(consumer, { recursive: true })
    mkdirSync(join(platform, 'packages', 'platform'), { recursive: true })
    writeFileSync(
      join(platform, 'package.json'),
      JSON.stringify({ name: '@my-org/platform-workspace', private: true }),
    )
    writeFileSync(
      join(platform, 'packages', 'platform', 'package.json'),
      JSON.stringify({ name: '@my-org/platform', version: '1.0.0' }),
    )

    expect(resolvePackageRootFromOrgLayout(consumer, '@my-org/platform')).toBe(
      join(platform, 'packages', 'platform'),
    )
  })

  it('finds publish package under packages/* when folder name ≠ shortName', () => {
    const base = mkdtempSync(join(tmpdir(), 'dr-did-'))
    const consumer = join(base, 'my-org', 'composer')
    const did = join(base, 'my-org', 'did')
    mkdirSync(consumer, { recursive: true })
    mkdirSync(join(did, 'packages', 'js'), { recursive: true })
    writeFileSync(
      join(did, 'package.json'),
      JSON.stringify({ name: 'my-org-did-workspace', private: true }),
    )
    writeFileSync(
      join(did, 'packages', 'js', 'package.json'),
      JSON.stringify({ name: '@my-org/did', version: '0.1.0' }),
    )

    expect(resolvePackageRootFromOrgLayout(consumer, '@my-org/did')).toBe(
      join(did, 'packages', 'js'),
    )
  })

  it('walks up from nested packages/* consumers to the org folder', () => {
    const base = mkdtempSync(join(tmpdir(), 'dr-nested-pkg-'))
    const consumer = join(base, 'my-org', 'ui', 'packages', 'ds')
    const airframe = join(base, 'my-org', 'airframe')
    mkdirSync(consumer, { recursive: true })
    mkdirSync(airframe, { recursive: true })
    writeFileSync(
      join(airframe, 'package.json'),
      JSON.stringify({ name: '@my-org/airframe', version: '0.1.0' }),
    )

    expect(resolvePackageRootFromOrgLayout(consumer, '@my-org/airframe')).toBe(airframe)
  })

  it('resolves GHA-style siblings when parent folder is not the npm scope name', () => {
    const base = mkdtempSync(join(tmpdir(), 'dr-gha-'))
    const consumer = join(base, 'spatial-ai', 'spatial-ai', 'spatial-ai')
    const sibling = join(base, 'spatial-ai', 'spatial-ai', 'ai-local')
    mkdirSync(consumer, { recursive: true })
    mkdirSync(sibling, { recursive: true })
    writeFileSync(
      join(sibling, 'package.json'),
      JSON.stringify({ name: '@my-org/ai-local', version: '0.1.0' }),
    )

    expect(resolvePackageRootFromOrgLayout(consumer, '@my-org/ai-local')).toBe(sibling)
  })
})
