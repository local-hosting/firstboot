import { execSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { BrandScanManifest } from '../types/brand-scan.js'
import type { LeakFinding, LeakScanOptions, LeakScanSummary } from '../types/leak-scan.js'
import { loadBrandScanForRepo, pathMatchesBrandScan } from './brand-config.js'
import {
  resolveCursorGitHistoryMode,
  scanGitCommitMessages,
  scanOpenPullRequestAttribution,
} from './cursor-attribution.js'
import {
  FORBIDDEN_COMMITTED_PATHS,
  isGithubWorkflowFile,
  LINE_RULES,
  WORKFLOW_PACKAGE_TOKEN_RULES,
} from './patterns.js'

const MAX_FILE_BYTES = 512 * 1024

const SKIP_TRACKED_PATH = [
  /\/\.yarn\/releases\//,
  /\/node_modules\//,
  /^dist\//,
  /^tests\//,
  /^src\/scan\//,
  /^src\/auth\/token\.ts$/,
  /\.(png|jpg|jpeg|gif|webp|ico|woff2?|ttf|eot|pdf|zip|tgz|gz)$/i,
]

function snippet(line: string): string {
  const trimmed = line.trim()
  if (trimmed.length <= 120) return trimmed
  return `${trimmed.slice(0, 117)}...`
}

function redactSnippet(line: string): string {
  return snippet(line)
    .replace(/ghp_[A-Za-z0-9]{8}[A-Za-z0-9]+/g, 'ghp_***')
    .replace(/gho_[A-Za-z0-9]{8}[A-Za-z0-9]+/g, 'gho_***')
    .replace(/github_pat_[A-Za-z0-9_]{8}[A-Za-z0-9_]+/g, 'github_pat_***')
    .replace(/npm_[A-Za-z0-9]{8}[A-Za-z0-9]+/g, 'npm_***')
    .replace(/(:_authToken=)([^$\s{][^\s]*)/g, '$1***')
}

function scanBrandNeedles(
  repoRoot: string,
  relPath: string,
  content: string,
  brandScan: BrandScanManifest,
): LeakFinding[] {
  if (!pathMatchesBrandScan(relPath, brandScan)) return []
  const findings: LeakFinding[] = []
  const lines = content.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const lower = line.toLowerCase()
    for (const needle of brandScan.needles) {
      if (!lower.includes(needle.toLowerCase())) continue
      findings.push({
        rule: 'product-brand',
        repoRoot,
        path: relPath,
        line: i + 1,
        snippet: redactSnippet(line),
        message: 'Product brand / org name (keep out of westlane-published sources; use placeholders)',
      })
      break
    }
  }
  return findings
}

export function scanTextContent(
  repoRoot: string,
  relPath: string,
  content: string,
  brandScan?: BrandScanManifest | null,
): LeakFinding[] {
  const findings: LeakFinding[] = []
  const lines = content.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    for (const rule of LINE_RULES) {
      if (rule.test(line)) {
        findings.push({
          rule: rule.id,
          repoRoot,
          path: relPath,
          line: i + 1,
          snippet: redactSnippet(line),
          message: rule.message,
        })
      }
    }
    if (isGithubWorkflowFile(relPath)) {
      for (const rule of WORKFLOW_PACKAGE_TOKEN_RULES) {
        if (rule.test(line)) {
          findings.push({
            rule: rule.id,
            repoRoot,
            path: relPath,
            line: i + 1,
            snippet: redactSnippet(line),
            message: rule.message,
          })
        }
      }
    }
  }

  if (brandScan) {
    findings.push(...scanBrandNeedles(repoRoot, relPath, content, brandScan))
  }

  return findings
}

function gitLsFiles(repoRoot: string): string[] {
  try {
    const out = execSync('git ls-files -z', {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return out.split('\0').filter(Boolean)
  } catch {
    return []
  }
}

function gitStagedPaths(repoRoot: string): string[] {
  try {
    const out = execSync('git diff --cached --name-only --diff-filter=ACM -z', {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return out.split('\0').filter(Boolean)
  } catch {
    return []
  }
}

function gitStagedAddedLines(repoRoot: string): { path: string; line: number; content: string }[] {
  const rows: { path: string; line: number; content: string }[] = []
  try {
    const diff = execSync('git diff --cached --diff-filter=ACM -U0', {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    let currentPath = ''
    for (const raw of diff.split('\n')) {
      if (raw.startsWith('+++ b/')) {
        currentPath = raw.slice('+++ b/'.length)
        continue
      }
      if (!raw.startsWith('+') || raw.startsWith('+++')) continue
      if (!currentPath) continue
      const content = raw.slice(1)
      rows.push({ path: currentPath, line: 0, content })
    }
  } catch {
    return []
  }
  return rows
}

export function scanRepoForLeaks(options: LeakScanOptions): LeakScanSummary {
  const repoRoot = options.repoRoot
  const findings: LeakFinding[] = []
  let filesScanned = 0
  const brandScan =
    options.brandScan === undefined
      ? loadBrandScanForRepo(repoRoot, options.env ?? process.env)
      : options.brandScan

  if (options.staged) {
    const stagedPaths = gitStagedPaths(repoRoot)
    for (const rel of stagedPaths) {
      for (const rule of FORBIDDEN_COMMITTED_PATHS) {
        if (rule.pattern.test(rel)) {
          findings.push({
            rule: 'forbidden-path',
            repoRoot,
            path: rel,
            line: 0,
            snippet: rel,
            message: rule.message,
          })
          break
        }
      }
    }
    const added = gitStagedAddedLines(repoRoot)
    for (const row of added) {
      findings.push(...scanTextContent(repoRoot, row.path, row.content, brandScan))
    }
    filesScanned = Math.max(stagedPaths.length, added.length)
    // Staged mode stays file-diff only; commit/PR attribution runs on full scans (CI).
    return { repoRoot, findings, filesScanned }
  }

  const paths = options.paths?.length ? options.paths : gitLsFiles(repoRoot)
  if (paths.length === 0) {
    const fallback = ['.npmrc', 'consumer.npmrc.template', '.yarnrc.yml', '.env', '.env.example']
    for (const name of fallback) {
      const abs = join(repoRoot, name)
      if (existsSync(abs)) paths.push(name)
    }
  }

  for (const rel of paths) {
    if (SKIP_TRACKED_PATH.some((re) => re.test(rel))) continue

    let forbidden = false
    for (const rule of FORBIDDEN_COMMITTED_PATHS) {
      if (rule.pattern.test(rel)) {
        forbidden = true
        findings.push({
          rule: 'forbidden-path',
          repoRoot,
          path: rel,
          line: 0,
          snippet: rel,
          message: rule.message,
        })
        break
      }
    }
    if (forbidden) continue

    const abs = join(repoRoot, rel)
    if (!existsSync(abs)) continue
    let size = 0
    try {
      size = statSync(abs).size
    } catch {
      continue
    }
    if (size > MAX_FILE_BYTES) continue

    let content: string
    try {
      content = readFileSync(abs, 'utf8')
    } catch {
      continue
    }
    if (content.includes('\0')) continue

    filesScanned++
    findings.push(...scanTextContent(repoRoot, rel, content, brandScan))
  }

  const env = options.env ?? process.env
  const historyMode = options.cursorGitHistory ?? resolveCursorGitHistoryMode(env)
  findings.push(...scanGitCommitMessages(repoRoot, { mode: historyMode }))
  if (options.cursorPrBody !== false) {
    findings.push(...scanOpenPullRequestAttribution(repoRoot, env))
  }

  return { repoRoot, findings, filesScanned }
}

export function discoverGitRepos(parentDir: string, depth = 1): string[] {
  const roots: string[] = []
  if (existsSync(join(parentDir, '.git'))) {
    roots.push(parentDir)
  }

  const walk = (dir: string, remaining: number): void => {
    if (remaining < 0) return
    let entries: string[]
    try {
      entries = readdirSync(dir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'node_modules')
        .map((d) => d.name)
    } catch {
      return
    }
    for (const name of entries) {
      const child = join(dir, name)
      if (existsSync(join(child, '.git'))) {
        roots.push(child)
      } else if (remaining > 0) {
        walk(child, remaining - 1)
      }
    }
  }

  walk(parentDir, depth)
  return [...new Set(roots)].sort()
}

export function scanManyRepos(
  repoRoots: string[],
  options: {
    staged?: boolean
    brandScan?: BrandScanManifest | null
    env?: NodeJS.ProcessEnv
    cursorGitHistory?: 'off' | 'range' | 'all'
    cursorPrBody?: boolean
  } = {},
): LeakScanSummary[] {
  return repoRoots.map((repoRoot) =>
    scanRepoForLeaks({
      repoRoot,
      staged: options.staged,
      brandScan: options.brandScan,
      env: options.env,
      cursorGitHistory: options.cursorGitHistory,
      cursorPrBody: options.cursorPrBody,
    }),
  )
}

export function scanWorkflowPackageTokenPolicy(repoRoot: string): LeakFinding[] {
  const workflowsDir = join(repoRoot, '.github/workflows')
  if (!existsSync(workflowsDir)) {
    return []
  }
  const findings: LeakFinding[] = []
  for (const name of readdirSync(workflowsDir)) {
    if (!/\.ya?ml$/i.test(name)) continue
    const rel = `.github/workflows/${name}`
    const content = readFileSync(join(workflowsDir, name), 'utf8')
    findings.push(...scanTextContent(repoRoot, rel, content, null))
  }
  return findings.filter((f) => f.rule === 'workflow-package-token-secret')
}

export function formatScanReport(summaries: LeakScanSummary[]): string {
  const lines: string[] = []
  let total = 0
  for (const s of summaries) {
    if (s.findings.length === 0) continue
    const label = relative(process.cwd(), s.repoRoot) || s.repoRoot
    lines.push(`\n${label}`)
    for (const f of s.findings) {
      total++
      const loc = f.line > 0 ? `${f.path}:${f.line}` : f.path
      lines.push(`  [${f.rule}] ${loc} — ${f.message}`)
      lines.push(`    ${f.snippet}`)
    }
  }
  if (total === 0) {
    return `✅ No token or brand findings (${summaries.length} repo(s), ${summaries.reduce((n, s) => n + s.filesScanned, 0)} file(s))`
  }
  return `❌ ${total} finding(s)${lines.join('\n')}`
}