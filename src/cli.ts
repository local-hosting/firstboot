#!/usr/bin/env node
import { applyEnsureToProcess } from './auth/ensure.js'
import {
  TOKEN_EXPORT_REFUSED_MESSAGE,
  isAgentCapturedStdout,
} from './auth/token-export-guard.js'
import { createEphemeralRegistryAuth } from './auth/ephemeral.js'
import { probeGitHubPackages } from './auth/probe.js'
import { readGitHubPackagesToken } from './auth/token.js'
import { runConsumerInstall } from './install/consumer-install.js'
import { runPortalsApply, runPortalsRestore } from './install/ephemeral-portals.js'
import { runFootholdInstall } from './install/foothold-install.js'
import { writeConsumerRegistryFiles } from './npmrc/templates.js'
import { FOOTHOLD_DEPENDENCY_DEFAULT } from './config/dependency-default.js'
import {
  resolveAdoptConfigEnv,
  resolveBrandScanEnv,
  resolveDepsPolicyEnv,
  resolveScanConfigEnv,
} from './config/env-names.js'
import { formatConfigShadowReport, runConfigAudit } from './config/audit.js'
import { findDeskFootholdDir, resolveDeskRepoRoots } from './config/desk.js'
import {
  bundledExampleBrandScanPath,
  bundledExampleDependencyPolicyPath,
  bundledExampleManifestPath,
  packageRootDir,
  resolveOrgScanConfigPath,
} from './config/paths.js'
import { loadDependencyPolicyForRepo } from './deps/policy.js'
import {
  copyBootstrapScripts,
  FOOTHOLD_BOOTSTRAP_INSTALL,
  FOOTHOLD_BOOTSTRAP_POSTINSTALL,
  ensureFootholdYarnPath,
} from './bootstrap/copy.js'
import { formatDepAlignReport, runDepsSync } from './deps/sync.js'
import {
  formatGraphCheckReport,
  formatGraphSyncReport,
  runGraphCheck,
  runGraphSync,
} from './graph/check.js'
import { copyFileSync, mkdirSync } from 'node:fs'
import { readFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { adoptFromResolvedConfig } from './adopt/adopt-consumer.js'
import { resolveAdoptConfig, resolveAdoptParent } from './adopt/config.js'
import { loadBrandScanForRepo } from './scan/brand-config.js'
import {
  discoverGitRepos,
  formatScanReport,
  scanManyRepos,
} from './scan/leaks.js'
import { formatDoctorReport, runDoctor } from './workspace/doctor.js'
import { formatDeskSyncReport, syncDesk } from './workspace/desk.js'
import { runPublish } from './publish/run.js'

const argv = process.argv.slice(2)
const command = argv[0]

function flag(name: string): boolean {
  return argv.includes(name)
}

function option(name: string): string | undefined {
  const idx = argv.indexOf(name)
  if (idx === -1 || idx + 1 >= argv.length) return undefined
  return argv[idx + 1]
}

function repoRoot(): string {
  return option('--cwd') ?? process.cwd()
}

function packageRootFromCli(): string {
  return packageRootDir()
}

async function main(): Promise<void> {
  if (!command || command === 'help' || flag('--help')) {
    console.log(`usage:
  foothold ensure [--export]   # --export refused under Cursor/agent (stdout capture)
  foothold write [--literal] [--check] [--dry-run] [--cwd path] [--template npmrc]
  foothold probe [--cwd path]
  foothold consumer-install [--cwd path]
  foothold install [--cwd path] [--dry-run] [--] [yarn-install-args...]
  foothold run [--literal-auth] [--cwd path] -- <command> [args...]
  foothold publish [--cwd path] [--tag dist-tag] [--dry-run] --confirm
  foothold init [--cwd path] [--copy-examples]
  foothold scan [--cwd path] [--parent dir] [--depth n] [--config org-scan.json] [--brand-scan file] [--staged] [--json]
  foothold adopt --config adopt.json [--dry-run] [--force-scopes] [--portal]
  foothold adopt --parent dir [--scopes file]... [--depth n] [--dependency semver] [--dry-run] [--force-scopes] [--portal]
  foothold doctor [--cwd path] [--clone] [--prove] [--json]
  foothold desk sync [--cwd deskRoot] [--file desk.repos.yaml] [--update] [--dry-run] [--json]
  foothold desk check [--cwd deskRoot] [--file desk.repos.yaml] [--json]
  foothold deps sync [--cwd path] [--policy file] [--config org-scan.json] [--parent dir] [--depth n] [--workspaces] [--write] [--json]
  foothold graph check [--cwd path] [--policy file] [--json]
  foothold graph sync [--cwd path] [--policy file] [--config org-scan.json] [--parent dir] [--depth n] [--json]
  foothold config audit [--cwd path] [--config org-scan.json] [--parent dir] [--depth n] [--json]
`)
    process.exit(0)
  }

  switch (command) {
    case 'ensure': {
      const result = applyEnsureToProcess()
      if (!result.ok) {
        console.error(`❌ ${result.message}`)
        process.exit(1)
      }
      if (flag('--export')) {
        if (isAgentCapturedStdout()) {
          console.error(`❌ ${TOKEN_EXPORT_REFUSED_MESSAGE}`)
          process.exit(1)
        }
        for (const [k, v] of Object.entries(result.exports)) {
          console.log(`export ${k}=${JSON.stringify(v)}`)
        }
      } else {
        console.log('✅ GitHub Packages auth ok')
      }
      break
    }
    case 'write': {
      const token = readGitHubPackagesToken()
      if (flag('--literal') && !token) {
        console.error('❌ write --literal requires a token in env or gh')
        process.exit(1)
      }
      try {
        const result = writeConsumerRegistryFiles({
          repoRoot: repoRoot(),
          literal: flag('--literal'),
          check: flag('--check'),
          dryRun: flag('--dry-run'),
          token,
          npmrcTemplate: option('--template'),
        })
        if (flag('--check')) {
          console.log('✅ .npmrc and .yarnrc.yml match consumer-scopes')
        } else if (!flag('--dry-run')) {
          console.log(`✅ wrote ${result.npmrcPath}`)
          console.log(`✅ wrote ${result.yarnrcPath}`)
        } else {
          process.stdout.write(result.npmrc)
          process.stdout.write('\n---\n')
          process.stdout.write(result.yarnrc)
        }
      } catch (err) {
        console.error(`❌ ${err instanceof Error ? err.message : err}`)
        process.exit(1)
      }
      break
    }
    case 'probe': {
      const result = await probeGitHubPackages(repoRoot())
      for (const row of result.packages) {
        console.log(`${row.name}: ${row.status}`)
      }
      if (!result.ok) {
        console.error(`❌ ${result.message}`)
        process.exit(1)
      }
      console.log('✅ probe ok')
      break
    }
    case 'consumer-install': {
      runConsumerInstall({ repoRoot: repoRoot() })
      break
    }
    case 'portals-apply': {
      const result = runPortalsApply(repoRoot(), process.env, { quiet: flag('--quiet') })
      if (!result.applied && result.reason === 'registry-only') {
        process.exit(0)
      }
      process.exit(0)
      break
    }
    case 'portals-restore': {
      runPortalsRestore(repoRoot(), { quiet: flag('--quiet') })
      process.exit(0)
      break
    }
    case 'install': {
      const dash = argv.indexOf('--')
      const yarnArgs =
        dash === -1 ? ['install'] : ['install', ...argv.slice(dash + 1)]
      const dryRun = flag('--dry-run')
      const ensured = dryRun ? { ok: true as const } : applyEnsureToProcess()
      if (!dryRun && !ensured.ok) {
        console.error(`❌ ${ensured.message ?? 'GitHub Packages auth required'}`)
        process.exit(1)
      }
      const result = runFootholdInstall({
        repoRoot: repoRoot(),
        yarnArgs,
        dryRun,
        ensureAuth: () => ensured,
        skipEnsure: dryRun,
      })
      if (!dryRun && result.status !== 0) {
        process.exit(result.status)
      }
      break
    }
    case 'publish': {
      const dash = argv.indexOf('--')
      if (dash !== -1 && dash + 1 < argv.length) {
        console.error('❌ Remove passthrough after -- — use: foothold publish --confirm')
        process.exit(1)
      }
      const result = await runPublish({
        repoRoot: repoRoot(),
        confirm: flag('--confirm'),
        distTag: option('--tag'),
        dryRun: flag('--dry-run'),
        skipProbe: flag('--skip-probe'),
        skipWriteProbe: flag('--skip-write-probe'),
      })
      if (result.message) {
        console.error(`❌ ${result.message}`)
      }
      process.exit(result.status)
    }
    case 'run': {
      const dash = argv.indexOf('--')
      if (dash === -1 || dash + 1 >= argv.length) {
        console.error('usage: foothold run [--literal-auth] [--cwd path] -- <command> [args...]')
        process.exit(1)
      }
      const ensured = applyEnsureToProcess()
      if (!ensured.ok || !ensured.token) {
        console.error(`❌ ${ensured.message ?? 'GitHub Packages auth required'}`)
        process.exit(1)
      }
      // Always ephemeral (absolute yarnPath + literal token). --literal-auth kept for compat.
      const childEnv: NodeJS.ProcessEnv = { ...process.env }
      try {
        Object.assign(childEnv, createEphemeralRegistryAuth(repoRoot(), ensured.token).env)
      } catch (err) {
        console.error(`❌ registry auth: ${err instanceof Error ? err.message : err}`)
        process.exit(1)
      }
      void flag('--literal-auth')
      const cmd = argv.slice(dash + 1)
      const { spawnSync } = await import('node:child_process')
      const r = spawnSync(cmd[0]!, cmd.slice(1), {
        stdio: 'inherit',
        shell: false,
        env: childEnv,
      })
      process.exit(r.status ?? 1)
    }
    case 'adopt': {
      const configPath = option('--config') ?? resolveAdoptConfigEnv()
      const depthRaw = option('--depth')
      const depth = depthRaw ? Number.parseInt(depthRaw, 10) : 2
      const dependencyFlag = option('--dependency')
      const usePortal = flag('--portal')

      let resolved
      if (configPath) {
        resolved = resolveAdoptConfig(resolve(configPath))
        if (dependencyFlag) resolved = { ...resolved, dependency: dependencyFlag }
      } else {
        const parents: { root: string; scopes?: string }[] = []
        for (let i = 0; i < argv.length; i++) {
          if (argv[i] === '--parent' && argv[i + 1]) {
            parents.push({ root: argv[++i]! })
            continue
          }
          if (argv[i] === '--scopes' && argv[i + 1]) {
            const scopes = argv[++i]!
            const last = parents[parents.length - 1]
            if (!last) {
              console.error('adopt: --scopes must follow a --parent')
              process.exit(1)
            }
            last.scopes = scopes
          }
        }
        if (parents.length === 0) {
          console.error(
            'adopt requires --config <file> (or FOOTHOLD_ADOPT_CONFIG) or --parent dir [--scopes file]',
          )
          process.exit(1)
        }
        const base = process.cwd()
        resolved = {
          depth: Number.isFinite(depth) ? depth : 2,
          dependency: dependencyFlag ?? FOOTHOLD_DEPENDENCY_DEFAULT,
          parents: parents.map((p) => resolveAdoptParent(p, base)),
        }
      }

      if (usePortal) {
        resolved = { ...resolved, dependency: 'portal:.' }
      }

      const results = adoptFromResolvedConfig(resolved, {
        dryRun: flag('--dry-run'),
        forceScopes: flag('--force-scopes'),
        portalRoot: usePortal ? packageRootFromCli() : undefined,
      })
      const adopted = results.filter((r) => r.status === 'adopted')
      const skipped = results.filter((r) => r.status === 'skipped')
      const errors = results.filter((r) => r.status === 'error')
      for (const r of adopted) {
        console.log(`✅ adopted ${r.repoRoot}`)
      }
      for (const r of errors) {
        console.error(`❌ ${r.repoRoot}: ${r.reason}`)
      }
      if (flag('--dry-run')) {
        console.log(`dry-run: would adopt ${adopted.length}, skip ${skipped.length}`)
      } else {
        console.log(`adopted ${adopted.length}, skipped ${skipped.length}, errors ${errors.length}`)
      }
      process.exit(errors.length > 0 ? 1 : 0)
      break
    }
    case 'scan': {
      const staged = flag('--staged')
      const parent = option('--parent')
      const optConfig = option('--config')
      const optBrandScan = option('--brand-scan')
      const envScan = resolveScanConfigEnv()
      const scanConfigPath = optConfig
        ? resolve(repoRoot(), optConfig)
        : envScan && existsSync(envScan)
          ? envScan
          : resolveOrgScanConfigPath(repoRoot(), process.env) ?? undefined
      const depthRaw = option('--depth')
      const depth = depthRaw ? Number.parseInt(depthRaw, 10) : 1
      const root = repoRoot()
      const { repoRoots: roots } = resolveDeskRepoRoots(root, {
        orgScanConfigPath: scanConfigPath,
        parent: parent ? resolve(root, parent) : undefined,
        depth: Number.isFinite(depth) ? depth : 1,
      })
      if (roots.length === 0) {
        console.error('❌ No git repositories found to scan')
        process.exit(1)
      }
      const brandEnv = { ...process.env }
      const brandEnvPath = resolveBrandScanEnv()
      if (optBrandScan) {
        brandEnv.FOOTHOLD_BRAND_SCAN_PATH = resolve(root, optBrandScan)
      } else if (brandEnvPath) {
        brandEnv.FOOTHOLD_BRAND_SCAN_PATH = brandEnvPath
      }
      const brandScan = loadBrandScanForRepo(root, brandEnv)
      const summaries = scanManyRepos(roots, {
        staged,
        brandScan,
        env: brandEnv,
      })
      if (flag('--json')) {
        console.log(JSON.stringify({ summaries, brandScanEnabled: Boolean(brandScan) }, null, 2))
      } else {
        const withFindings = summaries.filter((s) => s.findings.length > 0)
        if (withFindings.length > 0) {
          console.error(formatScanReport(withFindings))
        }
        for (const s of summaries) {
          if (s.findings.length === 0) {
            console.log(`✅ ${s.repoRoot} (${s.filesScanned} file(s))`)
          }
        }
        if (withFindings.length === 0) {
          const brandNote = brandScan
            ? `; brand rules on (${brandScan.needles.length} needle(s))`
            : '; brand rules off (no brand-scan.json)'
          console.log(
            `✅ No token or brand findings (${summaries.length} repo(s)${brandNote})`,
          )
        }
      }
      const failed = summaries.some((s) => s.findings.length > 0)
      process.exit(failed ? 1 : 0)
      break
    }
    case 'init': {
      const root = repoRoot()
      const pkgPath = join(root, 'package.json')
      if (!existsSync(pkgPath)) {
        console.error('❌ package.json not found')
        process.exit(1)
      }
      if (flag('--copy-examples')) {
        const existingDesk = findDeskFootholdDir(root)
        if (existingDesk) {
          console.log(`✅ desk foothold: ${existingDesk} (scopes resolve via walk-up — no per-repo copy)`)
        } else {
          const deskTarget = join(root, '.github', 'foothold')
          mkdirSync(deskTarget, { recursive: true })
          const examples: { from: string; to: string }[] = [
            { from: bundledExampleManifestPath(), to: 'consumer-scopes.json' },
            { from: join(packageRootDir(), 'defaults/org-scan.example.json'), to: 'org-scan.json' },
            {
              from: bundledExampleDependencyPolicyPath(),
              to: 'dependency-policy.json',
            },
            { from: bundledExampleBrandScanPath(), to: 'brand-scan.json' },
          ]
          for (const { from, to } of examples) {
            const dest = join(deskTarget, to)
            if (!existsSync(dest)) {
              copyFileSync(from, dest)
              console.log(`✅ created ${dest}`)
            }
          }
          console.log('✅ desk SSoT under .github/foothold — product repos need only foothold postinstall')
        }
      }
      writeConsumerRegistryFiles({ repoRoot: root })
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
        scripts?: Record<string, string>
        devDependencies?: Record<string, string>
      }
      try {
        const bootstrapped = copyBootstrapScripts(root)
        if (!flag('--quiet') && bootstrapped.length > 0) {
          console.log(`✅ bootstrap: ${bootstrapped.join(', ')}`)
        }
      } catch (err) {
        console.error(
          `❌ bootstrap copy failed: ${err instanceof Error ? err.message : err}`,
        )
        process.exit(1)
      }
      pkg.scripts ??= {}
      pkg.scripts['install:deps'] = FOOTHOLD_BOOTSTRAP_INSTALL
      ensureFootholdYarnPath(root)
      if (pkg.scripts.postinstall !== FOOTHOLD_BOOTSTRAP_POSTINSTALL) {
        const withoutLegacy = pkg.scripts.postinstall
          ?.replace(/\s*&&\s*foothold\s+consumer-install\b/g, '')
          .replace(/^\s*foothold\s+consumer-install\s*$/, '')
          .replace(/\s*&&\s*consumer-install\b/g, '')
          .replace(/^\s*consumer-install\s*$/, '')
          .trim()
        pkg.scripts.postinstall = withoutLegacy
          ? `${withoutLegacy} && ${FOOTHOLD_BOOTSTRAP_POSTINSTALL}`
          : FOOTHOLD_BOOTSTRAP_POSTINSTALL
      }
      pkg.devDependencies ??= {}
      delete pkg.devDependencies['@westlane/dev-registry']
      if (!pkg.devDependencies['foothold']) {
        pkg.devDependencies['foothold'] = FOOTHOLD_DEPENDENCY_DEFAULT
      }
      const { writeFileSync } = await import('node:fs')
      writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
      console.log('✅ init: .npmrc + .yarnrc.yml + postinstall + devDependency (review package.json)')
      break
    }
    case 'doctor': {
      const report = await runDoctor({
        repoRoot: repoRoot(),
        clone: flag('--clone'),
        prove: flag('--prove'),
      })
      if (flag('--json')) {
        console.log(JSON.stringify(report, null, 2))
      } else {
        const text = formatDoctorReport(report)
        if (report.ok) console.log(text)
        else console.error(text)
      }
      process.exit(report.ok ? 0 : 1)
      break
    }
    case 'desk': {
      const sub = argv[1]
      if (sub !== 'sync' && sub !== 'check') {
        console.error('usage: foothold desk sync|check [--cwd deskRoot] [--file desk.repos.yaml]')
        process.exit(1)
      }
      try {
        const report = syncDesk({
          deskRoot: repoRoot(),
          deskFile: option('--file'),
          clone: sub === 'sync',
          update: sub === 'sync' && flag('--update'),
          dryRun: flag('--dry-run'),
        })
        if (flag('--json')) console.log(JSON.stringify(report, null, 2))
        else {
          const text = formatDeskSyncReport(report)
          if (report.ok) console.log(text)
          else console.error(text)
        }
        process.exit(report.ok ? 0 : 1)
      } catch (err) {
        console.error(`❌ ${err instanceof Error ? err.message : err}`)
        process.exit(1)
      }
      break
    }
    case 'config': {
      const sub = argv[1]
      if (sub !== 'audit') {
        console.error(
          'usage: foothold config audit [--cwd path] [--config org-scan.json] [--parent dir] [--depth n] [--json]',
        )
        process.exit(1)
      }
      const depthRaw = option('--depth')
      const depth = depthRaw ? Number.parseInt(depthRaw, 10) : undefined
      const report = runConfigAudit({
        cwd: repoRoot(),
        scanConfigPath: option('--config') ?? resolveScanConfigEnv(),
        parent: option('--parent'),
        depth: depth != null && Number.isFinite(depth) ? depth : undefined,
      })
      if (flag('--json')) {
        console.log(JSON.stringify(report, null, 2))
      } else {
        console.log(formatConfigShadowReport(report.repos))
        if (report.orgScanConfigPath) {
          console.log(`org-scan: ${report.orgScanConfigPath}`)
        }
      }
      const failed = report.repos.some((r) => r.warnings.length > 0)
      process.exit(failed ? 1 : 0)
      break
    }
    case 'deps': {
      const sub = argv[1]
      if (sub !== 'sync') {
        console.error(
          'usage: foothold deps sync [--cwd path] [--policy file] [--config org-scan.json] [--parent dir] [--depth n] [--workspaces] [--write] [--json]',
        )
        process.exit(1)
      }
      const depthRaw = option('--depth')
      const depth = depthRaw ? Number.parseInt(depthRaw, 10) : 1
      try {
        const depsOptConfig = option('--config')
        const depsScanPath = depsOptConfig
          ? resolve(repoRoot(), depsOptConfig)
          : resolveScanConfigEnv() ??
            resolveOrgScanConfigPath(repoRoot(), process.env) ??
            undefined
        const report = runDepsSync({
          cwd: repoRoot(),
          policyPath: option('--policy') ?? resolveDepsPolicyEnv(),
          scanConfigPath: depsScanPath,
          parent: option('--parent'),
          depth: Number.isFinite(depth) ? depth : 1,
          includeWorkspaces: flag('--workspaces'),
          write: flag('--write'),
        })
        if (flag('--json')) {
          console.log(JSON.stringify(report, null, 2))
        } else {
          const text = formatDepAlignReport(report, !flag('--write'))
          const pending = report.repos.some(
            (r) => r.status === 'ok' && r.changes.length > 0,
          )
          const errors = report.repos.some((r) => r.status === 'error')
          if (errors) console.error(text)
          else console.log(text)
          if (errors) process.exit(1)
          if (pending && !flag('--write')) process.exit(1)
          process.exit(0)
        }
      } catch (err) {
        console.error(`❌ ${err instanceof Error ? err.message : err}`)
        process.exit(1)
      }
      break
    }
    case 'graph': {
      const sub = argv[1]
      const depthRaw = option('--depth')
      const depth = depthRaw ? Number.parseInt(depthRaw, 10) : 1
      const policyPath = option('--policy') ?? resolveDepsPolicyEnv()
      if (sub === 'check') {
        const report = runGraphCheck(repoRoot(), {
          policyGraph: policyPath
            ? loadDependencyPolicyForRepo(repoRoot(), process.env, resolve(repoRoot(), policyPath))
                .manifest
            : undefined,
        })
        if (flag('--json')) console.log(JSON.stringify(report, null, 2))
        else {
          const text = formatGraphCheckReport(report)
          if (report.ok) console.log(text)
          else console.error(text)
        }
        process.exit(report.ok ? 0 : 1)
        break
      }
      if (sub === 'sync') {
        const graphOptConfig = option('--config')
        const graphScanPath = graphOptConfig
          ? resolve(repoRoot(), graphOptConfig)
          : resolveScanConfigEnv() ??
            resolveOrgScanConfigPath(repoRoot(), process.env) ??
            undefined
        const report = runGraphSync({
          cwd: repoRoot(),
          policyPath,
          scanConfigPath: graphScanPath,
          parent: option('--parent'),
          depth: Number.isFinite(depth) ? depth : 1,
        })
        if (flag('--json')) console.log(JSON.stringify(report, null, 2))
        else {
          const text = formatGraphSyncReport(report)
          const failed = report.repos.some((r) => r.status === 'error')
          if (failed) console.error(text)
          else console.log(text)
          process.exit(failed ? 1 : 0)
        }
        break
      }
      console.error(
        'usage: foothold graph check|sync [--cwd path] [--policy file] [--config org-scan.json] [--parent dir] [--depth n] [--json]',
      )
      process.exit(1)
      break
    }
    default:
      console.error(`unknown command: ${command}`)
      process.exit(1)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})