import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyLiteralToken } from '../registry/generate.js'
import { resolveRegistryBodies } from '../npmrc/templates.js'

export type EphemeralRegistryAuth = {
  dir: string
  npmrcPath: string
  yarnrcPath: string
  env: Record<string, string>
}

/**
 * Materialize literal registry auth into a temp dir (does not mutate the repo).
 * Sets NPM_CONFIG_USERCONFIG + YARN_RC_FILENAME for the child process.
 */
export function createEphemeralRegistryAuth(
  repoRoot: string,
  token: string,
): EphemeralRegistryAuth {
  const { npmrc: npmrcBody, yarnrc: yarnrcBody } = resolveRegistryBodies(repoRoot)
  const npmrc = applyLiteralToken(npmrcBody, token)
  const yarnrc = applyLiteralToken(yarnrcBody, token)

  const dir = mkdtempSync(join(tmpdir(), 'foothold-auth-'))
  const npmrcPath = join(dir, '.npmrc')
  const yarnrcPath = join(dir, '.yarnrc.yml')
  writeFileSync(npmrcPath, npmrc, 'utf8')
  writeFileSync(yarnrcPath, yarnrc, 'utf8')

  return {
    dir,
    npmrcPath,
    yarnrcPath,
    env: {
      NODE_AUTH_TOKEN: token,
      NPM_TOKEN: token,
      GH_PAT: token,
      NPM_CONFIG_USERCONFIG: npmrcPath,
      YARN_RC_FILENAME: yarnrcPath,
    },
  }
}
