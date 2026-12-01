import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import type { BrandScanManifest } from '../types/brand-scan.js'

function normalizeNeedles(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const trimmed = item.trim()
    if (trimmed.length < 2) continue
    out.push(trimmed)
  }
  return [...new Set(out)]
}

function normalizePrefixes(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out = raw
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().replace(/\\/g, '/'))
    .filter(Boolean)
  return out.length > 0 ? out : undefined
}

export function loadBrandScanManifest(path: string): BrandScanManifest {
  const raw = JSON.parse(readFileSync(path, 'utf8')) as BrandScanManifest
  return {
    needles: normalizeNeedles(raw.needles),
    include: normalizePrefixes(raw.include),
    exclude: normalizePrefixes(raw.exclude),
  }
}

export function userBrandScanCandidates(env: NodeJS.ProcessEnv = process.env): string[] {
  const home = env.HOME ?? env.USERPROFILE ?? homedir()
  const xdg = env.XDG_CONFIG_HOME ?? join(home, '.config')
  return [
    join(xdg, 'foothold', 'brand-scan.json'),
    join(home, '.foothold', 'brand-scan.json'),
  ]
}

export function deskBrandScanCandidates(repoRoot: string, maxLevels = 8): string[] {
  const found: string[] = []
  let dir = repoRoot
  for (let i = 0; i < maxLevels; i++) {
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
    for (const rel of ['.github/foothold/brand-scan.json', 'foothold/brand-scan.json']) {
      const candidate = join(dir, rel)
      if (existsSync(candidate)) found.push(candidate)
    }
  }
  return found
}

/** Resolve brand scan: explicit → env → desk walk-up → XDG. Missing = brand rules off. */
export function resolveBrandScanPath(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  explicit?: string,
): string | null {
  if (explicit) {
    const abs = resolve(repoRoot, explicit)
    return existsSync(abs) ? abs : null
  }
  const fromEnv = env.FOOTHOLD_BRAND_SCAN_PATH
  if (fromEnv && existsSync(fromEnv)) return fromEnv

  for (const path of deskBrandScanCandidates(repoRoot)) {
    return path
  }

  for (const path of userBrandScanCandidates(env)) {
    if (existsSync(path)) return path
  }

  return null
}

export function loadBrandScanForRepo(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  explicit?: string,
): BrandScanManifest | null {
  const path = resolveBrandScanPath(repoRoot, env, explicit)
  if (!path) return null
  const manifest = loadBrandScanManifest(path)
  if (manifest.needles.length === 0) return null
  return manifest
}

export function pathMatchesBrandScan(relPath: string, manifest: BrandScanManifest): boolean {
  const path = relPath.replace(/\\/g, '/')
  if (manifest.exclude?.some((prefix) => path === prefix || path.startsWith(prefix))) {
    return false
  }
  if (!manifest.include?.length) return true
  return manifest.include.some((prefix) => path === prefix || path.startsWith(prefix))
}
