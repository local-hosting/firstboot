export type OrgScanConfig = {
  /** Default 2 — nested package trees under each root. */
  depth?: number
  roots: string[]
}