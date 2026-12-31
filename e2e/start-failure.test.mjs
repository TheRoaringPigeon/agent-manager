// Checks that a failed start is still explained when clicking a notification has closed the New session dialog.
import assert from 'node:assert/strict'
import { checkWindow } from './launch.mjs'

await checkWindow(async ({ app, page, shot }) => {
  const view = page.locator('dialog.session')
  const chooser = page.locator('dialog.new-session')
  const failure = page.locator('.notice', { hasText: 'No session was started in' })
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

  // The next failure replaces it, with Claude's own words if trust is not the reason.
  await pickAndLeave('C:\\Users\\demo')
  await failure.getByText('The home directory is trusted one session at a time').waitFor()
  await failure.getByText('C:\\Users\\demo').waitFor()
  assert.equal(await failure.count(), 1)
  await close()

  // It goes once a start in its folder works, also one that ends after the dialog closed. The demo refuses the home
  // folder only as written above, so this is the same folder but works.
  await pickAndLeave('c:/users/demo/')
  await failure.waitFor({ state: 'detached' })
  await view.getByRole('heading', { name: upload }).waitFor()
  await close()

  // The same after following its advice to review the folder.
  await pickAndLeave('C:\\dev\\notes')
  await failure.getByText('Claude does not trust this folder yet').waitFor()
  await close()
  await newSession()
  await chooser.getByRole('button', { name: 'notes' }).click()
  await chooser.getByRole('button', { name: 'Review and trust…' }).click()
  await chooser.locator('.xterm-rows').getByText('Trust this folder?').waitFor()
  assert.ok(await failure.isVisible())
  await page.keyboard.press('y')
  await view.getByText('Demo terminal for 0000000b').waitFor()
  assert.equal(await failure.count(), 0)
  await close()

  // One more failure, for the checks below.
  await pickAndLeave('C:\\Users\\demo')
  await failure.waitFor()
  await close()

  // Archiving a session shows its own message as well.
  await open('Tidy up old notes')
  await view.getByRole('button', { name: 'Archive', exact: true }).click()
  await page.locator('.notice', { hasText: 'Tidy up old notes' }).waitFor()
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
