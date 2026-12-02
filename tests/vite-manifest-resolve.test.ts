import { mkdirSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createConsumerResolveFromManifest } from '../src/vite/manifest-resolve.js'

describe('createConsumerResolveFromManifest', () => {
  it('adds sibling package roots from consumer-scopes + org layout', async () => {
    const desk = await mkdtemp(join(tmpdir(), 'fh-manifest-desk-'))
    const org = join(desk, 'my-org')
    const repoRoot = join(org, 'app')
    const sibling = join(org, 'ui')
    mkdirSync(repoRoot, { recursive: true })
    mkdirSync(sibling, { recursive: true })

    writeFileSync(
      join(sibling, 'package.json'),
      JSON.stringify({
        name: '@my-org/ui',
        version: '1.0.0',
        exports: { '.': { import: './index.js' } },
      }),
    )
    writeFileSync(join(sibling, 'index.js'), 'export const ok = true\n')

    writeFileSync(
      join(repoRoot, 'package.json'),
      JSON.stringify({
        name: 'neutral-app',
        version: '0.0.0',
        dependencies: { '@my-org/ui': '1.0.0' },
      }),
    )

    const manifestPath = join(repoRoot, 'consumer-scopes.json')
    writeFileSync(
      manifestPath,
      JSON.stringify({
        scopes: {
          '@my-org': {},
        },
      }),
    )

    const { targets } = createConsumerResolveFromManifest({
      repoRoot,
      manifestPath,
      scopePattern: /^@my-org\//u,
    })

    const row = targets.find((t) => t.packageName === '@my-org/ui')
    expect(row?.packageRoot).toBe(resolve(sibling))
  })
})
