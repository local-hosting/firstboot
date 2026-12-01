import { normalizeToken, readGitHubPackagesToken } from './token.js'

export type EnsureResult = {
  ok: boolean
  token: string | null
  exports: Record<string, string>
  message?: string
}

export function ensureGitHubPackagesAuth(
  env: NodeJS.ProcessEnv = process.env,
): EnsureResult {
  const token = readGitHubPackagesToken(env)
  if (!token) {
    return {
      ok: false,
      token: null,
      exports: {},
      message:
        'No GitHub Packages token. Run: gh auth login -s read:packages (SSO per org) or set NODE_AUTH_TOKEN.',
    }
  }

  const normalized = normalizeToken(token)
  return {
    ok: true,
    token: normalized,
    exports: {
      NODE_AUTH_TOKEN: normalized,
      NPM_TOKEN: normalized,
      GH_PAT: normalized,
    },
  }
}

export function applyEnsureToProcess(env: NodeJS.ProcessEnv = process.env): EnsureResult {
  const result = ensureGitHubPackagesAuth(env)
  if (result.ok && result.token) {
    env.NODE_AUTH_TOKEN = result.token
    env.NPM_TOKEN = result.token
    env.GH_PAT = result.token
  }
  return result
}