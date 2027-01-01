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
  await view.getByRole('alert').getByText('Could not open C:\\dev\\recipe-box in Cursor. This folder no longer exists: C:\\dev\\recipe-box').waitFor()

  // One that works clears the message.
  await view.getByRole('combobox').selectOption('VS Code')
  await view.getByRole('button', { name: 'Open in VS Code' }).click()
  await view.getByRole('status').getByText('Opening in VS Code…').waitFor()
  assert.equal(await view.getByText('Could not open C:\\dev\\recipe-box in Cursor.').count(), 0)

  await view.getByRole('combobox').selectOption('Cursor')
  await page.reload()
  await view.getByRole('button', { name: 'Open in Cursor' }).waitFor()
  await view.getByRole('button', { name: 'Close' }).click()

  // Everything still fits in the smallest window, on a session with a long name and a long branch.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(720, 420))
  await page.getByRole('button', { name: 'Fix the broken image upload' }).click()
  await view.getByRole('button', { name: 'Open in Cursor' }).waitFor()
  await view.getByRole('button', { name: 'Open in GitHub' }).waitFor()
  const box = (locator) => locator.evaluate((e) => e.getBoundingClientRect().toJSON())
  const edge = (await box(view)).right
  assert.ok((await box(view.getByRole('button', { name: 'Close' }))).right < edge, 'Close is inside the window')
  assert.ok((await box(view.getByRole('combobox'))).right < edge, 'the choice of IDE is inside the window')
  assert.ok((await box(view.getByRole('heading'))).width > 100, 'the name can be read')
  for (const label of ['branch', 'model', 'folder']) {
    assert.ok((await box(view.locator(`.strip .detail-${label} dd`))).width > 40, `the ${label} can be read`)
  }
  await shot('ide-narrow')

  // Sessions from another terminal have a folder too.
  await view.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Explain the logging setup' }).click()
  await view.getByRole('button', { name: 'Open in Cursor' }).waitFor()
  await view.getByRole('button', { name: 'Close' }).click()

  // A failed stop gives focus back to its button, also when it fails again for the same reason.
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('sessions:stop')
    ipcMain.handle('sessions:stop', () => new Promise((resolve) => {
      globalThis.failStop = () => resolve({ ok: false, detail: 'Test reason' })
    }))
  })
  const stop = view.getByRole('button', { name: 'Stop session' })
  const stopProblem = view.getByRole('alert').getByText('Could not stop Choose a database. Test reason')
  /** Presses Stop by key, and waits until the app has been asked and the button has lost focus. */
  const pressStop = async () => {
    await app.evaluate(() => { globalThis.failStop = undefined })
    await stop.focus()
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.querySelector('.stop').disabled && !document.activeElement.matches('button'))
    for (let i = 0; i < 50 && !(await app.evaluate(() => !!globalThis.failStop)); i++) await page.waitForTimeout(100)
  }
  const failStop = async () => {
    await app.evaluate(() => globalThis.failStop())
    await stop.waitFor()
    await stopProblem.waitFor()
  }
  await openSession()
  await view.getByText('Demo terminal for').waitFor()
  for (let i = 0; i < 2; i++) {
    await pressStop()
    await failStop()
    await page.waitForFunction(() => document.activeElement.textContent === 'Stop session')
  }

  // Someone who went to the terminal meanwhile stays there.
  await pressStop()
  await view.locator('.terminal-box').click()
  await failStop()
  // Longer than the page needs to move focus.
  await page.waitForTimeout(300)
  assert.ok(await page.evaluate(() => document.activeElement.matches('.xterm-helper-textarea')), 'focus stays in the terminal')

  // Opening an IDE leaves the session's own problem alone, whether it works or not.
  await view.getByRole('button', { name: 'Open in Cursor' }).click()
  const ideProblem = view.getByRole('alert').getByText('Could not open C:\\dev\\recipe-box in Cursor.')
  await ideProblem.waitFor()
  assert.ok(await stopProblem.isVisible(), 'a failed IDE start keeps the session problem')
  await view.getByRole('combobox').selectOption('VS Code')
  await view.getByRole('button', { name: 'Open in VS Code' }).click()
  await ideProblem.waitFor({ state: 'detached' })
  assert.ok(await stopProblem.isVisible(), 'a successful IDE start keeps the session problem')

  // It goes once the session's terminal ends, because then it is no longer true.
  await view.locator('.xterm-helper-textarea').focus()
  await page.keyboard.type('exit')
  await page.keyboard.press('Enter')
  await view.getByRole('button', { name: 'Reconnect' }).waitFor()
  await stopProblem.waitFor({ state: 'detached' })

  // A long folder leaves room for a short branch, still in the smallest window. Only the list sent here reaches the page.
  const cwd = 'C:\\Users\\someone\\Documents\\code\\recipe-box\\.claude\\worktrees\\choose-a-database-for-recipes'
  const { sessions } = await page.evaluate(() => window.agentManager.getSnapshot())
  await app.evaluate(({ BrowserWindow }, snapshot) => {
    const { webContents } = BrowserWindow.getAllWindows()[0]
    const send = webContents.send.bind(webContents)
    webContents.send = (channel, ...args) => { if (channel !== 'sessions:changed') send(channel, ...args) }
    globalThis.sendList = (list) => send('sessions:changed', list)
    globalThis.sendList(snapshot)
  }, { ok: true, sessions: sessions.map((s) => (s.name === 'Choose a database' ? { ...s, cwd } : s)) })
  await view.locator('.strip').getByTitle(cwd).waitFor()
  assert.equal(await view.locator('.strip .detail-branch dd').textContent(), 'main')
  for (const label of ['branch', 'model']) {
    assert.ok(await view.locator(`.strip .detail-${label} dd`).evaluate((e) => e.scrollWidth <= e.clientWidth), `the ${label} is not cut off`)
  }
  assert.ok((await box(view.locator('.strip .detail-folder dd'))).width > 40, 'the folder can be hovered')
  await shot('ide-narrow-long-folder')

  // The most a header can hold leaves room for the name, and the warning there does not resize the terminal.
  await view.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Add search to the recipe list' }).click()
  await view.getByText('Demo terminal for').waitFor()
  const crowded = sessions.map((s) => (s.subagents.length > 0 ? { ...s, state: 'blocked', waitingFor: 'permission prompt' } : s))
  await app.evaluate((_electron, list) => globalThis.sendList(list), { ok: true, sessions: crowded })
  await view.locator('.chip').getByText('Needs your permission').waitFor()
  await view.getByRole('button', { name: /^Subagents/ }).waitFor()
  const terminalHeight = async () => (await box(view.locator('.terminal-box'))).height
  const heightBefore = await terminalHeight()
  await app.evaluate(() => globalThis.sendList({ ok: false, error: 'list-failed', detail: 'invented reason' }))
  await view.getByText('Status may be out of date').waitFor()
  await shot('header-narrow-out-of-date')
  const nameWidth = (await box(view.getByRole('heading'))).width
  assert.ok(nameWidth >= 60, `the name can be read beside the warning, but it is ${nameWidth} px wide`)
  assert.equal(await terminalHeight(), heightBefore, 'the terminal keeps its height')
  await page.evaluate(() => localStorage.removeItem('ide'))
})
