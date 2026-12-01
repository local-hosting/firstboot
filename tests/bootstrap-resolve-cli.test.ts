import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { dirname } from 'node:path'
import { resolveFootholdCliPath } from '../bootstrap/resolve-cli.mjs'

describe('bootstrap resolveFootholdCliPath', () => {
  it('finds cli under node_modules/foothold', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'fh-boot-'))
    const cli = join(repo, 'node_modules/foothold/dist/cli.js')
    mkdirSync(dirname(cli), { recursive: true })
    writeFileSync(cli, '#!/usr/bin/env node\n', 'utf8')
    expect(resolveFootholdCliPath(repo)).toBe(cli)
  })

  it('finds westlane sibling from org-folder layout', async () => {
    const base = await mkdtemp(join(tmpdir(), 'fh-boot-sib-'))
    const westlane = join(base, 'westlane', 'foothold', 'dist')
    const consumer = join(base, 'my-org', 'app')
    mkdirSync(westlane, { recursive: true })
    mkdirSync(consumer, { recursive: true })
    const cli = join(westlane, 'cli.js')
    writeFileSync(cli, '#!/usr/bin/env node\n', 'utf8')
    expect(resolveFootholdCliPath(consumer)).toBe(cli)
  })
})