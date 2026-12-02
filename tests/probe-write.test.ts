import { afterEach, describe, expect, it, vi } from 'vitest'
import { probeGitHubPackagesWrite } from '../src/auth/probe-write.js'

describe('probeGitHubPackagesWrite', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('accepts whoami username from GitHub Packages', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ username: 'desk-user' }),
      })),
    )

    const result = await probeGitHubPackagesWrite('ghp_test', undefined, {
      FOOTHOLD_SKIP_GH_WRITE_SCOPE_CHECK: '1',
    })
    expect(result.ok).toBe(true)
    expect(result.username).toBe('desk-user')
  })

  it('rejects 401 from whoami', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 401,
        json: async () => ({}),
      })),
    )

    const result = await probeGitHubPackagesWrite('bad', undefined, {
      FOOTHOLD_SKIP_GH_WRITE_SCOPE_CHECK: '1',
    })
    expect(result.ok).toBe(false)
    expect(result.message).toMatch(/401/)
  })
})