import { spawnSync } from 'node:child_process'
import { applyEnsureToProcess } from '../auth/ensure.js'
import { createEphemeralRegistryAuth } from '../auth/ephemeral.js'
import { probeGitHubPackages } from '../auth/probe.js'
import { probeGitHubPackagesWrite } from '../auth/probe-write.js'

export type PublishRunOptions = {
  repoRoot: string
  command: string[]
  confirm: boolean
  skipProbe?: boolean
  skipWriteProbe?: boolean
}

export type PublishRunResult = {
  status: number
  message?: string
}

export async function runPublish(options: PublishRunOptions): Promise<PublishRunResult> {
  if (!options.confirm) {
    return {
      status: 1,
      message:
        'Refusing registry publish without --confirm. Usage: foothold publish --confirm -- <command> [args...]',
    }
  }
  if (options.command.length === 0) {
    return {
      status: 1,
      message: 'Missing publish command. Usage: foothold publish --confirm -- <command> [args...]',
    }
  }

  const ensured = applyEnsureToProcess()
  if (!ensured.ok || !ensured.token) {
    return {
      status: 1,
      message: ensured.message ?? 'GitHub Packages auth required (foothold ensure)',
    }
  }

  if (!options.skipProbe) {
    const readProbe = await probeGitHubPackages(options.repoRoot)
    if (!readProbe.ok) {
      return {
        status: 1,
        message: readProbe.message ?? 'GitHub Packages read probe failed',
      }
    }
  }

  if (!options.skipWriteProbe) {
    const writeProbe = await probeGitHubPackagesWrite(ensured.token)
    if (!writeProbe.ok) {
      return {
        status: 1,
        message: writeProbe.message ?? 'GitHub Packages publish auth probe failed',
      }
    }
    console.log(`✅ publish auth ok (${writeProbe.username})`)
  }

  const childEnv: NodeJS.ProcessEnv = { ...process.env, FOOTHOLD_PUBLISH: '1' }
  try {
    Object.assign(childEnv, createEphemeralRegistryAuth(options.repoRoot, ensured.token).env)
  } catch (err) {
    return {
      status: 1,
      message: `registry auth: ${err instanceof Error ? err.message : String(err)}`,
    }
  }

  const [cmd, ...args] = options.command
  const r = spawnSync(cmd!, args, {
    cwd: options.repoRoot,
    stdio: 'inherit',
    shell: false,
    env: childEnv,
  })
  return { status: r.status ?? 1 }
}