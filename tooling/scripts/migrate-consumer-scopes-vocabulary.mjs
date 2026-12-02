#!/usr/bin/env node
/**
 * One-shot: monorepos → checkouts; legacy desk fake-monorepo → deskRoot.
 * Usage: node tooling/scripts/migrate-consumer-scopes-vocabulary.mjs <file.json> [...]
 */
import { readFileSync, writeFileSync } from 'node:fs'

function migrateCheckout(entry) {
  const out = { ...entry }
  if (out.discoverPackages === true && out.discoverUnderPackages !== true) {
    out.discoverUnderPackages = true
    delete out.discoverPackages
  }
  if (out.packages || out.discoverUnderPackages) {
    if (!out.layout) out.layout = 'packages-monorepo'
  }
  return out
}

/** Legacy: desk folder listed under monorepos with discoverPackages and no package map. */
function isLegacyDeskRoot(entry) {
  return entry.discoverPackages === true && !entry.packages
}

function migrateScope(scope) {
  const cfg = { ...scope }
  const legacy = [...(cfg.monorepos ?? [])]
  const checkouts = [...(cfg.checkouts ?? [])]

  for (const entry of legacy) {
    if (isLegacyDeskRoot(entry)) {
      cfg.deskRoot = {
        id: entry.id,
        rootEnv: entry.rootEnv,
        defaultRoot: entry.defaultRoot,
        marker: entry.marker,
      }
      continue
    }
    checkouts.push(migrateCheckout(entry))
  }

  delete cfg.monorepos
  if (checkouts.length > 0) cfg.checkouts = checkouts

  return cfg
}

function migrateFile(path) {
  const raw = JSON.parse(readFileSync(path, 'utf8'))
  const scopes = {}
  for (const [key, scope] of Object.entries(raw.scopes ?? {})) {
    scopes[key] = migrateScope(scope)
  }
  const out = { ...raw, scopes }
  if (!out._doc) {
    out._doc =
      'Prefer ~/.config/foothold/consumer-scopes.<parent-folder>.json for machine-specific paths.'
  }
  writeFileSync(path, `${JSON.stringify(out, null, 2)}\n`)
  console.log(`migrated ${path}`)
}

const files = process.argv.slice(2)
if (files.length === 0) {
  console.error('usage: migrate-consumer-scopes-vocabulary.mjs <paths...>')
  process.exit(1)
}
for (const f of files) migrateFile(f)
