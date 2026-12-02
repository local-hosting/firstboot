import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { assertAnonymousCannotViewPackage } from './assert-private.js'
import { discoverPublishableWorkspaces } from './discover.js'
import { loadFootholdPublishManifest } from './manifest.js'
import { orderPublishableWorkspaces } from './order.js'
import type { PublishableWorkspace } from '../types/publish.js'

export type WorkspacePublishOptions = {
  repoRoot: string
  env: NodeJS.ProcessEnv
  distTag?: string
  dryRun?: boolean
}

export type WorkspacePublishResult = {
  status: number
  message?: string
  packages?: string[]
}

function filterPackages(
  packages: PublishableWorkspace[],
  manifestPackages?: string[],
): PublishableWorkspace[] {
  if (!manifestPackages?.length) return packages
  const allow = new Set(manifestPackages)
  return packages.filter((p) => allow.has(p.name))
}

function withUnprivateForPublish<T>(pkgDir: string, fn: () => T): T {
  const pkgPath = join(pkgDir, 'package.json')
  const original = readFileSync(pkgPath, 'utf8')
  const parsed = JSON.parse(original) as {
    private?: boolean
    publishConfig?: Record<string, unknown>
  }
  let touched = false
  try {
    if (parsed.private === true) {
      parsed.private = false
      touched = true
    }
    if (touched) {
      writeFileSync(pkgPath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8')
    }
    return fn()
  } finally {
    if (touched) writeFileSync(pkgPath, original, 'utf8')
  }
}

function publishOneWorkspace(
  pkg: PublishableWorkspace,
  env: NodeJS.ProcessEnv,
  distTag: string,
  dryRun: boolean,
): number {
  const access = pkg.access === 'public' ? 'public' : 'restricted'
  const args = ['npm', 'publish', '--access', access]
  if (distTag && distTag !== 'latest') {
    args.push('--tag', distTag)
  }

  if (dryRun) {
    console.log(`[dry-run] ${pkg.name}@${pkg.version} → ${pkg.registry} (${distTag})`)
    return 0
  }

  return withUnprivateForPublish(pkg.dir, () => {
    const r = spawnSync('yarn', args, {
      cwd: pkg.dir,
      stdio: 'inherit',
      shell: false,
      env: { ...env, NPM_CONFIG_REGISTRY: pkg.registry },
    })
    return r.status ?? 1
  })
}

export function runWorkspacePublish(options: WorkspacePublishOptions): WorkspacePublishResult {
  const manifest = loadFootholdPublishManifest(options.repoRoot)
  const distTag = options.distTag ?? 'latest'

  const discovered = discoverPublishableWorkspaces(options.repoRoot)
  if (discovered.length === 0) {
    return {
      status: 1,
      message:
        'No publishable workspaces (need publishConfig.registry on workspace package.json).',
    }
  }

  const filtered = filterPackages(discovered, manifest.packages)
  const ordered = orderPublishableWorkspaces(filtered, manifest.order)

  if (manifest.build && !options.dryRun) {
    console.log(`▶ ${manifest.build}`)
    const build = spawnSync(manifest.build, {
      cwd: options.repoRoot,
      shell: true,
      stdio: 'inherit',
      env: options.env,
    })
    if ((build.status ?? 1) !== 0) {
      return { status: build.status ?? 1, message: `Pre-publish build failed: ${manifest.build}` }
    }
  }

  console.log(`▶ publish ${ordered.length} workspace package(s) (tag: ${distTag})`)
  for (const pkg of ordered) {
    console.log(`\n🚀 ${pkg.name}@${pkg.version}`)
    const code = publishOneWorkspace(pkg, options.env, distTag, options.dryRun === true)
    if (code !== 0) {
      return { status: code, message: `Publish failed: ${pkg.name}@${pkg.version}` }
    }
    console.log(`   ✅ ${pkg.name}@${pkg.version}`)
  }

  const assertPrivate = manifest.assertPrivate !== false
  if (assertPrivate && !options.dryRun) {
    console.log('\n🔒 Asserting packages are not anonymously installable...')
    for (const pkg of ordered) {
      const check = assertAnonymousCannotViewPackage({
        registry: pkg.registry,
        name: pkg.name,
        version: pkg.version,
        distTag,
      })
      if (!check.ok) {
        return { status: 1, message: check.message }
      }
      console.log(`   ✅ anonymous blocked: ${pkg.name}@${pkg.version}`)
    }
  }

  return { status: 0, packages: ordered.map((p) => p.name) }
}