// Opens the built app with invented sessions and checks the real window.
// Usage: npm run test:window [-- <folder for screenshots>]
import assert from 'node:assert/strict'
import { join } from 'node:path'
import electronPath from 'electron'
import { _electron } from 'playwright-core'

const shots = process.argv[2]
const app = await _electron.launch({ executablePath: electronPath, args: ['.', '--demo'] })
try {
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.waitForSelector('.card')

  const counts = () => page.$$eval('thead [data-column]', (cells) =>
    Object.fromEntries(cells.map((c) => [c.dataset.column, Number(c.querySelector('.count').textContent)])))
  const demoCounts = { running: 2, 'needs-you': 2, done: 3, other: 1 }
  assert.deepEqual(await counts(), demoCounts)
  assert.equal(await page.locator('tbody tr').count(), 3, 'folders that differ only by case share a row')
  assert.equal(await page.getByText('Open in another terminal').count(), 1)

  // Updates sent by the main process reach the board. The demo never changes, so nothing overwrites them.
  const send = (snapshot) => app.evaluate(({ BrowserWindow }, s) =>
    BrowserWindow.getAllWindows()[0].webContents.send('sessions:changed', s), snapshot)
  const demo = await page.evaluate(() => window.agentManager.getSnapshot())
  await send({ ok: true, sessions: demo.sessions.map((s) => ({ ...s, state: 'done' })) })
  await page.locator('thead [data-column=other]').waitFor({ state: 'detached' })
  const changedCounts = { running: 0, 'needs-you': 0, done: 8 }
  assert.deepEqual(await counts(), changedCounts)

  // A failed read keeps the last known board and its scroll position, under a warning, until a read works.
  const scrollTop = () => page.$eval('.scroll', (e) => e.scrollTop)
  await page.$eval('.scroll', (e) => { e.scrollTop = 40 })
  assert.equal(await scrollTop(), 40, 'the board is long enough to scroll')
  const warning = page.getByRole('alert').locator('.warning')
  for (const [error, reason] of [
    ['list-failed', 'invented reason'],
    ['claude-not-found', 'Claude Code was not found'],
    ['claude-shim-only', 'This Claude Code install is not supported']
  ]) {
    await send({ ok: false, error, detail: 'invented reason' })
    await warning.getByText(reason).waitFor()
    assert.match(await warning.textContent(), /may be out of date/)
    assert.deepEqual(await counts(), changedCounts)
    assert.equal(await page.locator('.card').count(), 8)
    assert.equal(await scrollTop(), 40)
  }
  await send(demo)
  await warning.waitFor({ state: 'detached' })
  assert.deepEqual(await counts(), demoCounts)
  await page.$eval('.scroll', (e) => { e.scrollTop = 0 })

  // This comes after the checks above, because Playwright keeps waiting for the navigation the app blocks.
  // Links go to the default browser, never into the app. The opener is replaced so no browser starts.
  await app.evaluate(({ shell }) => { globalThis.opened = []; shell.openExternal = async (u) => { globalThis.opened.push(u) } })
  const home = page.url()
  await page.evaluate(() => { window.open('https://example.com/a'); window.open('file:///C:/Windows/win.ini') })
  await page.evaluate(() => { location.href = 'https://example.com/b' })
  await page.waitForTimeout(500)
  assert.equal(page.url(), home, 'the window stays on our page')
  assert.equal(app.windows().length, 1, 'no second window opens')
  assert.deepEqual(await app.evaluate(() => globalThis.opened), ['https://example.com/a'])
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined')

  for (const [name, width, height] of [['wide', 1200, 760], ['narrow', 720, 600]]) {
    await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setSize(w, h), [width, height])
    await page.waitForTimeout(300)
    if (shots) await page.screenshot({ path: join(shots, `board-${name}.png`) })
  }
  assert.deepEqual(errors, [])
  console.log('window checks passed')
} finally {
  await app.close()
}
