import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import {
  checkTypecheckInstallParity,
  formatTypecheckParityViolations,
  readTsconfigPathKeys,
} from '../src/graph/typecheck-parity.js'
import { resolveGraphConfigForRepo } from '../src/graph/discover.js'

describe('typecheck install parity', () => {
  it('reads scoped keys from tsconfig paths', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-tc-paths-'))
    mkdirSync(join(root, 'conf'), { recursive: true })
    writeFileSync(
      join(root, 'conf/tsconfig.base.json'),
      JSON.stringify({
        compilerOptions: {
          paths: {
            '@my-org/pkg': ['../packages/pkg/src/index.ts'],
            '@my-org/pkg/*': ['../packages/pkg/src/*'],
          },
        },
      }),
    )
    expect(readTsconfigPathKeys(root).sort()).toEqual(['@my-org/pkg'])
  })

  it('skips missing packageRoots disk paths in registry-only CI env', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-tc-ci-'))
    mkdirSync(join(root, 'conf'), { recursive: true })
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'neutral-app', version: '0.0.0' }))
    writeFileSync(
      join(root, 'consumer-graph.json'),
      JSON.stringify({
        packageRoots: { '@my-org/ui': join(root, 'no-sibling') },
        typecheckParity: { requireNodeModules: false },
      }),
    )
    writeFileSync(join(root, 'conf/vitest.config.ts'), `export default {}\n`)
    const prev = process.env.GITHUB_ACTIONS
    process.env.GITHUB_ACTIONS = 'true'
    try {
      const cfg = resolveGraphConfigForRepo(root, null, null)
      const report = checkTypecheckInstallParity(root, cfg)
      expect(report.ok).toBe(true)
      expect(report.violations.some((v) => v.code === 'package-root-path-missing')).toBe(false)
    } finally {
      if (prev === undefined) delete process.env.GITHUB_ACTIONS
      else process.env.GITHUB_ACTIONS = prev
    }
  })

  it('fails vitest alias missing from packageRoots and node_modules', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-tc-miss-'))
    mkdirSync(join(root, 'conf'), { recursive: true })
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'neutral-app', version: '0.0.0' }))
    writeFileSync(
      join(root, 'consumer-graph.json'),
      JSON.stringify({
        browserEntries: ['src/main.ts'],
        packageRoots: {},
      }),
    )
    writeFileSync(
      join(root, 'conf/vitest.config.ts'),
      `export default { resolve: { alias: [{ find: '@my-org/missing', replacement: '/tmp/x' }] } }\n`,
    )
    writeFileSync(
      join(root, 'conf/tsconfig.base.json'),
      JSON.stringify({ compilerOptions: { paths: {} } }),
    )
  const cfg = resolveGraphConfigForRepo(root, null, null)
    const report = checkTypecheckInstallParity(root, cfg)
    expect(report.ok).toBe(false)
    expect(formatTypecheckParityViolations(report)).toContain('@my-org/missing')
  })

  it('passes when packageRoots path exists and vitest alias matches', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-tc-ok-'))
    const sibling = join(root, 'sibling-ui')
    mkdirSync(sibling, { recursive: true })
    mkdirSync(join(root, 'conf'), { recursive: true })
    writeFileSync(join(sibling, 'package.json'), JSON.stringify({ name: '@my-org/ui' }))
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'neutral-app', version: '0.0.0' }))
    writeFileSync(
      join(root, 'consumer-graph.json'),
      JSON.stringify({
        packageRoots: { '@my-org/ui': 'sibling-ui' },
        typecheckParity: { requireNodeModules: false },
      }),
    )
    writeFileSync(
      join(root, 'conf/vitest.config.ts'),
      `const x = { '@my-org/ui': '${sibling}/src' }\nexport default {}\n`,
    )
    const cfg = resolveGraphConfigForRepo(root, null, null)
    const report = checkTypecheckInstallParity(root, cfg)
    expect(report.ok).toBe(true)
  })

  it('warns on redundant tsconfig path when packageRoots covers install', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-tc-redundant-'))
    const sibling = join(root, 'sibling-ui')
    mkdirSync(sibling, { recursive: true })
    mkdirSync(join(root, 'conf'), { recursive: true })
    writeFileSync(join(sibling, 'package.json'), JSON.stringify({ name: '@my-org/ui' }))
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'neutral-app', version: '0.0.0' }))
    writeFileSync(
      join(root, 'consumer-graph.json'),
      JSON.stringify({
        packageRoots: { '@my-org/ui': 'sibling-ui' },
        typecheckParity: { redundantTsconfigPaths: 'warn', requireNodeModules: false },
      }),
    )
    writeFileSync(
      join(root, 'conf/tsconfig.base.json'),
      JSON.stringify({
        compilerOptions: {
          paths: { '@my-org/ui': ['../sibling-ui/src/index.ts'] },
        },
      }),
    )
    const cfg = resolveGraphConfigForRepo(root, null, null)
    const report = checkTypecheckInstallParity(root, cfg)
    expect(report.ok).toBe(true)
    expect(report.warnings.some((w) => w.code === 'redundant-tsconfig-path')).toBe(true)
  })
})