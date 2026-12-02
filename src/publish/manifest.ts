import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { FootholdPublishManifest } from '../types/publish.js'

const DEFAULT_PATHS = [
  '.github/foothold/publish.json',
  'config/foothold/publish.json',
] as const

export function loadFootholdPublishManifest(repoRoot: string): FootholdPublishManifest {
  for (const rel of DEFAULT_PATHS) {
    const abs = join(repoRoot, rel)
    if (!existsSync(abs)) continue
    try {
      return JSON.parse(readFileSync(abs, 'utf8')) as FootholdPublishManifest
    } catch {
      return {}
    }
  }
  return {}
}