import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { discoverPublishableWorkspaces } from '../src/publish/discover.js'

describe('discoverPublishableWorkspaces', () => {
  it('finds workspace packages with publishConfig.registry', () => {
    const root = mkdtempSync(join(tmpdir(), 'fh-mono-'))
    mkdirSync(join(root, 'packages', 'a'), { recursive: true })
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({ name: 'root', private: true, workspaces: ['packages/*'] }),
      'utf8',
    )
    writeFileSync(
      join(root, 'packages', 'a', 'package.json'),
      JSON.stringify({
        name: '@my-org/a',
        version: '1.0.0',
        private: true,
        publishConfig: { registry: 'https://npm.pkg.github.com', access: 'restricted' },
      }),
      'utf8',
    )
    mkdirSync(join(root, 'packages', 'skip'), { recursive: true })
    writeFileSync(
      join(root, 'packages', 'skip', 'package.json'),
      JSON.stringify({ name: '@my-org/skip', version: '1.0.0' }),
      'utf8',
    )

    const found = discoverPublishableWorkspaces(root)
    expect(found.map((p) => p.name)).toEqual(['@my-org/a'])
  })
})