import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { auditRepoConfigShadowing, findDeskFootholdDir } from '../src/config/desk.js'
import { resolveOrgScanConfigPath } from '../src/config/paths.js'

describe('desk config', () => {
  it('finds desk foothold by walking up from a product repo', async () => {
    const base = await mkdtemp(join(tmpdir(), 'foothold-desk-'))
    const desk = join(base, 'my-desk')
    const deskFoothold = join(desk, '.github/foothold')
    const app = join(desk, 'app')
    mkdirSync(deskFoothold, { recursive: true })
    mkdirSync(app, { recursive: true })
    writeFileSync(join(deskFoothold, 'consumer-scopes.json'), '{"scopes":{}}')
    writeFileSync(join(deskFoothold, 'org-scan.json'), '{"roots":["."], "depth":1}')

    expect(findDeskFootholdDir(app)).toBe(deskFoothold)
    expect(resolveOrgScanConfigPath(app)).toBe(join(deskFoothold, 'org-scan.json'))
  })

  it('flags per-repo consumer-scopes when desk exists', async () => {
    const base = await mkdtemp(join(tmpdir(), 'foothold-desk-'))
    const desk = join(base, 'my-desk')
    const deskFoothold = join(desk, '.github/foothold')
    const app = join(desk, 'app')
    mkdirSync(deskFoothold, { recursive: true })
    mkdirSync(app, { recursive: true })
    writeFileSync(join(deskFoothold, 'consumer-scopes.json'), '{"scopes":{}}')
    writeFileSync(join(app, 'consumer-scopes.json'), '{"scopes":{}}')

    const report = auditRepoConfigShadowing(app)
    expect(report.warnings.some((w) => w.includes('consumer-scopes.json'))).toBe(true)
  })
})