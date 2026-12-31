// Real subagents show under the session that started them, with what they do. The app reads this from Claude's own files,
// whose format is not documented.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { checkRealClaude, say, startSession } from './launch.mjs'

await checkRealClaude(async ({ page, work }) => {
  const view = page.locator('dialog.session')
  const list = view.getByRole('complementary', { name: 'Subagents' })
  const entry = (name) => list.getByRole('button', { name })
  const output = view.locator('.output')
  const card = page.locator('.card')
  const asked = () => view.getByText('Do you want to proceed?').first().waitFor()

  // The session starts one, which starts another, which wants permission.
  await startSession(page)
  await say(page, view, 'AGENT AGENT RUN mkdir allowed')
  await asked()
  const [outer, inner] = ['Scripted: AGENT RUN mkdir allowed', 'Scripted: RUN mkdir allowed']
  await entry(inner).getByText('Working · general-purpose').waitFor()
  await entry(outer).getByText('Finished · general-purpose').waitFor()
  assert.deepEqual(await list.locator('li .name').allTextContents(), [outer, inner])
  const left = (name) => entry(name).evaluate((e) => e.getBoundingClientRect().left)
  assert.ok(await left(inner) > await left(outer), 'nested under the one that started it')
  await card.getByText('1 subagent working').waitFor()

  // What it does can be watched, also once it goes on.
  await entry(inner).click()
  await output.locator('.task').getByText('RUN mkdir allowed').waitFor()
  await output.locator('summary').getByText('Scripted command').waitFor()
  await view.getByRole('button', { name: 'Back to session' }).click()
  await view.locator('.xterm').click()
  await page.keyboard.press('Enter')
  await entry(inner).getByText('Finished').waitFor()
  assert.ok(existsSync(join(work, 'allowed')), 'the command ran once allowed')
  await entry(inner).click()
  await output.locator('.text').getByText('Scripted: finished.').waitFor()
  await view.getByRole('button', { name: 'Back to session' }).click()
  await card.getByText('Finished').waitFor()
  assert.equal(await card.getByText('working').count(), 0)

  // One that is interrupted is not shown as working for ever.
  await say(page, view, 'AGENT RUN mkdir refused')
  await asked()
  const third = entry('Scripted: RUN mkdir refused')
  await third.getByText('Working').waitFor()
  await view.getByRole('button', { name: 'Stop session' }).click()
  await third.getByText('Stopped early').waitFor()
  await entry(inner).getByText('Finished').waitFor()
  assert.ok(!existsSync(join(work, 'refused')), 'the command never ran')
})
