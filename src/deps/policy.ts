import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  bundledExampleDependencyPolicyPath,
  resolveDependencyPolicyPath,
} from '../config/paths.js'
import type { DependencyPolicyManifest } from '../types/dependency-policy.js'

export function loadDependencyPolicyManifest(path: string): DependencyPolicyManifest {
  return JSON.parse(readFileSync(path, 'utf8')) as DependencyPolicyManifest
}

export function loadDependencyPolicyForRepo(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  explicitPath?: string,
): { path: string | null; manifest: DependencyPolicyManifest | null } {
  const path = resolveDependencyPolicyPath(repoRoot, env, explicitPath)
  if (!path) return { path: null, manifest: null }
  return { path, manifest: loadDependencyPolicyManifest(path) }
}

export function exampleDependencyPolicyPath(): string {
  return bundledExampleDependencyPolicyPath()
}