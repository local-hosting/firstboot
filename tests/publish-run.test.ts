import { describe, expect, it, vi } from 'vitest'
import { runPublish } from '../src/publish/run.js'

vi.mock('../src/auth/token.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/auth/token.js')>()
  return {
    ...actual,
    readPublishGitHubPackagesToken: vi.fn(() => 'ghp_test'),
  }
})

vi.mock('../src/auth/probe.js', () => ({
  probeGitHubPackages: vi.fn(async () => ({ ok: true, tokenPresent: true, packages: [] })),
}))

vi.mock('../src/auth/probe-write.js', () => ({
  probeGitHubPackagesWrite: vi.fn(async () => ({ ok: true, username: 'publisher' })),
}))

vi.mock('../src/auth/ephemeral.js', () => ({
  createEphemeralRegistryAuth: vi.fn(() => ({
    dir: '/tmp/fh',
    npmrcPath: '/tmp/fh/.npmrc',
    yarnrcPath: '/tmp/fh/.yarnrc.yml',
    env: { NPM_CONFIG_USERCONFIG: '/tmp/fh/.npmrc' },
  })),
}))

vi.mock('../src/publish/workspace.js', () => ({
  runWorkspacePublish: vi.fn(() => ({ status: 0, packages: ['@my-org/a'] })),
}))

describe('runPublish', () => {
  it('refuses without --confirm', async () => {
    const result = await runPublish({
      repoRoot: process.cwd(),
      confirm: false,
    })
    expect(result.status).toBe(1)
    expect(result.message).toMatch(/--confirm/)
  })

  it('runs workspace publish', async () => {
    const { runWorkspacePublish } = await import('../src/publish/workspace.js')
    const result = await runPublish({
      repoRoot: process.cwd(),
      confirm: true,
      skipProbe: true,
      skipWriteProbe: true,
    })
    expect(result.status).toBe(0)
    expect(runWorkspacePublish).toHaveBeenCalled()
  })
})