import { defineConfig } from 'tsup'

export default defineConfig({
  entry: {
    cli: 'src/cli.ts',
    index: 'src/index.ts',
    'vite/index': 'src/vite/index.ts',
  },
  format: ['esm'],
  dts: true,
  clean: true,
  // Peer-only for the vite entry; yaml stays external (CI actions npm-install --omit=dev).
  external: ['vite', '@westlane/vite-resolver'],
})
