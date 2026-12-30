// Opens, types into, stops, resumes and starts sessions. The demo runs a stand-in in a real terminal.
import assert from 'node:assert/strict'
import { checkWindow } from './launch.mjs'

await checkWindow(async ({ app, page, shot }) => {
  const view = page.locator('dialog.session')
  const shows = (text) => view.locator('.xterm-rows').getByText(text).first().waitFor()
  const setSize = (w, h) => app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setSize(w, h), [w, h])

  // Cards from another terminal cannot be opened.
  assert.equal(await page.locator('.card', { hasText: 'Explain the logging setup' }).getByRole('button').count(), 0)

  await page.getByRole('button', { name: 'Choose a database' }).click()
  await shows('Demo terminal for 00000002')
  await page.keyboard.type('hello')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('there')
  await page.keyboard.press('Enter')
  await shows('You said: hello / there')
  await shot('session')

  await setSize(800, 560)
  await shows(/\[\d+ columns\]/)

  // Reloading the page opens the same terminal again.
  await page.reload()
  await shows('Demo terminal for 00000002')

  // When the process ends, the app says so and can reconnect. Resizing just after must not break it.
  await page.keyboard.type('exit')
  await page.keyboard.press('Enter')
  await setSize(1200, 760)
  await view.getByText('The terminal closed.').waitFor()
  await shot('session-ended')
  await view.getByRole('button', { name: 'Reconnect' }).click()
  await shows('Demo terminal for 00000002')

  await page.keyboard.press('Control+Shift+W')
  await view.waitFor({ state: 'detached' })
  assert.equal(await page.evaluate(() => document.querySelectorAll('.card').length), 8, 'the board is still there')

  await page.getByRole('button', { name: 'Add search to the recipe list' }).click()
  await shows('Demo terminal for 00000001')
  await view.getByRole('button', { name: 'Stop session' }).click()
  await view.getByText('Stopped').waitFor()
  await view.getByRole('button', { name: 'Resume' }).waitFor()
  await view.getByRole('button', { name: 'Close' }).click()

  // A session that is not running is resumed only when asked.
  await page.getByRole('button', { name: 'Add search to the recipe list' }).click()
  await view.getByText('This session is not running').waitFor()
  assert.equal(await view.locator('.terminal').count(), 0)
  await view.getByRole('button', { name: 'Resume' }).click()
  await shows('Demo terminal for 00000001')
  await view.getByRole('button', { name: 'Stop session' }).waitFor()
  await view.getByRole('button', { name: 'Close' }).click()

  // Stopping a finished session leaves it finished, but it can still be resumed.
  await page.getByRole('button', { name: 'Fix the broken image upload' }).click()
  await shows('Demo terminal for 00000003')
  await view.getByRole('button', { name: 'Stop session' }).click()
  await view.getByRole('button', { name: 'Resume' }).waitFor()
  await view.getByText('Finished').waitFor()
  await view.getByRole('button', { name: 'Close' }).click()

  const chooser = page.locator('dialog.new-session')
  await page.locator('.board > header').getByRole('button', { name: 'New session' }).click()
  await chooser.getByRole('button', { name: 'notes' }).click()
  await chooser.getByText('Workspace not trusted').waitFor()
  await shot('new-session')
  await chooser.getByRole('button', { name: 'recipe-box' }).click()
  await shows('Demo terminal for 00000009')
  await view.getByText('Waiting for you').waitFor()

  // A folder picked in the Windows dialog, which is replaced here.
  await view.getByRole('button', { name: 'Close' }).click()
  await app.evaluate(({ dialog }) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: ['C:\\dev\\new-folder'] }) })
  await page.locator('.board > header').getByRole('button', { name: 'New session' }).click()
  await chooser.getByRole('button', { name: 'Choose another folder…' }).click()
  await shows('Demo terminal for 0000000a')
  await view.getByRole('button', { name: 'Close' }).click()

  // Cancelling while a session starts stops it, and leaves what was opened since alone.
  // Both clicks happen at once, so the start cannot finish between them.
  await page.locator('.board > header').getByRole('button', { name: 'New session' }).click()
  await chooser.waitFor()
  await page.evaluate(() => {
    const click = (text) => [...document.querySelectorAll('dialog.new-session button')].find((b) => b.textContent.includes(text)).click()
    click('recipe-box')
    click('Cancel')
  })
  await page.getByRole('button', { name: 'Choose a database' }).click()
  await page.waitForFunction(async () => {
    const { sessions } = await window.agentManager.getSnapshot()
    return sessions.some((s) => s.id === '0000000b' && !s.live)
  })
  await view.getByRole('heading', { name: 'Choose a database' }).waitFor()
  await shows('Demo terminal for 00000002')

  // While the list cannot be read, the open session says so without resizing its terminal.
  const boxHeight = () => view.locator('> .terminal').evaluate((e) => e.offsetHeight)
  const before = await boxHeight()
  await app.evaluate(({ BrowserWindow }) => {
    const { webContents } = BrowserWindow.getAllWindows()[0]
    const send = webContents.send.bind(webContents)
    send('sessions:changed', { ok: false, error: 'list-failed', detail: 'invented reason' })
    // Later updates are held back, as if reads kept failing.
    webContents.send = (channel, ...args) => { if (channel !== 'sessions:changed') send(channel, ...args) }
    globalThis.readsWorkAgain = (snapshot) => { webContents.send = send; send('sessions:changed', snapshot) }
  })
  const note = view.getByRole('status')
  await note.getByText('Status may be out of date').waitFor()
  assert.equal(await boxHeight(), before)
  await shot('session-out-of-date')

  // A stopped session offers Resume at once, although the list still says it is running.
  await view.getByRole('button', { name: 'Stop session' }).click()
  await view.getByRole('button', { name: 'Resume' }).waitFor()
  assert.equal(await note.textContent(), 'Status may be out of date')
  await app.evaluate((_electron, snapshot) => globalThis.readsWorkAgain(snapshot), await page.evaluate(() => window.agentManager.getSnapshot()))
  await note.getByText('Status may be out of date').waitFor({ state: 'detached' })
  await view.getByRole('button', { name: 'Resume' }).waitFor()
})
