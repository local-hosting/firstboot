# GitHub Actions examples

Fail CI when git-tracked files contain literal registry `_authToken` values or GitHub/npm PATs.

| Path | Use |
|------|-----|
| [`workflows/foothold-scan.yml`](./workflows/foothold-scan.yml) | Copy into a consumer’s `.github/workflows/` |
| [`../../.github/actions/scan`](../../.github/actions/scan) | Composite action — `uses: westlane/foothold/.github/actions/scan@v0.0.3` |

```yaml
- uses: actions/checkout@v4
- uses: westlane/foothold/.github/actions/scan@v0.0.3
```

Local / pre-commit:

```bash
npx foothold scan --staged
```

Commit only `${NODE_AUTH_TOKEN}` / `${NPM_TOKEN}` placeholders in `.npmrc` / `.yarnrc.yml`.
