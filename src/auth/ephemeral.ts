import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { parse, stringify } from 'yaml'
import { applyLiteralToken } from '../registry/generate.js'
import { resolveRegistryBodies } from '../npmrc/templates.js'

export type EphemeralRegistryAuth = {
  dir: string
  npmrcPath: string
  yarnrcPath: string
  env: Record<string, string>
}

/**
 * YARN_RC_FILENAME points at a temp file — Yarn resolves yarnPath relative to that
 * file's directory, so rewrite relative yarnPath to an absolute path under the repo.
 */
export function absolutizeYarnPathInYarnrc(yarnrcBody: string, repoRoot: string): string {
  const doc = parse(yarnrcBody) as Record<string, unknown> | null
  if (!doc || typeof doc !== 'object') return yarnrcBody
  const yarnPath = doc.yarnPath
  if (typeof yarnPath !== 'string' || yarnPath.length === 0 || isAbsolute(yarnPath)) {
    return yarnrcBody
  }
  doc.yarnPath = resolve(repoRoot, yarnPath)
  return stringify(doc)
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
  const yarnrc = absolutizeYarnPathInYarnrc(applyLiteralToken(yarnrcBody, token), repoRoot)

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
