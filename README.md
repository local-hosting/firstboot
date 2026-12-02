# foothold

npm: **`foothold`** · [westlane/foothold](https://github.com/westlane/foothold)

Helps you get a **foothold** on your next project: private package auth, installs that can use a local clone of a dependency, and Vite resolve that understands `package.json` `exports`—without reinventing that glue in every app.

## What this is

A small CLI for working across related git repos on one machine. Say you keep them side by side:

```text
~/work/my-org/
  web-app/          # the product
  design-system/    # shared UI you also edit
  tooling/          # helpers you also edit
```

Foothold can install so `web-app` uses the local `design-system` when it’s there, instead of only last week’s published package. Org-specific config (scopes, scan rules, which repos you keep around) lives in **`~/.config/foothold/`**, not in this package.

## Why it exists

Without it, every product repo tends to reinvent:

- GitHub Packages login and `.npmrc` / `.yarnrc.yml`
- “use my sibling folder instead of the registry”
- one-off Vite aliases when Yarn `portal:` and `exports` disagree
- copy-pasted install/scan scripts in CI

Foothold is that shared tool once, so product repos stay thin.

## What it does

1. **Auth** — find a GitHub Packages token and write the `.npmrc` / `.yarnrc.yml` your scopes need.
2. **Publish** — `foothold publish --confirm` discovers workspace packages with `publishConfig.registry`, runs probes + ephemeral auth, then `yarn npm publish` per package (`prepublishOnly` owns repo-specific prep).
3. **Install** — run Yarn; if a dependency is checked out next to you, use that folder; otherwise use the registry.
4. **Postinstall links** — when you clone a sibling later, hook it up without a full re-solve ritual.
5. **Doctor** — check that your local layout of related repos still makes sense on this machine.
6. **Scan** — catch leaked tokens (and optional brand needles from your config).
7. **Deps / graph** — keep dependency policy and browser/`exports` resolve policy consistent across those repos.
8. **`foothold/vite`** — Vite/Vitest plugins that resolve sibling packages through real `package.json` `exports` (so you do not hand-roll resolve aliases).

## Quick start

```bash
gh auth login -s read:packages
npx foothold init --copy-examples
npx foothold write
foothold install
```

In a product repo, typical scripts look like:

```json
{
  "scripts": {
    "install:deps": "node scripts/foothold/run.mjs install",
    "postinstall": "node scripts/foothold/run.mjs consumer-install"
  },
  "devDependencies": {
    "foothold": ">=0.0.10"
  }
}
```

`foothold init` drops `scripts/foothold/run.mjs` so the first install can find the CLI from `node_modules`, a local foothold clone beside your apps, or `npx`—without needing foothold already installed.

Keep normal semver ranges in `package.json`, then use `foothold install`. Optional: `foothold desk sync --file desk.repos.yaml` to clone or update a list of related repos on this machine.

## Commands

| Command | Purpose |
|---------|---------|
| `foothold ensure` | Resolve a GitHub Packages token |
| `foothold write` | Write `.npmrc` / `.yarnrc.yml` from your scopes config |
| `foothold install` | Yarn install; use a local checkout when present |
| `foothold consumer-install` | Postinstall links when a checkout is present |
| `foothold doctor` | Check local related-repo layout |
| `foothold scan` | Find leaked tokens in git |
| `foothold deps sync` | Align deps from `dependency-policy.json` in your config |
| `foothold graph check` | Browser/`exports` graph, Vitest vs install/tsconfig parity, knip — from `consumer-graph.json` |
| `foothold graph sync` | Same graph checks across related repos |
| `foothold config audit` | Flag redundant per-repo scope configs |
| `foothold adopt --config …` | Wire foothold into many repos at once |

Scope manifest keys (`checkouts`, `deskRoot`): [docs/consumer-scopes.md](docs/consumer-scopes.md).

Vite apps: import resolve helpers from **`foothold/vite`**.

## CI

Pin `install` and `scan` at the same full SHA. Samples: [examples/github/](examples/github/). Details: [docs/ci-github-actions.md](docs/ci-github-actions.md). After CLI changes, `yarn build` and commit `dist/`.
