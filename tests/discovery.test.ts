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
            checkouts: [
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

  it('does not org-layout portal when scope registry is registry.npmjs.org', () => {
    const base = mkdtempSync(join(tmpdir(), 'dr-npmjs-scope-'))
    const consumer = join(base, 'my-org', 'app')
    const widget = join(base, 'my-org', 'widget')
    mkdirSync(consumer, { recursive: true })
    mkdirSync(widget, { recursive: true })
    writeFileSync(
      join(widget, 'package.json'),
      JSON.stringify({ name: '@my-org/widget', version: '0.1.0' }),
    )
    writeFileSync(
      join(consumer, 'consumer-scopes.json'),
      JSON.stringify({
        scopes: {
          '@my-org': { registry: 'https://registry.npmjs.org' },
        },
      }),
    )

    const manifest = loadConsumerScopesManifest(join(consumer, 'consumer-scopes.json'))
    expect(resolveSiblingInstallPath(consumer, '@my-org/widget', manifest, {})).toBeNull()
  })

  it('honors package siblingInstall false before org-folder sibling fallback', () => {
    const base = mkdtempSync(join(tmpdir(), 'dr-sibling-off-'))
    const consumer = join(base, 'my-org', 'app')
    const worker = join(base, 'my-org', 'worker')
    mkdirSync(consumer, { recursive: true })
    mkdirSync(worker, { recursive: true })
    writeFileSync(
      join(worker, 'package.json'),
      JSON.stringify({ name: '@my-org/worker', version: '0.1.0' }),
    )
    writeFileSync(
      join(consumer, 'consumer-scopes.json'),
      JSON.stringify({
        scopes: {
          '@my-org': {
            registry: 'https://npm.pkg.github.com',
            packages: {
              worker: { siblingInstall: false },
            },
          },
        },
      }),
    )
    const manifest = loadConsumerScopesManifest(join(consumer, 'consumer-scopes.json'))
    expect(resolveSiblingInstallPath(consumer, '@my-org/worker', manifest, {})).toBeNull()
  })

  it('honors package skipEnv before org-folder sibling fallback', () => {
    const base = mkdtempSync(join(tmpdir(), 'dr-skip-env-'))
    const consumer = join(base, 'my-org', 'app')
    const worker = join(base, 'my-org', 'worker')
    mkdirSync(consumer, { recursive: true })
    mkdirSync(worker, { recursive: true })
    writeFileSync(
      join(worker, 'package.json'),
      JSON.stringify({ name: '@my-org/worker', version: '0.1.0' }),
    )
    writeFileSync(
      join(consumer, 'consumer-scopes.json'),
      JSON.stringify({
        scopes: {
          '@my-org': {
            registry: 'https://npm.pkg.github.com',
            packages: {
              worker: {
                skipEnv: 'SKIP_MY_ORG_WORKER',
              },
            },
          },
        },
      }),
    )
    const manifest = loadConsumerScopesManifest(join(consumer, 'consumer-scopes.json'))
    expect(resolveSiblingInstallPath(consumer, '@my-org/worker', manifest, {})).toBe(worker)
    expect(
      resolveSiblingInstallPath(consumer, '@my-org/worker', manifest, { SKIP_MY_ORG_WORKER: '1' }),
    ).toBeNull()
  })

  it('falls back to org-folder siblings when scope lists registry only', () => {
    const base = mkdtempSync(join(tmpdir(), 'dr-org-'))
    const consumer = join(base, 'my-org', 'app')
    const widget = join(base, 'my-org', 'widget')
    mkdirSync(consumer, { recursive: true })
    mkdirSync(widget, { recursive: true })
    writeFileSync(
      join(widget, 'package.json'),
      JSON.stringify({ name: '@my-org/widget', version: '0.1.0' }),
    )
    writeFileSync(
      join(consumer, 'package.json'),
      JSON.stringify({ dependencies: { '@my-org/widget': '^0.1.0' } }),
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
    expect(resolveSiblingInstallPath(consumer, '@my-org/widget', manifest, {})).toBe(widget)
  })

  it('falls back when org bucket uses @scope basename on disk', () => {
    const base = mkdtempSync(join(tmpdir(), 'dr-org-at-'))
    const consumer = join(base, '@my-org', 'app')
    const core = join(base, '@my-org', 'core')
    mkdirSync(consumer, { recursive: true })
    mkdirSync(core, { recursive: true })
    writeFileSync(
      join(core, 'package.json'),
      JSON.stringify({ name: '@my-org/core', version: '0.1.0' }),
    )
    writeFileSync(
      join(consumer, 'package.json'),
      JSON.stringify({ dependencies: { '@my-org/core': '^0.1.0' } }),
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
    expect(resolvePackageRootFromOrgLayout(consumer, '@my-org/core')).toBe(core)
    expect(resolveSiblingInstallPath(consumer, '@my-org/core', manifest, {})).toBe(core)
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
    const consumer = join(base, 'my-org', 'app')
    const format = join(base, 'my-org', 'format')
    mkdirSync(consumer, { recursive: true })
    mkdirSync(join(format, 'packages', 'format'), { recursive: true })
    writeFileSync(
      join(format, 'package.json'),
      JSON.stringify({ name: '@my-org/format-workspace', private: true }),
    )
    writeFileSync(
      join(format, 'packages', 'format', 'package.json'),
      JSON.stringify({ name: '@my-org/format', version: '1.0.0' }),
    )

    expect(resolvePackageRootFromOrgLayout(consumer, '@my-org/format')).toBe(
      join(format, 'packages', 'format'),
    )
  })

  it('finds publish package under packages/* when folder name ≠ shortName', () => {
    const base = mkdtempSync(join(tmpdir(), 'dr-legacy-'))
    const consumer = join(base, 'my-org', 'app')
    const legacy = join(base, 'my-org', 'legacy')
    mkdirSync(consumer, { recursive: true })
    mkdirSync(join(legacy, 'packages', 'js'), { recursive: true })
    writeFileSync(
      join(legacy, 'package.json'),
      JSON.stringify({ name: 'my-org-legacy-workspace', private: true }),
    )
    writeFileSync(
      join(legacy, 'packages', 'js', 'package.json'),
      JSON.stringify({ name: '@my-org/legacy', version: '0.1.0' }),
    )

    expect(resolvePackageRootFromOrgLayout(consumer, '@my-org/legacy')).toBe(
      join(legacy, 'packages', 'js'),
    )
  })

  it('walks up from nested packages/* consumers to the org folder', () => {
    const base = mkdtempSync(join(tmpdir(), 'dr-nested-pkg-'))
    const consumer = join(base, 'my-org', 'ui', 'packages', 'ds')
    const widget = join(base, 'my-org', 'widget')
    mkdirSync(consumer, { recursive: true })
    mkdirSync(widget, { recursive: true })
    writeFileSync(
      join(widget, 'package.json'),
      JSON.stringify({ name: '@my-org/widget', version: '0.1.0' }),
    )

    expect(resolvePackageRootFromOrgLayout(consumer, '@my-org/widget')).toBe(widget)
  })

  it('resolves cross-org checkout when org bucket is `@my-org` on disk', () => {
    const base = mkdtempSync(join(tmpdir(), 'dr-cross-at-'))
    const consumer = join(base, 'other-vendor', 'app')
    const core = join(base, '@my-org', 'core')
    mkdirSync(consumer, { recursive: true })
    mkdirSync(core, { recursive: true })
    writeFileSync(
      join(core, 'package.json'),
      JSON.stringify({ name: '@my-org/core', version: '0.1.0' }),
    )

    expect(resolvePackageRootFromOrgLayout(consumer, '@my-org/core')).toBe(core)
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