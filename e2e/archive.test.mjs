// Stops, archives and restores sessions, and checks that a double click or a held key cannot do two of those.
import assert from 'node:assert/strict'
import { checkWindow } from './launch.mjs'

await checkWindow(async ({ app, page, shot }) => {
  const view = page.locator('dialog.session')
  const stop = view.getByRole('button', { name: 'Stop session' })
  const archive = view.getByRole('button', { name: 'Archive', exact: true })
  const card = (name) => page.locator('.card', { hasText: name })
  const open = (name) => card(name).getByRole('button').click()
  const notice = page.locator('.snackbar', { hasText: 'Archived' })
  const tab = (name) => page.getByRole('navigation').getByRole('button', { name }).click()
  const focused = () => page.evaluate(() => document.activeElement.textContent.slice(0, 40))
  const upload = 'Fix the broken image upload'
  /** Keeps a button that takes another's place disabled until `endWait`, however slow this computer is. */
  const holdWait = () => page.evaluate(() => {
    const { setTimeout } = window
    const held = []
    window.setTimeout = (run, delay, ...args) => (delay === 1_000 ? held.push(run) && 0 : setTimeout(run, delay, ...args))
    window.endWait = () => {
      window.setTimeout = setTimeout
      for (const run of held) run()
      return held.length
    }
  })
  const endWait = async () => assert.ok(await page.evaluate(() => window.endWait()) > 0, 'the button waits for one second')

  // Quick clicks in one place only stop the session, although the button there has changed.
  await open(upload)
  await view.getByText('Demo terminal for').waitFor()
  const place = await stop.boundingBox()
  const [x, y] = [place.x + 5, place.y + place.height / 2]
  const clickOften = async () => {
    for (let i = 0; i < 5; i++) {
      await page.mouse.click(x, y)
      await page.waitForTimeout(50)
    }
  }
  await holdWait()
  await clickOften()
  await archive.waitFor()
  await clickOften()
  assert.ok(await archive.isDisabled(), 'Archive waits')
  assert.deepEqual(await archive.boundingBox(), place, 'Archive takes exactly the place of Stop')
  await view.getByRole('button', { name: 'Resume' }).waitFor()
  await shot('archive-waiting')
  await endWait()
  await page.waitForFunction(() => [...document.querySelectorAll('.stop')].some((b) => b.textContent === 'Archive' && !b.disabled))
  await shot('archive-ready')

  // Archiving closes the session and takes it off the board, and Undo puts it back as it was.
  await archive.click()
  await view.waitFor({ state: 'detached' })
  await notice.getByText(upload).waitFor()
  await card(upload).waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.activeElement.matches('.snackbar'), null, { timeout: 5_000 })
  await shot('archive-notice')
  assert.ok(await notice.evaluate((e) => e.offsetWidth <= e.closest('.notifications > div').clientWidth), 'a long name leaves the buttons in view')
  await notice.getByRole('button', { name: 'Undo' }).click()
  await card(upload).getByText('Finished').waitFor()
  assert.equal(await notice.count(), 0)

  // One that was already stopped can be archived at once. The message goes when the user moves on.
  await open('Tidy up old notes')
  assert.ok(await archive.isEnabled())
  await archive.click()
  await notice.waitFor()
  await open(upload)
  await notice.waitFor({ state: 'detached' })
  await archive.click()
  await notice.getByRole('button', { name: 'Dismiss' }).click()
  await notice.waitFor({ state: 'detached' })

  // The tab lists, searches and restores.
  await tab('Archived')
  const items = page.locator('.archived li')
  assert.equal(await items.count(), 2)
  await shot('archive-tab')
  const search = page.getByRole('searchbox')
  await search.fill('NOTES')
  assert.equal(await items.count(), 1)
  await search.fill('no such session')
  await page.getByText('No archived session matches.').waitFor()
  await search.fill('')
  // A double click restores only one, although the next row moves under the pointer.
  const restoreAt = await page.getByRole('button', { name: `Restore ${upload}` }).boundingBox()
  for (let i = 0; i < 2; i++) {
    await page.mouse.click(restoreAt.x + restoreAt.width / 2, restoreAt.y + restoreAt.height / 2)
    await page.waitForTimeout(150)
  }
  await page.waitForTimeout(500)
  assert.equal(await items.count(), 1)
  await page.getByRole('button', { name: 'Restore Tidy up old notes' }).click()
  await page.getByText('Nothing archived.').waitFor()
  // Only the newest says so, because a second one would cover the Restore buttons.
  await page.locator('.snackbar', { hasText: 'Restored Tidy up old notes' }).waitFor()
  assert.equal(await page.locator('.snackbar').count(), 1)
  await tab('Board')
  assert.equal(await page.locator('.card').count(), 8)

  // Holding Enter on Stop does not go on to press Resume, which takes focus.
  await open('Chart daily rainfall')
  await view.getByText('Demo terminal for').waitFor()
  await stop.focus()
  await page.keyboard.down('Enter')
  for (let i = 0; i < 20; i++) {
    await page.keyboard.down('Enter')
    await page.waitForTimeout(100)
  }
  await page.keyboard.up('Enter')
  assert.equal(await focused(), 'Resume')

  // Resuming brings Stop back.
  await page.keyboard.press('Enter')
  await stop.waitFor()
  await view.getByRole('button', { name: 'Close' }).click()

  // One stopped here and then resumed somewhere else gets Stop back, while it is still open.
  await open(upload)
  await view.getByRole('button', { name: 'Resume' }).click()
  await view.getByText('Demo terminal for').waitFor()
  await stop.click()
  await page.waitForFunction(() => [...document.querySelectorAll('.stop')].some((b) => b.textContent === 'Archive' && !b.disabled))
  // Long enough for the list to show that it ended.
  await page.waitForTimeout(700)
  await holdWait()
  await page.evaluate(() => window.agentManager.openTerminal('00000003', { cols: 80, rows: 24 }))
  await stop.waitFor()
  assert.ok(await stop.isDisabled(), 'Stop waits, so that a click meant for Archive does not stop the session')
  await view.getByRole('button', { name: 'Reconnect' }).waitFor()
  await shot('resumed-elsewhere')
  await endWait()
  await stop.click()
  await page.waitForFunction(() => [...document.querySelectorAll('.stop')].some((b) => b.textContent === 'Archive' && !b.disabled))
  await view.getByRole('button', { name: 'Close' }).click()

  // A session that is running after all is refused by the app, whatever the page asks.
  const refusal = await page.evaluate(() => window.agentManager.archiveSession('00000001'))
  assert.deepEqual(refusal, { ok: false, detail: 'It is still running, so stop it first.', running: true })
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('sessions:archive')
    const refuse = new Promise((resolve) => { globalThis.refuse = resolve })
    ipcMain.handle('sessions:archive', async () => {
      await refuse
      return { ok: false, detail: 'Test reason', running: globalThis.running }
    })
  })
  // The button is disabled while it waits and so loses focus, but gets it back.
  await open('Tidy up old notes')
  await archive.focus()
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.querySelector('.stop').disabled && !document.activeElement.matches('button'))
  await app.evaluate(() => globalThis.refuse())
  await view.getByRole('alert').getByText('Could not archive Tidy up old notes. Test reason').waitFor()
  await page.waitForFunction(() => document.activeElement.textContent === 'Archive')
  await view.getByRole('button', { name: 'Close' }).click()

  // Such a refusal does not make a stopped session look like a running one, although the list still says it runs.
  await app.evaluate(({ BrowserWindow }) => {
    const { webContents } = BrowserWindow.getAllWindows()[0]
    const send = webContents.send.bind(webContents)
    webContents.send = (channel, ...args) => { if (channel !== 'sessions:changed') send(channel, ...args) }
  })
  await open('Choose a database')
  await view.getByText('Demo terminal for').waitFor()
  await stop.click()
  await archive.click()
  await view.getByRole('alert').getByText('Could not archive Choose a database. Test reason').waitFor()
  assert.ok(await archive.isVisible(), 'Archive stays')
  assert.ok(await view.getByRole('button', { name: 'Resume' }).isVisible(), 'Resume stays')
  assert.equal(await stop.count(), 0)

  // If it runs after all, Stop takes the place of Archive but not its focus.
  await app.evaluate(() => { globalThis.running = true })
  await archive.focus()
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => [...document.querySelectorAll('.stop')].some((b) => b.textContent === 'Stop session' && !b.disabled))
  assert.equal(await focused(), 'Reconnect')
})
