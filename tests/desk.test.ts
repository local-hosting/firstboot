import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  deskToCheckouts,
  loadDeskReposFile,
  syncDesk,
} from '../src/workspace/desk.js'

describe('desk (vcstool yaml)', () => {
  it('parses repositories map and syncs missing git paths via injected runner', () => {
    const root = mkdtempSync(join(tmpdir(), 'firstboot-desk-'))
    const file = join(root, 'desk.repos.yaml')
    writeFileSync(
      file,
      `
repositories:
  my-org/app:
    type: git
    url: https://example.com/app.git
    version: main
  my-org/platform:
    type: git
    url: https://example.com/platform.git
    version: main
`,
    )

    const parsed = loadDeskReposFile(file)
    expect(Object.keys(parsed.repositories)).toHaveLength(2)

    const calls: string[][] = []
    const report = syncDesk({
      deskRoot: root,
      deskFile: file,
      env: {},
      runCommand: (command, args) => {
        calls.push([command, ...args])
        if (command === 'git' && args[0] === 'clone') {
          const dest = args[args.length - 1]!
          mkdirSync(join(dest, '.git'), { recursive: true })
          return {
            status: 0,
            pid: 0,
            output: [],
            stdout: '',
            stderr: '',
            signal: null,
          }
        }
        return {
          status: 1,
          pid: 0,
          output: [],
          stdout: '',
          stderr: 'unexpected',
          signal: null,
        }
      },
    })

    expect(report.ok).toBe(true)
    expect(report.cloned.sort()).toEqual(['my-org/app', 'my-org/platform'])
    expect(calls).toHaveLength(2)
    expect(calls[0]?.[0]).toBe('git')
  })

  it('desk check fails when clones are missing', () => {
    const root = mkdtempSync(join(tmpdir(), 'firstboot-desk-check-'))
    const file = join(root, 'desk.repos.yaml')
    writeFileSync(
      file,
      `
repositories:
  my-org/app:
    type: git
    url: https://example.com/app.git
`,
    )
    const report = syncDesk({
      deskRoot: root,
      deskFile: file,
      clone: false,
      env: {},
    })
    expect(report.ok).toBe(false)
    expect(report.repos[0]?.status).toBe('missing')
  })

  it('maps desk paths to consumer-relative checkouts', () => {
    const checkouts = deskToCheckouts(
      {
        repositories: {
          'my-org/app': {
            type: 'git',
            url: 'https://example.com/app.git',
            version: 'main',
          },
          'my-org/platform': {
            type: 'git',
            url: 'https://example.com/platform.git',
          },
        },
      },
      'my-org/app',
    )
    expect(checkouts.find((c) => c.id === 'my-org/platform')?.path).toBe(
      '../platform',
    )
  })
})
