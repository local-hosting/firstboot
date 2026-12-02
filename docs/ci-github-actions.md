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
  # Cross-org private packages (e.g. @accord-labs/*). Same-org deps work with github.token alone.
  PACKAGES_TOKEN: ${{ secrets.PACKAGES_TOKEN }}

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

- Sets **`NODE_AUTH_TOKEN`** in order: `inputs.token` → job/workflow env **`PACKAGES_TOKEN`** → **`github.token`**.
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
2. **Other org** (`@other-scope/...`) — GitHub Packages cannot grant cross-org private package access via package settings alone. Put a classic PAT with **`read:packages`** on the **consuming** org as **`PACKAGES_TOKEN`**, then set job env `PACKAGES_TOKEN: ${{ secrets.PACKAGES_TOKEN }}`. The install action picks it up — no per-step `with: token`.

Foothold does not bypass package ACLs. Same-org: fix package Actions access. Cross-org: org secret **`PACKAGES_TOKEN`** (or temporary desk **`checkouts`**).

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
- run: yarn publish:registry   # or your publish script
```

## Policy scan

```yaml
permissions:
  contents: read
  pull-requests: read   # PR body Cursor-footer check (optional but recommended)

- uses: westlane/foothold/.github/actions/scan@<full-sha>
  env:
    # default: commit messages on merge-base(default)..HEAD + open PR body
    # FOOTHOLD_SCAN_GIT_HISTORY: all   # refuse Cursor trailers anywhere on HEAD history
    # FOOTHOLD_SCAN_PR: '0'            # skip PR body check
```

Detects committed `secrets.GH_PAT`, `NPM_TOKEN`, duplicate install shims, **Cursor attribution** in commit messages (`Co-authored-by: Cursor`, `Made-with: Cursor`) and PR bodies (`Made with [Cursor](https://cursor.com)`), etc.

CLI: `foothold scan --git-history range|all|off` and `--no-pr`.

## Local desk

Same contract without Actions: `gh auth login -s read:packages`, `consumer-scopes` in `~/.config/foothold/`, `yarn install:deps` / `foothold install`.