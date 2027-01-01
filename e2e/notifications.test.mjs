// Checks how long notifications stay, that they move nothing, and that they give focus back.
import assert from 'node:assert/strict'
import { checkWindow } from './launch.mjs'

await checkWindow(async ({ app, page, shot }) => {
  const view = page.locator('dialog.session')
  const good = page.locator('.snackbar.is-good')
  const problem = page.locator('.snackbar.is-problem')
  const openIn = async (ide) => {
    await view.getByRole('combobox').selectOption(ide)
    await view.getByRole('button', { name: `Open in ${ide}` }).click()
  }
  const inTerminal = () => page.waitForFunction(() => document.activeElement.matches('.xterm-helper-textarea'))
  /** Every button can be clicked where it is. Playwright's own click would scroll to it first. */
  const checkButtons = async (notification, names) => {
    for (const name of names) {
      const reachable = await notification.getByRole('button', { name }).evaluate((e) => {
        const { left, right, top, bottom } = e.getBoundingClientRect()
        return [[left + 2, top + 2], [right - 2, bottom - 2]].every(([x, y]) => e.contains(document.elementFromPoint(x, y)))
      })
      assert.ok(reachable, `${name} can be reached without scrolling`)
    }
  }
  await page.evaluate(() => localStorage.removeItem('ide'))

  // A notification floats, so the terminal keeps its size, and the header's buttons stay free.
  await page.getByRole('button', { name: 'Choose a database' }).click()
  await view.getByText('Demo terminal for').waitFor()
  const terminalSize = () => view.locator('.terminal-box').boundingBox()
  const size = await terminalSize()
  await openIn('Cursor')
  await problem.waitFor()
  assert.deepEqual(await terminalSize(), size)
  const strip = await view.locator('.strip').boundingBox()
  assert.ok((await problem.boundingBox()).y >= strip.y + strip.height, 'it is below the header')
  await shot('notification-problem')

  // Dismissing it goes back to the terminal, where the user was typing.
  await view.locator('.terminal-box').click()
  await inTerminal()
  await problem.getByRole('button', { name: 'Dismiss' }).click()
  await problem.waitFor({ state: 'detached' })
  await inTerminal()

  // Later, a failed Stop gives focus back to its own button, not to what had it before an earlier notification.
  await app.evaluate(({ ipcMain }) => {
    globalThis.realStop = ipcMain._invokeHandlers.get('sessions:stop')
    ipcMain.removeHandler('sessions:stop')
    ipcMain.handle('sessions:stop', () => new Promise((resolve) => {
      globalThis.failStop = () => resolve({ ok: false, detail: 'Test reason' })
    }))
  })
  const failToStop = async () => {
    await app.evaluate(() => { globalThis.failStop = undefined })
    await view.getByRole('button', { name: 'Stop session' }).focus()
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.querySelector('.stop').disabled && !document.activeElement.matches('button'))
    for (let i = 0; i < 50 && !(await app.evaluate(() => !!globalThis.failStop)); i++) await page.waitForTimeout(100)
    await app.evaluate(() => globalThis.failStop())
    await page.waitForFunction(() => document.activeElement.textContent === 'Stop session')
  }
  await failToStop()
  await problem.getByRole('button', { name: 'Dismiss' }).click()
  await problem.waitFor({ state: 'detached' })
  // The same if the user went from the terminal to a notification and then to Stop, without dismissing it.
  await openIn('Cursor')
  await problem.waitFor()
  await view.locator('.terminal-box').click()
  await inTerminal()
  await problem.locator('.text').click()
  await page.waitForFunction(() => document.activeElement.matches('.snackbar'))
  await failToStop()
  await problem.first().getByRole('button', { name: 'Dismiss' }).click()
  await problem.nth(1).waitFor({ state: 'detached' })
  await problem.getByRole('button', { name: 'Dismiss' }).click()
  await problem.waitFor({ state: 'detached' })
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('sessions:stop')
    ipcMain.handle('sessions:stop', globalThis.realStop)
  })

  // Good news goes by itself, but not while the user points at it.
  await page.evaluate(() => document.documentElement.addEventListener('mouseleave', () => { globalThis.mouseLeft = true }))
  for (let tries = 1; ; tries++) {
    await openIn('VS Code')
    // Before pointing, or a mouse that leaves right after it would be forgotten.
    await page.evaluate(() => { globalThis.mouseLeft = false })
    await good.hover()
    if (tries === 1) await shot('notification-good')
    const { x, y, width, height } = await good.boundingBox()
    // Longer than it stays otherwise. Moving brings the mouse back when Windows says that it has left the window.
    for (let end = Date.now() + 6_500, i = 0; Date.now() < end; i++) {
      await page.mouse.move(x + width / 2 + i % 2, y + height / 2)
      await page.waitForTimeout(100)
    }
    if (await good.count() === 1) break
    // If that happened just as its time was over, it was right to go.
    assert.ok(tries < 3 && await page.evaluate(() => globalThis.mouseLeft), 'it waits while pointed at')
  }
  await page.mouse.move(5, 5)
  await good.waitFor({ state: 'detached' })

  // A problem stays, also when the session closes, and can then be seen on the board.
  await openIn('Cursor')
  await problem.waitFor()
  await view.getByRole('button', { name: 'Close' }).click()
  await view.waitFor({ state: 'detached' })
  await page.waitForTimeout(6_500)
  assert.equal(await problem.count(), 1)
  const header = await page.locator('.board > header').boundingBox()
  assert.ok((await problem.boundingBox()).y >= header.y + header.height - 1, 'it is below the header of the board')
  await shot('notification-board')

  // It names its folder, and opening another one leaves it alone.
  const recipes = problem.filter({ hasText: 'Could not open C:\\dev\\recipe-box in Cursor.' })
  await page.getByRole('button', { name: 'Explain the logging setup' }).click()
  await openIn('VS Code')
  await good.getByRole('button', { name: 'Dismiss' }).click()
  assert.ok(await recipes.isVisible())

  // A double click on Dismiss leaves the next problem, which moves up under the pointer. A key press works too.
  await openIn('Cursor')
  await problem.nth(1).waitFor()
  await problem.first().getByRole('button', { name: 'Dismiss' }).dblclick()
  await problem.nth(1).waitFor({ state: 'detached' })
  assert.ok(await recipes.isVisible(), 'the other problem stays')
  await recipes.getByRole('button', { name: 'Dismiss' }).press('Enter')
  await problem.waitFor({ state: 'detached' })
  await view.getByRole('button', { name: 'Close' }).click()

  // However long the text and small the window, the buttons are in view.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(720, 420))
  await page.waitForFunction(() => innerWidth <= 720)
  const long = page.locator('.card', { hasText: 'Fix the broken image upload' })
  await long.getByRole('button').click()
  await view.getByRole('button', { name: 'Stop session' }).click()
  await page.waitForFunction(() => [...document.querySelectorAll('.stop')].some((b) => b.textContent === 'Archive' && !b.disabled))
  await view.getByRole('button', { name: 'Archive', exact: true }).click()
  await good.waitFor()
  await checkButtons(good, ['Undo', 'Dismiss'])
  await shot('notification-long-name')

  // When Undo fails, the reason stays and offers another try.
  await app.evaluate(({ ipcMain }) => {
    const restore = ipcMain._invokeHandlers.get('sessions:restore')
    ipcMain.removeHandler('sessions:restore')
    ipcMain.handle('sessions:restore', (...args) => (globalThis.works ? restore(...args) : { ok: false, detail: `Test reason ${'that goes on and on '.repeat(200)}` }))
  })
  await good.getByRole('button', { name: 'Undo' }).click()
  await problem.getByText('Test reason').waitFor()
  await checkButtons(problem, ['Try again', 'Dismiss'])
  await shot('notification-long-problem')
  await problem.getByRole('button', { name: 'Dismiss' }).click()
  const card = page.locator('.card', { hasText: 'Tidy up old notes' })
  await card.getByRole('button').click()
  await view.getByRole('button', { name: 'Archive', exact: true }).click()
  await good.getByRole('button', { name: 'Undo' }).click()
  await problem.getByText('Could not restore Tidy up old notes. Test reason').waitFor()
  assert.equal(await good.count(), 0)
  await app.evaluate(() => { globalThis.works = true })
  await problem.getByRole('button', { name: 'Try again' }).click()
  await card.waitFor()
  await problem.waitFor({ state: 'detached' })

  // Restoring from the Archived tab says so, because the board cannot be seen from there.
  await card.getByRole('button').click()
  await view.getByRole('button', { name: 'Archive', exact: true }).click()
  await page.getByRole('button', { name: /^Archived/ }).click()
  await page.getByRole('button', { name: 'Restore Tidy up old notes' }).click()
  await good.getByText('Restored Tidy up old notes').waitFor()
  await shot('notification-restored')
  await page.evaluate(() => localStorage.removeItem('ide'))
})
