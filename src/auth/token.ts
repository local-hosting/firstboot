import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export function normalizeToken(token: string): string {
  return token.replace(/\r/g, '').replace(/\n/g, '').trim()
}

function readTokenFromNpmrc(): string | null {
  const npmrc = join(homedir(), '.npmrc')
  if (!existsSync(npmrc)) return null
  const lines = readFileSync(npmrc, 'utf8').split('\n')
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = lines[i].match(/^\/\/npm\.pkg\.github\.com\/:_authToken=(.+)$/)
    if (m?.[1] && !m[1].includes('${')) return normalizeToken(m[1])
  }
  return null
}

function readGhToken(): string | null {
  try {
    const out = execSync('gh auth token', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    const t = normalizeToken(out)
    return t || null
  } catch {
    return null
  }
}

const CI_CANDIDATES = [
  'NODE_AUTH_TOKEN',
  'NPM_TOKEN',
  'GH_PAT',
  'TRUSTBASE_CI_GH_PAT',
  'TRUSTBASE_CI_NPM_TOKEN',
] as const

/**
 * Resolve a GitHub Packages token.
 * `FOOTHOLD_PREFER_HOMENPMRC=1` — try ~/.npmrc before env/gh (publish: write-scoped login
 * often lives in npmrc while GH_PAT is read-only).
 */
export function readGitHubPackagesToken(env: NodeJS.ProcessEnv = process.env): string | null {
  const preferHome = env.FOOTHOLD_PREFER_HOMENPMRC === '1'

  if (preferHome) {
    const npmrc = readTokenFromNpmrc()
    if (npmrc) return npmrc
  }

  for (const key of CI_CANDIDATES) {
    const raw = env[key]
    if (raw) {
      const t = normalizeToken(raw)
      if (t) return t
    }
  }

  const gh = readGhToken()
  if (gh) return gh

  if (!preferHome) {
    const npmrc = readTokenFromNpmrc()
    if (npmrc) return npmrc
  }

  return null
}
