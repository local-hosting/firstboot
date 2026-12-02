import { describe, expect, it } from 'vitest'

import {
  assertPackageRootFromTargets,
  packageRootFromTargets,
} from '../../src/vite/resolver/discover.js'
import type { PackageExportResolveTarget } from '../../src/vite/resolver/package-export-resolve.js'

const targets: PackageExportResolveTarget[] = [
  { packageName: '@my-org/pkg-a', packageRoot: '/tmp/a' },
  { packageName: '@my-org/pkg-b', packageRoot: '/tmp/b' },
]

describe('packageRootFromTargets', () => {
  it('returns the matching package root', () => {
    expect(packageRootFromTargets(targets, '@my-org/pkg-b')).toBe('/tmp/b')
  })

  it('returns null when the package is not in targets', () => {
    expect(packageRootFromTargets(targets, '@my-org/missing')).toBeNull()
  })
})

describe('assertPackageRootFromTargets', () => {
  it('returns the root when present', () => {
    expect(assertPackageRootFromTargets(targets, '@my-org/pkg-a')).toBe('/tmp/a')
  })

  it('throws when the package is missing from targets', () => {
    expect(() => assertPackageRootFromTargets(targets, '@my-org/missing')).toThrow(
      /Missing @my-org\/missing/,
    )
  })
})