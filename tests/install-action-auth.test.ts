import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const actionYml = readFileSync(
  resolve(import.meta.dirname, '../.github/actions/install/action.yml'),
  'utf8',
)

describe('foothold install action auth', () => {
  it('prefers input token, then PACKAGES_TOKEN env, then github.token', () => {
    expect(actionYml).toMatch(
      /export NODE_AUTH_TOKEN="\$\{INPUT_TOKEN:-\$\{PACKAGES_TOKEN:-\$GITHUB_TOKEN\}\}"/,
    )
    expect(actionYml).toMatch(/PACKAGES_TOKEN/)
    expect(actionYml).toMatch(/GITHUB_TOKEN: \$\{\{\s*github\.token\s*\}\}/)
  })
})
