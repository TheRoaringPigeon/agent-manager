// Starts, stops, resumes and archives a real session from the app, and asks Claude itself what became of it.
import assert from 'node:assert/strict'
import { checkRealClaude, say, startSession } from './launch.mjs'

await checkRealClaude(async ({ page, api, claude }) => {
  const view = page.locator('dialog.session')
  const button = (name) => view.getByRole('button', { name, exact: true })
  const card = page.locator('.card')
  const close = async () => { await button('Close').click(); await view.waitFor({ state: 'detached' }) }
  /** What Claude says about the only session. It has a status only while its process runs. */
  const ask = async () => {
    const sessions = JSON.parse(await claude('agents', '--json', '--all'))
    assert.equal(sessions.length, 1, 'there is one session')
    return sessions[0]
  }
  const stop = async () => {
    await button('Stop session').click()
    await button('Resume').waitFor()
    assert.equal((await ask()).status, undefined, 'Claude ended its process')
  }
  /** Long enough for Claude to notice that nobody watches the session any more. */
  const keepsRunning = async (when) => {
    const { pid } = await ask()
    await close()
    await page.waitForTimeout(5_000)
    const now = await ask()
    assert.ok(now.status, `it runs after its view closed: ${when}`)
    assert.equal(now.pid, pid, `it is the same process: ${when}`)
  }

  await startSession(page)
  const { id, sessionId } = await ask()
  await say(page, view, 'remember the first message')
  await view.getByText('Scripted: hello.').first().waitFor()
  await keepsRunning('just started')

  await card.getByRole('button').click()
  await view.getByText('Scripted: hello.').first().waitFor()
  await stop()

  // Resuming keeps the session and its conversation.
  await button('Resume').click()
  await view.getByText('remember the first message').first().waitFor()
  // One word, because Claude can lose a space that is typed while it starts. See docs/FINDINGS.md.
  await say(page, view, 'second-message')
  for (const end = Date.now() + 10_000; !api.heard().includes('second-message') && Date.now() < end;) await page.waitForTimeout(100)
  assert.match(api.heard(), /remember the first message[^]*second-message/)
  assert.deepEqual([(await ask()).id, (await ask()).sessionId], [id, sessionId], 'it is the same session')
  // Issue #20.
  await keepsRunning('resumed')

  // Archiving hides it in the app only.
  await card.getByRole('button').click()
  await view.getByText('second-message').first().waitFor()
  await stop()
  await button('Archive').click()
  await view.waitFor({ state: 'detached' })
  assert.equal(await card.count(), 0)
  await page.getByRole('button', { name: 'Archived 1' }).waitFor()
  assert.equal((await ask()).sessionId, sessionId, 'Claude still has it')

  // Started again from somewhere else, it returns by itself, so nothing runs unseen.
  await claude('--bg', '--resume', sessionId)
  await card.waitFor()
  await page.getByRole('button', { name: 'Archived 0' }).waitFor()
})
