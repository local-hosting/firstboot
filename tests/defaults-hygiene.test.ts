import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { packageRootDir } from '../src/config/paths.js'

/** Real product orgs must stay in local brands/, not the published tree. */
const FORBIDDEN = [
  'platform',
  'my-org',
  'example-org',
  'example-org',
  'platform',
  'platform',
  'railway-pipeline',
]

describe('defaults hygiene', () => {
  it('shipped defaults use placeholder org names only', () => {
    const defaultsDir = join(packageRootDir(), 'defaults')
    for (const name of readdirSync(defaultsDir)) {
      const text = readFileSync(join(defaultsDir, name), 'utf8')
      for (const needle of FORBIDDEN) {
        expect(text.toLowerCase(), `${name} contains ${needle}`).not.toContain(needle)
      }
    }
  })
})
