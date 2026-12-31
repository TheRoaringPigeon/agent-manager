// A real result gets the New badge if the user did not see it, also when the app was closed meanwhile.
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { SLOW_DELAY } from './api.mjs'
import { checkRealClaude, say, startSession } from './launch.mjs'

/** The app reads the list every 3 seconds. This covers two reads. */
const TWO_READS = 8_000

await checkRealClaude(async ({ app, page, api, claude, restart }) => {
  const view = () => page.locator('dialog.session')
  const close = () => view().getByRole('button', { name: 'Close' }).click()
  const isNew = () => page.locator('.card').filter({ has: page.locator('.new') })
  const isOld = () => page.locator('.card').filter({ hasNot: page.locator('.new') })
  const finished = (count) => page.locator('.card').getByText('Finished').nth(count - 1).waitFor()
  // Only what the user can see counts as seen, and the test's window may be behind others.
  const focus = () => app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].isFocused = () => true })
  const again = async (options) => {
    ({ app, page } = await restart(options))
    await focus()
  }

  // The user watches the first one finish.
  await focus()
  await startSession(page)
  await say(page, view(), 'hello')
  await view().getByText('Scripted: hello.').first().waitFor()
  await view().locator('.chip').getByText('Finished').waitFor()
  await close()
  await page.waitForTimeout(TWO_READS)
  assert.equal(await isNew().count(), 0, 'a reply the user watched is not new')

  // The second one is never opened.
  await claude('--bg', 'hello from elsewhere')
  await isNew().waitFor()
  await again()
  await finished(2)
  assert.equal(await isNew().count(), 1, 'it is still new after a restart, and the other is not')
  await isNew().getByRole('button').click()
  await view().getByText('hello from elsewhere').first().waitFor()
  await close()
  // Opening it clears the badge.
  await isNew().waitFor({ state: 'detached' })

  // A follow-up that finishes while the app is closed.
  await isOld().first().getByRole('button').click()
  await say(page, view(), 'SLOW follow-up')
  for (const end = Date.now() + 10_000; !api.heard().includes('SLOW follow-up') && Date.now() < end;) await wait(100)
  await again({
    whileClosed: async () => {
      await wait(SLOW_DELAY)
      const states = async () => JSON.parse(await claude('agents', '--json', '--all')).map((s) => s.state)
      for (const end = Date.now() + 20_000; (await states()).some((s) => s !== 'done') && Date.now() < end;) await wait(500)
      assert.deepEqual(await states(), ['done', 'done'], 'both finished while the app was closed')
    }
  })
  await isNew().waitFor()
  assert.equal(await isNew().count(), 1, 'only the follow-up is new')
  await isNew().getByRole('button').click()
  await view().getByText('SLOW follow-up').first().waitFor()

  // Otherwise the whole board would be new to someone who just installed the app.
  await again({ data: 'first-start' })
  // The cards and their badges come together.
  await finished(2)
  assert.equal(await isNew().count(), 0, 'nothing is new when the app is first used')
})
