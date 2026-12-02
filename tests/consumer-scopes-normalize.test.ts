import { describe, expect, it } from 'vitest'
import {
  mergeScopeCheckoutRoots,
  normalizeConsumerScopesManifest,
  scopeHasLocalInstallHints,
} from '../src/discovery/normalize-scopes.js'
import type { ScopeConfig } from '../src/types/consumer-scopes.js'

describe('normalizeConsumerScopesManifest', () => {
  it('maps legacy monorepos to checkouts', () => {
    const out = normalizeConsumerScopesManifest({
      scopes: {
        '@platform': {
          registry: 'https://npm.pkg.github.com',
          monorepos: [
            {
              id: 'platform',
              defaultRoot: '../platform',
              marker: 'package.json',
              packages: { core: 'packages/core' },
            },
          ],
        },
      },
    })
    const scope = out.scopes['@platform']!
    expect(scope.monorepos).toBeUndefined()
    expect(scope.checkouts).toHaveLength(1)
    expect(scope.checkouts![0]!.id).toBe('platform')
    expect(scope.checkouts![0]!.packages).toEqual({ core: 'packages/core' })
  })

  it('prefers checkouts over monorepos when ids collide', () => {
    const out = normalizeConsumerScopesManifest({
      scopes: {
        '@my-org': {
          checkouts: [{ id: 'a', defaultRoot: '../from-checkouts' }],
          monorepos: [{ id: 'a', defaultRoot: '../from-monorepos' }],
        },
      },
    })
    expect(out.scopes['@my-org']!.checkouts![0]!.defaultRoot).toBe('../from-checkouts')
  })

  it('preserves deskRoot for sibling-repo desks', () => {
    const out = normalizeConsumerScopesManifest({
      scopes: {
        '@product': {
          registry: 'https://npm.pkg.github.com',
          deskRoot: {
            id: 'product-desk',
            rootEnv: 'PRODUCT_DESK_ROOT',
            defaultRoot: '..',
            marker: 'app/package.json',
          },
        },
      },
    })
    expect(out.scopes['@product']!.deskRoot?.id).toBe('product-desk')
  })
})

describe('mergeScopeCheckoutRoots', () => {
  it('returns checkouts then legacy monorepos without duplicate ids', () => {
    const merged = mergeScopeCheckoutRoots({
      checkouts: [{ id: 'keep', defaultRoot: '../a' }],
      monorepos: [
        { id: 'keep', defaultRoot: '../b' },
        { id: 'legacy', defaultRoot: '../c' },
      ],
    } as ScopeConfig)
    expect(merged.map((c) => c.id).sort()).toEqual(['keep', 'legacy'])
    expect(merged.find((c) => c.id === 'keep')!.defaultRoot).toBe('../a')
  })
})

describe('scopeHasLocalInstallHints', () => {
  it('includes deskRoot and checkouts', () => {
    expect(scopeHasLocalInstallHints({ registry: 'https://registry.npmjs.org' })).toBe(false)
    expect(
      scopeHasLocalInstallHints({
        deskRoot: { id: 'd', defaultRoot: '..' },
      }),
    ).toBe(true)
    expect(
      scopeHasLocalInstallHints({
        checkouts: [{ id: 'c', defaultRoot: '../x' }],
      }),
    ).toBe(true)
  })
})