# GitHub Actions examples

| Path | Use |
|------|-----|
| [`workflows/foothold-install.yml`](./workflows/foothold-install.yml) | CI install (registry) |
| [`workflows/foothold-scan.yml`](./workflows/foothold-scan.yml) | Token leak scan |
| [`../../.github/actions/install`](../../.github/actions/install) | `uses: westlane/foothold/.github/actions/install@main` |
| [`../../.github/actions/scan`](../../.github/actions/scan) | `uses: westlane/foothold/.github/actions/scan@main` |

```yaml
- uses: westlane/foothold/.github/actions/install@main
- uses: westlane/foothold/.github/actions/scan@main
```
