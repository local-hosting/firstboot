#!/usr/bin/env node
import {
  FOOTHOLD_DEPENDENCY_DEFAULT,
  adoptFromResolvedConfig,
  applyEnsureToProcess,
  createEphemeralRegistryAuth,
  discoverGitRepos,
  formatDeskSyncReport,
  formatDoctorReport,
  formatScanReport,
  probeGitHubPackages,
  readGitHubPackagesToken,
  resolveAdoptConfig,
  resolveAdoptConfigEnv,
  resolveAdoptParent,
  resolveRootsFromConfig,
  resolveScanConfigEnv,
  runConsumerInstall,
  runDoctor,
  runFootholdInstall,
  scanManyRepos,
  syncDesk,
  writeConsumerRegistryFiles
} from "./chunk-OSYJT2B2.js";
import {
  bundledExampleManifestPath,
  packageRootDir
} from "./chunk-IJAKSXTB.js";

// src/cli.ts
import { copyFileSync } from "fs";
import { readFileSync, existsSync } from "fs";
import { join, resolve } from "path";
var argv = process.argv.slice(2);
var command = argv[0];
function flag(name) {
  return argv.includes(name);
}
function option(name) {
  const idx = argv.indexOf(name);
  if (idx === -1 || idx + 1 >= argv.length) return void 0;
  return argv[idx + 1];
}
function repoRoot() {
  return option("--cwd") ?? process.cwd();
}
function packageRootFromCli() {
  return packageRootDir();
}
async function main() {
  if (!command || command === "help" || flag("--help")) {
    console.log(`usage:
  foothold ensure [--export]
  foothold write [--literal] [--check] [--dry-run] [--cwd path] [--template npmrc]
  foothold probe [--cwd path]
  foothold consumer-install [--cwd path]
  foothold install [--cwd path] [--dry-run] [--] [yarn-install-args...]
  foothold run [--literal-auth] [--cwd path] -- <command> [args...]
  foothold init [--cwd path] [--copy-examples]
  foothold scan [--cwd path] [--parent dir] [--depth n] [--config org-scan.json] [--staged] [--json]
  foothold adopt --config adopt.json [--dry-run] [--force-scopes] [--portal]
  foothold adopt --parent dir [--scopes file]... [--depth n] [--dependency semver] [--dry-run] [--force-scopes] [--portal]
  foothold doctor [--cwd path] [--clone] [--prove] [--json]
  foothold desk sync [--cwd deskRoot] [--file desk.repos.yaml] [--update] [--dry-run] [--json]
  foothold desk check [--cwd deskRoot] [--file desk.repos.yaml] [--json]
`);
    process.exit(0);
  }
  switch (command) {
    case "ensure": {
      const result = applyEnsureToProcess();
      if (!result.ok) {
        console.error(`\u274C ${result.message}`);
        process.exit(1);
      }
      if (flag("--export")) {
        for (const [k, v] of Object.entries(result.exports)) {
          console.log(`export ${k}=${JSON.stringify(v)}`);
        }
      } else {
        console.log("\u2705 GitHub Packages auth ok");
      }
      break;
    }
    case "write": {
      const token = readGitHubPackagesToken();
      if (flag("--literal") && !token) {
        console.error("\u274C write --literal requires a token in env or gh");
        process.exit(1);
      }
      try {
        const result = writeConsumerRegistryFiles({
          repoRoot: repoRoot(),
          literal: flag("--literal"),
          check: flag("--check"),
          dryRun: flag("--dry-run"),
          token,
          npmrcTemplate: option("--template")
        });
        if (flag("--check")) {
          console.log("\u2705 .npmrc and .yarnrc.yml match consumer-scopes");
        } else if (!flag("--dry-run")) {
          console.log(`\u2705 wrote ${result.npmrcPath}`);
          console.log(`\u2705 wrote ${result.yarnrcPath}`);
        } else {
          process.stdout.write(result.npmrc);
          process.stdout.write("\n---\n");
          process.stdout.write(result.yarnrc);
        }
      } catch (err) {
        console.error(`\u274C ${err instanceof Error ? err.message : err}`);
        process.exit(1);
      }
      break;
    }
    case "probe": {
      const result = await probeGitHubPackages(repoRoot());
      for (const row of result.packages) {
        console.log(`${row.name}: ${row.status}`);
      }
      if (!result.ok) {
        console.error(`\u274C ${result.message}`);
        process.exit(1);
      }
      console.log("\u2705 probe ok");
      break;
    }
    case "consumer-install": {
      runConsumerInstall({ repoRoot: repoRoot() });
      break;
    }
    case "install": {
      const dash = argv.indexOf("--");
      const yarnArgs = dash === -1 ? ["install"] : ["install", ...argv.slice(dash + 1)];
      const dryRun = flag("--dry-run");
      const ensured = dryRun ? { ok: true } : applyEnsureToProcess();
      if (!dryRun && !ensured.ok) {
        console.error(`\u274C ${ensured.message ?? "GitHub Packages auth required"}`);
        process.exit(1);
      }
      const result = runFootholdInstall({
        repoRoot: repoRoot(),
        yarnArgs,
        dryRun,
        ensureAuth: () => ensured,
        skipEnsure: dryRun
      });
      if (!dryRun && result.status !== 0) {
        process.exit(result.status);
      }
      break;
    }
    case "run": {
      const dash = argv.indexOf("--");
      if (dash === -1 || dash + 1 >= argv.length) {
        console.error("usage: foothold run [--literal-auth] [--cwd path] -- <command> [args...]");
        process.exit(1);
      }
      const ensured = applyEnsureToProcess();
      if (!ensured.ok || !ensured.token) {
        console.error(`\u274C ${ensured.message ?? "GitHub Packages auth required"}`);
        process.exit(1);
      }
      const childEnv = { ...process.env };
      try {
        Object.assign(childEnv, createEphemeralRegistryAuth(repoRoot(), ensured.token).env);
      } catch (err) {
        console.error(`\u274C registry auth: ${err instanceof Error ? err.message : err}`);
        process.exit(1);
      }
      void flag("--literal-auth");
      const cmd = argv.slice(dash + 1);
      const { spawnSync } = await import("child_process");
      const r = spawnSync(cmd[0], cmd.slice(1), {
        stdio: "inherit",
        shell: false,
        env: childEnv
      });
      process.exit(r.status ?? 1);
    }
    case "adopt": {
      const configPath = option("--config") ?? resolveAdoptConfigEnv();
      const depthRaw = option("--depth");
      const depth = depthRaw ? Number.parseInt(depthRaw, 10) : 2;
      const dependencyFlag = option("--dependency");
      const usePortal = flag("--portal");
      let resolved;
      if (configPath) {
        resolved = resolveAdoptConfig(resolve(configPath));
        if (dependencyFlag) resolved = { ...resolved, dependency: dependencyFlag };
      } else {
        const parents = [];
        for (let i = 0; i < argv.length; i++) {
          if (argv[i] === "--parent" && argv[i + 1]) {
            parents.push({ root: argv[++i] });
            continue;
          }
          if (argv[i] === "--scopes" && argv[i + 1]) {
            const scopes = argv[++i];
            const last = parents[parents.length - 1];
            if (!last) {
              console.error("adopt: --scopes must follow a --parent");
              process.exit(1);
            }
            last.scopes = scopes;
          }
        }
        if (parents.length === 0) {
          console.error(
            "adopt requires --config <file> (or FOOTHOLD_ADOPT_CONFIG) or --parent dir [--scopes file]"
          );
          process.exit(1);
        }
        const base = process.cwd();
        resolved = {
          depth: Number.isFinite(depth) ? depth : 2,
          dependency: dependencyFlag ?? FOOTHOLD_DEPENDENCY_DEFAULT,
          parents: parents.map((p) => resolveAdoptParent(p, base))
        };
      }
      if (usePortal) {
        resolved = { ...resolved, dependency: "portal:." };
      }
      const results = adoptFromResolvedConfig(resolved, {
        dryRun: flag("--dry-run"),
        forceScopes: flag("--force-scopes"),
        portalRoot: usePortal ? packageRootFromCli() : void 0
      });
      const adopted = results.filter((r) => r.status === "adopted");
      const skipped = results.filter((r) => r.status === "skipped");
      const errors = results.filter((r) => r.status === "error");
      for (const r of adopted) {
        console.log(`\u2705 adopted ${r.repoRoot}`);
      }
      for (const r of errors) {
        console.error(`\u274C ${r.repoRoot}: ${r.reason}`);
      }
      if (flag("--dry-run")) {
        console.log(`dry-run: would adopt ${adopted.length}, skip ${skipped.length}`);
      } else {
        console.log(`adopted ${adopted.length}, skipped ${skipped.length}, errors ${errors.length}`);
      }
      process.exit(errors.length > 0 ? 1 : 0);
      break;
    }
    case "scan": {
      const staged = flag("--staged");
      const parent = option("--parent");
      const configPath = option("--config") ?? resolveScanConfigEnv();
      const depthRaw = option("--depth");
      const depth = depthRaw ? Number.parseInt(depthRaw, 10) : 1;
      let roots;
      if (configPath) {
        const resolved = resolveRootsFromConfig(resolve(configPath));
        roots = resolved.repoRoots;
      } else if (parent) {
        roots = discoverGitRepos(resolve(parent), Number.isFinite(depth) ? depth : 1);
      } else {
        roots = [repoRoot()];
      }
      if (roots.length === 0) {
        console.error("\u274C No git repositories found to scan");
        process.exit(1);
      }
      const summaries = scanManyRepos(roots, staged);
      if (flag("--json")) {
        console.log(JSON.stringify({ summaries }, null, 2));
      } else {
        const withFindings = summaries.filter((s) => s.findings.length > 0);
        if (withFindings.length > 0) {
          console.error(formatScanReport(withFindings));
        }
        for (const s of summaries) {
          if (s.findings.length === 0) {
            console.log(`\u2705 ${s.repoRoot} (${s.filesScanned} file(s))`);
          }
        }
        if (withFindings.length === 0) {
          console.log(
            `\u2705 No registry token leaks (${summaries.length} repo(s))`
          );
        }
      }
      const failed = summaries.some((s) => s.findings.length > 0);
      process.exit(failed ? 1 : 0);
      break;
    }
    case "init": {
      const root = repoRoot();
      const pkgPath = join(root, "package.json");
      if (!existsSync(pkgPath)) {
        console.error("\u274C package.json not found");
        process.exit(1);
      }
      if (flag("--copy-examples")) {
        copyFileSync(bundledExampleManifestPath(), join(root, "consumer-scopes.json"));
        console.log("\u2705 copied consumer-scopes.example \u2192 consumer-scopes.json (edit scopes)");
      }
      writeConsumerRegistryFiles({ repoRoot: root });
      const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
      pkg.scripts ??= {};
      if (!pkg.scripts.postinstall?.includes("foothold consumer-install")) {
        const withoutLegacy = pkg.scripts.postinstall?.replace(/\s*&&\s*consumer-install\b/g, "").replace(/^\s*consumer-install\s*$/, "").trim();
        pkg.scripts.postinstall = withoutLegacy ? `${withoutLegacy} && foothold consumer-install` : "foothold consumer-install";
      }
      pkg.devDependencies ??= {};
      delete pkg.devDependencies["@westlane/dev-registry"];
      if (!pkg.devDependencies["foothold"]) {
        pkg.devDependencies["foothold"] = FOOTHOLD_DEPENDENCY_DEFAULT;
      }
      const { writeFileSync } = await import("fs");
      writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}
`, "utf8");
      console.log("\u2705 init: .npmrc + .yarnrc.yml + postinstall + devDependency (review package.json)");
      break;
    }
    case "doctor": {
      const report = await runDoctor({
        repoRoot: repoRoot(),
        clone: flag("--clone"),
        prove: flag("--prove")
      });
      if (flag("--json")) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        const text = formatDoctorReport(report);
        if (report.ok) console.log(text);
        else console.error(text);
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }
    case "desk": {
      const sub = argv[1];
      if (sub !== "sync" && sub !== "check") {
        console.error("usage: foothold desk sync|check [--cwd deskRoot] [--file desk.repos.yaml]");
        process.exit(1);
      }
      try {
        const report = syncDesk({
          deskRoot: repoRoot(),
          deskFile: option("--file"),
          clone: sub === "sync",
          update: sub === "sync" && flag("--update"),
          dryRun: flag("--dry-run")
        });
        if (flag("--json")) console.log(JSON.stringify(report, null, 2));
        else {
          const text = formatDeskSyncReport(report);
          if (report.ok) console.log(text);
          else console.error(text);
        }
        process.exit(report.ok ? 0 : 1);
      } catch (err) {
        console.error(`\u274C ${err instanceof Error ? err.message : err}`);
        process.exit(1);
      }
      break;
    }
    default:
      console.error(`unknown command: ${command}`);
      process.exit(1);
  }
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
