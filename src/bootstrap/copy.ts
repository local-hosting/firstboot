import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { packageRootDir } from '../config/paths.js'

const BOOTSTRAP_FILES = ['resolve-cli.mjs', 'run.mjs', 'yarn-wrap.cjs'] as const

export const FOOTHOLD_YARN_PATH = 'scripts/foothold/yarn-wrap.cjs'

export const FOOTHOLD_BOOTSTRAP_INSTALL = 'node scripts/foothold/yarn-wrap.cjs install'
export const FOOTHOLD_BOOTSTRAP_POSTINSTALL =
  'node scripts/foothold/run.mjs consumer-install && node scripts/foothold/run.mjs portals-restore'

export function bundledBootstrapDir(): string {
  return join(packageRootDir(), 'bootstrap')
}

export function copyBootstrapScripts(repoRoot: string): string[] {
  const destDir = join(repoRoot, 'scripts', 'foothold')
  const srcDir = bundledBootstrapDir()
  mkdirSync(destDir, { recursive: true })
  const created: string[] = []
  for (const name of BOOTSTRAP_FILES) {
    const src = join(srcDir, name)
    const dest = join(destDir, name)
    if (!existsSync(src)) {
      throw new Error(`foothold bootstrap missing: ${src}`)
    }
    copyFileSync(src, dest)
    created.push(dest)
  }
  return created
}

export { ensureFootholdYarnPath } from './yarnrc.js'