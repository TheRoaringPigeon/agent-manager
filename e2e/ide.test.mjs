// Opens a session's folder in an IDE, and remembers which one. The demo has two and opens neither.
import assert from 'node:assert/strict'
import { checkWindow } from './launch.mjs'

await checkWindow(async ({ app, page, shot }) => {
  const view = page.locator('dialog.session')
  const openSession = () => page.getByRole('button', { name: 'Choose a database' }).click()
  await page.evaluate(() => localStorage.removeItem('ide'))

  await openSession()
  await view.getByRole('button', { name: 'Open in VS Code' }).click()
  await view.getByRole('combobox').selectOption('Cursor')
  await view.getByRole('button', { name: 'Open in Cursor' }).click()
  await view.getByRole('alert').getByText('Could not open Cursor. This folder no longer exists: C:\\dev\\recipe-box').waitFor()

  // One that works clears the message.
  await view.getByRole('combobox').selectOption('VS Code')
  await view.getByRole('button', { name: 'Open in VS Code' }).click()
  await view.getByRole('alert').waitFor({ state: 'detached' })

  await view.getByRole('combobox').selectOption('Cursor')
  await page.reload()
  await view.getByRole('button', { name: 'Open in Cursor' }).waitFor()
  await view.getByRole('button', { name: 'Close' }).click()

  // Everything in the header still fits in the smallest window, on a session with a long name.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(720, 420))
  await page.getByRole('button', { name: 'Fix the broken image upload' }).click()
  await view.getByRole('button', { name: 'Open in Cursor' }).waitFor()
  const fits = await view.getByRole('button', { name: 'Close' }).evaluate((e) =>
    e.getBoundingClientRect().right <= e.closest('dialog').getBoundingClientRect().right)
  assert.ok(fits, 'Close is inside the window')
  await shot('ide-narrow')

  // Sessions from another terminal have a folder too.
  await view.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Explain the logging setup' }).click()
  await view.getByRole('button', { name: 'Open in Cursor' }).waitFor()
  await view.getByRole('button', { name: 'Close' }).click()

  // Opening an IDE leaves the session's own problem alone, whether it works or not.
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('sessions:stop')
    ipcMain.handle('sessions:stop', () => ({ ok: false, detail: 'Test reason' }))
  })
  await openSession()
  await view.getByRole('button', { name: 'Stop session' }).click()
  const stopProblem = view.getByRole('alert').getByText('Could not stop the session. Test reason')
  await stopProblem.waitFor()
  await view.getByRole('button', { name: 'Open in Cursor' }).click()
  const ideProblem = view.getByRole('alert').getByText('Could not open Cursor.')
  await ideProblem.waitFor()
  assert.ok(await stopProblem.isVisible(), 'a failed IDE start keeps the session problem')
  await view.getByRole('combobox').selectOption('VS Code')
  await view.getByRole('button', { name: 'Open in VS Code' }).click()
  await ideProblem.waitFor({ state: 'detached' })
  assert.ok(await stopProblem.isVisible(), 'a successful IDE start keeps the session problem')
  await page.evaluate(() => localStorage.removeItem('ide'))
})
