import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin as EsbuildPlugin } from 'esbuild'
import type { Plugin } from 'vite'

export type PackageExportEntry =
  | string
  | {
      browser?: string
      development?: string
      source?: string
      import?: string
      default?: string
      types?: string
      require?: string
    }

export type ResolvePackageExportOptions = {
  preferBrowser?: boolean
  /** When set with `preferBrowser`, only the package root (exact name) uses the browser condition. */
  preferBrowserRootOnly?: boolean
  preferDevelopment?: boolean
  /** @deprecated Default resolution already prefers `source` when present. */
  preferSource?: boolean
  /** Prefer `import` / `default` over `source` (e.g. when validating published dist). */
  preferBuilt?: boolean
}

export type PackageExportResolveTarget = {
  packageName: string
  packageRoot: string
  resolve?: ResolvePackageExportOptions
}

export type PackageExportResolvePluginOptions = {
  skipSpecifiers?: ReadonlySet<string>
  name?: string
}

function readExports(packageRoot: string): Record<string, PackageExportEntry> {
  const pkg = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8')) as {
    exports?: Record<string, PackageExportEntry>
  }
  return pkg.exports ?? {}
}

export function pickPackageExportTarget(
  entry: PackageExportEntry,
  options: ResolvePackageExportOptions = {},
): string | null {
  if (typeof entry === 'string') return entry
  if (options.preferBrowser && entry.browser) {
    if (typeof entry.browser === 'string') return entry.browser
    return pickPackageExportTarget(entry.browser, { ...options, preferBrowser: false })
  }
  if (options.preferDevelopment && entry.development) {
    if (typeof entry.development === 'string') return entry.development
    return pickPackageExportTarget(entry.development, { ...options, preferDevelopment: false })
  }
  if (options.preferSource && entry.source) return entry.source
  if (options.preferBuilt) {
    for (const key of ['import', 'default', 'require', 'types', 'source'] as const) {
      const candidate = entry[key]
      if (candidate === undefined) continue
      if (typeof candidate === 'string') return candidate
      const nested = pickPackageExportTarget(candidate, { ...options, preferBuilt: true })
      if (nested) return nested
    }
    return null
  }
  if (entry.source) return entry.source
  if (entry.development) return entry.development
  for (const key of ['import', 'default', 'require', 'types'] as const) {
    const candidate = entry[key]
    if (candidate === undefined) continue
    if (typeof candidate === 'string') return candidate
    const nested = pickPackageExportTarget(candidate, options)
    if (nested) return nested
  }
  return null
}

function exportMapKey(packageName: string, specifier: string): string | null {
  if (specifier === packageName) return '.'
  if (!specifier.startsWith(`${packageName}/`)) return null
  return `.${specifier.slice(packageName.length)}`
}

function substituteExportMapStar(template: string, suffix: string): string {
  return template.includes('*') ? template.replace(/\*/g, suffix) : template
}

function expandWildcardExportEntry(entry: PackageExportEntry, suffix: string): PackageExportEntry {
  if (typeof entry === 'string') {
    return substituteExportMapStar(entry, suffix)
  }
  const expanded: Record<string, string> = {}
  for (const [key, value] of Object.entries(entry)) {
    if (typeof value === 'string') {
      expanded[key] = substituteExportMapStar(value, suffix)
    }
  }
  return expanded as PackageExportEntry
}

const PACKAGE_EXPORT_CONDITIONS = new Set([
  'import',
  'require',
  'default',
  'types',
  'browser',
  'development',
  'source',
  'node',
  'module',
])

function isRootExportConditionsMap(exports: Record<string, PackageExportEntry>): boolean {
  const keys = Object.keys(exports)
  if (keys.length === 0) return false
  return keys.every((key) => PACKAGE_EXPORT_CONDITIONS.has(key) || key.endsWith('/*'))
}

function lookupExportEntry(
  exports: Record<string, PackageExportEntry>,
  subpathKey: string,
): PackageExportEntry | undefined {
  const direct = exports[subpathKey]
  if (direct !== undefined) return direct

  if (subpathKey === '.' && isRootExportConditionsMap(exports)) {
    return exports
  }

  for (const [pattern, entry] of Object.entries(exports)) {
    if (!pattern.endsWith('/*')) continue
    const prefix = pattern.slice(0, -1)
    if (!subpathKey.startsWith(prefix)) continue
    const suffix = subpathKey.slice(prefix.length)
    if (!suffix || suffix.includes('/')) continue
    return expandWildcardExportEntry(entry, suffix)
  }

  return undefined
}

function resolveExportEntryToFilesystem(
  packageRoot: string,
  exports: Record<string, PackageExportEntry>,
  entry: PackageExportEntry,
  resolveOptions: ResolvePackageExportOptions,
  depth = 0,
): string | null {
  if (depth > 16) return null
  const rel = pickPackageExportTarget(entry, resolveOptions)
  if (!rel || typeof rel !== 'string') return null

  let redirected: PackageExportEntry | undefined = exports[rel]
  if (redirected === undefined && rel.startsWith('./') && !/\.[cm]?[tj]sx?$/i.test(rel)) {
    redirected = lookupExportEntry(exports, rel)
  }
  if (redirected !== undefined) {
    return resolveExportEntryToFilesystem(packageRoot, exports, redirected, resolveOptions, depth + 1)
  }

  return join(packageRoot, rel.replace(/^\.\//, ''))
}

export function resolvePackageExport(
  target: PackageExportResolveTarget,
  specifier: string,
  skipSpecifiers?: ReadonlySet<string>,
): string | null {
  if (skipSpecifiers?.has(specifier)) return null
  const subpathKey = exportMapKey(target.packageName, specifier)
  if (!subpathKey) return null

  const exports = readExports(target.packageRoot)
  const entry = lookupExportEntry(exports, subpathKey)
  if (!entry) return null

  let resolveOptions = target.resolve ?? {}
  if (resolveOptions.preferBrowserRootOnly && resolveOptions.preferBrowser && subpathKey !== '.') {
    const hasBrowserExport =
      typeof entry === 'object' &&
      entry !== null &&
      !Array.isArray(entry) &&
      entry.browser != null
    const { preferBrowserRootOnly: _drop, ...rest } = resolveOptions
    resolveOptions = {
      ...rest,
      preferBrowser: hasBrowserExport,
    }
  }

  return resolveExportEntryToFilesystem(target.packageRoot, exports, entry, resolveOptions)
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function packageExportResolvePlugin(
  targets: PackageExportResolveTarget[],
  options: PackageExportResolvePluginOptions = {},
): Plugin {
  const skip = options.skipSpecifiers
  const byPrefix = [...targets].sort((a, b) => b.packageName.length - a.packageName.length)
  return {
    name: options.name ?? 'vite-resolver-package-exports',
    enforce: 'pre',
    resolveId(source) {
      for (const target of byPrefix) {
        const resolved = resolvePackageExport(target, source, skip)
        if (resolved) return resolved
      }
      return null
    },
  }
}

export function packageExportEsbuildResolvePlugin(
  targets: PackageExportResolveTarget[],
  options: PackageExportResolvePluginOptions = {},
): EsbuildPlugin {
  const skip = options.skipSpecifiers
  const patterns = targets.map((t) => `^${escapeRegExp(t.packageName)}(\\/|$)`)
  const combined = new RegExp(patterns.join('|'))
  return {
    name: options.name ?? 'vite-resolver-package-exports-esbuild',
    setup(build) {
      build.onResolve({ filter: combined }, (args) => {
        for (const target of targets) {
          const path = resolvePackageExport(target, args.path, skip)
          if (path) return { path }
        }
        return null
      })
    },
  }
}