import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  orgNamedConsumerScopesCandidates,
  resolveConsumerScopesPath,
} from '../src/config/paths.js'

describe('resolveConsumerScopesPath org-folder convention', () => {
  it('prefers package.json consumerInstall.manifest over org-folder profile', () => {
    const home = mkdtempSync(join(tmpdir(), 'foothold-home-ci-'))
    const xdg = join(home, '.config')
    const footholdDir = join(xdg, 'foothold')
    mkdirSync(footholdDir, { recursive: true })
    writeFileSync(
      join(footholdDir, 'consumer-scopes.my-org.json'),
      '{"scopes":{"@my-org":{"registry":"https://npm.pkg.github.com"}}}',
    )

    const desk = mkdtempSync(join(tmpdir(), 'foothold-desk-ci-'))
    const repoRoot = join(desk, 'my-org', 'app')
    mkdirSync(repoRoot, { recursive: true })
  writeFileSync(
      join(repoRoot, 'package.json'),
      JSON.stringify({
        consumerInstall: { manifest: '.github/foothold/consumer-scopes.json' },
      }),
    )
    mkdirSync(join(repoRoot, '.github', 'foothold'), { recursive: true })
    const repoManifest = join(repoRoot, '.github', 'foothold', 'consumer-scopes.json')
    writeFileSync(repoManifest, '{"scopes":{"@platform":{"registry":"https://registry.npmjs.org"}}}')

    const env = { HOME: home, XDG_CONFIG_HOME: xdg }
    expect(resolveConsumerScopesPath(repoRoot, env)).toBe(repoManifest)
  })

  it('prefers ~/.config/foothold/consumer-scopes.<parent-folder>.json over generic consumer-scopes.json', () => {
    const home = mkdtempSync(join(tmpdir(), 'foothold-home-'))
    const xdg = join(home, '.config')
    const footholdDir = join(xdg, 'foothold')
    mkdirSync(footholdDir, { recursive: true })
    writeFileSync(join(footholdDir, 'consumer-scopes.json'), '{"scopes":{"@other":{}}}')
    writeFileSync(
      join(footholdDir, 'consumer-scopes.my-org.json'),
      '{"scopes":{"@my-org":{"registry":"https://npm.pkg.github.com"}}}',
    )

    const desk = mkdtempSync(join(tmpdir(), 'foothold-desk-'))
    const repoRoot = join(desk, 'my-org', 'app')
    mkdirSync(repoRoot, { recursive: true })

    const env = { HOME: home, XDG_CONFIG_HOME: xdg }
    const resolved = resolveConsumerScopesPath(repoRoot, env)
    expect(resolved).toBe(join(footholdDir, 'consumer-scopes.my-org.json'))
  })

  it('lists nearest parent folder names first in orgNamedConsumerScopesCandidates', () => {
    const home = mkdtempSync(join(tmpdir(), 'foothold-home2-'))
    const xdg = join(home, '.config')
    const repoRoot = join(deskPath(), 'my-org', 'app')
    mkdirSync(repoRoot, { recursive: true })
    const env = { HOME: home, XDG_CONFIG_HOME: xdg }
    const paths = orgNamedConsumerScopesCandidates(repoRoot, env)
    expect(paths[0]).toContain('consumer-scopes.my-org.json')
    expect(paths.some((p) => p.includes('consumer-scopes.'))).toBe(true)
  })
})

function deskPath(): string {
  return mkdtempSync(join(tmpdir(), 'foothold-desk2-'))
}