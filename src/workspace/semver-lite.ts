/** Minimal semver helpers for engines / packageManager pins (no dependency). */

export function parseVersion(raw: string): number[] | null {
  const cleaned = raw.trim().replace(/^v/i, '').split('-')[0] ?? ''
  const parts = cleaned.split('.').map((p) => Number.parseInt(p, 10))
  if (parts.length === 0 || parts.some((n) => !Number.isFinite(n))) return null
  while (parts.length < 3) parts.push(0)
  return parts.slice(0, 3)
}

function cmp(a: number[], b: number[]): number {
  for (let i = 0; i < 3; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0)
    if (d !== 0) return d < 0 ? -1 : 1
  }
  return 0
}

/**
 * Supports: `24`, `24.0.0`, `v24.1.0`, `>=24`, `>=24.0.0`, `^24.0.0`, `yarn@4.14.1` (strips name@).
 */
export function satisfiesVersion(actualRaw: string, rangeRaw: string): boolean {
  const range = rangeRaw.trim()
  const actual = parseVersion(actualRaw.includes('@') ? actualRaw.split('@').pop()! : actualRaw)
  if (!actual) return false

  if (range.startsWith('>=')) {
    const min = parseVersion(range.slice(2))
    return min != null && cmp(actual, min) >= 0
  }

  if (range.startsWith('^')) {
    const base = parseVersion(range.slice(1))
    if (!base) return false
    if (cmp(actual, base) < 0) return false
    const nextMajor = [base[0]! + 1, 0, 0]
    return cmp(actual, nextMajor) < 0
  }

  const expected = parseVersion(range.includes('@') ? range.split('@').pop()! : range)
  if (!expected) return false

  // Bare major (`24`) → same major, any minor/patch
  if (/^\d+$/.test(range.trim().replace(/^v/i, ''))) {
    return actual[0] === expected[0]
  }

  return cmp(actual, expected) === 0
}
