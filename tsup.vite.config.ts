import { defineConfig } from 'tsup'

/** Consumer Vite plugin entry — peer `vite` only. */
export default defineConfig({
  entry: {
    'vite/index': 'src/vite/index.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  clean: false,
  external: ['vite'],
  // Shim import.meta for CJS peer-resolve paths; packageRootDir stays off this graph.
  shims: true,
  // Vite config bundler (esbuild externalize-deps) may `require()` this entry.
  outExtension({ format }) {
    return { js: format === 'cjs' ? '.cjs' : '.js' }
  },
})
