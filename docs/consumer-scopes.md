# consumer-scopes.json

Foothold reads a scopes manifest for registry auth, local portal linking, and `foothold doctor` checkouts.

## Scope entries

| Key | Use when |
|-----|----------|
| `registry` | GitHub Packages (or npm) URL for the npm scope |
| `checkouts[]` | One git checkout whose packages live under `packages/*` (workspace monorepo) |
| `deskRoot` | Many sibling git repos in one org folder (multi-repo desk) |
| `packages` | Per-package path overrides |
| `siblingInstall: false` | Never portal; registry only |

Legacy: `monorepos` is an **alias** for `checkouts` (deprecated name, same shape). Loaders normalize to `checkouts`.

## Checkout root (`checkouts[]`)

- `defaultRoot` / `rootEnv` — tree on disk relative to the consumer repo
- `marker` — file that must exist to treat the root as present
- `packages` — map npm short name → path under root
- `discoverUnderPackages` (or legacy `discoverPackages`) — scan `{root}/packages/*`

Set `layout: "packages-monorepo"` in new manifests for clarity.

## Desk root (`deskRoot`)

Use for multi-repo desks: validates the desk folder via `marker` (e.g. `app/package.json`). Sibling `@scope/pkg` installs resolve via **org-folder layout**, not `packages/*` discovery. See `defaults/consumer-scopes.desk.example.json`.

## Resolution order (path to the file)

See `resolveConsumerScopesPath`: explicit env → `package.json` `consumerInstall.manifest` → desk `.github/foothold/` walk-up → `~/.config/foothold/consumer-scopes.<parent-folder>.json` → user generic file → repo `consumer-scopes.json`.

## Self-package link (`linkSelfPackage`)

Yarn does not put the **workspace root** under its own `node_modules/<name>`. Repos that import their published name (e.g. `@my-org/app/tenant`) need that link for Node / Vitest (`--import tsx`) to read `package.json` `exports`.

Set `"linkSelfPackage": true` on the manifest. `foothold consumer-install` symlinks `node_modules/<package.json.name>` → the consumer root. This runs **even when** `registryOnlyEnv` skips sibling portals (CI still needs the self-link).

## CI

Runners have no user config. Use a committed desk file, set `FOOTHOLD_SCOPES_PATH`, or rely on the bundled fallback in `westlane/foothold/.github/actions/install`.