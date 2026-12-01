import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { loadConsumerScopesForRepo } from '../discovery/manifest.js'
import {
  applyLiteralToken,
  generateNpmrc,
  mergeYarnrcYaml,
} from '../registry/generate.js'

export function registryBundleHash(npmrc: string, yarnrc: string): string {
  const payload = `${npmrc.trimEnd()}\n---\n${yarnrc.trimEnd()}`
  return createHash('sha256').update(payload).digest('hex').slice(0, 16)
}

/** @deprecated use registryBundleHash */
export function npmrcTemplateHash(content: string): string {
  return createHash('sha256').update(content.trimEnd()).digest('hex').slice(0, 16)
}

export function readNpmrcTemplateFromFile(templatePath: string): string {
  return readFileSync(templatePath, 'utf8')
}

export type WriteRegistryOptions = {
  repoRoot: string
  literal?: boolean
  dryRun?: boolean
  check?: boolean
  token?: string | null
  /** Override: static npmrc file instead of generating from consumer-scopes.json */
  npmrcTemplate?: string
}

export type WriteRegistryResult = {
  wrote: boolean
  npmrcPath: string
  yarnrcPath: string
  npmrc: string
  yarnrc: string
}

export function resolveRegistryBodies(
  repoRoot: string,
  npmrcTemplate?: string,
): { npmrc: string; yarnrc: string } {
  const manifest = loadConsumerScopesForRepo(repoRoot)
  if (!manifest && !npmrcTemplate) {
    throw new Error(
      'consumer-scopes.json not found — add one or pass write --template <npmrc>',
    )
  }

  let npmrc: string
  if (npmrcTemplate) {
    npmrc = readFileSync(npmrcTemplate, 'utf8')
  } else {
    npmrc = generateNpmrc(manifest!)
  }

  const existingYarnrcPath = join(repoRoot, '.yarnrc.yml')
  const existingYarnrc = existsSync(existingYarnrcPath)
    ? readFileSync(existingYarnrcPath, 'utf8')
    : undefined

  if (!manifest) {
    if (!existingYarnrc) {
      throw new Error(
        'yarnrc generation requires consumer-scopes.json (or an existing .yarnrc.yml)',
      )
    }
    return { npmrc, yarnrc: existingYarnrc }
  }

  const yarnrc = mergeYarnrcYaml(existingYarnrc, manifest)
  return { npmrc, yarnrc }
}

export function writeConsumerRegistryFiles(
  options: WriteRegistryOptions,
): WriteRegistryResult {
  const npmrcPath = join(options.repoRoot, '.npmrc')
  const yarnrcPath = join(options.repoRoot, '.yarnrc.yml')
  const { npmrc: npmrcBody, yarnrc: yarnrcBody } = resolveRegistryBodies(
    options.repoRoot,
    options.npmrcTemplate,
  )

  if (options.check) {
    if (!existsSync(npmrcPath)) {
      throw new Error(`.npmrc missing at ${npmrcPath}`)
    }
    if (!existsSync(yarnrcPath)) {
      throw new Error(`.yarnrc.yml missing at ${yarnrcPath}`)
    }
    const onDiskNpm = readFileSync(npmrcPath, 'utf8')
    const onDiskYarn = readFileSync(yarnrcPath, 'utf8')
    const expected = registryBundleHash(npmrcBody, yarnrcBody)
    const actual = registryBundleHash(onDiskNpm, onDiskYarn)
    if (expected !== actual && !onDiskNpm.includes('${NODE_AUTH_TOKEN}')) {
      throw new Error(
        `registry files drift: expected hash ${expected}, got ${actual}`,
      )
    }
    return {
      wrote: false,
      npmrcPath,
      yarnrcPath,
      npmrc: npmrcBody,
      yarnrc: yarnrcBody,
    }
  }

  let npmrc = npmrcBody
  let yarnrc = yarnrcBody
  if (options.literal && options.token) {
    npmrc = applyLiteralToken(npmrc, options.token)
    yarnrc = applyLiteralToken(yarnrc, options.token)
  }

  if (!options.dryRun) {
    writeFileSync(npmrcPath, npmrc, 'utf8')
    writeFileSync(yarnrcPath, yarnrc, 'utf8')
  }

  return {
    wrote: !options.dryRun,
    npmrcPath,
    yarnrcPath,
    npmrc,
    yarnrc,
  }
}