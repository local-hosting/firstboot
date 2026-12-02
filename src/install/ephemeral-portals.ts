import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { isRegistryOnly, loadConsumerScopesForRepo } from '../discovery/manifest.js'
import { resolveFootholdSelfRoot } from './foothold-self.js'
import {
  applySiblingPortals,
  planSiblingPortals,
  type SiblingPortalPlan,
} from './foothold-install.js'

export const PORTALS_BACKUP_REL = '.foothold/package.json.bak'
export const PORTALS_ACTIVE_REL = '.foothold/portals-active'

const FOOTHOLD_PKG = 'foothold'

export type EphemeralPortalsResult = {
  applied: boolean
  plans: SiblingPortalPlan[]
  reason?: string
}

function backupPath(repoRoot: string): string {
  return join(repoRoot, PORTALS_BACKUP_REL)
}

function activePath(repoRoot: string): string {
  return join(repoRoot, PORTALS_ACTIVE_REL)
}

function toPortalSpec(repoRoot: string, absolutePath: string): string {
  let rel = relative(repoRoot, absolutePath).replace(/\\/g, '/')
  if (!rel || rel === '.') return 'portal:.'
  if (!rel.startsWith('.')) rel = `./${rel}`
  return `portal:${rel}`
}

export function planAllSiblingPortals(
  repoRoot: string,
  pkg: Parameters<typeof planSiblingPortals>[1],
  env: NodeJS.ProcessEnv = process.env,
  manifest: ReturnType<typeof loadConsumerScopesForRepo> = loadConsumerScopesForRepo(
    repoRoot,
    env,
  ),
): SiblingPortalPlan[] {
  return augmentPlans(repoRoot, pkg, planSiblingPortals(repoRoot, pkg, { manifest, env }), env)
}

function augmentPlans(
  repoRoot: string,
  pkg: Parameters<typeof planSiblingPortals>[1],
  plans: SiblingPortalPlan[],
  env: NodeJS.ProcessEnv,
): SiblingPortalPlan[] {
  const spec = pkg.devDependencies?.[FOOTHOLD_PKG]
  if (!spec || spec.startsWith('portal:') || spec.startsWith('workspace:')) {
    return plans
  }
  if (plans.some((p) => p.packageName === FOOTHOLD_PKG)) return plans
  const footholdRoot = resolveFootholdSelfRoot(repoRoot, env)
  if (!footholdRoot) return plans
  return [
    ...plans,
    {
      packageName: FOOTHOLD_PKG,
      absolutePath: footholdRoot,
      portalSpec: toPortalSpec(repoRoot, footholdRoot),
      previousSpec: spec,
      block: 'devDependencies',
    },
  ]
}

export function runPortalsApply(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  options: { quiet?: boolean } = {},
): EphemeralPortalsResult {
  const root = resolve(repoRoot)
  const pkgPath = join(root, 'package.json')
  if (!existsSync(pkgPath)) {
    return { applied: false, plans: [], reason: 'no package.json' }
  }

  const manifest = loadConsumerScopesForRepo(root, env)
  if (manifest && isRegistryOnly(manifest, env)) {
    return { applied: false, plans: [], reason: 'registry-only' }
  }

  if (existsSync(activePath(root))) {
    return { applied: false, plans: [], reason: 'portals already active' }
  }

  const originalText = readFileSync(pkgPath, 'utf8')
  const pkg = JSON.parse(originalText) as Parameters<typeof planSiblingPortals>[1]
  const plans = augmentPlans(
    root,
    pkg,
    planSiblingPortals(root, pkg, { manifest, env }),
    env,
  )

  if (plans.length === 0) {
    return { applied: false, plans: [], reason: 'no sibling portals' }
  }

  mkdirSync(join(root, '.foothold'), { recursive: true })
  writeFileSync(backupPath(root), originalText, 'utf8')
  const patched = applySiblingPortals(pkg, plans)
  writeFileSync(pkgPath, `${JSON.stringify(patched, null, 2)}\n`, 'utf8')
  writeFileSync(activePath(root), `${new Date().toISOString()}\n`, 'utf8')

  if (!options.quiet) {
    console.log(`foothold portals-apply: ${plans.length} sibling package(s)`)
    if (process.env.FOOTHOLD_PORTALS_VERBOSE === '1') {
      for (const plan of plans) {
        console.log(`  ${plan.packageName} → ${plan.portalSpec}`)
      }
    }
  }

  return { applied: true, plans }
}

export function runPortalsRestore(
  repoRoot: string,
  options: { quiet?: boolean } = {},
): { restored: boolean; reason?: string } {
  const root = resolve(repoRoot)
  const bak = backupPath(root)
  const pkgPath = join(root, 'package.json')
  if (!existsSync(bak)) {
    return { restored: false, reason: 'no backup' }
  }
  writeFileSync(pkgPath, readFileSync(bak, 'utf8'), 'utf8')
  try {
    rmSync(bak)
    if (existsSync(activePath(root))) rmSync(activePath(root))
  } catch {
    // best-effort
  }
  if (!options.quiet) console.log('foothold portals-restore: package.json restored')
  return { restored: true }
}