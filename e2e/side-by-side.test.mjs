// The installed app and the one run from source are open at once, and each keeps its own data.
// Both use an empty home folder and cannot find Claude, so no real session is read.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import electronPath from 'electron'
import { _electron } from 'playwright-core'

const packaged = process.env.PACKAGED_APP
const { version } = JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8'))

test('the installed app and the source version run side by side', { skip: !packaged && 'needs the packaged app' }, async () => {
  const home = mkdtempSync(join(tmpdir(), 'agent-manager-home-'))
  const roaming = join(home, 'AppData', 'Roaming')
  mkdirSync(roaming, { recursive: true })
  mkdirSync(join(home, 'AppData', 'Local'))
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH'))
  Object.assign(env, { USERPROFILE: home, PATH: join(process.env.SYSTEMROOT, 'System32') })
  const apps = []
  try {
    for (const [options, name] of [[{ executablePath: packaged }, 'agent-manager'], [{ executablePath: electronPath, args: ['.'] }, 'agent-manager-dev']]) {
      const app = await _electron.launch({ ...options, env })
      apps.push(app)
      const page = await app.firstWindow()
      await page.getByText('Claude Code was not found').waitFor({ timeout: 10_000 })
      assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), join(roaming, name))
      assert.ok(existsSync(join(roaming, name)))
    }
    const titles = await Promise.all(apps.map((app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle())))
    assert.deepEqual(titles, [`agent-manager ${version}`, `agent-manager ${version} (dev)`])
  } finally {
    await Promise.all(apps.map((app) => app.close()))
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
})
