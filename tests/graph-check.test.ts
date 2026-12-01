import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { resolveGraphConfigForRepo } from '../src/graph/discover.js'
import { runGraphCheck, formatGraphCheckReport } from '../src/graph/check.js'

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
})