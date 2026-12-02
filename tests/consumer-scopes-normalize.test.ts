import { describe, expect, it } from 'vitest'
import {
  mergeScopeCheckoutRoots,
  normalizeConsumerScopesManifest,
  scopeHasLocalInstallHints,
} from '../src/discovery/normalize-scopes.js'

describe('normalizeConsumerScopesManifest', () => {
  it('keeps checkouts as declared', () => {
    const out = normalizeConsumerScopesManifest({
      scopes: {
        '@platform': {
          registry: 'https://npm.pkg.github.com',
          checkouts: [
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
    expect(scope.checkouts).toHaveLength(1)
    expect(scope.checkouts![0]!.id).toBe('platform')
    expect(scope.checkouts![0]!.packages).toEqual({ core: 'packages/core' })
  })

  it('rejects retired monorepos key', () => {
    expect(() =>
      normalizeConsumerScopesManifest({
        scopes: {
          '@my-org': {
            monorepos: [{ id: 'a', defaultRoot: '../from-monorepos' }],
          } as never,
        },
      }),
    ).toThrow(/monorepos/)
  })

  it('rejects retired discoverPackages key', () => {
    expect(() =>
      normalizeConsumerScopesManifest({
        scopes: {
          '@my-org': {
            checkouts: [
              {
                id: 'a',
                defaultRoot: '../a',
                discoverPackages: true,
              } as never,
            ],
          },
        },
      }),
    ).toThrow(/discoverPackages/)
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
  it('returns checkouts only', () => {
    const merged = mergeScopeCheckoutRoots({
      checkouts: [
        { id: 'keep', defaultRoot: '../a' },
        { id: 'other', defaultRoot: '../c' },
      ],
    })
    expect(merged.map((c) => c.id)).toEqual(['keep', 'other'])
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
