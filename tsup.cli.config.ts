import { defineConfig } from 'tsup'

/** CLI + library dogfood as committed dist/ — bundle vite-resolver (not on public npm). */
export default defineConfig({
  entry: {
    cli: 'src/cli.ts',
    index: 'src/index.ts',
  },
  format: ['esm'],
  dts: true,
  clean: true,
  external: ['vite'],
  noExternal: ['@westlane/vite-resolver'],
})
