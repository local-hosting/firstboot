import { spawnSync } from 'node:child_process'

export function assertAnonymousCannotViewPackage(options: {
  registry: string
  name: string
  version: string
  distTag?: string
}): { ok: boolean; message?: string } {
  const spec =
    options.distTag && options.distTag !== 'latest'
      ? `${options.name}@${options.distTag}`
      : `${options.name}@${options.version}`

  const env = { ...process.env }
  delete env.NPM_CONFIG_USERCONFIG
  delete env.npm_config_userconfig
  delete env.NODE_AUTH_TOKEN
  delete env.NPM_TOKEN
  delete env.GH_PAT
  env.NPM_CONFIG_USERCONFIG = '/dev/null'

  const r = spawnSync(
    'npm',
    ['--userconfig=/dev/null', 'view', spec, 'version', '--registry', options.registry],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env },
  )
  if (r.status === 0) {
    return {
      ok: false,
      message: `${spec} is visible without auth on ${options.registry}`,
    }
  }
  return { ok: true }
}