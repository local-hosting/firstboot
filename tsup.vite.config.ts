import { defineConfig } from 'tsup'

/** Consumer Vite plugin entry — peer `vite` only. */
export default defineConfig({
  entry: {
    'vite/index': 'src/vite/index.ts',
  },
  format: ['esm'],
  dts: true,
  clean: false,
  external: ['vite'],
})
