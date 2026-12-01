import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export function packageRootDir(): string {
  let dir = dirname(fileURLToPath(import.meta.url))
  for (let i = 0; i < 4; i++) {
    if (existsSync(join(dir, 'package.json'))) {
      const name = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { name?: string }
      if (name.name === 'foothold') {
        return dir
      }
    }
    dir = join(dir, '..')
  }
  return join(dirname(fileURLToPath(import.meta.url)), '../..')
}

export function bundledExampleManifestPath(): string {
  return join(packageRootDir(), 'defaults/consumer-scopes.example.json')
}

export function bundledExampleNpmrcPath(): string {
  return join(packageRootDir(), 'defaults/consumer.npmrc.example')
}

export function bundledExampleYarnrcPath(): string {
  return join(packageRootDir(), 'defaults/consumer.yarnrc.example.yml')
}

export type ConsumerInstallPackageJson = {
  consumerInstall?: {
    manifest?: string
    workspace?: string
    npmrcTemplate?: string
    yarnrcTemplate?: string
  }
  devRegistry?: {
    manifest?: string
    npmrcTemplate?: string
    yarnrcTemplate?: string
  }
}

export function readConsumerInstallConfig(repoRoot: string): ConsumerInstallPackageJson {
  const pkgPath = join(repoRoot, 'package.json')
  if (!existsSync(pkgPath)) return {}
  return JSON.parse(readFileSync(pkgPath, 'utf8')) as ConsumerInstallPackageJson
}

function resolveRelative(repoRoot: string, rel: string): string {
  return join(repoRoot, rel)
}

/** User / desk-level scopes (one file for many sibling repos). */
export function userConsumerScopesCandidates(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const home = env.HOME ?? env.USERPROFILE ?? homedir()
  const xdg = env.XDG_CONFIG_HOME ?? join(home, '.config')
  return [
    join(xdg, 'foothold', 'consumer-scopes.json'),
    join(home, '.foothold', 'consumer-scopes.json'),
  ]
}

/**
 * Walk parents of `repoRoot` for desk layouts:
 *   <desk>/.github/foothold/consumer-scopes.json
 *   <desk>/foothold/consumer-scopes.json
 */
export function deskConsumerScopesCandidates(
  repoRoot: string,
  maxLevels = 8,
): string[] {
  const found: string[] = []
  let dir = repoRoot
  for (let i = 0; i < maxLevels; i++) {
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
    for (const rel of ['.github/foothold/consumer-scopes.json', 'foothold/consumer-scopes.json']) {
      const candidate = join(dir, rel)
      if (existsSync(candidate)) found.push(candidate)
    }
  }
  return found
}

/**
 * Resolve scopes: explicit → env → walk-up desk → user XDG → package.json → repo override.
 * Desk/org state lives above repos; a repo file is only a rare override.
 * Org-folder sibling linking works without a scopes file; scopes are for
 * registry auth, monorepos, and package overrides.
 */
export function resolveConsumerScopesPath(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  explicit?: string,
): string | null {
  if (explicit) return explicit
  const fromEnv = env.FOOTHOLD_SCOPES_PATH ?? env.CONSUMER_SCOPES_PATH
  if (fromEnv && existsSync(fromEnv)) {
    return fromEnv
  }

  for (const path of deskConsumerScopesCandidates(repoRoot)) {
    return path
  }

  for (const path of userConsumerScopesCandidates(env)) {
    if (existsSync(path)) return path
  }

  const pkg = readConsumerInstallConfig(repoRoot)
  const fromPkg =
    pkg.consumerInstall?.manifest ?? pkg.devRegistry?.manifest
  if (fromPkg) {
    const abs = resolveRelative(repoRoot, fromPkg)
    if (existsSync(abs)) return abs
  }

  const repoCandidates = [
    join(repoRoot, 'consumer-scopes.json'),
    join(repoRoot, 'tooling/consumer-scopes.json'),
    join(repoRoot, 'config/consumer-scopes.json'),
  ]
  for (const path of repoCandidates) {
    if (existsSync(path)) return path
  }

  return null
}

export function resolveNpmrcTemplatePath(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  explicit?: string,
): string {
  if (explicit && existsSync(explicit)) return explicit
  if (env.CONSUMER_NPMRC_TEMPLATE && existsSync(env.CONSUMER_NPMRC_TEMPLATE)) {
    return env.CONSUMER_NPMRC_TEMPLATE
  }

  const pkg = readConsumerInstallConfig(repoRoot)
  const fromPkg =
    pkg.consumerInstall?.npmrcTemplate ?? pkg.devRegistry?.npmrcTemplate
  if (fromPkg) {
    const abs = resolveRelative(repoRoot, fromPkg)
    if (existsSync(abs)) return abs
  }

  const candidates = [
    join(repoRoot, 'consumer.npmrc.template'),
    join(repoRoot, '.npmrc.template'),
    join(repoRoot, 'tooling/consumer.npmrc.template'),
  ]
  for (const path of candidates) {
    if (existsSync(path)) return path
  }

  return bundledExampleNpmrcPath()
}

export function resolveYarnrcTemplatePath(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  explicit?: string,
): string {
  if (explicit && existsSync(explicit)) return explicit
  if (env.CONSUMER_YARNRC_TEMPLATE && existsSync(env.CONSUMER_YARNRC_TEMPLATE)) {
    return env.CONSUMER_YARNRC_TEMPLATE
  }

  const pkg = readConsumerInstallConfig(repoRoot)
  const fromPkg =
    pkg.consumerInstall?.yarnrcTemplate ?? pkg.devRegistry?.yarnrcTemplate
  if (fromPkg) {
    const abs = resolveRelative(repoRoot, fromPkg)
    if (existsSync(abs)) return abs
  }

  const candidates = [
    join(repoRoot, 'consumer.yarnrc.template.yml'),
    join(repoRoot, 'tooling/consumer.yarnrc.template.yml'),
  ]
  for (const path of candidates) {
    if (existsSync(path)) return path
  }

  return bundledExampleYarnrcPath()
}