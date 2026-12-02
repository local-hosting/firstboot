import {
  existsSync,
  lstatSync,
  mkdirSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import {
  isRegistryOnly,
  listDeclaredScopedDeps,
  loadConsumerScopesForRepo,
  resolveSiblingInstallPath,
} from '../discovery/manifest.js'
import type { ConsumerScopesManifest } from '../types/consumer-scopes.js'

function resolvePath(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

function sameSymlink(linkPath: string, targetDir: string): boolean {
  try {
    if (!lstatSync(linkPath).isSymbolicLink()) return false
    const current = resolvePath(dirname(linkPath) + '/' + readlinkSync(linkPath))
    return current === resolvePath(targetDir)
  } catch {
    return false
  }
}

function linkPackageDir(nodeModulesPkg: string, siblingDir: string, log: (msg: string) => void): void {
  mkdirSync(dirname(nodeModulesPkg), { recursive: true })
  if (sameSymlink(nodeModulesPkg, siblingDir)) return

  const stat = lstatSync(nodeModulesPkg, { throwIfNoEntry: false })
  if (stat?.isSymbolicLink()) {
    rmSync(nodeModulesPkg, { force: true })
  } else if (stat) {
    rmSync(nodeModulesPkg, { recursive: true, force: true })
  }

  symlinkSync(siblingDir, nodeModulesPkg, 'dir')
  log(`consumer-install: ${nodeModulesPkg} → ${siblingDir}`)
}

export type ConsumerInstallOptions = {
  repoRoot?: string
  manifestPath?: string
  env?: NodeJS.ProcessEnv
  quiet?: boolean
}

export function runConsumerInstall(options: ConsumerInstallOptions = {}): void {
  const repoRoot = options.repoRoot ?? process.cwd()
  const env = options.env ?? process.env
  const manifest = loadConsumerScopesForRepo(repoRoot, env, options.manifestPath)

  if (!manifest) {
    if (!options.quiet) {
      console.warn(
        'consumer-install: no consumer-scopes.json — add one or set CONSUMER_SCOPES_PATH (see defaults/consumer-scopes.example.json)',
      )
    }
    return
  }

  if (isRegistryOnly(manifest, env)) {
    return
  }

  if (!existsSync(join(repoRoot, 'node_modules'))) {
    return
  }

  const log = options.quiet
    ? () => {}
    : (msg: string) => {
        console.log(msg)
      }

  const deps = listDeclaredScopedDeps(repoRoot)
  for (const packageName of deps) {
    const parts = packageName.split('/')
    const scopeDir = join(repoRoot, 'node_modules', parts[0]!)
    const pkgDir = join(scopeDir, parts[1]!)

    const sibling = resolveSiblingInstallPath(repoRoot, packageName, manifest, env)
    if (!sibling) continue

    linkPackageDir(pkgDir, sibling, log)
  }

  linkOptionalDedupePackages(repoRoot, manifest, env, log)
}

function linkOptionalDedupePackages(
  repoRoot: string,
  manifest: ConsumerScopesManifest,
  env: NodeJS.ProcessEnv,
  log: (msg: string) => void,
): void {
  const dedupe = manifest.dedupePackages ?? []
  for (const { fromDependency, intoNodeModulesPath } of dedupe) {
    const fromRoot = resolveSiblingInstallPath(repoRoot, fromDependency, manifest, env)
    if (!fromRoot) continue
    const monorepoRoot = dirname(dirname(fromRoot))
    const source = join(monorepoRoot, intoNodeModulesPath)
    const dest = join(repoRoot, 'node_modules', intoNodeModulesPath)
    if (!existsSync(source)) continue
    linkPackageDir(dest, source, log)
  }
}