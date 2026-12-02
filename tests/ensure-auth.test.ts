import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/auth/token.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/auth/token.js')>()
  return {
    ...actual,
    readPublishGitHubPackagesToken: vi.fn(),
  }
})

import { ensureGitHubPackagesAuth } from '../src/auth/ensure.js'
import { readPublishGitHubPackagesToken } from '../src/auth/token.js'

describe('ensureGitHubPackagesAuth', () => {
  it('uses publish-style token resolution (gh over stale env)', () => {
    vi.mocked(readPublishGitHubPackagesToken).mockReturnValue('from-gh')
    const result = ensureGitHubPackagesAuth({ NODE_AUTH_TOKEN: 'stale' })
    expect(readPublishGitHubPackagesToken).toHaveBeenCalled()
    expect(result.ok).toBe(true)
    expect(result.token).toBe('from-gh')
    expect(result.exports.NODE_AUTH_TOKEN).toBe('from-gh')
  })
})
