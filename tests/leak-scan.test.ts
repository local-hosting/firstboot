import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { scanRepoForLeaks, scanTextContent } from '../src/scan/leaks.js'

describe('scanTextContent', () => {
  it('allows placeholder _authToken', () => {
    const lines = [
      '//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}',
      '//npm.pkg.github.com/:_authToken=${NPM_TOKEN:-}',
      '//npm.pkg.github.com/:_authToken=YOUR_GITHUB_TOKEN',
    ]
    for (const line of lines) {
      expect(scanTextContent('/repo', '.npmrc', line)).toEqual([])
    }
  })

  it('flags repo-stored package tokens in GitHub workflows', () => {
    const banned = [
      'NODE_AUTH_TOKEN: ${{ secrets.GH_PAT }}',
      'YARN_NPM_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}',
      'token: ${{ secrets.GH_PAT }}',
    ]
    for (const line of banned) {
      const findings = scanTextContent('/repo', '.github/workflows/ci.yml', line)
      expect(findings.some((f) => f.rule === 'workflow-package-token-secret')).toBe(true)
    }
    expect(
      scanTextContent('/repo', '.github/workflows/ci.yml', 'NODE_AUTH_TOKEN: ${{ github.token }}'),
    ).toEqual([])
  })

  it('allows the shared PACKAGES_TOKEN secret on the install token input or job env', () => {
    expect(
      scanTextContent('/repo', '.github/workflows/ci.yml', '          token: ${{ secrets.PACKAGES_TOKEN }}'),
    ).toEqual([])
    expect(
      scanTextContent('/repo', '.github/workflows/ci.yml', '  PACKAGES_TOKEN: ${{ secrets.PACKAGES_TOKEN }}'),
    ).toEqual([])
    const other = scanTextContent('/repo', '.github/workflows/ci.yml', 'token: ${{ secrets.MY_PAT }}')
    expect(other.some((f) => f.rule === 'workflow-package-token-secret')).toBe(true)
  })

  it('flags literal github npm auth and PAT patterns', () => {
    const findings = scanTextContent(
      '/repo',
      '.npmrc',
      '//npm.pkg.github.com/:_authToken=gho_abcdefghijklmnopqrstuvwxyz123456',
    )
    expect(findings.some((f) => f.rule === 'literal-npm-github-auth')).toBe(true)

    const pat = scanTextContent('/repo', 'leak.txt', 'token=ghp_abcdefghijklmnopqrstuvwxyz123456')
    expect(pat.some((f) => f.rule === 'github-pat')).toBe(true)
  })
})

describe('scanRepoForLeaks', () => {
  it('scans tracked-style paths when no git', () => {
    const root = mkdtempSync(join(tmpdir(), 'dr-scan-'))
    writeFileSync(
      join(root, '.npmrc'),
      '@my-org:registry=https://npm.pkg.github.com\n//npm.pkg.github.com/:_authToken=${NPM_TOKEN}\n',
    )
    const summary = scanRepoForLeaks({ repoRoot: root, paths: ['.npmrc'], brandScan: null })
    expect(summary.findings).toEqual([])
  })

  it('flags literal token in .npmrc on disk', () => {
    const root = mkdtempSync(join(tmpdir(), 'dr-scan-'))
    mkdirSync(root, { recursive: true })
    writeFileSync(join(root, '.npmrc'), '//npm.pkg.github.com/:_authToken=gho_abcdefghij123456789012345678')
    const summary = scanRepoForLeaks({ repoRoot: root, paths: ['.npmrc'], brandScan: null })
    expect(summary.findings.length).toBeGreaterThan(0)
  })

  it('flags forbidden committed paths', () => {
    const root = mkdtempSync(join(tmpdir(), 'dr-scan-'))
    writeFileSync(join(root, '.npmrc.publish'), 'x')
    writeFileSync(join(root, 'secrets.env'), 'x')
    const summary = scanRepoForLeaks({
      repoRoot: root,
      paths: ['.npmrc.publish', 'secrets.env'],
      brandScan: null,
    })
    expect(summary.findings.filter((f) => f.rule === 'forbidden-path')).toHaveLength(2)
  })
})
