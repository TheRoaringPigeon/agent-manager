// Checks when a waiting session causes a notification, and that clicking it opens the session. No real ones are shown.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkWindow } from './launch.mjs'

await checkWindow(async ({ app, page, shot }) => {
  const view = page.locator('dialog.session')
  const card = (name) => page.locator('.card', { hasText: name })
  const open = (name) => card(name).getByRole('button').click()
  const close = () => view.getByRole('button', { name: 'Close' }).click()
  const alertSwitch = page.getByRole('switch', { name: 'Alerts' })
  const shown = () => app.evaluate(() => globalThis.shown.map((n) => [n.title, n.body]))
  /** Which of the shown ones were closed, in that order. Waits for the last of them. */
  const closedAre = async (...expected) => {
    const closed = () => app.evaluate(() => globalThis.closed.map((n) => globalThis.shown.indexOf(n)))
    for (let i = 0; i < 50 && (await closed()).length < expected.length; i++) await page.waitForTimeout(200)
    assert.deepEqual(await closed(), expected)
  }
  const setFocused = (focused) => app.evaluate(({ BrowserWindow }, value) => {
    BrowserWindow.getAllWindows()[0].isFocused = () => value
  }, focused)
  await app.evaluate(({ BrowserWindow, Notification }) => {
    globalThis.shown = []
    globalThis.closed = []
    globalThis.flashes = []
    Notification.prototype.show = function () { globalThis.shown.push(this) }
    Notification.prototype.close = function () { globalThis.closed.push(this) }
    const win = BrowserWindow.getAllWindows()[0]
    win.flashFrame = (on) => { globalThis.flashes.push(on) }
    // As in Windows, where a click on a notification brings the window to the front.
    win.focus = () => {
      if (win.isFocused()) return
      win.isFocused = () => true
      win.emit('focus')
    }
  })
  /** Makes an open demo session need the user, about 3 seconds later. */
  const ask = async (name, resume = false) => {
    await open(name)
    if (resume) await view.getByRole('button', { name: 'Resume' }).click()
    await view.getByText('Demo terminal for').waitFor()
    await page.keyboard.type('ask')
    await page.keyboard.press('Enter')
    await view.getByText('You said: ask').waitFor()
  }
  const waits = (name) => card(name).getByText('Asked you a question').waitFor()

  // Sessions that were waiting from the start cause none, and neither does one on the board in front of the user.
  await setFocused(true)
  await ask('Tidy up old notes', true)
  await close()
  await waits('Tidy up old notes')
  await page.waitForTimeout(300)
  assert.deepEqual(await shown(), [])

  // Another session is open, so the board is covered.
  const upload = 'Fix the broken image upload'
  await ask(upload)
  await close()
  await open('Chart daily rainfall')
  await waits(upload)
  await page.waitForTimeout(300)
  assert.deepEqual(await shown(), [['Fix the broken image upload on large photos taken with a phone', 'Asked you a question\nrecipe-box']])
  // Getting focus turns flashing off, so only turning it on counts.
  assert.ok(!(await app.evaluate(() => globalThis.flashes)).includes(true), 'a window in front does not flash')

  // Clicking it replaces the open session, and takes it off the list.
  await closedAre()
  await app.evaluate(() => globalThis.shown[0].emit('click'))
  await view.getByRole('heading', { name: upload }).waitFor()
  await view.getByText('Demo terminal for 00000003').waitFor()
  assert.equal(await view.count(), 1)
  await closedAre(0)
  await close()

  // Clicking one while a new session starts leaves the new one running, and shows the one clicked.
  const chooser = page.locator('dialog.new-session')
  await page.locator('.board > header').getByRole('button', { name: 'New session' }).click()
  await chooser.getByRole('button', { name: 'recipe-box' }).click()
  await app.evaluate(() => globalThis.shown[0].emit('click'))
  await view.getByRole('heading', { name: upload }).waitFor()
  await card('New session').waitFor({ state: 'attached' })
  await page.waitForTimeout(600)
  assert.equal(await chooser.count(), 0)
  await view.getByRole('heading', { name: upload }).waitFor()
  assert.ok(await page.evaluate(async () => (await window.agentManager.getSnapshot()).sessions.find((s) => s.id === '00000009').live))
  await close()

  // The Archived tab covers the board too.
  await ask('New session')
  await close()
  await page.getByRole('button', { name: /^Archived/ }).click()
  const asked = () => page.evaluate(async () =>
    (await window.agentManager.getSnapshot()).sessions.some((s) => s.id === '00000009' && s.waitingFor !== null))
  for (let i = 0; i < 50 && !(await asked()); i++) await page.waitForTimeout(200)
  assert.ok(await asked())
  await page.waitForTimeout(300)
  assert.deepEqual((await shown()).slice(1), [['New session', 'Asked you a question\nrecipe-box']])
  await page.getByRole('button', { name: 'Board', exact: true }).click()

  // In the background even the open session causes one, and the taskbar button flashes.
  await setFocused(false)
  await app.evaluate(() => { globalThis.flashes = [] })
  await ask('Chart daily rainfall')
  await view.getByText('Asked you a question').waitFor()
  await page.waitForTimeout(300)
  assert.equal((await shown()).length, 3)
  // Not the last one: Windows can give this window the focus when another test's window closes, which turns it off again.
  assert.ok((await app.evaluate(() => globalThis.flashes)).includes(true), 'the taskbar button flashes')
  // Coming back to the open session shows what it asked. The one about the session not opened stays.
  await closedAre(0)
  await setFocused(true)
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].emit('focus') })
  await closedAre(0, 2)
  await setFocused(false)
  await close()

  // Clicking one in the background leaves the one about the session that was open, which the user has not seen.
  await ask('Session with a state we do not know')
  await view.getByText('Asked you a question').waitFor()
  await page.waitForTimeout(300)
  assert.equal((await shown()).length, 4)
  await closedAre(0, 2)
  await app.evaluate(() => globalThis.shown[1].emit('click'))
  await view.getByRole('heading', { name: 'New session' }).waitFor()
  await page.waitForTimeout(300)
  await closedAre(0, 2, 1)
  await setFocused(false)
  await close()

  // Turned off, nothing is shown.
  assert.ok(await alertSwitch.isChecked())
  await shot('alerts-on')
  await alertSwitch.click()
  await page.waitForFunction(() => !document.querySelector('[role=switch]').checked)
  // One from before is still closed when its session no longer waits, as if it was answered in another terminal.
  const demo = await app.evaluate(() => process.pid)
  writeFileSync(join(tmpdir(), `agent-manager-demo-${demo}-00000008-work`), '')
  await closedAre(0, 2, 1, 3)
  await ask('Add search to the recipe list')
  await close()
  await waits('Add search to the recipe list')
  await page.waitForTimeout(300)
  assert.equal((await shown()).length, 4)

  // The choice survives a reload. Saving it can fail, and then the switch stays as it was.
  await page.reload()
  await page.waitForFunction(() => document.querySelector('[role=switch]:enabled')?.checked === false)
  await app.evaluate(({ ipcMain, BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setSize(720, 600)
    ipcMain.removeHandler('alerts:set')
    ipcMain.handle('alerts:set', () => ({ ok: false, detail: 'Test reason' }))
  })
  await alertSwitch.click()
  await page.getByText('Could not turn alerts on. Test reason').waitFor()
  assert.equal(await alertSwitch.isChecked(), false)
  await shot('alerts-problem-narrow')
})
