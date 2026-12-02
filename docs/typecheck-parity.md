# Typecheck / Vitest install parity

`foothold graph check` includes a **`typecheck-install-parity`** step when the repo has `consumer-graph.json`.

## What it checks

1. **Scoped packages** referenced in Vitest config aliases (default: `conf/vitest.config.ts`) must appear in **`packageRoots`** or as a **Yarn workspace** package name.
2. Each **`packageRoots`** entry must point at an existing directory on disk.
3. By default, each **`packageRoots`** package must also exist under **`node_modules`** after `foothold consumer-install` (not only via `tsconfig` `paths` shims).
4. **`redundantTsconfigPaths`** (`warn` by default): flags `compilerOptions.paths` entries that duplicate `packageRoots` — prefer install + exports over tsconfig aliases.

## Configure

In `consumer-graph.json` (or desk policy `graph`):

```json
{
  "packageRoots": {
    "@my-org/ui": "../ui"
  },
  "typecheckParity": {
    "vitestConfig": ["conf/vitest.config.ts"],
    "tsconfig": ["conf/tsconfig.base.json"],
    "requireNodeModules": true,
    "redundantTsconfigPaths": "warn"
  }
}
```

Set `"typecheckParity": { "enabled": false }` to skip the step.

## Run `tsc` via graph check

List the repo’s `package.json` script in `consumer-graph.json` **`scripts`** (for example `["typecheck"]`). `foothold graph check` runs each entry with `yarn run` after parity — do not list `check:graph` there (recursion).

`vitestAliasOnly` lists scoped names that Vitest aliases but are not npm package names (for example a barrel like `@my-org/kpi`); those may use `packageRoots` without a `node_modules` entry.

## Fix failures

| Message | Action |
| --- | --- |
| `vitest-alias-unwired` | Add the package to `packageRoots` (and sibling checkout path) or make it a workspace package. |
| `package-root-missing` | Run `foothold consumer-install` at the consumer root. |
| (CI) missing sibling path | Ignored when `GITHUB_ACTIONS` or `CONSUMER_REGISTRY_ONLY=1`; still requires `node_modules` when `requireNodeModules` is true. |
| `redundant-tsconfig-path` | Remove the matching `paths` entry from `tsconfig.base.json`; rely on `node_modules` resolution. |