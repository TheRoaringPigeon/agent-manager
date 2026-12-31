// The window opens where it was closed, and in view if that monitor is gone. Like every test, it uses only one screen.
// Uses an empty home folder and cannot find Claude, so no real session is read.
import assert from 'node:assert/strict'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { homeWithoutClaude, launchApp } from './launch.mjs'

const packaged = process.env.PACKAGED_APP

test('the window opens where it was closed', async () => {
  const { home, roaming, env } = homeWithoutClaude()
  const file = join(roaming, packaged ? 'agent-manager' : 'agent-manager-dev', 'window.json')
  const saved = () => JSON.parse(readFileSync(file, 'utf8'))

  /** Opens the app, runs `change` in it, and closes it. Returns how it opened. */
  const open = async (change = () => {}, arg = null) => {
    const app = await launchApp({ env })
    try {
      const page = await app.firstWindow()
      await page.getByText('Claude Code was not found').waitFor({ timeout: 10_000 })
      const opened = await app.evaluate(({ BrowserWindow, screen }) => {
        const win = BrowserWindow.getAllWindows()[0]
        return {
          visible: win.isVisible(),
          maximized: win.isMaximized(),
          bounds: win.getNormalBounds(),
          display: screen.getDisplayMatching(win.getBounds()).id,
          expected: (screen.getAllDisplays().find((d) => d.internal) ?? screen.getPrimaryDisplay()).id,
          workArea: screen.getDisplayMatching(win.getBounds()).workArea
        }
      })
      await app.evaluate(change, arg)
      return opened
    } finally {
      await app.close()
    }
  }
  /** On a scaled monitor Windows rounds to its own pixels. */
  const near = (actual, expected) => {
    for (const side of ['x', 'y', 'width', 'height']) {
      assert.ok(Math.abs(actual[side] - expected[side]) <= 2, `${side}: ${JSON.stringify(actual)} should be ${JSON.stringify(expected)}`)
    }
  }
  const move = ({ BrowserWindow }, bounds) => {
    const win = BrowserWindow.getAllWindows()[0]
    // Twice, because the first can get the size wrong on a monitor with another scale.
    win.setBounds(bounds)
    win.setBounds(bounds)
  }
  const maximizeThenMinimize = async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    const until = (event, action) => new Promise((done) => { win.once(event, done); action() })
    await until('maximize', () => win.maximize())
    await until('minimize', () => win.minimize())
  }

  try {
    const first = await open()
    assert.ok(first.visible)
    assert.ok(!first.maximized)
    assert.equal(first.display, first.expected, 'tests stay on the built-in screen')

    const { display, workArea } = first
    const bounds = { x: workArea.x + 41, y: workArea.y + 33, width: 803, height: 501 }
    await open(move, bounds)
    near(saved().bounds, bounds)
    const before = saved()

    const again = await open()
    assert.equal(again.display, display)
    near(again.bounds, before.bounds)
    assert.deepEqual(saved(), before, 'opening and closing it changes nothing')

    await open(maximizeThenMinimize)
    const maximized = await open()
    assert.ok(maximized.visible)
    assert.ok(maximized.maximized, 'one closed while minimized opens maximized, as it was before')
    assert.equal(maximized.display, display)
    near(maximized.bounds, before.bounds)

    const gone = { bounds: { x: 30_000, y: 100, width: 803, height: 501 }, maximized: false }
    writeFileSync(file, JSON.stringify(gone))
    const moved = await open()
    assert.equal(moved.display, first.display)
    assert.ok(moved.bounds.x >= workArea.x && moved.bounds.y >= workArea.y, JSON.stringify(moved.bounds))
    assert.deepEqual(saved(), gone, 'it goes back once the monitor is there again')
  } finally {
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
})
