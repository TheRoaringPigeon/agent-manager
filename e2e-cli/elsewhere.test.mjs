// A finished session that is resumed in two normal terminals stays one card, alerts once, and is not New afterwards.
import assert from 'node:assert/strict'
import { checkRealClaude, say, startSession } from './launch.mjs'

/** The app reads the list every 3 seconds. This covers two reads. */
const TWO_READS = 8_000

await checkRealClaude(async ({ app, page, claude, inTerminal }) => {
  const view = page.locator('dialog.session')
  const button = (name) => view.getByRole('button', { name, exact: true })
  const card = page.locator('.card')
  const list = async () => JSON.parse(await claude('agents', '--json', '--all'))
  /** What the terminals are doing, in the order they were opened. */
  const statuses = async () => (await list()).filter((s) => !s.id).sort((a, b) => a.startedAt - b.startedAt).map((s) => s.status)
  const waitForStatuses = async (...expected) => {
    let now
    for (const end = Date.now() + 20_000; Date.now() < end;) {
      now = await statuses()
      if (now.length === expected.length && expected.every((status, i) => !status || now[i] === status)) return
      await page.waitForTimeout(100)
    }
    assert.deepEqual(now, expected)
  }
  const questions = () => app.evaluate(() => globalThis.shown.filter((n) => n.body.startsWith('Asked you a question')).length)

  await startSession(page)
  await say(page, view, 'hello there')
  await view.getByText('Scripted: hello.').first().waitFor()
  await button('Stop session').click()
  await button('Resume').waitFor()
  await button('Close').click()
  await view.waitFor({ state: 'detached' })
  const [{ sessionId }] = await list()
  // Alerts are for a user who is looking at something else.
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].isFocused = () => false })

  const first = await inTerminal('--resume', sessionId)
  await first.say('and hello again')
  await waitForStatuses('idle')
  const second = await inTerminal('--resume', sessionId)
  await second.say('ASK about colours')
  await waitForStatuses('idle', 'waiting')
  assert.equal((await list()).length, 3, 'Claude lists the conversation three times')
  await card.getByText('Asked you a question').waitFor()
  assert.equal(await card.count(), 1)
  await card.getByText('Open in another terminal').waitFor()

  // The other terminal changes the list, which must not repeat the alert. It is busy for longer than one read takes.
  await first.say('SLOW please')
  await waitForStatuses('busy', 'waiting')
  await waitForStatuses('idle', 'waiting')
  await page.waitForTimeout(TWO_READS)
  assert.equal(await questions(), 1, 'one wait causes one alert')

  // Answered and closed, it is the background session again. Its new replies were read in the terminals.
  await second.press('\r')
  await waitForStatuses('idle', 'idle')
  await second.close()
  await first.close()
  await waitForStatuses()
  await card.getByText('Open in another terminal').waitFor({ state: 'detached' })
  assert.equal(await card.count(), 1)
  await page.waitForTimeout(TWO_READS)
  assert.equal(await card.getByText('New', { exact: true }).count(), 0, 'it is not New')
})
