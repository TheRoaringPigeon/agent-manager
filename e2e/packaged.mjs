// Runs the window tests against the packaged app. `npm run dist` makes it.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const app = join(import.meta.dirname, '../release/win-unpacked/agent-manager.exe')
if (!existsSync(app)) {
  console.error('There is no packaged app. Run `npm run dist` first.')
  process.exit(1)
}

// A program that makes a notification takes over the Start menu entry with its name, which is the installed app's.
// In an empty home folder, the tests cannot reach that entry.
const home = mkdtempSync(join(tmpdir(), 'agent-manager-home-'))
let status
try {
  mkdirSync(join(home, 'AppData', 'Roaming'), { recursive: true })
  mkdirSync(join(home, 'AppData', 'Local'))
  const env = { ...process.env, PACKAGED_APP: app, USERPROFILE: home }
  status = spawnSync(process.execPath, ['--test', 'e2e/*.test.mjs'], { stdio: 'inherit', env }).status
} finally {
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}
process.exit(status ?? 1)
