import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { packageRootDir } from '../src/config/paths.js'

/** Real product orgs must stay in local brands/ or CI action fixtures, not published defaults/. */
const FORBIDDEN = [
  'accord-labs',
  'local-hosting',
  'fieldwisehq',
  'fieldwise',
  'twinfile',
  'trustbase',
  'railway-pipeline',
]

describe('defaults hygiene', () => {
  it('shipped defaults use placeholder org names only', () => {
    const root = packageRootDir()
    const defaultsDir = join(root, 'defaults')
    // Product CI fallback lives next to the install action — never under defaults/.
    expect(existsSync(join(defaultsDir, 'consumer-scopes.ci.json'))).toBe(false)
    expect(existsSync(join(root, '.github/actions/install/consumer-scopes.ci.json'))).toBe(
      true,
    )

    for (const name of readdirSync(defaultsDir)) {
      const text = readFileSync(join(defaultsDir, name), 'utf8')
      for (const needle of FORBIDDEN) {
        expect(text.toLowerCase(), `${name} contains ${needle}`).not.toContain(needle)
      }
    }
  })
})
