import { mkdirSync, writeFileSync } from 'node:fs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  isRegistryPinnedLocator,
  listDeclaredScopedDeps,
  resolveDeclaredPackageLocator,
} from '../src/discovery/manifest.js'

describe('listDeclaredScopedDeps', () => {
  it('includes scoped yarn resolutions with portal or link locators', () => {
    const root = mkdtempSync(join(tmpdir(), 'fh-deps-'))
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'neutral-app',
        dependencies: { '@my-org/runtime': 'workspace:*' },
        resolutions: {
          '@my-org/widget': 'portal:../widget',
          '@other/pkg': 'link:../../other/pkg',
          '@other/from-npm': 'npm:1.0.0',
          chalk: '5.0.0',
        },
      }),
    )
    expect(listDeclaredScopedDeps(root).sort()).toEqual(
      ['@my-org/runtime', '@my-org/widget', '@other/pkg'].sort(),
    )
  })

  it('resolves locators with resolutions overriding dependencies', () => {
    const root = mkdtempSync(join(tmpdir(), 'fh-loc-'))
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'neutral-app',
        dependencies: { '@my-org/runtime': 'npm:1.0.0' },
        resolutions: { '@my-org/runtime': 'portal:../runtime' },
      }),
    )
    expect(resolveDeclaredPackageLocator(root, '@my-org/runtime')).toBe('portal:../runtime')
    expect(isRegistryPinnedLocator('npm:1.0.0')).toBe(true)
    expect(isRegistryPinnedLocator('portal:../x')).toBe(false)
  })
})