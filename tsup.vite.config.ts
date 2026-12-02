import { defineConfig } from 'tsup'

/** Consumer Vite plugin entry keeps vite-resolver as a peer/external. */
export default defineConfig({
  entry: {
    'vite/index': 'src/vite/index.ts',
  },
  format: ['esm'],
  dts: true,
  clean: false,
  external: ['vite', '@westlane/vite-resolver'],
})
