/** vcstool-compatible desk layout (https://github.com/dirk-thomas/vcstool). */

export type DeskRepoEntry = {
  type: 'git' | string
  url: string
  /** Branch, tag, or commit (vcstool `version`). */
  version?: string
}

export type DeskReposFile = {
  repositories: Record<string, DeskRepoEntry>
}

export type DeskRepoStatus = 'ok' | 'missing' | 'not-git' | 'wrong-type' | 'error'

export type DeskRepoReport = {
  path: string
  absolutePath: string
  status: DeskRepoStatus
  url: string
  version?: string
  message: string
}

export type DeskSyncReport = {
  deskRoot: string
  deskFile: string
  repos: DeskRepoReport[]
  cloned: string[]
  updated: string[]
  ok: boolean
}
