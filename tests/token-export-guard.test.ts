// Copyright (C) 2026 Westlane LLC — MIT

import { describe, expect, it } from 'vitest'

import {
  TOKEN_EXPORT_REFUSED_MESSAGE,
  isAgentCapturedStdout,
} from '../src/auth/token-export-guard.js'

describe('isAgentCapturedStdout', () => {
  it('is false for a plain human shell env', () => {
    expect(isAgentCapturedStdout({})).toBe(false)
  })

  it('is true when CURSOR_AGENT is set', () => {
    expect(isAgentCapturedStdout({ CURSOR_AGENT: '1' })).toBe(true)
  })

  it('is true when AGENT_TRANSCRIPTS is set', () => {
    expect(isAgentCapturedStdout({ AGENT_TRANSCRIPTS: '/tmp/transcripts' })).toBe(true)
  })

  it('allows override with FOOTHOLD_ALLOW_TOKEN_EXPORT=1', () => {
    expect(
      isAgentCapturedStdout({ CURSOR_AGENT: '1', FOOTHOLD_ALLOW_TOKEN_EXPORT: '1' }),
    ).toBe(false)
  })

  it('documents a stable refuse message', () => {
    expect(TOKEN_EXPORT_REFUSED_MESSAGE).toMatch(/foothold run/)
    expect(TOKEN_EXPORT_REFUSED_MESSAGE).toMatch(/FOOTHOLD_ALLOW_TOKEN_EXPORT=1/)
  })
})
