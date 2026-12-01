import { describe, expect, it } from 'vitest'
import { normalizeToken } from '../src/auth/token.js'

describe('normalizeToken', () => {
  it('strips whitespace and newlines', () => {
    expect(normalizeToken('  tok\n')).toBe('tok')
  })
})