import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  applySiblingPortals,
  planSiblingPortals,
  runFootholdInstall,
} from '../src/install/foothold-install.js'

describe('foothold install sibling portals', () => {
  it('plans portal for unpublished sibling without consumer-scopes.json', () => {
    const base = mkdtempSync(join(tmpdir(), 'fh-install-'))
    const consumer = join(base, 'my-org', 'composer')
    const airframe = join(base, 'my-org', 'airframe')
    mkdirSync(consumer, { recursive: true })
    mkdirSync(airframe, { recursive: true })
    writeFileSync(
      join(airframe, 'package.json'),
      JSON.stringify({ name: '@my-org/airframe', version: '0.1.0' }),
    )
    const pkg = {
      name: '@my-org/composer',
      dependencies: { '@my-org/airframe': '^0.1.0' },
    }
    writeFileSync(join(consumer, 'package.json'), JSON.stringify(pkg))

    const plans = planSiblingPortals(consumer, pkg, { manifest: null })
    expect(plans).toHaveLength(1)
    expect(plans[0]?.packageName).toBe('@my-org/airframe')
    expect(plans[0]?.portalSpec).toBe('portal:../airframe')
    expect(plans[0]?.previousSpec).toBe('^0.1.0')
  })

  it('skips deps already on portal/workspace', () => {
    const base = mkdtempSync(join(tmpdir(), 'fh-skip-'))
    const consumer = join(base, 'my-org', 'composer')
    const airframe = join(base, 'my-org', 'airframe')
    mkdirSync(consumer, { recursive: true })
    mkdirSync(airframe, { recursive: true })
    writeFileSync(
      join(airframe, 'package.json'),
      JSON.stringify({ name: '@my-org/airframe', version: '0.1.0' }),
    )
    const pkg = {
      dependencies: { '@my-org/airframe': 'portal:../airframe' },
    }
    expect(planSiblingPortals(consumer, pkg, { manifest: null })).toEqual([])
  })

  it('applies portals then restores package.json after yarn', () => {
    const base = mkdtempSync(join(tmpdir(), 'fh-run-'))
    const consumer = join(base, 'my-org', 'composer')
    const airframe = join(base, 'my-org', 'airframe')
    mkdirSync(join(consumer, 'node_modules'), { recursive: true })
    mkdirSync(airframe, { recursive: true })
    writeFileSync(
      join(airframe, 'package.json'),
      JSON.stringify({ name: '@my-org/airframe', version: '0.1.0' }),
    )
    const original = {
      name: '@my-org/composer',
      dependencies: { '@my-org/airframe': '^0.1.0' },
    }
    const pkgPath = join(consumer, 'package.json')
    writeFileSync(pkgPath, `${JSON.stringify(original, null, 2)}\n`)

    let sawPortal = false
    const result = runFootholdInstall({
      repoRoot: consumer,
      skipEnsure: true,
      quiet: true,
      runYarn: () => {
        const mid = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
          dependencies: Record<string, string>
        }
        sawPortal = mid.dependencies['@my-org/airframe'] === 'portal:../airframe'
        return 0
      },
    })

    expect(sawPortal).toBe(true)
    expect(result.status).toBe(0)
    expect(result.plans).toHaveLength(1)
    expect(result.restored).toBe(true)
    expect(JSON.parse(readFileSync(pkgPath, 'utf8'))).toEqual(original)
  })

  it('applySiblingPortals rewrites the matching block only', () => {
    const pkg = {
      dependencies: { '@my-org/airframe': '^0.1.0' },
      devDependencies: { typescript: '^5.0.0' },
    }
    const next = applySiblingPortals(pkg, [
      {
        packageName: '@my-org/airframe',
        absolutePath: '/tmp/airframe',
        portalSpec: 'portal:../airframe',
        previousSpec: '^0.1.0',
        block: 'dependencies',
      },
    ])
    expect(next.dependencies?.['@my-org/airframe']).toBe('portal:../airframe')
    expect(next.devDependencies?.typescript).toBe('^5.0.0')
  })

  it('respects registry-only env', () => {
    const base = mkdtempSync(join(tmpdir(), 'fh-reg-'))
    const consumer = join(base, 'my-org', 'composer')
    const airframe = join(base, 'my-org', 'airframe')
    mkdirSync(consumer, { recursive: true })
    mkdirSync(airframe, { recursive: true })
    writeFileSync(
      join(airframe, 'package.json'),
      JSON.stringify({ name: '@my-org/airframe', version: '0.1.0' }),
    )
    writeFileSync(
      join(consumer, 'consumer-scopes.json'),
      JSON.stringify({
        registryOnlyEnv: ['CONSUMER_REGISTRY_ONLY'],
        scopes: { '@my-org': { registry: 'https://npm.pkg.github.com' } },
      }),
    )
    const pkg = { dependencies: { '@my-org/airframe': '^0.1.0' } }
    const plans = planSiblingPortals(consumer, pkg, {
      env: { CONSUMER_REGISTRY_ONLY: '1' },
    })
    expect(plans).toEqual([])
  })
})
