import { execSync } from 'node:child_process'
import { normalizeToken } from './token.js'

export type ProbeWriteResult = {
  ok: boolean
  username?: string
  message?: string
}

const DEFAULT_REGISTRY = 'https://npm.pkg.github.com'

/** npm whoami at GitHub Packages — fails fast on unknown / invalid tokens before publish. */
export async function probeGitHubPackagesWrite(
  token: string,
  registry = DEFAULT_REGISTRY,
  env: NodeJS.ProcessEnv = process.env,
): Promise<ProbeWriteResult> {
  const normalized = normalizeToken(token)
  const ghWrite = readGhWritePackagesHint(env)
  if (ghWrite === false) {
    return {
      ok: false,
      message:
        'GitHub CLI token lacks write:packages — run: gh auth refresh -h github.com -s write:packages,read:packages',
    }
  }

  try {
    const res = await fetch(`${registry}/-/whoami`, {
      headers: {
        Authorization: `Bearer ${normalized}`,
        Accept: 'application/json',
      },
    })
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        message:
          'GitHub Packages rejected token (401/403). Use a PAT or gh auth with write:packages and authorize SSO for the org.',
      }
    }
    if (!res.ok) {
      return {
        ok: false,
        message: `GitHub Packages whoami failed: HTTP ${res.status}`,
      }
    }
    const body = (await res.json()) as { username?: string }
    const username = typeof body.username === 'string' ? body.username : undefined
    if (!username) {
      return { ok: false, message: 'GitHub Packages whoami returned no username' }
    }
    return { ok: true, username }
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    }
  }
}

/** When token comes from gh, require write:packages in active token scopes. */
function readGhWritePackagesHint(env: NodeJS.ProcessEnv): boolean | null {
  if (env.FOOTHOLD_SKIP_GH_WRITE_SCOPE_CHECK === '1') return null
  try {
    const out = execSync('gh auth status 2>&1', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const combined = out.toLowerCase()
    if (combined.includes('write:packages')) return true
    if (combined.includes('read:packages')) return false
    return null
  } catch {
    return null
  }
}