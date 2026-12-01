export type OrgScanConfig = {
  /** Default 2 — nested monorepos under each root. */
  depth?: number
  roots: string[]
}