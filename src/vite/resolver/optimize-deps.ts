import type { Plugin as EsbuildPlugin } from 'esbuild'
import type { UserConfig } from 'vite'

type OptimizeDeps = NonNullable<UserConfig['optimizeDeps']>

/** Merge extra `optimizeDeps.esbuildOptions.plugins` (e.g. portal export-map resolve). */
export function withOptimizeDepsEsbuildPlugins(
  optimizeDeps: OptimizeDeps,
  ...plugins: EsbuildPlugin[]
): OptimizeDeps {
  if (plugins.length === 0) {
    return optimizeDeps
  }
  return {
    ...optimizeDeps,
    esbuildOptions: {
      ...optimizeDeps.esbuildOptions,
      plugins: [...(optimizeDeps.esbuildOptions?.plugins ?? []), ...plugins],
    },
  }
}