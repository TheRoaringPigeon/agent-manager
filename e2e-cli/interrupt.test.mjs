// A session that the user interrupts leaves Running without a New badge. What it finishes later still gets one.
import assert from 'node:assert/strict'
import { checkRealClaude, say, startSession } from './launch.mjs'

/** The app reads the list every 3 seconds. This covers two reads. */
const TWO_READS = 8_000

await checkRealClaude(async ({ page, claude, inTerminal }) => {
  const view = page.locator('dialog.session')
  const column = (id) => page.locator(`td[data-column=${id}] .card`)
  const badge = page.locator('.card .new')
  const ask = async () => JSON.parse(await claude('agents', '--json', '--all'))[0]
  /** What Claude itself says about the only session. */
  const waitForStatus = async (status) => {
    let now
    for (const end = Date.now() + 20_000; Date.now() < end; await page.waitForTimeout(100)) {
      now = await ask()
      if (now.status === status) return now
    }
    assert.fail(`Claude never said ${status}: ${JSON.stringify(now)}`)
  }

  await startSession(page)
  await say(page, view, 'RUN sleep 60')
  await column('running').waitFor()
  // Claude shows this once the command runs. Escape before that would only take back the message.
  await view.getByText('$ sleep 60').first().waitFor()
  await view.locator('.xterm').click()
  await page.keyboard.press('Escape')
  await view.getByText('Interrupted').first().waitFor()
  assert.equal((await waitForStatus('idle')).state, 'working', 'Claude still says that it works')

  await column('done').getByText('Stopped').waitFor()
  assert.equal(await column('running').count(), 0)
  await view.getByRole('button', { name: 'Stop session' }).waitFor()

  // Claude writes this command down like a message from the user, but does not work on it.
  await say(page, view, '/model sonnet')
  await view.getByText('Yes, switch to').first().waitFor()
  await page.keyboard.press('Enter')
  await view.getByText('Set model to').first().waitFor()
  await view.getByRole('button', { name: 'Close' }).click()
  await page.waitForTimeout(TWO_READS)
  assert.equal(await column('done').getByText('Stopped').count(), 1, 'it stays there')
  assert.equal(await badge.count(), 0, 'an interruption is not a result')

  // The next message goes in where the app cannot see that it was read.
  const { id } = await ask()
  const terminal = await inTerminal('attach', id)
  await terminal.say('go on')
  await column('done').getByText('Finished').waitFor()
  await badge.waitFor()
})
