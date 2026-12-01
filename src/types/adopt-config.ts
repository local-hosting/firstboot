/** Local adopt policy — keep brand roots/scopes out of the published package. */
export type AdoptParentConfig = {
  /** Absolute, ~/…, or path relative to the adopt config file. */
  root: string
  /** Optional path to a consumer-scopes.json template to copy into each repo. */
  scopes?: string
}

export type AdoptConfig = {
  depth?: number
  /**
   * Semver or Yarn protocol for `firstboot`.
   * Default `^1.0.0`. Use `portal:…` only for local co-dev.
   */
  dependency?: string
  parents: AdoptParentConfig[]
}
