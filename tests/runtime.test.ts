import { describe, expect, it } from 'vitest'
import { checkRuntime } from '../src/workspace/runtime.js'
import { satisfiesVersion } from '../src/workspace/semver-lite.js'

describe('semver-lite', () => {
  it('matches major, exact, >=, and caret', () => {
    expect(satisfiesVersion('24.1.0', '24')).toBe(true)
    expect(satisfiesVersion('23.9.0', '24')).toBe(false)
    expect(satisfiesVersion('24.0.0', '>=24.0.0')).toBe(true)
    expect(satisfiesVersion('23.9.0', '>=24.0.0')).toBe(false)
    expect(satisfiesVersion('4.14.1', '^4.14.0')).toBe(true)
    expect(satisfiesVersion('5.0.0', '^4.14.0')).toBe(false)
    expect(satisfiesVersion('4.14.1', 'yarn@4.14.1')).toBe(true)
  })
})

describe('runtime checks', () => {
  it('validates node yarn os arch pins', () => {
    const steps = checkRuntime(
      {
        node: '>=24.0.0',
        packageManager: 'yarn@4.14.1',
        os: ['darwin', 'linux'],
        arch: 'arm64',
      },
      {
        nodeVersion: '24.2.0',
        yarnVersion: '4.14.1',
        platform: 'darwin',
        arch: 'arm64',
      },
    )
    expect(steps.every((s) => s.ok)).toBe(true)

    const bad = checkRuntime(
      { node: '>=24.0.0', os: 'linux' },
      {
        nodeVersion: '22.0.0',
        yarnVersion: null,
        platform: 'darwin',
        arch: 'x64',
      },
    )
    expect(bad.some((s) => !s.ok)).toBe(true)
  })
})
