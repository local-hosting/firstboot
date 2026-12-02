import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { orderPublishableWorkspaces } from '../src/publish/order.js'
import type { PublishableWorkspace } from '../src/types/publish.js'

function pkg(name: string, deps: string[]): PublishableWorkspace {
  const dir = mkdtempSync(join(tmpdir(), 'fh-pkg-'))
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({
      name,
      dependencies: Object.fromEntries(deps.map((d) => [d, 'workspace:^'])),
    }),
    'utf8',
  )
  return {
    name,
    dir,
    version: '1.0.0',
    registry: 'https://npm.pkg.github.com',
    access: 'restricted',
    private: true,
  }
}

describe('orderPublishableWorkspaces', () => {
  it('orders dependencies before dependents', () => {
    const a = pkg('@my-org/a', [])
    const b = pkg('@my-org/b', ['@my-org/a'])
    const c = pkg('@my-org/c', ['@my-org/b'])
    const ordered = orderPublishableWorkspaces([c, b, a])
    expect(ordered.map((p) => p.name)).toEqual(['@my-org/a', '@my-org/b', '@my-org/c'])
  })

  it('honors explicit order manifest', () => {
    const a = pkg('@my-org/a', [])
    const b = pkg('@my-org/b', ['@my-org/a'])
    const ordered = orderPublishableWorkspaces([a, b], ['@my-org/b', '@my-org/a'])
    expect(ordered.map((p) => p.name)).toEqual(['@my-org/b', '@my-org/a'])
  })
})