import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)

describe('foothold/vite dist exports', () => {
  it('exposes portal resolve APIs from the published vite entry', async () => {
    const pkg = require(join(root, 'package.json')) as {
      exports: Record<string, { import?: string; require?: string }>
    }
    expect(pkg.exports['./vite']?.import).toBe('./dist/vite/index.js')
    expect(pkg.exports['./vite']?.require).toBe('./dist/vite/index.cjs')

    const mod = await import(join(root, 'dist/vite/index.js'))
    expect(typeof mod.createConsumerPortalResolve).toBe('function')
    expect(typeof mod.createConsumerResolveFromConsumerGraph).toBe('function')
    expect(typeof mod.createConsumerResolveFromManifest).toBe('function')
    expect(typeof mod.resolvePackageExport).toBe('function')
    expect(typeof mod.listConsumerGraphPinnedPackages).toBe('function')

    const cjs = require(join(root, 'dist/vite/index.cjs')) as {
      createConsumerPortalResolve?: unknown
    }
    expect(typeof cjs.createConsumerPortalResolve).toBe('function')
  })
})
