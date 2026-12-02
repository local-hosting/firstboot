import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import type { SpawnSyncReturns } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { resolveGraphConfigForRepo } from '../src/graph/discover.js'
import { runGraphCheck, formatGraphCheckReport, type RunCommand } from '../src/graph/check.js'

describe('graph check', () => {
  it('skips when repo has no graph opt-in', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-graph-check-'))
    mkdirSync(root, { recursive: true })
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({ name: 'neutral-app', version: '0.0.0', scripts: {} }),
    )
    const cfg = resolveGraphConfigForRepo(root, null, null)
    expect(cfg.optedIn).toBe(false)
    const report = runGraphCheck(root, { policyGraph: null, repoGraph: null })
    expect(report.ok).toBe(true)
    expect(report.steps.every((s) => s.status === 'skipped')).toBe(true)
  })

  it('runs browser check when consumer-graph.json lists entries', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-graph-check-'))
    const src = join(root, 'src')
    mkdirSync(src, { recursive: true })
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({ name: 'neutral-app', version: '0.0.0', scripts: {} }),
    )
    writeFileSync(join(src, 'main.ts'), `import x from 'node:path'\n`)
    writeFileSync(
      join(root, 'consumer-graph.json'),
      JSON.stringify({ browserEntries: ['src/main.ts'] }),
    )
    const report = runGraphCheck(root, { policyGraph: null, repoGraph: null })
    expect(report.ok).toBe(false)
    expect(formatGraphCheckReport(report)).toContain('browser-source-graph')
  })

  it('runs dependency-cruiser via foothold when config exists (not yarn check:deps)', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fh-graph-depcruise-'))
    const configDir = join(root, 'config')
    mkdirSync(configDir, { recursive: true })
    writeFileSync(join(configDir, 'dependency-cruiser.mjs'), 'export default { forbidden: [] }\n')
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'neutral-app',
        version: '0.0.0',
        scripts: {
          'check:deps': 'echo legacy-check-deps-should-not-run',
        },
      }),
    )
    writeFileSync(
      join(root, 'consumer-graph.json'),
      JSON.stringify({
        dependencyCruiserConfig: 'config/dependency-cruiser.mjs',
        dependencyCruiserPaths: ['pkg/a', 'pkg/b'],
        knip: 'never',
      }),
    )
    const calls: { command: string; args: string[] }[] = []
    const run: RunCommand = (command, args) => {
      calls.push({ command, args: [...args] })
      return { status: 0, stdout: '', stderr: '' } as SpawnSyncReturns<string>
    }
    const report = runGraphCheck(root, { policyGraph: null, repoGraph: null, run })
    expect(report.ok).toBe(true)
    expect(calls.some((c) => c.command === 'yarn' && c.args[0] === 'run' && c.args[1] === 'check:deps')).toBe(
      false,
    )
    const dep = calls.find((c) => c.command === 'yarn' && c.args.includes('dependency-cruiser'))
    expect(dep).toBeDefined()
    expect(dep?.args).toEqual([
      'exec',
      'dependency-cruiser',
      '--config',
      'config/dependency-cruiser.mjs',
      'pkg/a',
      'pkg/b',
    ])
    expect(report.steps.some((s) => s.step.startsWith('dependency-cruiser'))).toBe(true)
  })
})