# AGENTS — foothold

- Desk/org policy lives **above** product repos (`.github/foothold/` or `FOOTHOLD_SCOPES_PATH`), not as N copies of `consumer-scopes.json`.
- `foothold adopt` must **not** copy scopes into repos by default (`copyScopes` is opt-in legacy).
- Do not write `consumerInstall` / `devRegistry` pointers into product `package.json`.
- Keep semver in committed `package.json`; ephemeral `portal:` only during `foothold install`.
- Commit only `${NODE_AUTH_TOKEN}` / `${NPM_TOKEN}` placeholders in registry files.
- CI: prefer `uses: westlane/foothold/.github/actions/install@main` with `permissions.packages: read` (or `write` for publish). The action sets `NODE_AUTH_TOKEN` from `github.token`. Do not default `CONSUMER_REGISTRY_ONLY` / `registry-only: true` on single-repo CI.
- Yarnrc must use `${NODE_AUTH_TOKEN:-}` only. Do not set `YARN_NPM_AUTH_TOKEN` / `TF_PACKAGES_TOKEN` / `LOCAL_HOSTING_REPO_TOKEN` / `GH_PAT`.
- Brand/org templates stay in local `brands/` (gitignored), never in published `defaults/`.
- Tests must isolate `XDG_CONFIG_HOME` / `HOME` so machine desk configs cannot leak.

Human docs: [README.md](README.md).
