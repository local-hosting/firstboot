// Copyright (C) 2026 Westlane LLC — MIT

/**
 * Detect IDE/agent hosts that capture command stdout into model-visible logs.
 * When true, never print registry tokens (e.g. `foothold ensure --export`).
 */
export function isAgentCapturedStdout(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.FOOTHOLD_ALLOW_TOKEN_EXPORT === '1') {
    return false
  }
  if (env.CURSOR_AGENT) {
    return true
  }
  if (env.AGENT_TRANSCRIPTS) {
    return true
  }
  // Generic CI agent markers (non-exhaustive); prefer FOOTHOLD_ALLOW_TOKEN_EXPORT=1 to opt out.
  if (env.CLAUDECODE || env.CLAUDE_CODE || env.AIDER || env.CONTINUE_AGENT) {
    return true
  }
  return false
}

export const TOKEN_EXPORT_REFUSED_MESSAGE =
  'Refusing to print auth tokens into agent-captured stdout. Use `foothold run -- …` or `foothold publish --confirm -- …` (tokens stay in process env). Override only in a trusted human TTY: FOOTHOLD_ALLOW_TOKEN_EXPORT=1'
