import { spawnSync, type SpawnSyncReturns } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

export function resolveBerryCliPath(repoRoot: string): string | null {
  const releases = join(resolve(repoRoot), '.yarn/releases')
  if (!existsSync(releases)) return null
  const release = readdirSync(releases).find((f) => f.startsWith('yarn-') && f.endsWith('.cjs'))
  return release ? join(releases, release) : null
}

export function runYarnCli(
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
): SpawnSyncReturns<string> {
  const berry = resolveBerryCliPath(cwd)
  const yarnEnv = { ...env, YARN_IGNORE_PATH: '1' }
  if (berry) {
    return spawnSync(process.execPath, [berry, ...args], {
      cwd,
      env: yarnEnv,
      encoding: 'utf8',
      stdio: 'inherit',
      shell: false,
    })
  }
  return spawnSync('yarn', args, {
    cwd,
    env: yarnEnv,
    encoding: 'utf8',
    stdio: 'inherit',
    shell: false,
  })
}