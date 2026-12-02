import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { adoptConsumerRepo } from '../src/adopt/adopt-consumer.js'
import { findParentForRepo, resolveAdoptConfig } from '../src/adopt/config.js'

describe('adopt config', () => {
  it('resolves parents and scopes without brand allowlists', () => {
    const base = mkdtempSync(join(tmpdir(), 'foothold-adopt-'))
    const scopes = join(base, 'scopes.json')
    writeFileSync(scopes, '{"scopes":{}}')
    const configPath = join(base, 'adopt.json')
    writeFileSync(
      configPath,
      JSON.stringify({
        dependency: '^0.0.1',
        parents: [{ root: join(base, 'org'), scopes: './scopes.json' }],
      }),
    )
    mkdirSync(join(base, 'org', 'app'), { recursive: true })
    writeFileSync(join(base, 'org', 'app', 'package.json'), '{"name":"app"}')

    const resolved = resolveAdoptConfig(configPath)
    expect(resolved.dependency).toBe('^0.0.1')
    expect(resolved.parents[0]?.scopesPath).toBe(scopes)

    const parent = findParentForRepo(join(base, 'org', 'app'), resolved.parents)
    expect(parent?.root).toBe(join(base, 'org'))
  })

  it('writes semver dependency without copying scopes', () => {
    const base = mkdtempSync(join(tmpdir(), 'foothold-adopt-repo-'))
    const scopes = join(base, 'scopes.json')
    writeFileSync(scopes, '{"probePackages":[],"scopes":{}}')
    const repo = join(base, 'org', 'app')
    mkdirSync(repo, { recursive: true })
    writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: 'app', scripts: {} }))

    const result = adoptConsumerRepo(repo, {
      dependency: '^0.0.1',
      parents: [{ root: join(base, 'org'), scopesPath: scopes }],
    })
    expect(result.status).toBe('adopted')

    const pkg = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8')) as {
      devDependencies: Record<string, string>
      scripts: Record<string, string>
      consumerInstall?: unknown
    }
    expect(pkg.devDependencies['foothold']).toBe('^0.0.1')
    expect(pkg.scripts.postinstall).toBe(
      'node scripts/foothold/run.mjs consumer-install && node scripts/foothold/run.mjs portals-restore',
    )
    expect(pkg.scripts['install:deps']).toBe('node scripts/foothold/yarn-wrap.cjs install')
    expect(existsSync(join(repo, 'scripts/foothold/run.mjs'))).toBe(true)
    expect(pkg.scripts['deps:install']).toBeUndefined()
    expect(pkg.scripts['registry:ensure']).toBeUndefined()
    expect(pkg.consumerInstall).toBeUndefined()
    expect(existsSync(join(repo, 'consumer-scopes.json'))).toBe(false)
  })

  it('copyScopes: true still copies parent scopes when requested', () => {
    const base = mkdtempSync(join(tmpdir(), 'foothold-adopt-copy-'))
    const scopes = join(base, 'scopes.json')
    writeFileSync(scopes, '{"probePackages":[],"scopes":{}}')
    const repo = join(base, 'org', 'app')
    mkdirSync(repo, { recursive: true })
    writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: 'app', scripts: {} }))

    const result = adoptConsumerRepo(repo, {
      dependency: '^0.0.1',
      parents: [{ root: join(base, 'org'), scopesPath: scopes }],
      copyScopes: true,
    })
    expect(result.status).toBe('adopted')
    expect(JSON.parse(readFileSync(join(repo, 'consumer-scopes.json'), 'utf8'))).toEqual({
      probePackages: [],
      scopes: {},
    })
  })
})
