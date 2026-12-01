import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { packageRootDir } from '../src/config/paths.js'
import { findUnexpectedScopeSlugs } from './lib/placeholder-scopes.js'

/** Product desk policy stays in gitignored brands/ or consumer desks, not published defaults/. */

describe('defaults hygiene', () => {
  it('shipped defaults use placeholder org names only', () => {
    const root = packageRootDir()
    const defaultsDir = join(root, 'defaults')
    expect(existsSync(join(defaultsDir, 'consumer-scopes.ci.json'))).toBe(false)
    expect(existsSync(join(root, '.github/actions/install/consumer-scopes.ci.json'))).toBe(
      true,
    )

    for (const name of readdirSync(defaultsDir)) {
      const text = readFileSync(join(defaultsDir, name), 'utf8')
      const unexpected = findUnexpectedScopeSlugs(text)
      expect(unexpected, `${name} uses non-placeholder scopes: ${unexpected.join(', ')}`).toEqual(
        [],
      )
    }
  })

  it('install action CI scopes fixture uses placeholder scopes only', () => {
    const root = packageRootDir()
    const text = readFileSync(
      join(root, '.github/actions/install/consumer-scopes.ci.json'),
      'utf8',
    )
    expect(findUnexpectedScopeSlugs(text)).toEqual([])
  })
})