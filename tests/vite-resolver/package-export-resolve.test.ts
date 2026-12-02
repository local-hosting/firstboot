import { mkdirSync, writeFileSync } from 'node:fs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import { resolvePackageExport } from '../../src/vite/resolver/package-export-resolve.js'

describe('resolvePackageExport', () => {
  it('reads subpath from package.json exports', () => {
    const root = mkdtempSync(join(tmpdir(), 'vite-resolver-export-'))
    mkdirSync(join(root, 'dist'), { recursive: true })
    writeFileSync(join(root, 'dist', 'entry.js'), 'export {}')
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        name: '@my-org/pkg',
        exports: {
          '.': './dist/entry.js',
          './widget': { import: './dist/entry.js' },
        },
      }),
    )

    expect(
      resolvePackageExport(
        { packageName: '@my-org/pkg', packageRoot: root },
        '@my-org/pkg/widget',
      ),
    ).toBe(resolve(root, 'dist/entry.js'))
  })

  it('prefers source over import when both are declared (portal dev default)', () => {
    const root = mkdtempSync(join(tmpdir(), 'vite-resolver-source-'))
    mkdirSync(join(root, 'src'), { recursive: true })
    writeFileSync(join(root, 'src', 'widget.ts'), 'export {}')
    mkdirSync(join(root, 'dist'), { recursive: true })
    writeFileSync(join(root, 'dist', 'entry.js'), 'export {}')
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        name: '@my-org/pkg',
        exports: {
          './widget': { source: './src/widget.ts', import: './dist/entry.js' },
        },
      }),
    )

    expect(
      resolvePackageExport({ packageName: '@my-org/pkg', packageRoot: root }, '@my-org/pkg/widget'),
    ).toBe(resolve(root, 'src/widget.ts'))
  })

  it('prefers development over import when source is absent (portal dev)', () => {
    const root = mkdtempSync(join(tmpdir(), 'vite-resolver-dev-'))
    mkdirSync(join(root, 'src'), { recursive: true })
    writeFileSync(join(root, 'src', 'dev.ts'), 'export {}')
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        name: '@my-org/pkg',
        exports: {
          '.': { development: './src/dev.ts', import: './dist/dev.js' },
        },
      }),
    )

    expect(
      resolvePackageExport({ packageName: '@my-org/pkg', packageRoot: root }, '@my-org/pkg'),
    ).toBe(resolve(root, 'src/dev.ts'))
  })

  it('picks nested browser condition when preferBrowser', () => {
    const root = mkdtempSync(join(tmpdir(), 'vite-resolver-browser-nested-'))
    mkdirSync(join(root, 'dist', 'src'), { recursive: true })
    writeFileSync(join(root, 'dist/src/browser.js'), 'export {}')
    writeFileSync(join(root, 'dist/src/index.js'), 'export {}')
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        name: '@my-org/logger',
        exports: {
          '.': {
            browser: { import: './dist/src/browser.js' },
            import: './dist/src/index.js',
          },
        },
      }),
    )

    expect(
      resolvePackageExport(
        {
          packageName: '@my-org/logger',
          packageRoot: root,
          resolve: { preferBrowser: true },
        },
        '@my-org/logger',
      ),
    ).toBe(resolve(root, 'dist/src/browser.js'))
  })

  it('preferBrowserRootOnly applies browser only on the package root subpath', () => {
    const root = mkdtempSync(join(tmpdir(), 'vite-resolver-browser-root-only-'))
    mkdirSync(join(root, 'dist'), { recursive: true })
    writeFileSync(join(root, 'dist/browser.js'), 'export {}')
    writeFileSync(join(root, 'dist/index.js'), 'export {}')
    writeFileSync(join(root, 'dist/bridge.js'), 'export {}')
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        name: '@my-org/pkg',
        exports: {
          '.': {
            browser: './dist/browser.js',
            import: './dist/index.js',
          },
          './bridge': {
            import: './dist/bridge.js',
          },
        },
      }),
    )

    const target = {
      packageName: '@my-org/pkg',
      packageRoot: root,
      resolve: { preferBrowser: true, preferBrowserRootOnly: true },
    } as const

    expect(resolvePackageExport(target, '@my-org/pkg')).toBe(resolve(root, 'dist/browser.js'))
    expect(resolvePackageExport(target, '@my-org/pkg/bridge')).toBe(resolve(root, 'dist/bridge.js'))
  })

  it('preferBrowserRootOnly still picks browser subpaths that declare browser in exports', () => {
    const root = mkdtempSync(join(tmpdir(), 'vite-resolver-browser-subpath-'))
    mkdirSync(join(root, 'dist/character'), { recursive: true })
    writeFileSync(join(root, 'dist/character/browser.js'), 'export {}')
    writeFileSync(join(root, 'dist/character/index.js'), 'export {}')
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        name: '@my-org/pkg',
        exports: {
          '.': { browser: './dist/browser.js', import: './dist/index.js' },
          './character': {
            browser: './dist/character/browser.js',
            import: './dist/character/index.js',
          },
        },
      }),
    )
    writeFileSync(join(root, 'dist/browser.js'), 'export {}')
    writeFileSync(join(root, 'dist/index.js'), 'export {}')

    const target = {
      packageName: '@my-org/pkg',
      packageRoot: root,
      resolve: { preferBrowser: true, preferBrowserRootOnly: true },
    } as const

    expect(resolvePackageExport(target, '@my-org/pkg/character')).toBe(
      resolve(root, 'dist/character/browser.js'),
    )
  })

  it('expands export map wildcards in conditional entries', () => {
    const root = mkdtempSync(join(tmpdir(), 'vite-resolver-wildcard-'))
    mkdirSync(join(root, 'core'), { recursive: true })
    writeFileSync(join(root, 'core', 'nested-module.ts'), 'export {}')
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        name: '@my-org/reactive-kit',
        exports: {
          './core/*': { import: './core/*.ts', default: './core/*.ts' },
        },
      }),
    )

    expect(
      resolvePackageExport(
        { packageName: '@my-org/reactive-kit', packageRoot: root },
        '@my-org/reactive-kit/core/nested-module',
      ),
    ).toBe(resolve(root, 'core/nested-module.ts'))
  })

  it('follows export map subpath redirects (string re-exports)', () => {
    const root = mkdtempSync(join(tmpdir(), 'vite-resolver-redirect-'))
    mkdirSync(join(root, 'src'), { recursive: true })
    writeFileSync(join(root, 'src', 'path-proxy.ts'), 'export {}')
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        name: '@my-org/pkg',
        exports: {
          './utils/config/path-proxy': './core/config/path-proxy',
          './core/config/path-proxy': {
            source: './src/path-proxy.ts',
            import: './dist/path-proxy.js',
          },
        },
      }),
    )

    expect(
      resolvePackageExport(
        { packageName: '@my-org/pkg', packageRoot: root },
        '@my-org/pkg/utils/config/path-proxy',
      ),
    ).toBe(resolve(root, 'src/path-proxy.ts'))
  })

  it('resolves nested import.default export maps (clsx)', () => {
    const root = mkdtempSync(join(tmpdir(), 'vite-resolver-clsx-export-'))
    mkdirSync(join(root, 'dist'), { recursive: true })
    writeFileSync(join(root, 'dist/clsx.mjs'), 'export default function clsx() {}')
    writeFileSync(join(root, 'dist/clsx.js'), 'module.exports = function clsx() {}')
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'clsx',
        exports: {
          '.': {
            import: { types: './clsx.d.mts', default: './dist/clsx.mjs' },
            default: { types: './clsx.d.ts', default: './dist/clsx.js' },
          },
        },
      }),
    )

    expect(
      resolvePackageExport(
        { packageName: 'clsx', packageRoot: root, resolve: { preferBuilt: true } },
        'clsx',
      ),
    ).toBe(resolve(root, 'dist/clsx.mjs'))
  })

  it('resolves root import/require condition maps without an explicit "." key', () => {
    const root = mkdtempSync(join(tmpdir(), 'vite-resolver-root-conditions-'))
    mkdirSync(join(root, 'dist'), { recursive: true })
    writeFileSync(join(root, 'dist/headlessui.esm.js'), 'export const Combobox = true')
    writeFileSync(join(root, 'dist/index.cjs'), 'module.exports = {}')
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        name: '@my-org/headless-ui',
        exports: {
          types: { import: './dist/index.d.ts', require: './dist/index.d.cts' },
          import: './dist/headlessui.esm.js',
          require: './dist/index.cjs',
        },
      }),
    )

    expect(
      resolvePackageExport(
        { packageName: '@my-org/headless-ui', packageRoot: root, resolve: { preferBuilt: true } },
        '@my-org/headless-ui',
      ),
    ).toBe(resolve(root, 'dist/headlessui.esm.js'))
  })

  it('honors skipSpecifiers', () => {
    const root = mkdtempSync(join(tmpdir(), 'vite-resolver-skip-'))
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({ name: '@my-org/pkg', exports: { '.': './index.js' } }),
    )
    writeFileSync(join(root, 'index.js'), '')

    expect(
      resolvePackageExport(
        { packageName: '@my-org/pkg', packageRoot: root },
        '@my-org/pkg',
        new Set(['@my-org/pkg']),
      ),
    ).toBeNull()
  })
})