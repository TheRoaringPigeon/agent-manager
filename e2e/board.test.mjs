// Checks the board, live updates, failed reads and links in the real window.
import assert from 'node:assert/strict'
import { checkWindow } from './launch.mjs'

await checkWindow(async ({ app, page, shot }) => {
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

  // A long name is cut to two lines, and the whole card still opens the session.
  await send({ ok: true, sessions: demo.sessions.map((s) => (s.id === '00000001' ? { ...s, name: 'A very long name '.repeat(20) } : s)) })
  const card = page.locator('.card', { hasText: 'A very long name' })
  const heading = await card.locator('h2').evaluate((e) => ({ height: e.offsetHeight, line: parseFloat(getComputedStyle(e).lineHeight) }))
  assert.equal(Math.round(heading.height / heading.line), 2, 'the name takes two lines')
  const { width, height } = await card.boundingBox()
  await card.click({ position: { x: width - 20, y: height - 10 } })
  await page.locator('dialog.session').getByRole('button', { name: 'Close' }).click()
  await send(demo)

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
    await shot(`board-${name}`)
  }
})
