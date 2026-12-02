# GitHub Actions — one install action across orgs

Any repo can use the **same composite action** from `westlane/foothold` (public or allowed private action). Product repos stay thin: no repo `NPM_TOKEN`, no copied `ci-preinstall` / npmrc scripts.

## Consumer workflow (copy pattern)

```yaml
permissions:
  contents: read
  packages: read

env:
  FOOTHOLD_SCOPES_PATH: .github/foothold/consumer-scopes.json
  CONSUMER_SCOPES_PATH: .github/foothold/consumer-scopes.json
  YARN_ENABLE_SCRIPTS: '0'

steps:
  - uses: actions/checkout@v4
  - uses: actions/setup-node@v4
    with:
      node-version: '24'
  - run: corepack enable
  - uses: westlane/foothold/.github/actions/install@<full-sha>
    with:
      immutable: 'true'
  - run: yarn ci
```

Pin **`install`** and **`scan`** at the **same full git SHA**. Use examples under `examples/github/workflows/`.

## What the action does

- Sets **`NODE_AUTH_TOKEN`** from the job token unless `inputs.token` is set (default: **`github.token`**).
- Runs **`foothold write`** + **`foothold install`** for the consumer repo.
- Uses **`.github/foothold/consumer-scopes.json`** when `FOOTHOLD_SCOPES_PATH` is set; otherwise the action’s bundled `consumer-scopes.ci.json`.

## What `permissions` do

| Permission     | Role |
|----------------|------|
| `contents: read` | Checkout **this** repository |
| `packages: read` | Allow **`GITHUB_TOKEN`** to authenticate to **GitHub Packages** for install |

Org **Settings → Actions → Workflow permissions** should allow the token to use package scopes (e.g. “Read and write permissions” for all scopes). That does **not** replace per-package access.

## Package access (why install can still 403)

The action sends a valid token. The registry still returns **403** when:

1. **Same org** — the package has not granted **this repository** (or org) read on GitHub Packages. Fix: package **Manage Actions access**, or **Inherit access from source repository**, or **Internal** visibility (plan-dependent).
2. **Other org** (`@other-scope/...`) — that org must grant this repo/org package or **git** read, unless CI uses **checkouts** (portals) instead of registry-only install.

Foothold does not bypass package ACLs. Fix policy in the **owning org** (package or repo settings) or use desk **`checkouts`** in the consumer’s `consumer-scopes.json` (see `registryOnlyEnv` / `GITHUB_ACTIONS`). Cross-org package names and grant steps belong in **consumer** or **desk** docs — not in foothold.

## Cross-org consumers

| Concern | Approach |
|---------|----------|
| Use private `westlane/foothold` action from another org | Consumer org **Actions** settings: allow actions from `westlane`, or make the action repo public |
| Install private deps from another org’s registry | Package/repo grants **or** `checkouts` in consumer-scopes + git access |
| KMS / ghcr / foreign git | Keep a **quarantined** PAT on those workflows only — not on main `foothold install` |

## Publish jobs

```yaml
permissions:
  contents: read
  packages: write

- uses: westlane/foothold/.github/actions/install@<full-sha>
  with:
    immutable: 'true'
- run: foothold publish --confirm -- bash scripts/publish-registry.sh
```

## Policy scan

```yaml
permissions:
  contents: read

- uses: westlane/foothold/.github/actions/scan@<full-sha>
```

Detects committed `secrets.GH_PAT`, `NPM_TOKEN`, duplicate install shims, etc.

## Local desk

Same contract without Actions: `gh auth login -s read:packages`, `consumer-scopes` in `~/.config/foothold/`, `yarn install:deps` / `foothold install`.