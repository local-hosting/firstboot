import { execSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cursorAttributionLineFindings,
  scanGitCommitMessages,
  scanPullRequestBody,
} from '../src/scan/cursor-attribution.js'

function git(cwd: string, args: string) {
  execSync(`git ${args}`, { cwd, stdio: 'ignore' })
}

function initRepo(): string {
  const root = mkdtempSync(join(tmpdir(), 'fh-cursor-'))
  git(root, 'init')
  git(root, 'config user.email test@example.com')
  git(root, 'config user.name Test')
  writeFileSync(join(root, 'README.md'), 'x\n')
  git(root, 'add README.md')
  git(root, 'commit -m "chore: seed"')
  return root
}

describe('cursorAttributionLineFindings', () => {
  it('flags Co-authored-by Cursor and Made with Cursor footers', () => {
    const lines = [
      'Co-authored-by: Cursor <cursoragent@cursor.com>',
      'Made-with: Cursor',
      'Made with [Cursor](https://cursor.com)',
      'Made with Cursor',
    ]
    for (const line of lines) {
      expect(cursorAttributionLineFindings(line).length).toBeGreaterThan(0)
    }
    expect(cursorAttributionLineFindings('Co-authored-by: West Lane <west@example.com>')).toEqual([])
    expect(cursorAttributionLineFindings('docs mention the cursor position')).toEqual([])
  })
})

describe('scanGitCommitMessages', () => {
  it('flags trailers on commits since merge-base with main', () => {
    const root = initRepo()
    git(root, 'branch -M main')
    git(root, 'checkout -b topic')
    writeFileSync(join(root, 'a.txt'), 'a\n')
    git(root, 'add a.txt')
    const msg = 'feat: bad\n\nCo-authored-by: Cursor <cursoragent@cursor.com>\n'
    execSync('git commit -F -', { cwd: root, input: msg, stdio: ['pipe', 'ignore', 'ignore'] })
    const findings = scanGitCommitMessages(root, { mode: 'range' })
    expect(findings.some((f) => f.rule === 'cursor-attribution')).toBe(true)
  })

  it('with mode all, finds trailers anywhere on HEAD history', () => {
    const root = initRepo()
    git(root, 'branch -M main')
    const msg = 'chore: historic\n\nCo-authored-by: Cursor <cursoragent@cursor.com>\n'
    writeFileSync(join(root, 'b.txt'), 'b\n')
    git(root, 'add b.txt')
    execSync('git commit -F -', { cwd: root, input: msg, stdio: ['pipe', 'ignore', 'ignore'] })
    const findings = scanGitCommitMessages(root, { mode: 'all' })
    expect(findings.some((f) => f.rule === 'cursor-attribution')).toBe(true)
  })
})

describe('scanPullRequestBody', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('flags Made with Cursor in PR body from env', () => {
    const findings = scanPullRequestBody({
      body: '## Summary\n\nok\n\nMade with [Cursor](https://cursor.com)\n',
      pathLabel: 'pull/1',
      repoRoot: '/repo',
    })
    expect(findings).toHaveLength(1)
    expect(findings[0]?.rule).toBe('cursor-attribution')
  })

  it('returns empty when body is clean', () => {
    expect(
      scanPullRequestBody({ body: '## Summary\n\nok\n', pathLabel: 'pull/1', repoRoot: '/repo' }),
    ).toEqual([])
  })
})
