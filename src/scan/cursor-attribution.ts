import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import type { LeakFinding } from '../types/leak-scan.js'

const RULE = 'cursor-attribution' as const

const LINE_PATTERNS: { re: RegExp; message: string }[] = [
  {
    re: /^Co-authored-by:\s*Cursor\b/i,
    message: 'Cursor Co-authored-by trailer (disable Agent Attribution; strip before push)',
  },
  {
    re: /cursoragent@cursor\.com/i,
    message: 'Cursor agent email in commit/PR text',
  },
  {
    re: /^Made-with:\s*Cursor\b/i,
    message: 'Made-with: Cursor trailer',
  },
  {
    re: /^Made with\s+\[Cursor\]\(https:\/\/cursor\.com\)\s*$/i,
    message: 'Made with Cursor PR/commit footer',
  },
  {
    re: /^Made with\s+Cursor\s*$/i,
    message: 'Made with Cursor PR/commit footer',
  },
]

export type CursorGitHistoryMode = 'off' | 'range' | 'all'

export function cursorAttributionLineFindings(line: string): { message: string; snippet: string }[] {
  const trimmed = line.trimEnd()
  const out: { message: string; snippet: string }[] = []
  for (const { re, message } of LINE_PATTERNS) {
    if (re.test(trimmed)) {
      out.push({ message, snippet: trimmed.slice(0, 120) })
    }
  }
  return out
}

function findingsFromText(
  repoRoot: string,
  path: string,
  text: string,
): LeakFinding[] {
  const findings: LeakFinding[] = []
  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    for (const hit of cursorAttributionLineFindings(lines[i]!)) {
      findings.push({
        rule: RULE,
        repoRoot,
        path,
        line: i + 1,
        snippet: hit.snippet,
        message: hit.message,
      })
    }
  }
  return findings
}

function gitOk(repoRoot: string, args: string): string | undefined {
  try {
    return execSync(`git ${args}`, {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return undefined
  }
}

function resolveRangeSpec(repoRoot: string): string {
  for (const base of ['origin/main', 'origin/master', 'main', 'master']) {
    if (!gitOk(repoRoot, `rev-parse --verify ${base}`)) continue
    const mb = gitOk(repoRoot, `merge-base ${base} HEAD`)
    if (!mb) continue
    return `${mb}..HEAD`
  }
  return ''
}

/** Scan commit messages for Cursor attribution trailers/footers. */
export function scanGitCommitMessages(
  repoRoot: string,
  options: { mode?: CursorGitHistoryMode } = {},
): LeakFinding[] {
  const mode = options.mode ?? 'range'
  if (mode === 'off') return []
  if (!gitOk(repoRoot, 'rev-parse --git-dir')) return []

  const logArgs =
    mode === 'all'
      ? `log --format=%H%x00%B%x00 HEAD`
      : (() => {
          const range = resolveRangeSpec(repoRoot)
          return range
            ? `log --format=%H%x00%B%x00 ${range}`
            : `log --format=%H%x00%B%x00 -n 32 HEAD`
        })()

  const out = gitOk(repoRoot, logArgs)
  if (!out) return []

  const findings: LeakFinding[] = []
  const parts = out.split('\0').filter((p) => p.length > 0)
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const sha = parts[i]!.trim()
    const body = parts[i + 1] ?? ''
    if (!sha || sha.length < 7) continue
    findings.push(...findingsFromText(repoRoot, `git:commit:${sha.slice(0, 12)}`, body))
  }
  return findings
}

export function scanPullRequestBody(input: {
  repoRoot: string
  body: string
  pathLabel: string
}): LeakFinding[] {
  return findingsFromText(input.repoRoot, input.pathLabel, input.body)
}

function readEventPullRequestBody(env: NodeJS.ProcessEnv): { number?: number; body?: string } | null {
  const path = env.GITHUB_EVENT_PATH
  if (!path || !existsSync(path)) return null
  try {
    const event = JSON.parse(readFileSync(path, 'utf8')) as {
      pull_request?: { number?: number; body?: string | null }
    }
    const pr = event.pull_request
    if (!pr) return null
    return { number: pr.number, body: pr.body ?? undefined }
  } catch {
    return null
  }
}

function fetchPrBodyViaGh(repoRoot: string, env: NodeJS.ProcessEnv): { label: string; body: string } | null {
  const repo = env.GITHUB_REPOSITORY
  const event = readEventPullRequestBody(env)
  const n = event?.number ?? (env.FOOTHOLD_SCAN_PR_NUMBER ? Number(env.FOOTHOLD_SCAN_PR_NUMBER) : NaN)
  try {
    if (Number.isFinite(n) && n > 0) {
      const args = repo
        ? `pr view ${n} -R ${repo} --json body,number`
        : `pr view ${n} --json body,number`
      const raw = execSync(`gh ${args}`, {
        cwd: repoRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        env,
      })
      const parsed = JSON.parse(raw) as { body?: string | null; number?: number }
      return {
        label: `pull/${parsed.number ?? n}`,
        body: parsed.body ?? '',
      }
    }
    const raw = execSync('gh pr view --json body,number', {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      env,
    })
    const parsed = JSON.parse(raw) as { body?: string | null; number?: number }
    if (!parsed.number) return null
    return { label: `pull/${parsed.number}`, body: parsed.body ?? '' }
  } catch {
    return null
  }
}

/**
 * PR body from Actions event payload, else `gh pr view` when available.
 * Set FOOTHOLD_SCAN_PR=0 to skip.
 */
export function scanOpenPullRequestAttribution(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): LeakFinding[] {
  if (env.FOOTHOLD_SCAN_PR === '0' || env.FOOTHOLD_SCAN_PR === 'false') return []

  const fromEvent = readEventPullRequestBody(env)
  if (fromEvent?.body != null && fromEvent.number) {
    return scanPullRequestBody({
      repoRoot,
      body: fromEvent.body,
      pathLabel: `pull/${fromEvent.number}`,
    })
  }

  const viaGh = fetchPrBodyViaGh(repoRoot, env)
  if (!viaGh) return []
  return scanPullRequestBody({
    repoRoot,
    body: viaGh.body,
    pathLabel: viaGh.label,
  })
}

export function resolveCursorGitHistoryMode(
  env: NodeJS.ProcessEnv = process.env,
  cliMode?: string,
): CursorGitHistoryMode {
  const raw = (cliMode ?? env.FOOTHOLD_SCAN_GIT_HISTORY ?? 'range').toLowerCase()
  if (raw === '0' || raw === 'false' || raw === 'off') return 'off'
  if (raw === 'all' || raw === 'full' || raw === '1' || raw === 'true') return 'all'
  return 'range'
}
