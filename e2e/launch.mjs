// Opens the built app with invented sessions, runs the checks, and fails on any page error.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import electronPath from 'electron'
import { _electron } from 'playwright-core'

const shots = process.env.SCREENSHOTS

/** Set by `npm run test:packaged`, to test the packaged app instead of the build in `out`. */
const packaged = process.env.PACKAGED_APP

export function launchDemo(...options) {
  const env = { ...process.env, npm_node_execpath: process.execPath }
  return _electron.launch({ executablePath: packaged ?? electronPath, args: [...(packaged ? [] : ['.']), '--demo', ...options], env })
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
