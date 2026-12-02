import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  formatDoctorReport,
  inspectCheckout,
  runDoctor,
} from '../src/workspace/doctor.js'
import {
  deriveCheckoutsFromScopes,
  resolveWorkspaceForRepo,
} from '../src/workspace/load.js'

describe('workspace doctor', () => {
  it('derives checkouts from consumer-scopes checkouts and package overrides', () => {
    const checkouts = deriveCheckoutsFromScopes({
      scopes: {
        '@my-org': {
          checkouts: [
            {
              id: 'platform',
              defaultRoot: '../platform',
              marker: 'package.json',
              rootEnv: 'PLATFORM_ROOT',
            },
          ],
          packages: {
            did: {
              defaultRoot: '../../other/did',
              marker: 'packages/js/package.json',
            },
          },
        },
      },
    })
    expect(checkouts.map((c) => c.id)).toEqual(['@my-org/did', 'platform'])
    expect(checkouts[1]?.path).toBe('../platform')
  })

  it('derives deskRoot for sibling-repo desks', () => {
    const checkouts = deriveCheckoutsFromScopes({
      scopes: {
        '@product': {
          deskRoot: {
            id: 'product-desk',
            defaultRoot: '..',
            marker: 'app/package.json',
          },
        },
      },
    })
    expect(checkouts).toEqual([
      expect.objectContaining({ id: 'product-desk', path: '..', marker: 'app/package.json' }),
    ])
  })

  it('reports ok when marker exists and missing when absent', () => {
    const base = mkdtempSync(join(tmpdir(), 'foothold-doctor-'))
    const repo = join(base, 'app')
    const sibling = join(base, 'platform')
    mkdirSync(repo, { recursive: true })
    mkdirSync(sibling, { recursive: true })
    writeFileSync(join(sibling, 'package.json'), '{}')

    const ok = inspectCheckout(repo, {
      id: 'platform',
      path: '../platform',
      marker: 'package.json',
    })
    expect(ok.status).toBe('ok')

    const missing = inspectCheckout(repo, {
      id: 'other',
      path: '../missing',
      marker: 'package.json',
    })
    expect(missing.status).toBe('missing')
  })

  it('merges workspace file over derived scopes and clones via injected runner', async () => {
    const base = mkdtempSync(join(tmpdir(), 'foothold-doctor-clone-'))
    const repo = join(base, 'app')
    mkdirSync(repo, { recursive: true })
    writeFileSync(
      join(repo, 'consumer-scopes.json'),
      JSON.stringify({
        scopes: {
          '@my-org': {
            checkouts: [
              {
                id: 'platform',
                defaultRoot: '../platform',
                marker: 'package.json',
              },
            ],
          },
        },
      }),
    )
    writeFileSync(
      join(repo, 'consumer-workspace.json'),
      JSON.stringify({
        checkouts: [
          {
            id: 'platform',
            path: '../platform',
            repo: 'https://example.com/platform.git',
            ref: 'main',
            marker: 'package.json',
          },
        ],
      }),
    )

    const resolved = resolveWorkspaceForRepo(repo)
    expect(resolved?.workspacePath).toContain('consumer-workspace.json')
    expect(resolved?.manifest.checkouts[0]?.repo).toContain('example.com')

    const calls: string[][] = []
    const report = await runDoctor({
      repoRoot: repo,
      clone: true,
      env: {},
      runCommand: (command, args, options) => {
        calls.push([command, ...args])
        if (command === 'git' && args[0] === 'clone') {
          const dest = args[args.length - 1]!
          mkdirSync(dest, { recursive: true })
          writeFileSync(join(dest, 'package.json'), '{}')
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
          stderr: `unexpected ${command} in ${options.cwd}`,
          signal: null,
        }
      },
    })

    expect(report.ok).toBe(true)
    expect(report.cloned).toEqual(['platform'])
    expect(calls[0]?.[0]).toBe('git')
    expect(formatDoctorReport(report)).toContain('doctor ok')
  })

  it('fails when required checkout is missing and clone is off', async () => {
    const base = mkdtempSync(join(tmpdir(), 'foothold-doctor-fail-'))
    const repo = join(base, 'app')
    mkdirSync(repo, { recursive: true })
    writeFileSync(
      join(repo, 'consumer-scopes.json'),
      JSON.stringify({
        scopes: {
          '@my-org': {
            checkouts: [{ id: 'platform', defaultRoot: '../platform' }],
          },
        },
      }),
    )

    const report = await runDoctor({ repoRoot: repo })
    expect(report.ok).toBe(false)
    expect(report.checkouts[0]?.status).toBe('missing')
  })
})
