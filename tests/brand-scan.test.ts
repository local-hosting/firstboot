import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  loadBrandScanForRepo,
  resolveBrandScanPath,
} from '../src/scan/brand-config.js'
import { scanRepoForLeaks, scanTextContent } from '../src/scan/leaks.js'

describe('brand scan config', () => {
  it('resolves user XDG brand-scan.json', () => {
    const home = mkdtempSync(join(tmpdir(), 'fh-brand-home-'))
    const xdg = join(home, 'config')
    mkdirSync(join(xdg, 'foothold'), { recursive: true })
    const brandPath = join(xdg, 'foothold', 'brand-scan.json')
    writeFileSync(
      brandPath,
      JSON.stringify({ needles: ['example-forbidden-org'], include: ['src/'] }),
    )
    const repo = mkdtempSync(join(tmpdir(), 'fh-brand-repo-'))
    const env = { HOME: home, XDG_CONFIG_HOME: xdg }
    expect(resolveBrandScanPath(repo, env)).toBe(brandPath)
    expect(loadBrandScanForRepo(repo, env)?.needles).toEqual(['example-forbidden-org'])
  })

  it('prefers FOOTHOLD_BRAND_SCAN_PATH over XDG', () => {
    const home = mkdtempSync(join(tmpdir(), 'fh-brand-env-'))
    const xdg = join(home, 'config')
    mkdirSync(join(xdg, 'foothold'), { recursive: true })
    writeFileSync(
      join(xdg, 'foothold', 'brand-scan.json'),
      JSON.stringify({ needles: ['from-xdg'] }),
    )
    const explicit = join(home, 'explicit.json')
    writeFileSync(explicit, JSON.stringify({ needles: ['from-env'] }))
    const repo = mkdtempSync(join(tmpdir(), 'fh-brand-repo-'))
    expect(
      resolveBrandScanPath(repo, {
        HOME: home,
        XDG_CONFIG_HOME: xdg,
        FOOTHOLD_BRAND_SCAN_PATH: explicit,
      }),
    ).toBe(explicit)
  })

  it('returns null when no brand-scan file exists', () => {
    const home = mkdtempSync(join(tmpdir(), 'fh-brand-empty-'))
    const repo = mkdtempSync(join(tmpdir(), 'fh-brand-repo-'))
    expect(
      loadBrandScanForRepo(repo, { HOME: home, XDG_CONFIG_HOME: join(home, 'config') }),
    ).toBeNull()
  })
})

describe('brand findings', () => {
  it('does not flag brands without a manifest', () => {
    const findings = scanTextContent(
      '/repo',
      'src/a.ts',
      'import from example-forbidden-org/sdk',
      null,
    )
    expect(findings.filter((f) => f.rule === 'product-brand')).toEqual([])
  })

  it('flags needles when manifest is provided', () => {
    const findings = scanTextContent('/repo', 'src/a.ts', 'uses Example-Forbidden-Org here', {
      needles: ['example-forbidden-org'],
      include: ['src/'],
    })
    expect(findings.some((f) => f.rule === 'product-brand')).toBe(true)
  })

  it('respects include prefixes', () => {
    const findings = scanTextContent('/repo', 'docs/a.md', 'example-forbidden-org', {
      needles: ['example-forbidden-org'],
      include: ['src/'],
    })
    expect(findings).toEqual([])
  })

  it('scanRepoForLeaks loads brand rules from env path', () => {
    const home = mkdtempSync(join(tmpdir(), 'fh-brand-scan-'))
    const brandPath = join(home, 'brand-scan.json')
    writeFileSync(
      brandPath,
      JSON.stringify({ needles: ['example-forbidden-org'], include: ['src/'] }),
    )
    const root = mkdtempSync(join(tmpdir(), 'fh-brand-repo-'))
    mkdirSync(join(root, 'src'), { recursive: true })
    writeFileSync(join(root, 'src', 'note.ts'), '// example-forbidden-org marker\n')
    writeFileSync(join(root, '.npmrc'), '@my-org:registry=https://npm.pkg.github.com\n')

    const summary = scanRepoForLeaks({
      repoRoot: root,
      paths: ['src/note.ts', '.npmrc'],
      env: { FOOTHOLD_BRAND_SCAN_PATH: brandPath, HOME: home },
    })
    expect(summary.findings.some((f) => f.rule === 'product-brand')).toBe(true)
  })
})