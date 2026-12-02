import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'

import { resolveDependencyPolicyPath } from '../src/config/paths.js'

describe('resolveDependencyPolicyPath org-folder convention', () => {
  it('prefers dependency-policy.<parent-folder>.json under ~/.config/foothold', () => {
    const home = mkdtempSync(join(tmpdir(), 'foothold-dep-home-'))
    const xdg = join(home, '.config')
    const footholdDir = join(xdg, 'foothold')
    mkdirSync(footholdDir, { recursive: true })
    writeFileSync(join(footholdDir, 'dependency-policy.json'), '{"resolutions":{}}')
    writeFileSync(
      join(footholdDir, 'dependency-policy.my-org.json'),
      '{"resolutions":{"vite":"^8.0.0"}}',
    )

    const desk = mkdtempSync(join(tmpdir(), 'foothold-dep-desk-'))
    const repoRoot = join(desk, 'my-org', 'app')
    mkdirSync(repoRoot, { recursive: true })

    const resolved = resolveDependencyPolicyPath(repoRoot, { HOME: home, XDG_CONFIG_HOME: xdg })
    expect(resolved).toBe(join(footholdDir, 'dependency-policy.my-org.json'))
  })
})