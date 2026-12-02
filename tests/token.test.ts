import { mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it } from 'vitest'
import {
  normalizeToken,
  readGitHubPackagesToken,
  readPublishGitHubPackagesToken,
} from '../src/auth/token.js'

describe('normalizeToken', () => {
  it('strips whitespace and newlines', () => {
    expect(normalizeToken('  tok\n')).toBe('tok')
  })
})

describe('readGitHubPackagesToken', () => {
  const prevHome = process.env.HOME

  afterEach(() => {
    if (prevHome === undefined) delete process.env.HOME
    else process.env.HOME = prevHome
  })

  it('prefers ~/.npmrc when FOOTHOLD_PREFER_HOMENPMRC=1', () => {
    const home = mkdtempSync(join(tmpdir(), 'foothold-home-'))
    writeFileSync(
      join(home, '.npmrc'),
      '//npm.pkg.github.com/:_authToken=from-home-npmrc\n',
    )
    process.env.HOME = home
    expect(
      readGitHubPackagesToken({
        FOOTHOLD_PREFER_HOMENPMRC: '1',
        GH_PAT: 'from-env-pat',
      }),
    ).toBe('from-home-npmrc')
  })

  it('prefers env over ~/.npmrc by default', () => {
    const home = mkdtempSync(join(tmpdir(), 'foothold-home-'))
    writeFileSync(
      join(home, '.npmrc'),
      '//npm.pkg.github.com/:_authToken=from-home-npmrc\n',
    )
    process.env.HOME = home
    expect(
      readGitHubPackagesToken({
        GH_PAT: 'from-env-pat',
      }),
    ).toBe('from-env-pat')
  })
})

describe('readPublishGitHubPackagesToken', () => {
  it('prefers env over gh in CI', () => {
    expect(
      readPublishGitHubPackagesToken({
        CI: 'true',
        GH_PAT: 'from-ci-pat',
      }),
    ).toBe('from-ci-pat')
  })
})
