/** Neutral npm scope slugs allowed in committed foothold sources (allowlist — no product names in git). */
export const ALLOWED_SCOPE_SLUGS = new Set([
  'example',
  'my-org',
  'other',
  'platform',
  /** Tooling scopes referenced by the inlined Vite resolver. */
  'vitest',
  'vue',
  /** This package's org scope — not a fixture product brand. */
  'westlane',
])

const SCOPE_IN_CODE_RE = /@([a-z0-9-]+)(?:\/|[:"])/gi

export function findUnexpectedScopeSlugs(
  text: string,
  options: { extraSlugs?: ReadonlySet<string> } = {},
): string[] {
  const extra = options.extraSlugs ?? new Set<string>()
  const unexpected = new Set<string>()
  for (const match of text.matchAll(SCOPE_IN_CODE_RE)) {
    const idx = match.index ?? 0
    const before = text.slice(Math.max(0, idx - 4), idx)
    if (before.endsWith('npm:')) continue

    const slug = match[1]!.toLowerCase()
    if (slug === 'types' && match[0]?.toLowerCase().startsWith('@types/')) continue
    if (ALLOWED_SCOPE_SLUGS.has(slug) || extra.has(slug)) continue
    unexpected.add(slug)
  }
  return [...unexpected].sort()
}