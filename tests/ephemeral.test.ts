import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createEphemeralRegistryAuth } from '../src/auth/ephemeral.js'
import {
  resolveAdoptConfigEnv,
  resolveScanConfigEnv,
} from '../src/config/env-names.js'

describe('createEphemeralRegistryAuth', () => {
  it('writes literal tokens under a temp dir without touching the repo', () => {
    const root = mkdtempSync(join(tmpdir(), 'foothold-eph-'))
    writeFileSync(
      join(root, 'consumer-scopes.json'),
      JSON.stringify({
        scopes: {
          '@accord-labs': { registry: 'https://npm.pkg.github.com' },
        },
      }),
    )
    writeFileSync(
      join(root, '.yarnrc.yml'),
      'nodeLinker: node-modules\nyarnPath: .yarn/releases/yarn-4.14.1.cjs\n',
    )

    const auth = createEphemeralRegistryAuth(root, 'test-token-value')
    expect(auth.dir.startsWith(tmpdir())).toBe(true)
    expect(auth.env.NPM_CONFIG_USERCONFIG).toBe(auth.npmrcPath)
    expect(auth.env.YARN_RC_FILENAME).toBe(auth.yarnrcPath)
    expect(readFileSync(auth.npmrcPath, 'utf8')).toContain('test-token-value')
    expect(readFileSync(auth.npmrcPath, 'utf8')).not.toContain('${NODE_AUTH_TOKEN}')
    expect(readFileSync(join(root, '.yarnrc.yml'), 'utf8')).toContain(
      'yarnPath: .yarn/releases/yarn-4.14.1.cjs',
    )
    const ephYarnrc = readFileSync(auth.yarnrcPath, 'utf8')
    expect(ephYarnrc).toContain(join(root, '.yarn/releases/yarn-4.14.1.cjs'))
    expect(ephYarnrc).not.toMatch(/^yarnPath: \.yarn\//m)
  })

  it('replaces bash-style ${NODE_AUTH_TOKEN:-} in npmRegistries', () => {
    const root = mkdtempSync(join(tmpdir(), 'foothold-eph-opt-'))
    writeFileSync(
      join(root, 'consumer-scopes.json'),
      JSON.stringify({
        scopes: {
          '@local-hosting': { registry: 'https://npm.pkg.github.com' },
        },
      }),
    )
    writeFileSync(
      join(root, '.yarnrc.yml'),
      [
        'nodeLinker: node-modules',
        'npmScopes:',
        '  local-hosting:',
        '    npmRegistryServer: https://npm.pkg.github.com',
        '    npmAuthToken: "${NODE_AUTH_TOKEN:-}"',
        '    npmAlwaysAuth: true',
        'npmRegistries:',
        '  "https://npm.pkg.github.com":',
        '    npmAuthToken: "${NODE_AUTH_TOKEN:-}"',
        '    npmAlwaysAuth: true',
        '',
      ].join('\n'),
    )

    const auth = createEphemeralRegistryAuth(root, 'secret-token')
    const yarnrc = readFileSync(auth.yarnrcPath, 'utf8')
    expect(yarnrc).toContain('secret-token')
    expect(yarnrc).not.toContain('${NODE_AUTH_TOKEN')
    expect(yarnrc).not.toContain('NODE_AUTH_TOKEN:-')
  })
})

describe('env names', () => {
  it('reads FOOTHOLD_* only', () => {
    expect(resolveAdoptConfigEnv({ FOOTHOLD_ADOPT_CONFIG: '/adopt.json' })).toBe(
      '/adopt.json',
    )
    expect(resolveScanConfigEnv({ FOOTHOLD_SCAN_CONFIG: '/scan.json' })).toBe(
      '/scan.json',
    )
    expect(resolveAdoptConfigEnv({})).toBeUndefined()
    expect(resolveScanConfigEnv({})).toBeUndefined()
  })
})
