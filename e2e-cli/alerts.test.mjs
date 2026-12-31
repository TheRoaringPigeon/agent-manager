// A session that asks, wants permission or fails causes one notification each, and clicking it opens that session.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { checkRealClaude, say, startSession } from './launch.mjs'

/** The app reads the list every 3 seconds. This covers two reads. */
const TWO_READS = 8_000

await checkRealClaude(async ({ app, page, work }) => {
  const view = page.locator('dialog.session')
  const close = () => view.getByRole('button', { name: 'Close' }).click()
  const shown = () => app.evaluate(() => globalThis.shown.map((n) => n.body))
  const waitForAlert = async (count) => {
    for (const end = Date.now() + 20_000; (await shown()).length < count && Date.now() < end;) await page.waitForTimeout(200)
    return (await shown()).slice(count - 1)
  }
  // Alerts are for a user who is looking at something else.
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].isFocused = () => false })

  const cases = [
    { prompt: 'ASK about colours', body: 'Asked you a question\nwork', answer: true },
    { prompt: 'RUN mkdir allowed', body: 'Needs your permission\nwork', answer: true },
    { prompt: 'FAIL this one', body: 'Failed\nwork', answer: false }
  ]
  for (const [i, { prompt, body }] of cases.entries()) {
    await startSession(page)
    await say(page, view, prompt)
    await close()
    assert.deepEqual(await waitForAlert(i + 1), [body], prompt)
  }

  // Each opens its own session, in another order than they came.
  for (const i of [1, 2, 0]) {
    await app.evaluate((_electron, i) => { globalThis.shown[i].emit('click') }, i)
    await view.getByText(cases[i].prompt).first().waitFor()
    if (cases[i].answer) {
      // The first choice, which is Red or Yes.
      await view.locator('.xterm').click()
      await page.keyboard.press('Enter')
      await view.getByText('Scripted: finished.').first().waitFor()
    }
    await close()
  }
  assert.ok(existsSync(join(work, 'allowed')), 'the command ran once allowed')

  await page.waitForTimeout(TWO_READS)
  assert.equal((await shown()).length, cases.length, 'the same waits, answering and finishing cause no more alerts')
})
