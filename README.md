# foothold

npm: **`foothold`** · repo: [westlane/foothold](https://github.com/westlane/foothold)

GitHub Packages auth, install, and token scanning for scoped packages. Uses a local checkout when one is present; otherwise the registry.

Org policy lives in your desk folder, not in this package.

## Quick start

```bash
gh auth login -s read:packages
npx foothold init --copy-examples
npx foothold write
foothold install
```

Product repos get **`scripts/foothold/run.mjs`** from `foothold init` (bootstrap). Use **`yarn install:deps`** before the first successful install — it resolves the CLI from `node_modules`, `../../westlane/foothold`, or `npx foothold@…` without a chicken-and-egg.

In each product repo:

```json
{
  "scripts": {
    "install:deps": "node scripts/foothold/run.mjs install",
    "postinstall": "node scripts/foothold/run.mjs consumer-install"
  },
  "devDependencies": {
    "foothold": ">=0.0.8"
  }
}
```

Keep semver in `package.json`, then `foothold install`. Optional desk clone map: `foothold desk sync --file desk.repos.yaml`.

## Commands

| Command | What it does |
|---------|----------------|
| `foothold ensure` | Resolve a GitHub Packages token |
| `foothold write` | Write `.npmrc` / `.yarnrc.yml` from scopes |
| `foothold install` | Yarn install; local checkout when present |
| `foothold consumer-install` | Postinstall links when a checkout is present |
| `foothold doctor` | Check desk layout |
| `foothold scan` | Find leaked tokens in git; optional brand needles from `~/.config/foothold/brand-scan.json` |
| `foothold deps sync` | Align deps from desk `dependency-policy.json` (walk-up; no per-repo policy) |
| `foothold graph check` | Browser graph (`preferBrowser` + scoped `exports`) + `check:deps` / knip (`consumer-graph.json`) |
| `foothold graph sync` | Same as graph check across desk repos (`org-scan.json`) |
| `foothold config audit` | Flag redundant per-repo `consumer-scopes.json` / `consumerInstall` |
| `foothold adopt --config …` | Wire foothold into many repos |

Optional: `foothold/vite` (portal `package.json` exports resolve for Vite / Vitest).

## CI

Pin the composite actions by **full git SHA** (not a floating npm version):

```yaml
- uses: westlane/foothold/.github/actions/install@<full-sha>
- uses: westlane/foothold/.github/actions/scan@<full-sha>
```

Those actions run the **committed `dist/cli.js` from the same SHA**, so install/scan behavior stays in lockstep with the pin. After changing the CLI, run `yarn build` and commit `dist/`.
