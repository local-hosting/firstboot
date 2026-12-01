# AGENTS — foothold

- Desk/org policy lives **above** product repos (`.github/foothold/` or `FOOTHOLD_SCOPES_PATH`), not as N copies of `consumer-scopes.json`.
- `foothold adopt` must **not** copy scopes into repos by default (`copyScopes` is opt-in legacy).
- Do not write `consumerInstall` / `devRegistry` pointers into product `package.json`.
- Keep semver in committed `package.json`; ephemeral `portal:` only during `foothold install`.
- Commit only `${NODE_AUTH_TOKEN}` / `${NPM_TOKEN}` placeholders in registry files.
- Brand/org templates stay in local `brands/` (gitignored), never in published `defaults/`.
- Tests must isolate `XDG_CONFIG_HOME` / `HOME` so machine desk configs cannot leak.

Human docs: [README.md](README.md).
