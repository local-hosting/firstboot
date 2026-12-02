import { describe, expect, it, vi } from 'vitest'
import { runPublish } from '../src/publish/run.js'

vi.mock('../src/auth/ensure.js', () => ({
  applyEnsureToProcess: vi.fn(() => ({
    ok: true,
    token: 'ghp_test',
    exports: { NODE_AUTH_TOKEN: 'ghp_test' },
  })),
}))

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

describe('runPublish', () => {
  it('refuses without --confirm', async () => {
    const result = await runPublish({
      repoRoot: process.cwd(),
      command: ['echo', 'no'],
      confirm: false,
    })
    expect(result.status).toBe(1)
    expect(result.message).toMatch(/--confirm/)
  })
})