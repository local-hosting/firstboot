import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Isolate desk/user scopes so machine ~/.config/foothold does not leak into fixtures. */
const xdg = join(tmpdir(), `foothold-test-xdg-${process.pid}`)
mkdirSync(xdg, { recursive: true })
process.env.XDG_CONFIG_HOME = xdg
process.env.HOME = join(xdg, 'home')
mkdirSync(process.env.HOME, { recursive: true })
delete process.env.FOOTHOLD_SCOPES_PATH
delete process.env.CONSUMER_SCOPES_PATH
