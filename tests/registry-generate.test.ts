import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import {
  generateNpmrc,
  mergeYarnrcYaml,
  scopedRegistriesFromManifest,
} from '../src/registry/generate.js'
import { writeConsumerRegistryFiles } from '../src/npmrc/templates.js'

describe('registry generate', () => {
  it('builds npmrc and yarnrc from scope registries only', () => {
    const manifest = {
      scopes: {
        '@my-org': { registry: 'https://npm.pkg.github.com' },
        '@other': { packages: { foo: { defaultRoot: '../x' } } },
      },
    }
    expect(scopedRegistriesFromManifest(manifest)).toEqual([
      { scope: '@my-org', registry: 'https://npm.pkg.github.com' },
    ])
    expect(generateNpmrc(manifest)).toContain('@my-org:registry=')
    expect(generateNpmrc(manifest)).toContain('${NODE_AUTH_TOKEN}')

    const yarnrc = mergeYarnrcYaml(
      'nodeLinker: node-modules\n',
      manifest,
    )
    expect(yarnrc).toContain('nodeLinker: node-modules')
    expect(yarnrc).toContain('my-org:')
    expect(yarnrc).toContain('npmRegistryServer')
    expect(yarnrc).toContain('npm.pkg.github.com')
    expect(yarnrc).toMatch(/npmRegistries:[\s\S]*npmAuthToken/)
    expect(yarnrc).toContain('${NODE_AUTH_TOKEN:-}')
    expect(yarnrc).not.toMatch(/npmAuthToken: '\$\{NODE_AUTH_TOKEN\}'/)
  })

  it('write emits .npmrc and .yarnrc.yml from consumer-scopes.json', () => {
    const root = mkdtempSync(join(tmpdir(), 'dr-write-'))
    writeFileSync(
      join(root, 'consumer-scopes.json'),
      JSON.stringify({
        scopes: {
          '@my-org': { registry: 'https://npm.pkg.github.com' },
        },
      }),
    )
  writeFileSync(
      join(root, 'package.json'),
      '{"name":"fixture","scripts":{}}',
    )
    writeConsumerRegistryFiles({ repoRoot: root })
    expect(readFileSync(join(root, '.npmrc'), 'utf8')).toContain('@my-org:registry=')
    expect(readFileSync(join(root, '.yarnrc.yml'), 'utf8')).toContain('my-org:')
  })
})