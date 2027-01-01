// Checks that each setting reaches what it is for, and that an update can be looked for and installed from there.
import assert from 'node:assert/strict'
import { checkWindow } from './launch.mjs'

const parts = (page) => {
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  const view = page.locator('dialog.session')
  const card = (name) => page.locator('.card', { hasText: name })
  const open = (name) => card(name).getByRole('button').click()
  const closeSession = () => view.getByRole('button', { name: 'Close' }).click()
  return {
    dialog, view, card, open, closeSession,
    /** The switch follows once the choice is saved. */
    flip: async (name, on) => {
      await dialog.getByRole('checkbox', { name }).click()
      await dialog.getByRole('checkbox', { name, checked: on }).waitFor()
    },
    /** Lets a session work and finish while the board is shown. */
    work: async (name) => {
      await open(name)
      await view.getByText('Demo terminal for').waitFor()
      await page.keyboard.type('work')
      await page.keyboard.press('Enter')
      await view.locator('.chip').getByText('Working').waitFor()
      await closeSession()
      await card(name).getByText('Finished').waitFor()
    },
    section: async (name) => {
      if (!(await dialog.count())) await page.getByRole('button', { name: 'Settings' }).click()
      await dialog.getByRole('navigation').getByRole('button', { name }).click()
      await dialog.getByRole('region', { name }).waitFor()
    },
    close: async () => { await dialog.getByRole('button', { name: 'Close' }).click(); await dialog.waitFor({ state: 'detached' }) }
  }
}

await checkWindow(async ({ app, page, shot }) => {
  const { dialog, view, open, closeSession, flip, work, section, close } = parts(page)
  const preferences = () => page.evaluate(() => window.agentManager.getPreferences())
  await page.evaluate(() => localStorage.removeItem('ide'))

  // The text size reaches the terminal, and the IDE its button.
  await section('Sessions')
  await shot('settings-sessions')
  await dialog.getByRole('combobox', { name: 'Terminal text size' }).selectOption('20')
  await dialog.locator('.text-sample[style*="20px"]').waitFor()
  await dialog.getByRole('combobox', { name: 'Open folders in' }).selectOption('Cursor')
  await flip('Start new sessions with remote control', true)
  assert.equal((await preferences()).remoteControl, true)
  await close()
  await open('Choose a database')
  await view.getByText('Demo terminal for').waitFor()
  assert.equal(await view.locator('.xterm-rows').evaluate((e) => getComputedStyle(e).fontSize), '20px')
  await view.getByRole('button', { name: 'Open in Cursor' }).waitFor()
  await shot('settings-large-text')
  await closeSession()

  // A finished session causes an alert only once that is turned on. The window counts as being behind others.
  await app.evaluate(({ BrowserWindow, Notification }) => {
    globalThis.shown = []
    Notification.prototype.show = function () { globalThis.shown.push(this.title) }
    BrowserWindow.getAllWindows()[0].isFocused = () => false
  })
  const shown = () => app.evaluate(() => globalThis.shown)
  await work('Chart daily rainfall')
  // Longer than two reads of the session list.
  await page.waitForTimeout(1_000)
  assert.deepEqual(await shown(), [])
  await section('Alerts')
  await flip('When a session finishes', true)
  await shot('settings-alerts')
  await close()
  await work('Chart daily rainfall')
  for (let i = 0; i < 50 && (await shown()).length === 0; i++) await page.waitForTimeout(100)
  assert.deepEqual(await shown(), ['Chart daily rainfall'])

  // The section says so when the board's switch makes its choices pointless.
  await page.getByRole('switch', { name: 'Alerts' }).click()
  await page.getByRole('switch', { name: 'Alerts', checked: false }).waitFor()
  await section('Alerts')
  await dialog.getByText('Alerts are off now.').waitFor()

  // The demo does not update itself.
  await section('About')
  await dialog.getByText(/^agent-manager \d+\.\d+\.\d+$/).waitFor()
  await dialog.getByRole('button', { name: 'Check for updates' }).click()
  await dialog.getByText('Only the installed app can update itself.').waitFor()
  await shot('settings-about')

  // Everything is kept after a reload. A choice that cannot be saved is not shown as chosen.
  await page.reload()
  await page.waitForSelector('.card')
  await app.evaluate(({ ipcMain, BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setSize(720, 420)
    ipcMain.removeHandler('preferences:set')
    ipcMain.handle('preferences:set', () => ({ ok: false, detail: 'Test reason' }))
  })
  await section('Sessions')
  assert.equal(await dialog.getByRole('combobox', { name: 'Terminal text size' }).inputValue(), '20')
  const remote = dialog.getByRole('checkbox', { name: 'Start new sessions with remote control' })
  await remote.click()
  await dialog.getByText('Could not save the setting. Test reason').waitFor()
  assert.ok(await remote.isChecked())
  await shot('settings-narrow')
  await close()

  // Opening the settings asks again what is in use. A late answer does not undo what was changed meanwhile.
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('preferences:set')
    ipcMain.handle('preferences:set', () => ({ ok: true }))
    ipcMain.removeHandler('preferences:get')
    ipcMain.handle('preferences:get', () => new Promise((resolve) => { globalThis.answer = resolve }))
  })
  await section('Sessions')
  const asked = () => app.evaluate(() => globalThis.answer !== undefined)
  for (let i = 0; i < 50 && !(await asked()); i++) await page.waitForTimeout(100)
  assert.ok(await asked(), 'opening the settings asks for them again')
  // The old ones stay until the answer comes.
  assert.equal(await dialog.getByRole('combobox', { name: 'Terminal text size' }).inputValue(), '20')
  await flip('Start new sessions with remote control', false)
  await app.evaluate(() => globalThis.answer({ alertBlocked: true, alertFailed: true, alertFinished: false, remoteControl: true, terminalSize: 12 }))
  await dialog.locator('.text-sample[style*="12px"]').waitFor()
  assert.equal(await remote.isChecked(), false)
  await close()
  await page.evaluate(() => localStorage.removeItem('ide'))
})

await checkWindow(async ({ app, page, shot }) => {
  const { dialog, view, card, flip, work, section, close } = parts(page)
  await page.getByRole('button', { name: 'Not now' }).click()
  await page.locator('.card').first().waitFor()

  // An alert about a result that the user has not seen, to click during the install.
  await app.evaluate(({ BrowserWindow, Notification }) => {
    globalThis.shown = []
    Notification.prototype.show = function () { globalThis.shown.push(this) }
    const win = BrowserWindow.getAllWindows()[0]
    win.isFocused = () => false
    // As in Windows, where a click on a notification brings the window to the front.
    win.focus = () => {
      win.isFocused = () => true
      win.emit('focus')
    }
  })
  await section('Alerts')
  await flip('When a session finishes', true)
  await close()
  await work('Chart daily rainfall')
  const shown = () => app.evaluate(() => globalThis.shown.length)
  for (let i = 0; i < 50 && (await shown()) === 0; i++) await page.waitForTimeout(100)
  assert.equal(await shown(), 1)
  const badge = card('Chart daily rainfall').getByText('New', { exact: true })
  await badge.waitFor()
  /** Returns whether that brought the window forward. */
  const clickAlert = () => app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    win.isFocused = () => false
    globalThis.shown[0].emit('click')
    return win.isFocused()
  })

  await section('About')
  await dialog.getByRole('button', { name: 'Check for updates' }).click()
  await dialog.getByText('agent-manager 9.9.9 is available.').waitFor()
  await shot('settings-update')
  await dialog.getByRole('button', { name: 'Install now' }).click()
  // The first percentage shows that the app knows about the install.
  await page.getByText(/^\d+%$/).waitFor()
  assert.ok(await clickAlert())
  await page.getByRole('heading', { name: 'could not be installed' }).waitFor()
  assert.ok(await clickAlert())
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.locator('.card').first().waitFor()
  // The clicks could not open the session, so its result is still new. Longer than two reads of the session list.
  await page.waitForTimeout(1_000)
  assert.equal(await view.count(), 0)
  assert.ok(await badge.isVisible())

  // With the board back, a click opens it again.
  assert.ok(await clickAlert())
  await view.getByRole('heading', { name: 'Chart daily rainfall' }).waitFor()
}, { args: ['--update'], ready: 'text=agent-manager 9.9.9 is available' })
