/** Committed registry auth should use env placeholders only */
const PLACEHOLDER = /^\$\{[A-Za-z0-9_]+(:-[^}]*)?\}$/

export type LineRule = {
  id: 'literal-npm-github-auth' | 'literal-auth-token' | 'github-pat' | 'npm-access-token' | 'literal-env-token'
  message: string
  test: (line: string) => boolean
}

export type WorkflowLineRule = {
  id: 'workflow-package-token-secret'
  message: string
  test: (line: string) => boolean
}

export function isGithubWorkflowFile(relPath: string): boolean {
  const norm = relPath.replace(/\\/g, '/')
  return /\.github\/workflows\/[^/]+\.(ya?ml)$/i.test(norm)
}

function authTokenValue(raw: string): string {
  return raw.replace(/^["']|["']$/g, '').trim()
}

export function isPlaceholderToken(value: string): boolean {
  const v = authTokenValue(value)
  if (!v) return true
  if (PLACEHOLDER.test(v)) return true
  if (v === '%s' || v.startsWith('%s')) return true
  if (/^YOUR[_A-Z0-9]+$/i.test(v)) return true
  if (/^<[^>]+>$/.test(v)) return true
  if (/^(xxx+|\.\.\.|example|changeme)$/i.test(v)) return true
  return v.startsWith('$') && !v.match(/gh[pousr]_|github_pat_|npm_/)
}

export function isSecretDetectorContext(line: string): boolean {
  return (
    line.includes('=~') ||
    line.includes('grep -E') ||
    line.includes('guard-staged-secrets') ||
    /\/\/npm\\\.pkg/.test(line) ||
    // Detector / parser source: regex or replace templates, not committed secrets.
    /\.match\s*\(/.test(line) ||
    /\.replace\s*\([^)]*:_authToken=/.test(line)
  )
}

export const LINE_RULES: LineRule[] = [
  {
    id: 'literal-npm-github-auth',
    message: 'Literal npm.pkg.github.com _authToken (use ${NODE_AUTH_TOKEN} or ${NPM_TOKEN})',
    test(line) {
      if (isSecretDetectorContext(line)) return false
      const m = line.match(/\/\/npm\.pkg\.github\.com\/:_authToken=(.+)$/)
      if (!m?.[1]) return false
      return !isPlaceholderToken(m[1])
    },
  },
  {
    id: 'literal-auth-token',
    message: 'Literal registry _authToken (use an env placeholder)',
    test(line) {
      if (line.includes('npm.pkg.github.com')) return false
      if (isSecretDetectorContext(line)) return false
      const m = line.match(/:_authToken=(.+)$/)
      if (!m?.[1]) return false
      return !isPlaceholderToken(m[1])
    },
  },
  {
    id: 'literal-env-token',
    message: 'Literal token env assignment (use ${VAR} in CI or keep secrets out of git)',
    test(line) {
      const trimmed = line.trim()
      if (trimmed.startsWith('#')) return false
      const m = trimmed.match(/^(GH_PAT|NPM_TOKEN|GITHUB_TOKEN|NODE_AUTH_TOKEN)=(.+)$/)
      if (!m?.[2]) return false
      const value = m[2].trim()
      if (!value || value === '""' || value === "''") return false
      if (PLACEHOLDER.test(value)) return false
      if (value.includes('$(') || value.includes('${')) return false
      if (value.startsWith('$')) return false
      return true
    },
  },
  {
    id: 'github-pat',
    message: 'GitHub personal access token pattern (ghp_/gho_/github_pat_)',
    test(line) {
      if (line.includes('***')) return false
      return /ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/.test(line)
    },
  },
  {
    id: 'npm-access-token',
    message: 'npm access token pattern (npm_)',
    test(line) {
      return /npm_[A-Za-z0-9]{20,}/.test(line)
    },
  },
]

/** Package registry auth: foothold install (PACKAGES_TOKEN env or github.token); desk/gh auth locally. */
export const WORKFLOW_PACKAGE_TOKEN_RULES: WorkflowLineRule[] = [
  {
    id: 'workflow-package-token-secret',
    message:
      'Do not wire ad-hoc GitHub Packages secrets — use foothold install with job env PACKAGES_TOKEN or github.token',
    test(line) {
      if (isSecretDetectorContext(line)) return false
      // Allowed: foothold install input, or job env the action reads automatically.
      if (/^\s*token:\s*\$\{\{\s*secrets\.PACKAGES_TOKEN\s*\}\}\s*$/.test(line)) return false
      if (/^\s*PACKAGES_TOKEN:\s*\$\{\{\s*secrets\.PACKAGES_TOKEN\s*\}\}\s*$/.test(line)) return false
      if (/secrets\.(TF_PACKAGES|GH_PAT|NPM_TOKEN)/i.test(line)) return true
      if (/TF_PACKAGES_TOKEN/i.test(line)) return true
      if (/NODE_AUTH_TOKEN:\s*\$\{\{\s*secrets\./i.test(line)) return true
      if (/YARN_NPM_AUTH_TOKEN:\s*\$\{\{\s*secrets\./i.test(line)) return true
      if (/\btoken:\s*\$\{\{\s*secrets\./i.test(line)) return true
      if (/(NODE_AUTH_TOKEN|YARN_NPM_AUTH_TOKEN|NPM_TOKEN):\s*\$\{\{\s*secrets\.GITHUB_TOKEN/i.test(line)) {
        return true
      }
      return false
    },
  },
]

export const FORBIDDEN_COMMITTED_PATHS: { pattern: RegExp; message: string }[] = [
  { pattern: /(^|\/)secrets\.env$/, message: 'Do not commit secrets.env (use .example)' },
  { pattern: /(^|\/)secrets\.[^/]+\.env$/, message: 'Do not commit secrets.*.env' },
  { pattern: /(^|\/)\.npmrc\.publish$/, message: 'Do not commit .npmrc.publish' },
  { pattern: /(^|\/)[^/]*\.npmrc\.publish$/, message: 'Do not commit *.npmrc.publish' },
  { pattern: /(^|\/)\.yarnrc\.local\.yml$/, message: 'Do not commit .yarnrc.local.yml (use env auth)' },
]