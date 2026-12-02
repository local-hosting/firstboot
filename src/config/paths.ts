import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export {
  deskConsumerScopesCandidates,
  orgNamedConsumerScopesCandidates,
  readConsumerInstallConfig,
  resolveConsumerScopesPath,
  userConsumerScopesCandidates,
  type ConsumerInstallPackageJson,
} from './consumer-scopes-path.js'

import {
  readConsumerInstallConfig,
} from './consumer-scopes-path.js'

/** Package root — CLI/ESM only (`import.meta`). Keep out of `foothold/vite` CJS graph. */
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

export function bundledExampleDependencyPolicyPath(): string {
  return join(packageRootDir(), 'defaults/dependency-policy.example.json')
}

export function bundledExampleBrandScanPath(): string {
  return join(packageRootDir(), 'defaults/brand-scan.example.json')
}

/** Walk parents for desk `dependency-policy.json` (sibling to consumer-scopes). */
export function deskDependencyPolicyCandidates(
  repoRoot: string,
  maxLevels = 8,
): string[] {
  const found: string[] = []
  let dir = repoRoot
  for (let i = 0; i < maxLevels; i++) {
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
    for (const rel of [
      '.github/foothold/dependency-policy.json',
      'foothold/dependency-policy.json',
    ]) {
      const candidate = join(dir, rel)
      if (existsSync(candidate)) found.push(candidate)
    }
  }
  return found
}

/** Resolve policy: explicit → env → desk walk-up → XDG → repo `dependency-policy.json`. */
/** Org-wide scan roots file (desk `.github/foothold/org-scan.json`). */
export function resolveOrgScanConfigPath(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  explicit?: string,
): string | null {
  if (explicit) return resolve(repoRoot, explicit)
  const fromEnv = env.FOOTHOLD_SCAN_CONFIG
  if (fromEnv && existsSync(fromEnv)) return fromEnv

  let dir = resolve(repoRoot)
  for (let i = 0; i < 12; i++) {
    for (const rel of ['.github/foothold/org-scan.json', 'foothold/org-scan.json']) {
      const candidate = join(dir, rel)
      if (existsSync(candidate)) return candidate
    }
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }

  const repoCandidates = [
    join(repoRoot, 'org-scan.json'),
    join(repoRoot, 'tooling/org-scan.json'),
  ]
  for (const path of repoCandidates) {
    if (existsSync(path)) return path
  }

  return null
}

export function orgNamedDependencyPolicyCandidates(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const home = env.HOME ?? env.USERPROFILE ?? homedir()
  const xdg = env.XDG_CONFIG_HOME ?? join(home, '.config')
  const configRoots = [join(xdg, 'foothold'), join(home, '.foothold')]
  const out: string[] = []
  let dir = resolve(repoRoot)
  for (let i = 0; i < 8; i++) {
    const parent = dirname(dir)
    if (parent === dir) break
    const orgFolder = basename(parent)
    for (const root of configRoots) {
      out.push(join(root, `dependency-policy.${orgFolder}.json`))
    }
    dir = parent
  }
  return out
}

export function resolveDependencyPolicyPath(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  explicit?: string,
): string | null {
  if (explicit) return explicit
  const fromEnv = env.FOOTHOLD_DEPS_POLICY_PATH
  if (fromEnv && existsSync(fromEnv)) return fromEnv

  for (const path of orgNamedDependencyPolicyCandidates(repoRoot, env)) {
    if (existsSync(path)) return path
  }

  for (const path of deskDependencyPolicyCandidates(repoRoot)) {
    return path
  }

  const xdgHome = env.XDG_CONFIG_HOME ?? join(env.HOME ?? homedir(), '.config')
  const userCandidates = [
    join(xdgHome, 'foothold', 'dependency-policy.json'),
    join(env.HOME ?? homedir(), '.foothold', 'dependency-policy.json'),
  ]
  for (const path of userCandidates) {
    if (existsSync(path)) return path
  }

  const repoCandidates = [
    join(repoRoot, 'dependency-policy.json'),
    join(repoRoot, 'tooling/dependency-policy.json'),
    join(repoRoot, 'config/dependency-policy.json'),
  ]
  for (const path of repoCandidates) {
    if (existsSync(path)) return path
  }

  return null
}

function resolveRelative(repoRoot: string, rel: string): string {
  return join(repoRoot, rel)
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