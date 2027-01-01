// Checks that a failed start is still explained when clicking a notification has closed the New session dialog.
import assert from 'node:assert/strict'
import { checkWindow } from './launch.mjs'

await checkWindow(async ({ app, page, shot }) => {
  const view = page.locator('dialog.session')
  const chooser = page.locator('dialog.new-session')
  const failure = page.locator('.snackbar', { hasText: 'No session was started in' })
  const upload = 'Fix the broken image upload'
  const open = (name) => page.locator('.card', { hasText: name }).getByRole('button').click()
  const close = () => view.getByRole('button', { name: 'Close' }).click()
  const newSession = () => page.locator('.board > header').getByRole('button', { name: 'New session' }).click()
  const clickNotification = () => app.evaluate(() => globalThis.shown[0].emit('click'))
  /** Starts a session in a folder picked in the Windows dialog, and clicks the notification before the start ends. */
  const pickAndLeave = async (folder) => {
    await app.evaluate(({ dialog }, folder) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] }) }, folder)
    await newSession()
    await chooser.getByRole('button', { name: 'Choose another folder…' }).click()
    await clickNotification()
  }
  /** Lets no start go on before `allowStart`. */
  const holdStart = () => app.evaluate(({ ipcMain }) => {
    const start = ipcMain._invokeHandlers.get('sessions:start')
    const allowed = new Promise((resolve) => { globalThis.allowStart = resolve })
    ipcMain.removeHandler('sessions:start')
    ipcMain.handle('sessions:start', async (...args) => {
      await allowed
      return start(...args)
    })
  })
  const allowStart = () => app.evaluate(() => globalThis.allowStart())

  // Get a notification to click, by covering the board while a session starts to need the user.
  await app.evaluate(({ BrowserWindow, Notification }) => {
    globalThis.shown = []
    Notification.prototype.show = function () { globalThis.shown.push(this) }
    BrowserWindow.getAllWindows()[0].isFocused = () => true
  })
  await open(upload)
  await view.getByText('Demo terminal for').waitFor()
  await page.keyboard.type('ask')
  await page.keyboard.press('Enter')
  await view.getByText('You said: ask').waitFor()
  await close()
  await open('Chart daily rainfall')
  for (let i = 0; i < 50 && !(await app.evaluate(() => globalThis.shown.length)); i++) await page.waitForTimeout(200)
  assert.equal(await app.evaluate(() => globalThis.shown.length), 1)
  await close()

  // A cancelled start reports nothing. Both clicks happen at once, so the start cannot finish between them.
  await newSession()
  await chooser.waitFor()
  await page.evaluate(() => {
    const click = (text) => [...document.querySelectorAll('dialog.new-session button')].find((b) => b.textContent.includes(text)).click()
    click('notes')
    click('Cancel')
  })
  await page.waitForTimeout(600)
  assert.equal(await failure.count(), 0)

  // The reason appears behind the session that the notification opened, and leaves focus in its terminal.
  await newSession()
  await chooser.getByRole('button', { name: 'notes' }).click()
  await clickNotification()
  await view.getByRole('heading', { name: upload }).waitFor()
  await view.getByText('Demo terminal for 00000003').waitFor()
  await failure.getByText('Claude does not trust this folder yet').waitFor()
  assert.equal(await chooser.count(), 0)
  assert.ok(await page.evaluate(() => document.activeElement.matches('dialog.session .xterm-helper-textarea')), 'focus stays in the terminal')

  // It stays while the user does other things.
  await close()
  await failure.getByText('C:\\dev\\notes').waitFor()
  await shot('start-failure-untrusted')
  await open('Choose a database')
  await close()
  await page.getByRole('button', { name: /^Archived/ }).click()
  assert.ok(await failure.isVisible(), 'it shows on the Archived tab too')
  await page.getByRole('button', { name: 'Board', exact: true }).click()
  await newSession()
  await chooser.getByRole('button', { name: 'Cancel' }).click()
  assert.ok(await failure.isVisible())
  // Also when a start in another folder works.
  await newSession()
  await chooser.getByRole('button', { name: 'recipe-box' }).click()
  await view.getByText('Demo terminal for 00000009').waitFor()
  await close()
  assert.ok(await failure.isVisible())

  // A failure in another folder joins it, with Claude's own words if trust is not the reason.
  await pickAndLeave('C:\\Users\\demo')
  await failure.getByText('The home directory is trusted one session at a time').waitFor()
  await failure.getByText('C:\\Users\\demo').waitFor()
  assert.equal(await failure.count(), 2)
  await shot('start-failure-two')
  await close()

  // It goes once a start in its folder works, also one that ends after the dialog closed. The demo refuses the home
  // folder only as written above, so this is the same folder but works.
  await pickAndLeave('c:/users/demo/')
  await failure.getByText('C:\\Users\\demo').waitFor({ state: 'detached' })
  assert.equal(await failure.count(), 1, 'the other folder keeps its message')
  await view.getByRole('heading', { name: upload }).waitFor()
  await close()

  // The same after following its advice to review the folder.
  // A new failure in the same folder replaces the old one. Both look the same, so the start waits until the old one is gone.
  await holdStart()
  await pickAndLeave('C:\\dev\\notes')
  await failure.waitFor({ state: 'detached' })
  await allowStart()
  await failure.waitFor()
  assert.equal(await failure.count(), 1)
  await close()
  await newSession()
  await chooser.getByRole('button', { name: 'notes' }).click()
  await chooser.getByRole('button', { name: 'Review and trust…' }).click()
  await chooser.locator('.xterm-rows').getByText('Trust this folder?').waitFor()
  await page.keyboard.press('y')
  await view.getByText('Demo terminal for 0000000b').waitFor()
  assert.equal(await failure.count(), 0)
  await close()

  // One more failure, for the checks below.
  await pickAndLeave('C:\\Users\\demo')
  await failure.waitFor()
  await close()

  // It goes as soon as another start in its folder begins, and comes back if that fails too.
  await holdStart()
  await newSession()
  await chooser.locator('.snackbar', { hasText: 'No session was started in' }).waitFor()
  await chooser.getByRole('button', { name: 'Choose another folder…' }).click()
  await chooser.getByText('Starting…').waitFor()
  assert.equal(await failure.count(), 0)
  await allowStart()
  await failure.waitFor()
  await chooser.getByRole('button', { name: 'Cancel' }).click()

  // Archiving a session shows its own message as well.
  await open('Tidy up old notes')
  await view.getByRole('button', { name: 'Archive', exact: true }).click()
  await page.locator('.snackbar', { hasText: 'Tidy up old notes' }).waitFor()
  assert.ok(await failure.isVisible())
  await shot('start-failure-and-archived')

  // It is still there without any sessions, when there is no board. Later updates are held back.
  await app.evaluate(({ BrowserWindow }) => {
    const { webContents } = BrowserWindow.getAllWindows()[0]
    const send = webContents.send.bind(webContents)
    webContents.send = (channel, ...args) => { if (channel !== 'sessions:changed') send(channel, ...args) }
    send('sessions:changed', { ok: true, sessions: [] })
  })
  await page.getByRole('heading', { name: 'No Claude sessions yet' }).waitFor()
  assert.ok(await failure.isVisible())
  await shot('start-failure-no-sessions')
  await failure.getByRole('button', { name: 'Dismiss' }).click()
  await failure.waitFor({ state: 'detached' })
})

// Something else can also close the dialog while Claude's trust question is open. The start that follows the answer must
// still happen, once. The demo trusts the folder for good after one yes, so each order needs its own window.
for (const order of ['the click comes first', 'the click comes just after the question ends']) {
  await checkWindow(async ({ app, page }) => {
    const view = page.locator('dialog.session')
    const chooser = page.locator('dialog.new-session')
    const failure = page.locator('.snackbar', { hasText: 'No session was started in' })
    const cards = () => page.locator('.card').count()
    /** Does what clicking a session's notification does. */
    const openOther = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('view:open', '00000002'))
    const askTrust = async () => {
      await page.locator('.board > header').getByRole('button', { name: 'New session' }).click()
      await chooser.getByRole('button', { name: 'notes' }).click()
      await chooser.getByRole('button', { name: 'Review and trust…' }).click()
      await chooser.locator('.xterm-rows').getByText('y: yes, n: no').waitFor()
    }
    const before = await cards()

    // Without an answer the folder is still not trusted, which the user is told.
    await askTrust()
    await openOther()
    await view.getByRole('heading', { name: 'Choose a database' }).waitFor()
    await failure.getByText('Claude does not trust this folder yet').waitFor()
    assert.equal(await chooser.count(), 0)
    await view.getByRole('button', { name: 'Close' }).click()
    await failure.getByRole('button', { name: 'Dismiss' }).click()

    // Cancel starts nothing.
    await askTrust()
    await chooser.getByRole('button', { name: 'Cancel' }).click()
    await chooser.waitFor({ state: 'detached' })
    // Longer than a start takes.
    await page.waitForTimeout(1_000)
    assert.equal(await failure.count(), 0)
    assert.equal(await cards(), before)

    // The user says yes, but the page hears that the question ended only when this test lets it.
    await askTrust()
    await app.evaluate(({ BrowserWindow }) => {
      const { webContents } = BrowserWindow.getAllWindows()[0]
      const send = webContents.send.bind(webContents)
      webContents.send = (channel, ...args) => {
        if (channel === 'terminal:exit' && args[0] === 'trust') globalThis.tellExit = () => send(channel, ...args)
        else send(channel, ...args)
      }
    })
    await page.keyboard.press('y')
    for (let i = 0; i < 50 && !(await app.evaluate(() => !!globalThis.tellExit)); i++) await page.waitForTimeout(100)
    if (order === 'the click comes first') {
      await openOther()
      await view.getByText('Demo terminal for 00000002').waitFor()
      await app.evaluate(() => globalThis.tellExit())
    } else {
      // Sent together, so that the page is still busy with one when the other arrives.
      await app.evaluate(({ BrowserWindow }) => {
        globalThis.tellExit()
        BrowserWindow.getAllWindows()[0].webContents.send('view:open', '00000002')
      })
    }
    await page.locator('.card', { hasText: 'New session' }).first().waitFor()
    // Long enough for a second start to end and show.
    await page.waitForTimeout(1_500)
    assert.equal(await cards(), before + 1, `one session starts when ${order}`)
    assert.ok(await view.getByRole('heading', { name: 'Choose a database' }).isVisible(), 'the session clicked on stays open')
    assert.equal(await failure.count(), 0)
  })
}
