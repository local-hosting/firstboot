# AGENTS — foothold

- Desk/org policy lives above product repos (`.github/foothold/` or `FOOTHOLD_SCOPES_PATH`), not N copies of `consumer-scopes.json`.
- Scopes resolve: env → walk-up desk → `~/.config/foothold` → rare per-repo override.
- `foothold adopt` does not copy scopes by default (`copyScopes` is opt-in legacy).
- Do not write `consumerInstall` / `devRegistry` into product `package.json`.
- Committed `package.json` stays semver; ephemeral `portal:` only during `foothold install` when a local checkout exists.
- Registry files: `${NODE_AUTH_TOKEN}` / `${NPM_TOKEN}` placeholders only. Yarnrc: `${NODE_AUTH_TOKEN:-}` only.
- CI: `westlane/foothold/.github/actions/install@main` (+ `scan@main`); `permissions.packages: read` (or `write` for publish). Action sets `NODE_AUTH_TOKEN` from `github.token`.
- Do not default `CONSUMER_REGISTRY_ONLY` / `registry-only: true` on single-repo CI. Set only when local checkouts exist but must use the registry.
- Do not set `YARN_NPM_AUTH_TOKEN` / `TF_PACKAGES_TOKEN` / `LOCAL_HOSTING_REPO_TOKEN` / `GH_PAT`.
- Brand/org templates stay in local `brands/` (gitignored), never in published `defaults/`.
- Tests isolate `XDG_CONFIG_HOME` / `HOME` so machine desk configs cannot leak.
- Examples: [`examples/github/`](./examples/github/).

Human docs: [README.md](README.md).
