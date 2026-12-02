import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runPortalsApply, runPortalsRestore } from '../src/install/ephemeral-portals.js'

describe('ephemeral portals', () => {
  it('applies then restores package.json', () => {
    const base = mkdtempSync(join(tmpdir(), 'fh-portals-'))
    const consumer = join(base, 'my-org', 'app')
    const widget = join(base, 'my-org', 'widget')
    mkdirSync(consumer, { recursive: true })
    mkdirSync(widget, { recursive: true })
    writeFileSync(
      join(widget, 'package.json'),
      JSON.stringify({ name: '@my-org/widget', version: '0.1.0' }),
    )
    const original = {
      name: '@my-org/app',
      dependencies: { '@my-org/widget': 'npm:^0.1.0' },
    }
    const pkgPath = join(consumer, 'package.json')
    writeFileSync(pkgPath, `${JSON.stringify(original, null, 2)}\n`)

    const applied = runPortalsApply(consumer, {}, { quiet: true })
    expect(applied.applied).toBe(true)
    const mid = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
      dependencies: Record<string, string>
    }
    expect(mid.dependencies['@my-org/widget']).toBe('portal:../widget')

    const restored = runPortalsRestore(consumer, { quiet: true })
    expect(restored.restored).toBe(true)
    expect(readFileSync(pkgPath, 'utf8')).toBe(`${JSON.stringify(original, null, 2)}\n`)
  })
})