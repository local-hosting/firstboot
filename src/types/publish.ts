/** Optional repo policy at `.github/foothold/publish.json`. */
export type FootholdPublishManifest = {
  /** npm package names — publish in this order when set (still must exist in workspace). */
  order?: string[]
  /** Shell command run once before publishing (e.g. `yarn build:libs`). */
  build?: string
  /** When true (default), anonymous registry GET must fail after publish. */
  assertPrivate?: boolean
  /** Limit to these workspace package names; default = all with publishConfig.registry. */
  packages?: string[]
}

export type PublishableWorkspace = {
  name: string
  dir: string
  version: string
  registry: string
  access: 'public' | 'restricted'
  private: boolean
}