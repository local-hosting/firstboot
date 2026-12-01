# firstboot

**Generic** GitHub Packages auth + postinstall sibling symlinks. **Org policy lives in your repo**, not in this package.

## Repo config (required for sibling linking)

| File | Purpose |
|------|---------|
| `consumer-scopes.json` | Scopes, monorepo roots, probe packages; **`registry` per scope** drives `firstboot write` |

Resolution order: `CONSUMER_SCOPES_PATH` → `package.json` `consumerInstall.manifest` → `consumer-scopes.json` → `tooling/` or `config/` paths.

## Quick start

```bash
gh auth login -s read:packages
npx firstboot init --copy-examples
# edit consumer-scopes.json (add registry per @scope)
npx firstboot write
yarn install
```

`write` generates **both** `.npmrc` and `.yarnrc.yml` `npmScopes` from your manifest (merges into an existing `.yarnrc.yml` without dropping keys like `nodeLinker`).

```json
{
  "scripts": { "postinstall": "consumer-install" },
  "devDependencies": { "firstboot": "^1.0.0" }
}
```

## Commands

| Command | Purpose |
|---------|---------|
| `firstboot ensure` | Resolve `NODE_AUTH_TOKEN` (env / gh) |
| `firstboot ensure --export` | Print `export NODE_AUTH_TOKEN=…` for `eval "$(…)"` before install |
| `firstboot write` | `.npmrc` + `.yarnrc.yml` from `consumer-scopes.json` |
| `firstboot write --template path` | Static npmrc override; yarnrc still from scopes |
| `firstboot probe` | HTTP probe using `probePackages` in **your** manifest |
| `firstboot doctor` | Verify sibling folder layout (`consumer-workspace.json` or derived from scopes) |
| `firstboot doctor --clone` | Clone missing checkouts that declare `repo` |
| `firstboot doctor --prove` | Layout + ensure + `write --check` + probe + optional scripts |
| `consumer-install` | Symlinks per **your** `consumer-scopes.json` |
| `firstboot scan` | Find literal `_authToken`, PATs, and forbidden paths in git-tracked files |
| `firstboot scan --staged` | Pre-commit style: added lines only |
| `firstboot scan --parent dir` | Scan every git repo under a folder (`--depth 2` for nested monorepos) |
| `firstboot scan --config org-scan.json` | Multi-root scan (see `defaults/org-scan.example.json`) |
| `firstboot adopt --config adopt.json` | Wire `^1.0.0`, `postinstall`, copy scopes from **local** adopt config (not shipped) |

### Desk layout (vcstool YAML)

Share one **`desk.repos.yaml`** (vcstool-compatible) that maps **on-disk paths → git repos**. From the parent folder (e.g. `~/Documents/GitHub`):

```bash
firstboot desk sync --file desk.repos.yaml
# optional: vcs import < desk.repos.yaml
```

See `defaults/desk.repos.example.yaml`. `desk check` verifies clones without fetching.

### Reproducible sibling layout (per consumer)

Commit a `consumer-workspace.json` (see `defaults/consumer-workspace.example.json`) with optional **`runtime`** pins (node / yarn / os / arch), sibling paths, and `prove.scripts`. On a new machine:

```bash
# 1) clone the desk tree
firstboot desk sync --file ~/path/to/desk.repos.yaml --cwd ~/Documents/GitHub

# 2) in a consumer repo
eval "$(firstboot ensure --export)"
firstboot doctor --prove
yarn install
```

`doctor` always checks `runtime` (from workspace file and/or `package.json` `engines` / `packageManager`). Without a workspace file, it still checks `defaultRoot` / markers from `consumer-scopes.json`.

**Scale:** each repo uses `git ls-files` only (not a full tree walk), skips `.yarn/releases/` and files &gt; 512 KB. Typical laptop sweep: ~50 repos / ~10k tracked files in a few seconds.

Commit only `${NODE_AUTH_TOKEN}` / `${NPM_TOKEN}` placeholders in registry files. Use `scan --staged` in CI or wire it to husky (replaces ad-hoc `guard-staged-secrets.sh` rules for registry tokens).

Optional: `firstboot/vite` (peer `@westlane/vite-resolver`).

## Brand / org policy (not in this package)

Org `consumer-scopes` templates and adopt parent lists stay **outside** the published tarball (e.g. a local gitignored `brands/` folder, or your own deploy templates). Copy `defaults/adopt.example.json` → a local config and point `parents[].scopes` at your templates.

```bash
firstboot adopt --config ~/path/to/adopt.json
# then per repo:
firstboot write
# local co-dev only:
firstboot adopt --config ~/path/to/adopt.json --portal
```