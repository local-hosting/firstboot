import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { resolvePackageExport } from '../vite/resolver/index.js'

export type BrowserGraphViolation = {
  file: string
  spec: string
  resolved?: string
  reason: string
}

export type BrowserGraphCheckOptions = {
  /** Match Vite consumer graphs — default true. */
  preferBrowser?: boolean
  /** Only apply `preferBrowser` to exact package root specifiers (not subpaths). */
  preferBrowserRootOnly?: boolean
  /** Portal / sibling package roots keyed by package name (absolute paths). */
  packageRoots?: Readonly<Record<string, string>>
}

const IMPORT_EXPORT_RE =
  /^\s*(?:import|export)(?!\s+type\b)\s+(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/gm
const TYPE_ONLY_RE = /^\s*(?:import|export)\s+type\b/

const DEFAULT_OPTIONS: Required<Pick<BrowserGraphCheckOptions, 'preferBrowser'>> = {
  preferBrowser: true,
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
}

function resolveExistingModulePath(candidate: string): string | null {
  if (existsSync(candidate)) return candidate
  const tries = [
    `${candidate}.ts`,
    `${candidate}.tsx`,
    `${candidate}.js`,
    `${candidate}.mjs`,
    join(candidate, 'index.ts'),
    join(candidate, 'index.tsx'),
    join(candidate, 'index.js'),
    join(candidate, 'index.browser.ts'),
  ]
  for (const path of tries) {
    if (existsSync(path)) return path
  }
  return null
}

function resolveRelativeImport(fromFile: string, spec: string): string | null {
  if (!spec.startsWith('.')) return null
  const target = resolve(dirname(fromFile), spec)
  return resolveExistingModulePath(target)
}

function findPackageJson(fromFile: string): string | null {
  let dir = dirname(fromFile)
  for (let i = 0; i < 24; i++) {
    const candidate = join(dir, 'package.json')
    if (existsSync(candidate)) return candidate
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return null
}

function pickImportTarget(target: unknown): string | undefined {
  if (typeof target === 'string' && target.startsWith('./')) return target
  if (!target || typeof target !== 'object') return undefined
  const map = target as Record<string, unknown>
  for (const condition of ['browser', 'import', 'default']) {
    const value = map[condition]
    if (typeof value === 'string' && value.startsWith('./')) return value
  }
  return undefined
}

function resolvePackageImport(fromFile: string, specifier: string): string | null {
  if (!specifier.startsWith('#')) return null
  const pkgPath = findPackageJson(fromFile)
  if (!pkgPath) return null
  const manifest = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
    imports?: Record<string, unknown>
  }
  const importsMap = manifest.imports
  if (!importsMap) return null
  const pkgDir = dirname(pkgPath)

  const mapToAbs = (mapped: string) => {
    const rel = mapped.startsWith('./') ? mapped.slice(2) : mapped
    const abs = join(pkgDir, rel)
    return resolveExistingModulePath(abs)
  }

  if (importsMap[specifier]) {
    const mapped = pickImportTarget(importsMap[specifier])
    if (mapped) return mapToAbs(mapped)
  }

  for (const [key, value] of Object.entries(importsMap)) {
    if (!key.includes('*')) continue
    const prefix = key.slice(0, key.indexOf('*'))
    const suffix = key.slice(key.indexOf('*') + 1)
    if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) continue
    const tail = specifier.slice(prefix.length, specifier.length - suffix.length)
    const mappedTemplate = pickImportTarget(value)
    if (!mappedTemplate) continue
    const mapped = mappedTemplate.replace('*', tail)
    const abs = mapToAbs(mapped)
    if (abs) return abs
  }
  return null
}

function packageNameFromSpecifier(specifier: string): string | null {
  if (specifier.startsWith('@')) {
    const slash = specifier.indexOf('/')
    if (slash === -1) return specifier
    const scopedSlash = specifier.indexOf('/', slash + 1)
    if (scopedSlash === -1) return specifier
    return specifier.slice(0, scopedSlash)
  }
  const slash = specifier.indexOf('/')
  return slash === -1 ? specifier : specifier.slice(0, slash)
}

function findInstalledPackageRoot(fromFile: string, packageName: string): string | null {
  let dir = dirname(fromFile)
  for (let i = 0; i < 32; i++) {
    const candidate = join(dir, 'node_modules', packageName, 'package.json')
    if (existsSync(candidate)) return dirname(candidate)
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return null
}

function resolveScopedPackageImport(
  fromFile: string,
  specifier: string,
  options: BrowserGraphCheckOptions,
): string | null {
  if (specifier.startsWith('.') || specifier.startsWith('#') || specifier.startsWith('node:')) {
    return null
  }
  const packageName = packageNameFromSpecifier(specifier)
  if (!packageName) return null

  const packageRoot =
    options.packageRoots?.[packageName] ?? findInstalledPackageRoot(fromFile, packageName)
  if (!packageRoot) return null

  const preferBrowser = options.preferBrowser ?? DEFAULT_OPTIONS.preferBrowser
  const preferBrowserRootOnly = options.preferBrowserRootOnly ?? true
  const fsPath = resolvePackageExport(
    {
      packageName,
      packageRoot,
      resolve: {
        preferBrowser,
        preferBrowserRootOnly,
        preferBuilt: false,
      },
    },
    specifier,
  )
  if (!fsPath) return null
  return resolveExistingModulePath(fsPath)
}

function browserSiblingPath(filePath: string): string | null {
  const normalized = filePath.replace(/\\/g, '/')
  if (normalized.endsWith('.browser.ts') || normalized.endsWith('.browser.tsx')) {
    return null
  }
  if (normalized.includes('.node.')) {
    const twin = filePath.replace('.node.', '.browser.')
    return existsSync(twin) ? twin : null
  }
  if (normalized.endsWith('/index.ts') || normalized.endsWith('/index.tsx')) {
    const twin = filePath.replace(/index\.tsx?$/, 'index.browser.ts')
    return existsSync(twin) ? twin : null
  }
  if (normalized.endsWith('.ts') || normalized.endsWith('.tsx')) {
    const twin = filePath.replace(/\.tsx?$/, '.browser.ts')
    return existsSync(twin) ? twin : null
  }
  return null
}

function collectRuntimeSpecs(filePath: string): string[] {
  const text = stripComments(readFileSync(filePath, 'utf8'))
  const specs: string[] = []
  for (const line of text.split('\n')) {
    if (TYPE_ONLY_RE.test(line.trim())) continue
    IMPORT_EXPORT_RE.lastIndex = 0
    for (const match of line.matchAll(IMPORT_EXPORT_RE)) {
      specs.push(match[1]!)
    }
  }
  return specs
}

function visitFile(
  filePath: string,
  violations: BrowserGraphViolation[],
  seen: Set<string>,
  options: BrowserGraphCheckOptions,
) {
  if (seen.has(filePath)) return
  seen.add(filePath)

  for (const spec of collectRuntimeSpecs(filePath)) {
    if (spec.startsWith('node:')) {
      violations.push({
        file: filePath,
        spec,
        reason: 'node built-in import in browser entry graph',
      })
      continue
    }

    let resolved: string | null = null
    if (spec.startsWith('.')) {
      resolved = resolveRelativeImport(filePath, spec)
    } else if (spec.startsWith('#')) {
      resolved = resolvePackageImport(filePath, spec)
    } else {
      resolved = resolveScopedPackageImport(filePath, spec, options)
    }
    if (!resolved) continue

    if (spec.includes('.node.') || resolved.replace(/\\/g, '/').includes('.node.')) {
      const twin = browserSiblingPath(resolved)
      if (!twin) {
        violations.push({
          file: filePath,
          spec,
          resolved,
          reason: 'static .node.ts import without .browser.ts swap',
        })
        continue
      }
    }

    const twin = browserSiblingPath(resolved)
    if (twin) {
      const twinAbs = resolve(twin)
      const resolvedAbs = resolve(resolved)
      const importerAbs = resolve(filePath)
      if (twinAbs === importerAbs) {
        visitFile(resolved, violations, seen, options)
        continue
      }
      if (twinAbs !== resolvedAbs) {
        violations.push({
          file: filePath,
          spec,
          resolved,
          reason: `browser sibling exists (${twin}) — import the .browser.ts variant`,
        })
        continue
      }
    }

    visitFile(resolved, violations, seen, options)
  }
}

export function checkBrowserSourceGraph(
  entryPaths: string[],
  options: BrowserGraphCheckOptions = {},
): BrowserGraphViolation[] {
  const violations: BrowserGraphViolation[] = []
  const opts = { ...DEFAULT_OPTIONS, ...options }
  for (const entry of entryPaths) {
    const abs = resolve(entry)
    if (!existsSync(abs)) {
      violations.push({
        file: abs,
        spec: entry,
        reason: 'entry file not found',
      })
      continue
    }
    visitFile(abs, violations, new Set(), opts)
  }
  return violations
}

export function formatBrowserGraphViolations(violations: BrowserGraphViolation[]): string {
  return violations
    .map((v) => {
      const where = v.resolved ? ` → ${v.resolved}` : ''
      return `  - ${v.file}: ${v.spec}${where} (${v.reason})`
    })
    .join('\n')
}