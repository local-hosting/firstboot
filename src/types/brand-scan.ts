/** Desk / user brand inventory — never ship real product names inside the foothold package. */
export type BrandScanManifest = {
  /** Case-insensitive substrings to flag in scanned text. */
  needles: string[]
  /**
   * Optional path prefixes relative to repo root (e.g. `src/`, `defaults/`).
   * When omitted or empty, all files already selected by the leak scan are checked.
   */
  include?: string[]
  /** Optional path prefixes to skip even when include matches. */
  exclude?: string[]
}
