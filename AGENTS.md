# AGENTS — foothold

- Desk/org policy lives above product repos (`.github/foothold/` or `FOOTHOLD_SCOPES_PATH`), not N copies of `consumer-scopes.json`.
- Shared Node semver: desk `.github/foothold/dependency-policy.json` + `foothold deps sync` (walk-up; optional `FOOTHOLD_DEPS_POLICY_PATH`).
- Per-repo: only `foothold` devDependency + `postinstall foothold consumer-install`. No `consumer-scopes.json` when desk walk-up works (`foothold config audit`).
- Scopes resolve: env → `consumer-scopes.<parent-folder>.json` under `~/.config/foothold` (repo path convention) → walk-up desk → `consumer-scopes.json` → rare per-repo override.
- Manifest keys: `checkouts[]` (workspace `packages/*`), `deskRoot` (sibling repos); legacy `monorepos` → `checkouts` on load. See `docs/consumer-scopes.md`.
- `foothold adopt` does not copy scopes by default (`copyScopes` is opt-in legacy).
- Do not write `consumerInstall` / `devRegistry` into product `package.json`.
- Committed `package.json` stays semver; ephemeral `portal:` only during `foothold install` when a local checkout exists.
- Registry files: `${NODE_AUTH_TOKEN}` / `${NPM_TOKEN}` placeholders only. Yarnrc: `${NODE_AUTH_TOKEN:-}` only.
- CI: pin `westlane/foothold/.github/actions/install@<full-sha>` (+ `scan@<same-sha>`). The action runs **this repo’s committed `dist/cli.js` at that SHA** (lockstep — do not rely on a separate `npx foothold@x.y` pin). `permissions.packages: read` (or `write` for publish). Action sets `NODE_AUTH_TOKEN` from `github.token` and writes it to `$GITHUB_ENV` for later steps.
- After CLI changes: `yarn build` and commit `dist/` (CI runs that committed CLI — no build required to execute). `yarn check:dist` only guards staleness. Actions may `npm install yaml@…` once for the runtime dep.
- Do not default `CONSUMER_REGISTRY_ONLY` / `registry-only: true` on single-repo CI. Set only when local checkouts exist but must use the registry.
- Do not set `YARN_NPM_AUTH_TOKEN` / `TF_PACKAGES_TOKEN` / org-specific `*_REPO_TOKEN` aliases / `GH_PAT`.
- Brand/org templates, adopt configs, and brand-scan needles live in **user** `~/.config/foothold/` (or desk `.github/foothold/`), never under this repo — even gitignored. Env overrides: `FOOTHOLD_BRAND_SCAN_PATH`, `FOOTHOLD_SCOPES_PATH`.
- `foothold scan` always checks token leaks (including **workflow** refs to `secrets.GH_PAT` / `secrets.NPM_TOKEN` / `YARN_NPM_AUTH_TOKEN` / `TF_PACKAGES_*` for packages — use install action + `github.token` in CI; desk/`gh auth` locally). Brand rules run only when a brand-scan manifest resolves.
- Do not commit product org names or brand inventories (no brand literals in git history). Placeholder allowlist only: `tests/lib/placeholder-scopes.ts`.
- Tests isolate `XDG_CONFIG_HOME` / `HOME` so machine desk configs cannot leak.
- Examples: [`examples/github/`](./examples/github/).

Human docs: [README.md](README.md).
