import { mkdirSync, writeFileSync, lstatSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { runConsumerInstall } from '../src/install/consumer-install.js'

describe('linkSelfPackage', () => {
  it('symlinks node_modules/<package.name> to the consumer root when enabled', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-self-pkg-'))
    mkdirSync(join(root, 'node_modules'), { recursive: true })
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({ name: '@my-org/app', version: '0.0.0', type: 'module' }),
    )
    writeFileSync(
      join(root, 'consumer-scopes.json'),
      JSON.stringify({
        linkSelfPackage: true,
        scopes: {
          '@my-org': { registry: 'https://npm.pkg.github.com', siblingInstall: false },
        },
      }),
    )

    runConsumerInstall({ repoRoot: root, quiet: true })

    const link = join(root, 'node_modules/@my-org/app')
    expect(lstatSync(link).isSymbolicLink()).toBe(true)
    expect(realpathSync(link)).toBe(realpathSync(root))
  })

  it('skips when linkSelfPackage is unset', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-self-off-'))
    mkdirSync(join(root, 'node_modules'), { recursive: true })
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({ name: '@my-org/app', version: '0.0.0' }),
    )
    writeFileSync(
      join(root, 'consumer-scopes.json'),
      JSON.stringify({
        scopes: {
          '@my-org': { registry: 'https://npm.pkg.github.com', siblingInstall: false },
        },
      }),
    )

    runConsumerInstall({ repoRoot: root, quiet: true })

    expect(() => lstatSync(join(root, 'node_modules/@my-org/app'))).toThrow()
  })

  it('still links self when registryOnlyEnv is set (Vitest needs exports)', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-self-ci-'))
    mkdirSync(join(root, 'node_modules'), { recursive: true })
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({ name: '@my-org/app', version: '0.0.0' }),
    )
    writeFileSync(
      join(root, 'consumer-scopes.json'),
      JSON.stringify({
        linkSelfPackage: true,
        registryOnlyEnv: ['GITHUB_ACTIONS'],
        scopes: {
          '@my-org': { registry: 'https://npm.pkg.github.com' },
        },
      }),
    )

    runConsumerInstall({
      repoRoot: root,
      quiet: true,
      env: { ...process.env, GITHUB_ACTIONS: 'true' },
    })

    expect(lstatSync(join(root, 'node_modules/@my-org/app')).isSymbolicLink()).toBe(true)
  })
})
