import type { Plugin as EsbuildPlugin } from 'esbuild'
import { describe, expect, it } from 'vitest'

import { withOptimizeDepsEsbuildPlugins } from '../../src/vite/resolver/optimize-deps.js'

describe('withOptimizeDepsEsbuildPlugins', () => {
  it('appends esbuild plugins without mutating the input', () => {
    const stub: EsbuildPlugin = { name: 'stub', setup() {} }
    const base = { include: ['vue'], esbuildOptions: { plugins: [{ name: 'a', setup() {} }] } }
    const merged = withOptimizeDepsEsbuildPlugins(base, stub)
    expect(merged).not.toBe(base)
    expect(merged.esbuildOptions?.plugins?.map((p) => p.name)).toEqual(['a', 'stub'])
    expect(base.esbuildOptions?.plugins).toHaveLength(1)
  })
})