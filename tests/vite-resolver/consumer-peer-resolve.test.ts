import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import type { Plugin } from 'vite'

import { consumerPeerResolvePlugin } from '../../src/vite/resolver/consumer-peer-resolve.js'

async function resolveConsumerPeer(
  plugin: Plugin,
  source: string,
  importer: string,
): Promise<unknown> {
  const hook = plugin.resolveId
  if (!hook || typeof hook !== 'function') {
    throw new Error('expected resolveId function hook')
  }
  return hook.call({} as never, source, importer, {
    attributes: {},
    isEntry: false,
  })
}

describe('consumerPeerResolvePlugin', () => {
  it('pins peers only for importers under portaled roots', async () => {
    const consumerRoot = mkdtempSync(join(tmpdir(), 'consumer-peer-consumer-'))
    const portalRoot = mkdtempSync(join(tmpdir(), 'consumer-peer-portal-'))
    writeFileSync(join(consumerRoot, 'package.json'), JSON.stringify({ name: 'consumer-fixture' }))
    mkdirSync(join(consumerRoot, 'app'), { recursive: true })
    mkdirSync(join(consumerRoot, 'node_modules/clsx'), { recursive: true })
    writeFileSync(
      join(consumerRoot, 'node_modules/clsx/package.json'),
      JSON.stringify({ name: 'clsx', main: 'index.js' }),
    )
    writeFileSync(join(consumerRoot, 'node_modules/clsx/index.js'), 'export default function clsx() {}')
    writeFileSync(
      join(consumerRoot, 'app/package.json'),
      JSON.stringify({ dependencies: { clsx: '^2.0.0' } }),
    )
    writeFileSync(join(portalRoot, 'Widget.ts'), 'import clsx from "clsx"')

    const plugin = consumerPeerResolvePlugin({
      consumerRoot,
      dependencyManifest: join(consumerRoot, 'app/package.json'),
      portaledPackageRoots: [portalRoot],
    })
    const portaled = await resolveConsumerPeer(plugin, 'clsx', join(portalRoot, 'Widget.ts'))
    expect(portaled).toMatch(/node_modules\/clsx\/index\.js$/)

    expect(
      await resolveConsumerPeer(plugin, 'clsx', join(consumerRoot, 'app/src/main.ts')),
    ).toBeUndefined()
  })

  it('prefers the export import condition over CJS main when pinning', async () => {
    const consumerRoot = mkdtempSync(join(tmpdir(), 'consumer-peer-dual-export-'))
    const portalRoot = mkdtempSync(join(tmpdir(), 'consumer-peer-dual-export-portal-'))
    writeFileSync(join(consumerRoot, 'package.json'), JSON.stringify({ name: 'consumer-fixture', type: 'module' }))
    mkdirSync(join(consumerRoot, 'app'), { recursive: true })
    const pkgRoot = join(consumerRoot, 'node_modules/dual-export')
    mkdirSync(pkgRoot, { recursive: true })
    writeFileSync(
      join(pkgRoot, 'package.json'),
      JSON.stringify({
        name: 'dual-export',
        type: 'module',
        main: 'index.cjs',
        exports: {
          import: './esm.js',
          require: './index.cjs',
        },
      }),
    )
    writeFileSync(join(pkgRoot, 'index.cjs'), 'module.exports = { Cjs: true }')
    writeFileSync(join(pkgRoot, 'esm.js'), 'export const Esm = true')
    writeFileSync(
      join(consumerRoot, 'app/package.json'),
      JSON.stringify({ dependencies: { 'dual-export': '^1.0.0' } }),
    )
    writeFileSync(join(portalRoot, 'Widget.ts'), 'import { Esm } from "dual-export"')

    const plugin = consumerPeerResolvePlugin({
      consumerRoot,
      dependencyManifest: join(consumerRoot, 'app/package.json'),
      portaledPackageRoots: [portalRoot],
    })
    const portaled = await resolveConsumerPeer(plugin, 'dual-export', join(portalRoot, 'Widget.ts'))
    expect(portaled).toMatch(/dual-export\/esm\.js$/)
  })

  it('resolves ESM from built dist when import.meta.resolve is unavailable', async () => {
    const consumerRoot = mkdtempSync(join(tmpdir(), 'consumer-peer-dist-'))
    const portalRoot = mkdtempSync(join(tmpdir(), 'consumer-peer-dist-portal-'))
    writeFileSync(join(consumerRoot, 'package.json'), JSON.stringify({ name: 'consumer-fixture', type: 'module' }))
    mkdirSync(join(consumerRoot, 'app'), { recursive: true })
    const pkgRoot = join(consumerRoot, 'node_modules/dual-export')
    mkdirSync(pkgRoot, { recursive: true })
    writeFileSync(
      join(pkgRoot, 'package.json'),
      JSON.stringify({
        name: 'dual-export',
        type: 'module',
        main: 'index.cjs',
        exports: {
          import: './esm.js',
          require: './index.cjs',
        },
      }),
    )
    writeFileSync(join(pkgRoot, 'index.cjs'), 'module.exports = { Cjs: true }')
    writeFileSync(join(pkgRoot, 'esm.js'), 'export const Esm = true')
    writeFileSync(
      join(consumerRoot, 'app/package.json'),
      JSON.stringify({ dependencies: { 'dual-export': '^1.0.0' } }),
    )

    const { consumerPeerResolvePlugin: fromDist } = await import('../../src/vite/resolver/index.js')
    const plugin = fromDist({
      consumerRoot,
      dependencyManifest: join(consumerRoot, 'app/package.json'),
      portaledPackageRoots: [portalRoot],
    })
    const portaled = await resolveConsumerPeer(plugin, 'dual-export', join(portalRoot, 'Widget.ts'))
    expect(portaled).toMatch(/dual-export\/esm\.js$/)
  })

  it('does not pin vitest for portaled importers', async () => {
    const consumerRoot = mkdtempSync(join(tmpdir(), 'consumer-peer-vitest-'))
    const portalRoot = mkdtempSync(join(tmpdir(), 'consumer-peer-vitest-portal-'))
    writeFileSync(join(consumerRoot, 'package.json'), JSON.stringify({ name: 'consumer-fixture' }))
    mkdirSync(join(consumerRoot, 'app'), { recursive: true })
    writeFileSync(
      join(consumerRoot, 'app/package.json'),
      JSON.stringify({ devDependencies: { vitest: '^4.0.0' } }),
    )

    const plugin = consumerPeerResolvePlugin({
      consumerRoot,
      dependencyManifest: join(consumerRoot, 'app/package.json'),
      portaledPackageRoots: [portalRoot],
    })
    expect(
      await resolveConsumerPeer(plugin, 'vitest', join(portalRoot, 'Widget.ts')),
    ).toBeUndefined()
  })
})