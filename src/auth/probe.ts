import {
  loadConsumerScopesForRepo,
  manifestOrEmpty,
} from '../discovery/manifest.js'
import {
  normalizeToken,
  readGitHubPackagesToken,
  readPublishGitHubPackagesToken,
} from './token.js'

function probeToken(env: NodeJS.ProcessEnv): string | null {
  const ci = env.CI === '1' || env.CI === 'true' || env.GITHUB_ACTIONS === 'true'
  return ci ? readGitHubPackagesToken(env) : readPublishGitHubPackagesToken(env)
}

export type ProbeResult = {
  ok: boolean
  tokenPresent: boolean
  packages: { name: string; status: number | 'skip' }[]
  message?: string
}

export async function probeGitHubPackages(
  repoRoot: string = process.cwd(),
  env: NodeJS.ProcessEnv = process.env,
): Promise<ProbeResult> {
  const token = probeToken(env)
  const manifest = manifestOrEmpty(loadConsumerScopesForRepo(repoRoot, env))
  const probePackages = manifest.probePackages ?? []

  if (!token) {
    return {
      ok: false,
      tokenPresent: false,
      packages: probePackages.map((name) => ({ name, status: 'skip' as const })),
      message: 'No GitHub Packages token — gh auth login -s read:packages or set NODE_AUTH_TOKEN',
    }
  }

  if (probePackages.length === 0) {
    return {
      ok: true,
      tokenPresent: true,
      packages: [],
      message: 'Token present; add probePackages to consumer-scopes.json for HTTP checks',
    }
  }

  const normalized = normalizeToken(token)
  const packages: ProbeResult['packages'] = []
  let okCount = 0

  for (const name of probePackages) {
    const encoded = name.replace('/', '%2F')
    try {
      const res = await fetch(`https://npm.pkg.github.com/${encoded}`, {
        headers: {
          Authorization: `Bearer ${normalized}`,
          Accept: 'application/vnd.npm.install-v1+json',
        },
      })
      packages.push({ name, status: res.status })
      if (res.status === 200 || res.status === 302) okCount++
    } catch {
      packages.push({ name, status: 0 })
    }
  }

  return {
    ok: okCount > 0,
    tokenPresent: true,
    packages,
    message: okCount > 0 ? undefined : 'Token present but package probes failed (SSO or ACL?)',
  }
}