# foothold

Repo: [westlane/foothold](https://github.com/westlane/foothold) · npm: **`foothold`** (unscoped).

**Generic** GitHub Packages auth + postinstall sibling symlinks. **Org policy lives in your repo**, not in this package.

## Repo config (required for sibling linking)

| File | Purpose |
|------|---------|
| `consumer-scopes.json` | Scopes, optional monorepo roots, probe packages; **`registry` per scope** drives `foothold write` |

Declaring a scope is enough for **registry auth**. Sibling git repos do **not** need a scopes file — org-folder layout finds `../pkg` when `package.json` `name` matches. Use `monorepos` only for real `packages/*` trees.

**Prefer one user/desk scopes file** over copies in every repo:

- `FOOTHOLD_SCOPES_PATH` / `CONSUMER_SCOPES_PATH`
- `~/.config/foothold/consumer-scopes.json`
- else repo `consumer-scopes.json` / `tooling/` / `config/`

### Unpublished local packages

Keep semver in `package.json`. Use **`foothold install`** instead of bare `yarn install`:

1. Rewrites found siblings to Yarn `portal:` for this run only  
2. Runs `yarn install`  
3. Restores `package.json`  
4. Runs `consumer-install` symlinks  

`CONSUMER_REGISTRY_ONLY=1` skips sibling portals (force registry).

## Quick start

```bash
gh auth login -s read:packages
npx foothold init --copy-examples
# edit consumer-scopes.json (add registry per @scope)
npx foothold write
yarn install
```

`write` generates **both** `.npmrc` and `.yarnrc.yml` `npmScopes` from your manifest (merges into an existing `.yarnrc.yml` without dropping keys like `nodeLinker`).

```json
{
  "scripts": { "postinstall": "foothold consumer-install" },
  "devDependencies": { "foothold": ">=0.0.1" }
}
```

## Commands

| Command | Purpose |
|---------|---------|
| `foothold ensure` | Resolve `NODE_AUTH_TOKEN` (env / gh) |
| `foothold ensure --export` | Print `export NODE_AUTH_TOKEN=…` for `eval "$(…)"` before install |
| `foothold write` | `.npmrc` + `.yarnrc.yml` from `consumer-scopes.json` |
| `foothold write --template path` | Static npmrc override; yarnrc still from scopes |
| `foothold run [--literal-auth] -- <cmd>` | Ensure auth (fail-closed), optionally temp registry files, then spawn |
| `foothold probe` | HTTP probe using `probePackages` in **your** manifest |
| `foothold doctor` | Verify sibling folder layout (`consumer-workspace.json` or derived from scopes) |
| `foothold doctor --clone` | Clone missing checkouts that declare `repo` |
| `foothold doctor --prove` | Layout + ensure + `write --check` + probe + optional scripts |
| `foothold consumer-install` | Symlinks per scopes / org-layout (postinstall) |
| `foothold install [--] …` | Portal unpublished siblings for this install, then yarn + consumer-install |
| `foothold scan` | Find literal `_authToken`, PATs, and forbidden paths in git-tracked files |
| `foothold scan --staged` | Pre-commit style: added lines only |
| `foothold scan --parent dir` | Scan every git repo under a folder (`--depth 2` for nested monorepos) |
| `foothold scan --config org-scan.json` | Multi-root scan (see `defaults/org-scan.example.json`) |
| `foothold adopt --config adopt.json` | Wire `>=0.0.1`, `postinstall`, copy scopes from **local** adopt config (not shipped) |

### Desk layout (vcstool YAML)

Share one **`desk.repos.yaml`** (vcstool-compatible) that maps **on-disk paths → git repos**. From the parent folder (e.g. `~/Documents/GitHub`):

```bash
foothold desk sync --file desk.repos.yaml
# optional: vcs import < desk.repos.yaml
```

See `defaults/desk.repos.example.yaml`. `desk check` verifies clones without fetching.

### Reproducible sibling layout (per consumer)

Commit a `consumer-workspace.json` (see `defaults/consumer-workspace.example.json`) with optional **`runtime`** pins (node / yarn / os / arch), sibling paths, and `prove.scripts`. On a new machine:

```bash
# 1) clone the desk tree
foothold desk sync --file ~/path/to/desk.repos.yaml --cwd ~/Documents/GitHub

# 2) in a consumer repo
eval "$(foothold ensure --export)"
foothold doctor --prove
yarn install
```

`doctor` always checks `runtime` (from workspace file and/or `package.json` `engines` / `packageManager`). Without a workspace file, it still checks `defaultRoot` / markers from `consumer-scopes.json`.

**Scale:** each repo uses `git ls-files` only (not a full tree walk), skips `.yarn/releases/` and files &gt; 512 KB. Typical laptop sweep: ~50 repos / ~10k tracked files in a few seconds.

Commit only `${NODE_AUTH_TOKEN}` / `${NPM_TOKEN}` placeholders in registry files. Use `scan --staged` in CI or wire it to husky (replaces ad-hoc `guard-staged-secrets.sh` rules for registry tokens).

Optional: `foothold/vite` (peer `@westlane/vite-resolver`).

## Brand / org policy (not in this package)

Org `consumer-scopes` templates and adopt parent lists stay **outside** the published tarball (e.g. a local gitignored `brands/` folder, or your own deploy templates). Copy `defaults/adopt.example.json` → a local config and point `parents[].scopes` at your templates.

```bash
foothold adopt --config ~/path/to/adopt.json
# then per repo:
foothold write
# local co-dev only:
foothold adopt --config ~/path/to/adopt.json --portal
```