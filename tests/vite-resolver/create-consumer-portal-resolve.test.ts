import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import {tmpdir} from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { createConsumerPortalResolve, discoverPortaledPackageExportTargets } from '../../src/vite/resolver/index.js'

describe('createConsumerPortalResolve', () => {
  it('returns matching vite and esbuild plugin names from one discovery pass', () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'vite-resolver-consumer-'))
    writeFileSync(
      join(repoRoot, 'package.json'),
      JSON.stringify({
        dependencies: {
          '@my-org/pkg-a': 'portal:../my-org/pkg-a',
        },
      }),
    )

    const { targets, vitePlugin, esbuildPlugin } = createConsumerPortalResolve(repoRoot, {
      scopePattern: /^@my-org\/[^/]+$/u,
      name: 'test-portal-resolve',
    })

    expect(targets.length).toBeGreaterThanOrEqual(0)
    expect(vitePlugin.name).toBe('test-portal-resolve')
    expect(esbuildPlugin.name).toBe('test-portal-resolve-esbuild')
  })

  it('does not duplicate targets when extraTargets pins a portaled package', () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'vite-resolver-extra-pin-'))
    const sibling = join(repoRoot, 'sibling', 'pkg-a')
    mkdirSync(sibling, { recursive: true })
    writeFileSync(
      join(repoRoot, 'package.json'),
      JSON.stringify({
        dependencies: {
          '@my-org/pkg-a': 'portal:./sibling/pkg-a',
        },
      }),
    )
    writeFileSync(join(sibling, 'package.json'), JSON.stringify({ name: '@my-org/pkg-a' }))
    const extraTargets = [{ packageName: '@my-org/pkg-a', packageRoot: sibling }]
    const targets = discoverPortaledPackageExportTargets(repoRoot, {
      scopePattern: /^@my-org\//u,
      extraTargets,
    })
    expect(targets.filter((t) => t.packageName === '@my-org/pkg-a')).toHaveLength(1)
    expect(targets[0]?.packageRoot).toBe(sibling)
  })
})