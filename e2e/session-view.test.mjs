// What an open session says and where focus goes when its terminal closes, it is stopped, or Claude stops listing it.
import assert from 'node:assert/strict'
import { checkWindow } from './launch.mjs'

await checkWindow(async ({ app, page, shot }) => {
  const view = page.locator('dialog.session')
  const button = (name) => view.getByRole('button', { name, exact: true })
  const open = (name) => page.getByRole('button', { name }).click()
  const status = view.locator('footer [role=status]')
  const terminalShows = (text) => view.locator('.xterm-rows').getByText(text).first().waitFor()
  const boxHeight = () => view.locator('.terminal-box').evaluate((e) => e.offsetHeight)
  const typing = () => page.evaluate(() => document.activeElement.classList.contains('xterm-helper-textarea'))
  const focusOn = (text) => page.waitForFunction((text) => document.activeElement.textContent === text, text)
  const exit = async () => {
    await page.keyboard.type('exit')
    await page.keyboard.press('Enter')
  }

  // The message goes into an element that was already there, and focus stays with someone typing.
  await open('Chart daily rainfall')
  await terminalShows('Demo terminal for 00000005')
  assert.equal(await status.textContent(), '')
  assert.equal(await view.locator('footer').evaluate((e) => e.offsetHeight), 0, 'the empty footer takes no space')
  await status.evaluate((e) => { globalThis.statusBefore = e })
  await exit()
  await status.getByText('The terminal closed.').waitFor()
  assert.ok(await status.evaluate((e) => e === globalThis.statusBefore), 'the same element')
  assert.equal(await view.getByText('The terminal closed.').count(), 1)
  assert.ok(await typing(), 'focus stays in the terminal')

  // Stop, pressed after the terminal has closed, passes focus to Resume. Holding the key does not press that.
  await button('Stop session').focus()
  await page.keyboard.down('Enter')
  await focusOn('Resume')
  for (let i = 0; i < 5; i++) {
    await page.keyboard.down('Enter')
    await page.waitForTimeout(100)
  }
  await page.keyboard.up('Enter')
  await focusOn('Resume')
  await status.getByText('This session is not running').waitFor()
  await button('Close').click()

  // From here on, only the lists sent below reach the page.
  await app.evaluate(({ BrowserWindow }) => {
    const { webContents } = BrowserWindow.getAllWindows()[0]
    const send = webContents.send.bind(webContents)
    webContents.send = (channel, ...args) => { if (channel !== 'sessions:changed') send(channel, ...args) }
    globalThis.sendSnapshot = (snapshot) => send('sessions:changed', snapshot)
  })
  const { sessions } = await page.evaluate(() => window.agentManager.getSnapshot())
  const show = (snapshot) => app.evaluate((_electron, snapshot) => globalThis.sendSnapshot(snapshot), snapshot)
  const without = (id) => show({ ok: true, sessions: sessions.filter((s) => s.sessionId !== id) })
  const listedAs = (live) => show({ ok: true, sessions: sessions.map((s) => (s.sessionId === 'demo-3' ? { ...s, live } : s)) })
  await listedAs(true)

  await open('Fix the broken image upload')
  await terminalShows('Demo terminal for 00000003')
  const height = await boxHeight()

  // A failed read says nothing about the session.
  await show({ ok: false, error: 'list-failed', detail: 'invented reason' })
  await view.getByText('Status may be out of date').waitFor()
  assert.ok(await button('Stop session').isVisible())

  // Left out of a good list, it is gone. Its terminal stays as it is until it closes.
  await without('demo-3')
  await view.getByText('No longer listed by Claude').waitFor()
  assert.equal(await button('Stop session').count(), 0)
  assert.equal(await button('Archive').count(), 0)
  assert.ok(await view.getByRole('heading', { name: 'Fix the broken image upload' }).isVisible(), 'it keeps its name')
  assert.equal(await boxHeight(), height)
  await exit()
  await status.getByText('Claude no longer lists this session').waitFor()
  assert.equal(await view.getByText('No longer listed by Claude').count(), 0, 'said once')
  for (const name of ['Stop session', 'Archive', 'Reconnect', 'Resume']) assert.equal(await button(name).count(), 0, name)
  await shot('session-gone')

  // Listed again, it follows the list.
  await listedAs(false)
  await button('Resume').waitFor()
  await button('Archive').waitFor()
  await listedAs(true)
  await button('Reconnect').waitFor()
  await button('Stop session').waitFor()

  // The same for one stopped here, which the list never showed as ended.
  await button('Stop session').click()
  await button('Resume').waitFor()
  await without('demo-3')
  await status.getByText('Claude no longer lists this session').waitFor()
  await listedAs(true)
  await button('Reconnect').waitFor()
  await button('Close').click()

  // One in another terminal has its own words for this.
  await open('Explain the logging setup')
  await view.getByText('This session is open in another terminal').waitFor()
  await without('demo-6')
  await view.getByText('This session has ended in its own terminal.').waitFor()
  assert.equal(await view.getByText('No longer listed').count(), 0)
  await button('Close').click()

  // Resumed in a normal terminal, a conversation loses its short id until that closes. The open view follows it.
  await listedAs(false)
  await open('Fix the broken image upload')
  await button('Resume').waitFor()
  await show({ ok: true, sessions: sessions.map((s) => (s.sessionId === 'demo-3' ? { ...s, id: null, live: true } : s)) })
  await view.getByText('This session is open in another terminal').waitFor()
  assert.ok(await view.getByRole('heading', { name: 'Fix the broken image upload' }).isVisible())
  assert.equal(await button('Resume').count(), 0, 'it cannot be resumed twice')
  await listedAs(false)
  await button('Resume').waitFor()

  // Also after /clear, which gives it a new session id under the same short id. The new name shows that the page has it.
  const cleared = (more) => show({ ok: true, sessions: sessions.map((s) => (s.sessionId === 'demo-3' ? { ...s, sessionId: 'demo-3-cleared', name: 'Start over', live: false, ...more } : s)) })
  await cleared()
  await view.getByRole('heading', { name: 'Start over' }).waitFor()
  await cleared({ id: null, live: true })
  await view.getByText('This session is open in another terminal').waitFor()
  assert.ok(await view.getByRole('heading', { name: 'Start over' }).isVisible())
  await button('Close').click()
  await view.waitFor({ state: 'detached' })
  await listedAs(false)

  // Claude deletes old conversations and still lists their sessions. Resuming one can run its first prompt again.
  const listedWith = (more) => show({ ok: true, sessions: sessions.map((s) => (s.sessionId === 'demo-3' ? { ...s, live: false, ...more } : s)) })
  await open('Fix the broken image upload')
  await status.getByText('This session is not running. Its conversation is kept.').waitFor()
  await button('Resume').waitFor()
  await listedWith({ hasConversation: false })
  await status.getByText('Claude has no saved conversation for this session.').waitFor()
  assert.equal(await button('Resume').count(), 0)
  await shot('no-conversation')
  await button('Start again').click()
  await terminalShows('Demo terminal for 00000003')
  // While it runs, there is nothing to start again.
  await listedWith({ hasConversation: false, live: true })
  await exit()
  await button('Reconnect').waitFor()
  await button('Close').click()
  await listedAs(false)

  // A new session that is not listed yet counts as running.
  await page.locator('.board > header').getByRole('button', { name: 'New session' }).click()
  await page.locator('dialog.new-session').getByRole('button', { name: 'recipe-box' }).click()
  await terminalShows('Demo terminal for 00000009')
  assert.ok(await view.getByRole('heading', { name: 'New session' }).isVisible())
  assert.ok(await button('Stop session').isVisible())
  assert.equal(await view.getByText('No longer listed').count(), 0)
  await exit()
  await button('Reconnect').waitFor()
})
