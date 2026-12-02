// Copyright (C) 2026 Westlane LLC — MIT

import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'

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
 * User config profiles named by parent folder on disk (`consumer-scopes.my-org.json`
 * when the repo lives under `…/my-org/<repo>`). Nearest parent first.
 */
export function orgNamedConsumerScopesCandidates(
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
      out.push(join(root, `consumer-scopes.${orgFolder}.json`))
    }
    dir = parent
  }
  return out
}

/** Walk parents for `<desk>/.github/foothold/` or `<desk>/foothold/` scopes. */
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

/** Resolve scopes: explicit → env → org-folder profile → desk walk-up → XDG → package.json → repo file. */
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

  const pkg = readConsumerInstallConfig(repoRoot)
  const fromPkg = pkg.consumerInstall?.manifest ?? pkg.devRegistry?.manifest
  if (fromPkg) {
    const abs = resolveRelative(repoRoot, fromPkg)
    if (existsSync(abs)) return abs
  }

  for (const path of deskConsumerScopesCandidates(repoRoot)) {
    if (existsSync(path)) return path
  }

  for (const path of orgNamedConsumerScopesCandidates(repoRoot, env)) {
    if (existsSync(path)) return path
  }

  for (const path of userConsumerScopesCandidates(env)) {
    if (existsSync(path)) return path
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
