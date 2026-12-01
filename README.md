# foothold

npm: **`foothold`** · repo: [westlane/foothold](https://github.com/westlane/foothold)

Helps a folder of sibling git repos:

- sign in to GitHub Packages
- install from disk when a neighbor repo is present
- install from the registry when it is not
- catch committed auth tokens

Org policy stays in your desk folder, not inside this package.

## Quick start

```bash
gh auth login -s read:packages
npx foothold init --copy-examples
# put one desk scopes file above your repos (see below)
npx foothold write
foothold install
```

Add to each product repo:

```json
{
  "scripts": { "postinstall": "foothold consumer-install" },
  "devDependencies": { "foothold": ">=0.0.4" }
}
```

Day-to-day: `foothold install` / `foothold ensure`. CI: `uses: westlane/foothold/.github/actions/install@main`.

## Desk config (above the repos)

Prefer **one** scopes file for the whole desk, not a copy in every repo.

foothold looks for scopes in this order:

1. `FOOTHOLD_SCOPES_PATH` or `CONSUMER_SCOPES_PATH`
2. walk up for `<desk>/.github/foothold/consumer-scopes.json` or `<desk>/foothold/consumer-scopes.json`
3. `~/.config/foothold/consumer-scopes.json`
4. rare per-repo override (`package.json` pointer or `consumer-scopes.json`)

Clone map (optional):

```bash
foothold desk sync --file desk.repos.yaml
```

## Day-to-day install

Keep normal versions in `package.json`. Then:

```bash
foothold install
```

That briefly uses local neighbors when they exist, runs yarn, restores `package.json`, and links siblings.

Force registry only:

```bash
CONSUMER_REGISTRY_ONLY=1 foothold install
```

## Useful commands

| Command | What it does |
|---------|----------------|
| `foothold ensure` | Find a GitHub Packages token (`gh` or env) |
| `foothold ensure --export` | Print `export NODE_AUTH_TOKEN=…` for your shell |
| `foothold write` | Write `.npmrc` / `.yarnrc.yml` from scopes |
| `foothold install` | Local siblings when present, then yarn |
| `foothold consumer-install` | Postinstall sibling links |
| `foothold doctor` | Check desk layout / runtime |
| `foothold scan` | Find leaked tokens in git files |
| `foothold adopt --config …` | Wire foothold into many repos (local config) |

CI: [`examples/github/`](./examples/github/) (`install@main`, `scan@main`).

Optional: `foothold/vite` (peer `@westlane/vite-resolver`).

Agent rules: [AGENTS.md](./AGENTS.md).
