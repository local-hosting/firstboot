import { createEphemeralRegistryAuth } from '../auth/ephemeral.js'
import { probeGitHubPackages } from '../auth/probe.js'
import { probeGitHubPackagesWrite } from '../auth/probe-write.js'
import { normalizeToken, readPublishGitHubPackagesToken } from '../auth/token.js'
import { runWorkspacePublish } from './workspace.js'

export type PublishRunOptions = {
  repoRoot: string
  confirm: boolean
  distTag?: string
  dryRun?: boolean
  skipProbe?: boolean
  skipWriteProbe?: boolean
}

export type PublishRunResult = {
  status: number
  message?: string
}

const USAGE =
  'Usage: foothold publish --confirm [--tag dist-tag] [--dry-run]  (workspace packages with publishConfig.registry)'

export async function runPublish(options: PublishRunOptions): Promise<PublishRunResult> {
  if (!options.confirm) {
    return {
      status: 1,
      message: `Refusing registry publish without --confirm. ${USAGE}`,
    }
  }

  const tokenRaw = readPublishGitHubPackagesToken(process.env)
  if (!tokenRaw) {
    return {
      status: 1,
      message:
        'No GitHub Packages token. Run: gh auth login -s write:packages,read:packages (SSO per org) or set NODE_AUTH_TOKEN in CI.',
    }
  }
  const token = normalizeToken(tokenRaw)
  process.env.NODE_AUTH_TOKEN = token
  process.env.NPM_TOKEN = token
  process.env.GH_PAT = token

  if (!options.skipWriteProbe) {
    const writeProbe = await probeGitHubPackagesWrite(token)
    if (!writeProbe.ok) {
      return {
        status: 1,
        message: writeProbe.message ?? 'GitHub Packages publish auth probe failed',
      }
    }
    console.log(`✅ publish auth ok (${writeProbe.username})`)
  }

  if (!options.skipProbe) {
    const readProbe = await probeGitHubPackages(options.repoRoot, process.env)
    if (!readProbe.ok) {
      console.warn(
        `⚠️  ${readProbe.message ?? 'GitHub Packages read probe failed'} — continuing after publish whoami ok`,
      )
    }
  }

  const childEnv: NodeJS.ProcessEnv = { ...process.env, FOOTHOLD_PUBLISH: '1' }
  try {
    Object.assign(childEnv, createEphemeralRegistryAuth(options.repoRoot, token).env)
  } catch (err) {
    return {
      status: 1,
      message: `registry auth: ${err instanceof Error ? err.message : String(err)}`,
    }
  }

  const ws = runWorkspacePublish({
    repoRoot: options.repoRoot,
    env: childEnv,
    distTag: options.distTag,
    dryRun: options.dryRun,
  })
  return { status: ws.status, message: ws.message }
}