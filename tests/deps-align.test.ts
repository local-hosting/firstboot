import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it } from 'vitest'
import { alignRepo, planAlignPackageJson } from '../src/deps/align.js'

describe('deps align', () => {
  let base = ''

  afterEach(() => {
    base = ''
  })

  it('merges resolutions even when absent', async () => {
    base = await mkdtemp(join(tmpdir(), 'foothold-deps-'))
    const policyPath = join(base, 'dependency-policy.json')
    writeFileSync(
      policyPath,
      JSON.stringify({
        resolutions: { vite: '^8.4.0' },
      }),
    )
    const repo = join(base, 'app')
    mkdirSync(repo, { recursive: true })
    writeFileSync(
      join(repo, 'package.json'),
      JSON.stringify({ name: 'app', version: '0.0.0' }, null, 2),
    )

    const report = alignRepo(
      repo,
      { resolutions: { vite: '^8.4.0', handlebars: '^4.7.10' } },
      { write: true },
    )
    expect(report.changes.length).toBe(2)
    const pkg = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8')) as {
      resolutions?: Record<string, string>
    }
    expect(pkg.resolutions?.vite).toBe('^8.4.0')
    expect(pkg.resolutions?.handlebars).toBe('^4.7.10')
  })

  it('only bumps devDependencies when key already present (onlyIfPresent)', async () => {
    base = await mkdtemp(join(tmpdir(), 'foothold-deps-'))
    const pkgPath = join(base, 'package.json')
    writeFileSync(
      pkgPath,
      JSON.stringify(
        {
          devDependencies: { vitest: '^4.0.0' },
          dependencies: { yaml: '^2.8.0' },
        },
        null,
        2,
      ),
    )

    const changes = planAlignPackageJson(pkgPath, {
      onlyIfPresent: true,
      devDependencies: { vitest: '^4.1.12', typescript: '^5.9.3' },
      dependencies: { yaml: '^2.9.0', lodash: '^4.18.1' },
    })

    expect(changes.map((c) => c.package).sort()).toEqual(['vitest', 'yaml'])
  })
})