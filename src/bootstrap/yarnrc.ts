import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { FOOTHOLD_YARN_PATH } from './copy.js'

export function ensureFootholdYarnPath(repoRoot: string): { updated: boolean } {
  const yarnrcPath = join(repoRoot, '.yarnrc.yml')
  if (!existsSync(yarnrcPath)) {
    return { updated: false }
  }
  const raw = readFileSync(yarnrcPath, 'utf8')
  const doc = (raw.trim() ? parse(raw) : {}) as Record<string, unknown>
  if (doc.yarnPath === FOOTHOLD_YARN_PATH) {
    return { updated: false }
  }
  doc.yarnPath = FOOTHOLD_YARN_PATH
  writeFileSync(yarnrcPath, `${stringify(doc)}`, 'utf8')
  return { updated: true }
}