import { defineConfig } from 'tsup'

/** CLI + library dogfood as committed dist/. */
export default defineConfig({
  entry: {
    cli: 'src/cli.ts',
    index: 'src/index.ts',
  },
  format: ['esm'],
  dts: true,
  clean: true,
  external: ['vite'],
})
