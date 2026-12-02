import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'

import { alignRepo } from '../src/deps/align.js'

describe('consumerNpmResolutions desk policy', () => {
  it('merges consumerNpmResolutions into scripts/consumer-npm-resolutions.json', () => {
    const repo = mkdtempSync(join(tmpdir(), 'foothold-consumer-npm-'))
    mkdirSync(join(repo, 'scripts'), { recursive: true })
    writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: 'app' }))
    writeFileSync(
      join(repo, 'scripts/consumer-npm-resolutions.json'),
      JSON.stringify({ '@my-org/tooling': 'npm:^1.0.0' }, null, 2),
    )

    const report = alignRepo(
      repo,
      {
        consumerNpmResolutions: {
          '@my-org/tooling': '^1.1.0',
          '@platform/resolver': '^0.1.9',
        },
        devDependencies: { foothold: '>=0.0.7' },
      },
      { write: true },
    )

    expect(report.changes.some((c) => c.package === '@platform/resolver')).toBe(true)
    const pins = JSON.parse(
      readFileSync(join(repo, 'scripts/consumer-npm-resolutions.json'), 'utf8'),
    ) as Record<string, string>
    expect(pins['@my-org/tooling']).toBe('npm:^1.1.0')
    expect(pins['@platform/resolver']).toBe('npm:^0.1.9')
  })
})