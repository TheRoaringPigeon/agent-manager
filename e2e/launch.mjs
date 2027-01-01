// Opens the built app with invented sessions, runs the checks, and fails on any page error.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import electronPath from 'electron'
import { _electron } from 'playwright-core'

const shots = process.env.SCREENSHOTS

/** Set by `npm run test:packaged`, to test the packaged app instead of the build in `out`. */
const packaged = process.env.PACKAGED_APP

/**
 * Every test must open the app with this or with `--built-in-screen`, which keeps its window on the laptop's own screen.
 * `executable` is the packaged app, or nothing for the build in `out`.
 */
export function launchApp({ args = [], env, executable = packaged }) {
  return _electron.launch({ executablePath: executable ?? electronPath, args: [...(executable ? [] : ['.']), '--built-in-screen', ...args], env })
}

export function launchDemo(...options) {
  return launchApp({ args: ['--demo', ...options], env: { ...process.env, npm_node_execpath: process.execPath } })
}

/** For running the app without the demo: an empty home folder, and no Claude to find, so no real session is read. */
export function homeWithoutClaude() {
  const home = mkdtempSync(join(tmpdir(), 'agent-manager-home-'))
  const roaming = join(home, 'AppData', 'Roaming')
  mkdirSync(roaming, { recursive: true })
  mkdirSync(join(home, 'AppData', 'Local'))
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH'))
  Object.assign(env, { USERPROFILE: home, PATH: join(process.env.SYSTEMROOT, 'System32') })
  return { home, roaming, env }
}

/** `ready` is what shows that the window can be used. */
export async function checkWindow(run, { args = [], ready = '.card' } = {}) {
  const app = await launchDemo(...args)
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(10_000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await page.waitForSelector(ready)
    const shot = async (name) => { if (shots) await page.screenshot({ path: join(shots, `${name}.png`) }) }
    await run({ app, page, shot })
    assert.deepEqual(errors, [])
  } finally {
    await app.close()
  }
}
